import json

import httpx
import pytest
import respx

from app.core.config import get_settings
from app import api as api_module


@pytest.fixture
def openai_settings(monkeypatch):
    settings = get_settings()
    targets = [settings]
    if api_module.settings is not settings:
        targets.append(api_module.settings)
    for target in targets:
        monkeypatch.setattr(target, "ai_provider", "openai")
        monkeypatch.setattr(target, "openai_base_url", "https://api.openai.test/v1")
        monkeypatch.setattr(target, "openai_api_key", "sk-test")
        monkeypatch.setattr(target, "openai_model", "gpt-test")
        monkeypatch.setattr(target, "openai_vision_model", "gpt-test-vision")
        monkeypatch.setattr(target, "openai_transcription_model", "whisper-test")
        monkeypatch.setattr(target, "gemini_api_key", "")
        monkeypatch.setattr(target, "gemini_model", "")
    return api_module.settings


@pytest.fixture
def gemini_fallback_settings(openai_settings, monkeypatch):
    monkeypatch.setattr(openai_settings, "ai_provider", "auto")
    monkeypatch.setattr(openai_settings, "gemini_api_key", "AIza-test")
    monkeypatch.setattr(openai_settings, "gemini_model", "gemini-test")
    monkeypatch.setattr(openai_settings, "gemini_base_url", "https://gemini.test/v1beta")
    return openai_settings


def _chat_response(content: str) -> httpx.Response:
    return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})


@respx.mock
def test_tutor_chat_uses_openai_compatible_provider(client, learner, openai_settings):
    route = respx.post("https://api.openai.test/v1/chat/completions").mock(
        return_value=_chat_response("Try isolating the inner function first.")
    )
    response = client.post(
        "/api/tutor/chat",
        headers=learner["headers"],
        json={"message": "How does the chain rule work?"},
    )
    assert response.status_code == 200, response.text
    assert "inner function" in response.json()["reply"]
    assert route.called
    sent = json.loads(route.calls[0].request.content)
    assert sent["model"] == "gpt-test"
    assert sent["messages"][0]["role"] == "system"


@respx.mock
def test_generate_question_parses_fenced_json(client, learner, openai_settings):
    payload = {
        "prompt": "Differentiate x^2.",
        "concept": "Power rule",
        "answer": "2x",
        "explanation": "Bring down the exponent.",
    }
    respx.post("https://api.openai.test/v1/chat/completions").mock(
        return_value=_chat_response("```json\n" + json.dumps(payload) + "\n```")
    )
    response = client.post(
        f"/api/ai/generate-question?concept=power%20rule&course_id={learner['course_id']}",
        headers=learner["headers"],
    )
    assert response.status_code == 200, response.text
    assert response.json()["concept"] == "Power rule"
    assert "answer" not in response.json()


@respx.mock
def test_ai_grading_rejects_invalid_provider_output(client, learner, openai_settings):
    respx.post("https://api.openai.test/v1/chat/completions").mock(
        side_effect=[
            _chat_response(json.dumps({
                "prompt": "What is 2+2?",
                "concept": "Addition",
                "answer": "4",
                "explanation": "2+2=4",
            })),
            _chat_response("not-json"),
        ]
    )
    generated = client.post(
        f"/api/ai/generate-question?concept=addition&course_id={learner['course_id']}",
        headers=learner["headers"],
    )
    graded = client.post(
        "/api/quizzes/grade",
        headers=learner["headers"],
        json={
            "attempt_id": f"ai-grade-{learner['suffix']}",
            "question_id": generated.json()["id"],
            "answer": "4",
            "work": "",
            "course_id": learner["course_id"],
            "assistance_condition": "unaided",
        },
    )
    assert graded.status_code == 502
    progress = client.get("/api/progress", headers=learner["headers"]).json()
    assert progress["attempts"] == 0


@respx.mock
def test_openai_timeout_falls_back_to_gemini(client, learner, gemini_fallback_settings):
    respx.post("https://api.openai.test/v1/chat/completions").mock(side_effect=httpx.TimeoutException("slow"))
    gemini = respx.post("https://gemini.test/v1beta/models/gemini-test:generateContent").mock(
        return_value=httpx.Response(
            200,
            json={"candidates": [{"content": {"parts": [{"text": "Gemini fallback explanation."}]}}]},
        )
    )
    response = client.post(
        "/api/tutor/chat",
        headers=learner["headers"],
        json={"message": "Explain limits"},
    )
    assert response.status_code == 200, response.text
    assert "Gemini fallback" in response.json()["reply"]
    assert gemini.called


@respx.mock
def test_provider_http_400_returns_actionable_error(client, learner, openai_settings):
    respx.post("https://api.openai.test/v1/chat/completions").mock(return_value=httpx.Response(400, json={"error": "bad"}))
    response = client.post(
        "/api/tutor/chat",
        headers=learner["headers"],
        json={"message": "Hello"},
    )
    assert response.status_code == 502
    assert "400" in response.json()["detail"]
    history = client.get("/api/tutor/conversations", headers=learner["headers"])
    assert history.json() == []


def test_missing_ai_configuration_is_explicit(client, learner):
    response = client.post(
        "/api/tutor/chat",
        headers=learner["headers"],
        json={"message": "Hello"},
    )
    assert response.status_code == 503
    assert "OPENAI" in response.json()["detail"] or "GEMINI" in response.json()["detail"] or "provider" in response.json()["detail"].lower()


@respx.mock
def test_ocr_and_transcription_are_mocked(client, learner, openai_settings):
    png = (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0\x00\x00\x00\x03\x00\x01"
        b"\x00\x05\xfe\xd4\xef\x00\x00\x00\x00IEND\xaeB`\x82"
    )
    respx.post("https://api.openai.test/v1/chat/completions").mock(return_value=_chat_response("x^2 + 1"))
    ocr = client.post(
        "/api/multimodal/ocr",
        headers=learner["headers"],
        files={"file": ("eq.png", png, "image/png")},
    )
    assert ocr.status_code == 200, ocr.text
    assert "x^2" in ocr.json()["transcription"]

    respx.post("https://api.openai.test/v1/audio/transcriptions").mock(
        return_value=httpx.Response(200, json={"text": "chain rule notes"})
    )
    audio = client.post(
        "/api/multimodal/transcribe",
        headers=learner["headers"],
        files={"file": ("note.webm", b"\x1a\x45\xdf\xa3fake-audio", "audio/webm")},
    )
    assert audio.status_code == 200, audio.text
    assert audio.json()["transcription"] == "chain rule notes"


@respx.mock
def test_worked_solution_requires_completed_steps(client, learner, openai_settings):
    session = client.post("/api/method-modules/worked_example/sessions", headers=learner["headers"])
    session_id = session.json()["session_id"]
    blocked = client.get(f"/api/method-modules/sessions/{session_id}/solution", headers=learner["headers"])
    assert blocked.status_code == 403
    for step in session.json()["steps"]:
        submitted = client.post(
            f"/api/method-modules/sessions/{session_id}/steps/{step['id']}",
            headers=learner["headers"],
            json={"response": "attempt"},
        )
        assert submitted.status_code == 200, submitted.text
    respx.post("https://api.openai.test/v1/chat/completions").mock(return_value=_chat_response("Worked solution text"))
    solution = client.get(f"/api/method-modules/sessions/{session_id}/solution", headers=learner["headers"])
    assert solution.status_code == 200, solution.text
    assert "Worked solution" in solution.json()["solution"]

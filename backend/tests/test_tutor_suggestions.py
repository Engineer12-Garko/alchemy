import json

import httpx
import pytest
import respx

from app.api import settings as api_settings


GENERIC_PILLS = {
    "Explain more simply",
    "Show a worked example",
    "Give me a hint",
    "Try another method",
    "Test my understanding",
}


@pytest.fixture
def openai_settings(monkeypatch):
    monkeypatch.setattr(api_settings, "ai_provider", "openai")
    monkeypatch.setattr(api_settings, "openai_base_url", "https://api.openai.test/v1")
    monkeypatch.setattr(api_settings, "openai_api_key", "sk-test")
    monkeypatch.setattr(api_settings, "openai_model", "gpt-test")
    monkeypatch.setattr(api_settings, "gemini_api_key", "")
    monkeypatch.setattr(api_settings, "gemini_model", "")
    return api_settings


def _chat_response(content: str) -> httpx.Response:
    return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})


def _save_preferences(client, headers, **overrides):
    payload = {
        "display_name": "Ada Lovelace",
        "weekly_goal_hours": 8,
        "preferred_modality": "visual",
        "reminders_enabled": True,
        **overrides,
    }
    response = client.patch("/api/auth/preferences", headers=headers, json=payload)
    assert response.status_code == 200, response.text


@respx.mock
def test_tutor_returns_model_follow_up_suggestions(client, learner, openai_settings):
    _save_preferences(client, learner["headers"], preferred_modality="visual")
    suggestions = [
        "Walk me through a 2x2 matrix inverse with numbers",
        "Check my determinant step",
        "Sketch this inverse visually",
    ]
    respx.post("https://api.openai.test/v1/chat/completions").mock(
        return_value=_chat_response(json.dumps({
            "reply": "Swap the diagonal entries and divide by the determinant.",
            "suggestions": suggestions,
        }))
    )
    response = client.post(
        "/api/tutor/chat",
        headers=learner["headers"],
        json={"message": "How do I invert a 2x2 matrix?", "course_id": learner["course_id"]},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert "determinant" in body["reply"]
    assert body["suggestions"] == suggestions
    assert GENERIC_PILLS.isdisjoint(body["suggestions"])


@respx.mock
def test_tutor_fallback_suggestions_follow_topic_and_learning_style(client, learner, openai_settings):
    respx.post("https://api.openai.test/v1/chat/completions").mock(
        return_value=_chat_response("Complete the square by adding and subtracting 9.")
    )

    _save_preferences(client, learner["headers"], preferred_modality="visual", display_name="Visual Learner")
    visual = client.post(
        "/api/tutor/chat",
        headers=learner["headers"],
        json={"message": "Explain completing the square", "course_id": learner["course_id"]},
    )
    assert visual.status_code == 200, visual.text
    visual_suggestions = visual.json()["suggestions"]
    assert 3 <= len(visual_suggestions) <= 4
    assert all(isinstance(item, str) and item.strip() for item in visual_suggestions)
    assert GENERIC_PILLS.isdisjoint(visual_suggestions)
    visual_blob = " ".join(visual_suggestions).lower()
    assert "complet" in visual_blob or "square" in visual_blob
    assert "visual" in visual_blob or "sketch" in visual_blob or "diagram" in visual_blob

    _save_preferences(client, learner["headers"], preferred_modality="worked-example", display_name="Example Learner")
    worked = client.post(
        "/api/tutor/chat",
        headers=learner["headers"],
        json={"message": "Explain completing the square", "course_id": learner["course_id"]},
    )
    assert worked.status_code == 200, worked.text
    worked_suggestions = worked.json()["suggestions"]
    assert 3 <= len(worked_suggestions) <= 4
    assert visual_suggestions != worked_suggestions
    worked_blob = " ".join(worked_suggestions).lower()
    assert "worked" in worked_blob or "example" in worked_blob
    assert "complet" in worked_blob or "square" in worked_blob


@respx.mock
def test_tutor_history_suggestions_stay_with_the_authenticated_learner(client, learner, other_learner, openai_settings):
    _save_preferences(client, learner["headers"], preferred_modality="visual", display_name="Ada Lovelace")
    _save_preferences(client, other_learner["headers"], preferred_modality="audio", display_name="Ben Carter")
    respx.post("https://api.openai.test/v1/chat/completions").mock(
        return_value=_chat_response("The discriminant tells you how many real roots you get.")
    )
    chat = client.post(
        "/api/tutor/chat",
        headers=learner["headers"],
        json={"message": "What does the discriminant tell me?", "course_id": learner["course_id"]},
    )
    assert chat.status_code == 200, chat.text
    conversation_id = chat.json()["conversation_id"]
    hidden = client.get(
        f"/api/tutor/conversations/{conversation_id}/suggestions",
        headers=other_learner["headers"],
    )
    assert hidden.status_code == 404
    restored = client.get(
        f"/api/tutor/conversations/{conversation_id}/suggestions",
        headers=learner["headers"],
    )
    assert restored.status_code == 200, restored.text
    suggestions = restored.json()["suggestions"]
    assert 3 <= len(suggestions) <= 4
    blob = " ".join(suggestions).lower()
    assert "discriminant" in blob
    assert "Ben Carter" not in blob

import json

import httpx
import pytest
import respx

from app.api import settings as api_settings


@pytest.fixture
def openai_settings(monkeypatch):
    monkeypatch.setattr(api_settings, "ai_provider", "openai")
    monkeypatch.setattr(api_settings, "openai_base_url", "https://api.openai.test/v1")
    monkeypatch.setattr(api_settings, "openai_api_key", "sk-test")
    monkeypatch.setattr(api_settings, "openai_model", "gpt-test")
    monkeypatch.setattr(api_settings, "openai_transcription_model", "whisper-test")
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
    return payload


def _system_prompt(route) -> str:
    sent = json.loads(route.calls[-1].request.content)
    assert sent["messages"][0]["role"] == "system"
    return sent["messages"][0]["content"]


def _unlock_worked_solution(client, headers) -> str:
    session = client.post("/api/method-modules/worked_example/sessions", headers=headers)
    assert session.status_code == 201, session.text
    session_id = session.json()["session_id"]
    for step in session.json()["steps"]:
        submitted = client.post(
            f"/api/method-modules/sessions/{session_id}/steps/{step['id']}",
            headers=headers,
            json={"response": "attempt"},
        )
        assert submitted.status_code == 200, submitted.text
    return session_id


@respx.mock
def test_tutor_prompt_includes_saved_visual_preferences(client, learner, openai_settings):
    _save_preferences(
        client,
        learner["headers"],
        display_name="Ada Lovelace",
        weekly_goal_hours=8,
        preferred_modality="visual",
        reminders_enabled=True,
    )
    route = respx.post("https://api.openai.test/v1/chat/completions").mock(
        return_value=_chat_response("Sketch the two branches first.")
    )
    response = client.post(
        "/api/tutor/chat",
        headers=learner["headers"],
        json={"message": "How does the chain rule work?", "course_id": learner["course_id"]},
    )
    assert response.status_code == 200, response.text
    prompt = _system_prompt(route)
    assert "Ada Lovelace" in prompt
    assert "Visual" in prompt
    assert "weekly study goal: 8 hours" in prompt.lower() or "weekly study goal: 8" in prompt.lower()
    assert "visual breakdown" in prompt.lower() or "tables" in prompt.lower()
    assert "socratic" in prompt.lower()
    course = client.get("/api/courses", headers=learner["headers"]).json()[0]
    assert course["code"] in prompt
    assert course["name"] in prompt


@respx.mock
def test_changing_learning_method_and_goal_changes_tutor_prompt(client, learner, openai_settings):
    route = respx.post("https://api.openai.test/v1/chat/completions").mock(
        return_value=_chat_response("Keep going.")
    )
    _save_preferences(client, learner["headers"], preferred_modality="visual", weekly_goal_hours=4, display_name="Ada Lovelace")
    visual = client.post("/api/tutor/chat", headers=learner["headers"], json={"message": "Explain limits"})
    assert visual.status_code == 200, visual.text
    visual_prompt = _system_prompt(route)

    _save_preferences(
        client,
        learner["headers"],
        preferred_modality="worked-example",
        weekly_goal_hours=16,
        display_name="Ada Byron",
    )
    worked = client.post("/api/tutor/chat", headers=learner["headers"], json={"message": "Explain limits"})
    assert worked.status_code == 200, worked.text
    worked_prompt = _system_prompt(route)

    assert visual_prompt != worked_prompt
    assert "Visual" in visual_prompt
    assert "weekly study goal: 4" in visual_prompt.lower()
    assert "Ada Lovelace" in visual_prompt
    assert "Worked examples" in worked_prompt
    assert "weekly study goal: 16" in worked_prompt.lower()
    assert "Ada Byron" in worked_prompt
    assert "Ada Lovelace" not in worked_prompt


@respx.mock
def test_question_generation_and_worked_solution_follow_learning_method(client, learner, openai_settings):
    question_payload = {
        "prompt": "Differentiate x^2.",
        "concept": "Power rule",
        "answer": "2x",
        "explanation": "Bring down the exponent.",
    }
    route = respx.post("https://api.openai.test/v1/chat/completions").mock(
        side_effect=[
            _chat_response(json.dumps(question_payload)),
            _chat_response("Worked solution text"),
            _chat_response(json.dumps(question_payload)),
            _chat_response("Worked solution text"),
        ]
    )

    _save_preferences(client, learner["headers"], preferred_modality="visual", weekly_goal_hours=6, display_name="Visual Learner")
    generated = client.post(
        f"/api/ai/generate-question?concept=power%20rule&course_id={learner['course_id']}",
        headers=learner["headers"],
    )
    assert generated.status_code == 200, generated.text
    visual_question_prompt = _system_prompt(route)
    session_id = _unlock_worked_solution(client, learner["headers"])
    solution = client.get(f"/api/method-modules/sessions/{session_id}/solution", headers=learner["headers"])
    assert solution.status_code == 200, solution.text
    visual_solution_prompt = _system_prompt(route)

    _save_preferences(
        client,
        learner["headers"],
        preferred_modality="retrieval-practice",
        weekly_goal_hours=12,
        display_name="Practice Learner",
    )
    generated_again = client.post(
        f"/api/ai/generate-question?concept=power%20rule&course_id={learner['course_id']}",
        headers=learner["headers"],
    )
    assert generated_again.status_code == 200, generated_again.text
    practice_question_prompt = _system_prompt(route)
    session_id = _unlock_worked_solution(client, learner["headers"])
    solution_again = client.get(f"/api/method-modules/sessions/{session_id}/solution", headers=learner["headers"])
    assert solution_again.status_code == 200, solution_again.text
    practice_solution_prompt = _system_prompt(route)

    assert "Visual" in visual_question_prompt
    assert "Visual Learner" in visual_question_prompt
    assert "weekly study goal: 6" in visual_question_prompt.lower()
    assert "Retrieval practice" in practice_question_prompt
    assert "Practice Learner" in practice_question_prompt
    assert visual_question_prompt != practice_question_prompt

    assert "Visual" in visual_solution_prompt
    assert "Visual Learner" in visual_solution_prompt
    assert "Retrieval practice" in practice_solution_prompt
    assert "Practice Learner" in practice_solution_prompt
    assert visual_solution_prompt != practice_solution_prompt


def test_planner_recommendations_calibrate_to_weekly_study_goal(client, learner):
    session = client.post(
        f"/api/diagnosis/placement/sessions?course_id={learner['course_id']}",
        headers=learner["headers"],
    )
    questions = session.json()["questions"]
    placed = client.post(
        "/api/diagnosis/placement",
        headers=learner["headers"],
        json={
            "session_id": session.json()["session_id"],
            "course_id": learner["course_id"],
            "answers": [{"question_id": item["question_id"], "answer": "nope"} for item in questions],
        },
    )
    assert placed.status_code == 200, placed.text

    _save_preferences(client, learner["headers"], weekly_goal_hours=4, display_name="Short Week")
    short = client.get(
        f"/api/planner/recommendations?course_id={learner['course_id']}",
        headers=learner["headers"],
    )
    assert short.status_code == 200, short.text
    short_body = short.json()

    _save_preferences(client, learner["headers"], weekly_goal_hours=16, display_name="Long Week")
    long = client.get(
        f"/api/planner/recommendations?course_id={learner['course_id']}",
        headers=learner["headers"],
    )
    assert long.status_code == 200, long.text
    long_body = long.json()

    assert short_body["weekly_goal_hours"] == 4
    assert long_body["weekly_goal_hours"] == 16
    assert short_body["suggested_daily_minutes"] < long_body["suggested_daily_minutes"]
    short_gap = next(item for item in short_body["recommendations"] if item["source"] == "gap")
    long_gap = next(item for item in long_body["recommendations"] if item["source"] == "gap")
    assert short_gap["duration_minutes"] < long_gap["duration_minutes"]
    assert "4" in short_gap["reason"] or "4h" in short_gap["reason"].lower() or "weekly" in short_gap["reason"].lower()
    assert "16" in long_gap["reason"] or "weekly" in long_gap["reason"].lower()


@respx.mock
def test_learner_preferences_never_leak_across_accounts(client, learner, other_learner, openai_settings):
    _save_preferences(
        client,
        learner["headers"],
        display_name="Ada Lovelace",
        weekly_goal_hours=4,
        preferred_modality="visual",
    )
    _save_preferences(
        client,
        other_learner["headers"],
        display_name="Ben Carter",
        weekly_goal_hours=20,
        preferred_modality="audio",
    )
    route = respx.post("https://api.openai.test/v1/chat/completions").mock(
        return_value=_chat_response("Isolated reply.")
    )

    first = client.post(
        "/api/tutor/chat",
        headers=learner["headers"],
        json={
            "message": "Help me study",
            "display_name": "Ben Carter",
            "preferred_modality": "audio",
            "weekly_goal_hours": 20,
        },
    )
    assert first.status_code == 200, first.text
    ada_prompt = _system_prompt(route)
    assert "Ada Lovelace" in ada_prompt
    assert "Visual" in ada_prompt
    assert "weekly study goal: 4" in ada_prompt.lower()
    assert "Ben Carter" not in ada_prompt
    assert "weekly study goal: 20" not in ada_prompt.lower()

    second = client.post(
        "/api/tutor/chat",
        headers=other_learner["headers"],
        json={"message": "Help me study", "course_id": learner["course_id"]},
    )
    assert second.status_code == 404

    third = client.post(
        "/api/tutor/chat",
        headers=other_learner["headers"],
        json={"message": "Help me study"},
    )
    assert third.status_code == 200, third.text
    ben_prompt = _system_prompt(route)
    assert "Ben Carter" in ben_prompt
    assert "Audio" in ben_prompt
    assert "weekly study goal: 20" in ben_prompt.lower()
    assert "Ada Lovelace" not in ben_prompt
    assert "weekly study goal: 4" not in ben_prompt.lower()

    ada_plan = client.get("/api/planner/recommendations", headers=learner["headers"]).json()
    ben_plan = client.get("/api/planner/recommendations", headers=other_learner["headers"]).json()
    assert ada_plan["weekly_goal_hours"] == 4
    assert ben_plan["weekly_goal_hours"] == 20


@respx.mock
def test_tutor_prompt_requires_latex_math_and_chemistry(client, learner, openai_settings):
    route = respx.post("https://api.openai.test/v1/chat/completions").mock(
        return_value=_chat_response("Keep going.")
    )
    response = client.post(
        "/api/tutor/chat",
        headers=learner["headers"],
        json={"message": "Show the combustion of hydrogen"},
    )
    assert response.status_code == 200, response.text
    prompt = _system_prompt(route)
    assert "$...$" in prompt
    assert "$$...$$" in prompt
    assert r"\ce{H2O}" in prompt
    assert r"\ce{2H2 + O2 -> 2H2O}" in prompt
    assert "H_2O" in prompt
    assert "x^2" in prompt

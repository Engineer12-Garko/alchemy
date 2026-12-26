import json

import httpx
import pytest
import respx

from app.api import settings as api_settings
from app.learner_context import FOLLOW_UPS_SENTINEL, parse_tutor_completion


FERRARI_REPLY = """Let's finish the Ferrari-style solution for the quartic
$x^4-6x^3+11x^2-6x=0$
by **(1)** finding a numeric root of the resolvent cubic, and **(2)** using it to build the two quadratic factors.

---
### 1 Depressed quartic (quick recap)
We first shift $x$ so the $x^3$ term disappears:
$x = y - \\frac{b}{4a} = y - \\frac{-6}{4} = y - \\frac{3}{2}$.

After substitution the equation becomes
$y^4 + p\\, y^2 + q\\, y + r = 0$,
with $p=\\frac{5}{2}$, $\\qquad q=-\\frac{1}{2}$, $\\qquad r=\\frac{1}{16}$.

### 2 The resolvent cubic
For a depressed quartic the resolvent cubic is
$z^3-\\frac{p}{2}z^2-rz+\\frac{pr}{2}-\\frac{q^2}{8}=0$.
Chemistry check: $\\ce{2H2 + O2 -> 2H2O}$.
A matrix example: $\\begin{pmatrix}1 & 0\\\\ 0 & 1\\end{pmatrix}$.
Also $\\theta$, $\\beta$, $\\right)$, and $x \\neq 0$.
"""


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


def _assert_clean_reply(reply: str) -> None:
    assert '{ "reply"' not in reply
    assert '{"reply"' not in reply
    assert '"reply":' not in reply
    assert "\\\\frac" not in reply
    assert "\\n$" not in reply
    assert "\\nby" not in reply
    for char in ("\x0c", "\x09", "\x08", "\x0d"):
        assert char not in reply


def test_parse_plain_markdown_follow_up_protocol():
    raw = (
        FERRARI_REPLY
        + f"\n\n{FOLLOW_UPS_SENTINEL}\n"
        + "- Find a numeric root of the resolvent cubic\n"
        + "- Build the two quadratic factors\n"
        + "- Check the roots with a calculator\n"
    )
    reply, suggestions = parse_tutor_completion(raw)
    _assert_clean_reply(reply)
    assert "\\frac{b}{4a}" in reply
    assert "\\ce{2H2 + O2 -> 2H2O}" in reply
    assert "\\begin{pmatrix}" in reply
    assert FOLLOW_UPS_SENTINEL not in reply
    assert suggestions == [
        "Find a numeric root of the resolvent cubic",
        "Build the two quadratic factors",
        "Check the roots with a calculator",
    ]


def test_parse_truncated_or_missing_follow_ups_falls_back():
    reply, suggestions = parse_tutor_completion(FERRARI_REPLY)
    _assert_clean_reply(reply)
    assert suggestions is None

    truncated = FERRARI_REPLY + f"\n\n{FOLLOW_UPS_SENTINEL}\n- Find a numeric root"
    reply, suggestions = parse_tutor_completion(truncated)
    _assert_clean_reply(reply)
    assert suggestions == ["Find a numeric root"]


def test_salvage_valid_json_envelope_with_latex():
    payload = {
        "reply": FERRARI_REPLY,
        "suggestions": [
            "Find a numeric root of the resolvent cubic",
            "Build the two quadratic factors",
            "Check the roots with a calculator",
        ],
    }
    reply, suggestions = parse_tutor_completion(json.dumps(payload))
    _assert_clean_reply(reply)
    assert "Ferrari-style" in reply
    assert "\\frac{b}{4a}" in reply
    assert suggestions is not None
    assert len(suggestions) == 3


def test_salvage_malformed_and_truncated_json_envelope():
    malformed = (
        '{\n  "reply": "Let\'s finish the Ferrari-style solution for the quartic\\n'
        '$ x^4-6x^3+11x^2-6x=0 \\nby **(1) finding a numeric root**\\n'
        ' $x = y - \\frac{b}{4a}$ and $\\theta$ with $\\beta$ and $\\right)$ and $x \\neq 0$",\n'
        '  "suggestions": ["Find a numeric root", "Build the quadratics", "Check with a calculator"]\n}'
    )
    # Force the invalid/silent LaTeX escapes a model actually emits.
    malformed = (
        '{\n  "reply": "Let\'s finish the Ferrari-style solution for the quartic\\n'
        "$ x^4-6x^3+11x^2-6x=0 \\nby **(1) finding a numeric root**\\n"
        " $x = y - "
        + "\\frac{b}{4a}"
        + "$ and $"
        + "\\theta"
        + "$ with $"
        + "\\beta"
        + "$ and $"
        + "\\right)"
        + "$ and $x "
        + "\\neq 0"
        + '$",\n  "suggestions": ["Find a numeric root", "Build the quadratics", "Check with a calculator"]\n}'
    )
    reply, suggestions = parse_tutor_completion(malformed)
    _assert_clean_reply(reply)
    assert "Ferrari-style" in reply
    assert "\\frac{b}{4a}" in reply
    assert "\\theta" in reply
    assert "\\beta" in reply
    assert "\\neq" in reply
    assert "\n" in reply
    assert suggestions == ["Find a numeric root", "Build the quadratics", "Check with a calculator"]

    truncated = '{"reply": "Shift with $x = y - ' + "\\frac{b}{4a}" + '$ then continue'
    reply, suggestions = parse_tutor_completion(truncated)
    _assert_clean_reply(reply)
    assert "\\frac{b}{4a}" in reply
    assert suggestions is None


@respx.mock
def test_tutor_chat_never_leaks_json_wrapper_or_literal_newlines(client, learner, openai_settings):
    leaked = (
        '{\n  "reply": "Let\'s finish the Ferrari-style solution\\n$ x^4-6x^3+11x^2-6x=0 \\n'
        "We first shift $x$ so the $x^3$ term disappears: $x = y - "
        + "\\frac{b}{4a}"
        + '$",\n  "suggestions": ["Find a numeric root", "Build factors", "Check roots"]\n}'
    )
    route = respx.post("https://api.openai.test/v1/chat/completions").mock(return_value=_chat_response(leaked))
    response = client.post(
        "/api/tutor/chat",
        headers=learner["headers"],
        json={"message": "Solve the quartic with Ferrari's method", "course_id": learner["course_id"]},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    _assert_clean_reply(body["reply"])
    assert "Ferrari-style" in body["reply"]
    assert "\\frac{b}{4a}" in body["reply"]
    assert 3 <= len(body["suggestions"]) <= 4
    sent = json.loads(route.calls[0].request.content)
    assert sent["max_tokens"] >= 4096
    prompt = sent["messages"][0]["content"]
    assert FOLLOW_UPS_SENTINEL in prompt
    assert "Do not wrap the reply in JSON" in prompt

    history = client.get(
        f"/api/tutor/conversations/{body['conversation_id']}",
        headers=learner["headers"],
    )
    assistant = next(item["content"] for item in history.json() if item["role"] == "assistant")
    _assert_clean_reply(assistant)


@respx.mock
def test_tutor_chat_accepts_markdown_follow_up_protocol(client, learner, openai_settings):
    raw = (
        "Use $x = y - \\frac{b}{4a}$ to depress the quartic.\n\n"
        f"{FOLLOW_UPS_SENTINEL}\n"
        "- Show the depressed quartic\n"
        "- Derive the resolvent cubic\n"
        "- Try a numeric root\n"
    )
    respx.post("https://api.openai.test/v1/chat/completions").mock(return_value=_chat_response(raw))
    response = client.post(
        "/api/tutor/chat",
        headers=learner["headers"],
        json={"message": "How does Ferrari's method start?", "course_id": learner["course_id"]},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert "\\frac{b}{4a}" in body["reply"]
    assert FOLLOW_UPS_SENTINEL not in body["reply"]
    assert body["suggestions"][:3] == [
        "Show the depressed quartic",
        "Derive the resolvent cubic",
        "Try a numeric root",
    ]


@respx.mock
def test_question_generation_accepts_latex_json(client, learner, openai_settings):
    raw = (
        '{"prompt": "Solve $x = y - '
        + "\\frac{b}{4a}"
        + '$ for $y$ when $\\theta \\neq 0$ and $\\beta$ is real.",'
        '"concept": "Depressed quartic",'
        '"answer": "$y = x + '
        + "\\frac{b}{4a}"
        + '$",'
        '"explanation": "Add $\\frac{b}{4a}$ to both sides and keep $\\times 1$ unchanged."}'
    )
    respx.post("https://api.openai.test/v1/chat/completions").mock(return_value=_chat_response(raw))
    response = client.post(
        f"/api/ai/generate-question?concept=depressed%20quartic&course_id={learner['course_id']}",
        headers=learner["headers"],
    )
    assert response.status_code == 200, response.text
    prompt = response.json()["prompt"]
    assert "\\frac{b}{4a}" in prompt
    assert "\\neq" in prompt
    assert "\x0c" not in prompt
    assert "\n" not in prompt


@respx.mock
def test_ai_grading_accepts_latex_json_feedback(client, learner, openai_settings):
    question_payload = {
        "prompt": "Simplify $\\frac{2}{4}$.",
        "concept": "Fractions",
        "answer": "$\\frac{1}{2}$",
        "explanation": "Divide numerator and denominator by 2.",
    }
    grade_raw = (
        '{"score": 80, "correct": true, "feedback": "Yes, $\\frac{2}{4} = \\frac{1}{2}$ because $2 \\times 1 = 2$ and $\\theta \\neq 0$."}'
    )
    # Recreate the silent-corruption form a model emits with single-escaped LaTeX.
    grade_raw = (
        '{"score": 80, "correct": true, "feedback": "Yes, $'
        + "\\frac{2}{4}"
        + " = "
        + "\\frac{1}{2}"
        + "$ because $2 "
        + "\\times 1 = 2$ and $\\theta "
        + "\\neq 0$."
        + '"}'
    )
    respx.post("https://api.openai.test/v1/chat/completions").mock(
        side_effect=[
            _chat_response(json.dumps(question_payload)),
            _chat_response(grade_raw),
        ]
    )
    generated = client.post(
        f"/api/ai/generate-question?concept=fractions&course_id={learner['course_id']}",
        headers=learner["headers"],
    )
    assert generated.status_code == 200, generated.text
    graded = client.post(
        "/api/quizzes/grade",
        headers=learner["headers"],
        json={
            "attempt_id": f"latex-grade-{learner['suffix']}",
            "question_id": generated.json()["id"],
            "answer": "1/2",
            "work": "divided by 2",
            "course_id": learner["course_id"],
            "assistance_condition": "unaided",
        },
    )
    assert graded.status_code == 200, graded.text
    feedback = graded.json()["feedback"]
    assert "\\frac{1}{2}" in feedback
    assert "\\times" in feedback
    assert "\\neq" in feedback
    for char in ("\x0c", "\x09", "\x08", "\x0d"):
        assert char not in feedback


@respx.mock
def test_worked_solution_requests_long_completion_budget(client, learner, openai_settings):
    session = client.post("/api/method-modules/worked_example/sessions", headers=learner["headers"])
    session_id = session.json()["session_id"]
    for step in session.json()["steps"]:
        submitted = client.post(
            f"/api/method-modules/sessions/{session_id}/steps/{step['id']}",
            headers=learner["headers"],
            json={"response": "attempt"},
        )
        assert submitted.status_code == 200, submitted.text
    route = respx.post("https://api.openai.test/v1/chat/completions").mock(
        return_value=_chat_response("Depress with $x = y - \\frac{b}{4a}$.")
    )
    solution = client.get(f"/api/method-modules/sessions/{session_id}/solution", headers=learner["headers"])
    assert solution.status_code == 200, solution.text
    assert "\\frac{b}{4a}" in solution.json()["solution"]
    sent = json.loads(route.calls[0].request.content)
    assert sent["max_tokens"] >= 4096

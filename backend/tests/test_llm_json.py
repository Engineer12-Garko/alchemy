import json

from app.llm_json import (
    parse_llm_json,
    protect_latex_in_json,
    repair_latex_control_chars,
    try_parse_llm_json,
)


CONTROL_CHARS = ("\x0c", "\x09", "\x08", "\x0d")


def _assert_clean_latex(text: str) -> None:
    for char in CONTROL_CHARS:
        assert char not in text
    assert "\nrac" not in text
    assert "\neq" not in text or "\\neq" in text


def test_protect_latex_prevents_json_decode_errors_and_control_chars():
    # Build the payload the way a model often does: single-escaped LaTeX inside JSON.
    raw = (
        '{"prompt": "Use $'
        + "\\frac{b}{4a}"
        + "$, $"
        + "\\times"
        + "$, $"
        + "\\theta"
        + "$, $"
        + "\\beta"
        + "$, $"
        + "\\begin{pmatrix}1&0\\\\0&1\\end{pmatrix}"
        + "$, $"
        + "\\right)"
        + "$, $"
        + "\\neq"
        + "$, $"
        + "\\quad"
        + "$, and $"
        + "\\ce{2H2 + O2 -> 2H2O}"
        + '$."}'
    )
    try:
        json.loads(raw)
        decoded_without_protection = True
    except json.JSONDecodeError:
        decoded_without_protection = False
    assert decoded_without_protection is False or any(char in json.loads(raw)["prompt"] for char in CONTROL_CHARS)

    data = parse_llm_json(raw)
    prompt = data["prompt"]
    _assert_clean_latex(prompt)
    assert "\\frac{b}{4a}" in prompt
    assert "\\times" in prompt
    assert "\\theta" in prompt
    assert "\\beta" in prompt
    assert "\\begin{pmatrix}" in prompt
    assert "\\end{pmatrix}" in prompt
    assert "\\right)" in prompt
    assert "\\neq" in prompt
    assert "\\quad" in prompt
    assert "\\ce{2H2 + O2 -> 2H2O}" in prompt


def test_valid_json_frac_does_not_become_formfeed():
    raw = '{"feedback": "Divide by $\\frac{1}{2}$ when $x \\neq 0$."}'
    # The source above is correctly escaped JSON. Also test the silent-corruption form.
    silent = '{"feedback": "Divide by $' + "\\frac{1}{2}" + '$ when $x ' + "\\neq 0" + '$."}'
    parsed_silent = json.loads(silent)
    assert "\x0c" in parsed_silent["feedback"]
    assert "\n" in parsed_silent["feedback"]

    data = parse_llm_json(silent)
    assert data["feedback"] == "Divide by $\\frac{1}{2}$ when $x \\neq 0$."
    _assert_clean_latex(data["feedback"])

    intact = parse_llm_json(raw)
    assert "\\frac{1}{2}" in intact["feedback"]
    assert "\\neq" in intact["feedback"]


def test_protect_leaves_real_json_newlines_alone():
    raw = '{"reply": "First line.\\nNext we isolate x."}'
    protected = protect_latex_in_json(raw)
    assert json.loads(protected)["reply"] == "First line.\nNext we isolate x."


def test_repair_control_chars_restores_common_commands():
    corrupted = "Use $\x0crac{1}{2}$, $2\x09imes 3$, $\x09heta$, $\x08eta$, $\x08egin{pmatrix}$, $\x0dight)$, and $x\neq 0$."
    repaired = repair_latex_control_chars(corrupted)
    assert repaired == "Use $\\frac{1}{2}$, $2\\times 3$, $\\theta$, $\\beta$, $\\begin{pmatrix}$, $\\right)$, and $x\\neq 0$."


def test_fenced_and_prefixed_json_still_parses():
    payload = {
        "prompt": "Differentiate $x^2$.",
        "concept": "Power rule",
        "answer": "$2x$",
        "explanation": "Bring down the exponent.",
    }
    fenced = "```json\n" + json.dumps(payload) + "\n```"
    assert parse_llm_json(fenced)["concept"] == "Power rule"
    prefixed = "Here is the question:\n" + json.dumps(payload)
    assert try_parse_llm_json(prefixed)["answer"] == "$2x$"

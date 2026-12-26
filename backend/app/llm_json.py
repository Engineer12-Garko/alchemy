"""Shared sanitization for LLM JSON that contains Markdown and LaTeX.

Models routinely emit LaTeX inside JSON strings. Several commands collide with
JSON escapes (`\\frac`, `\\times`, `\\theta`, `\\beta`, `\\begin`, `\\right`,
`\\neq`, `\\nabla`, `\\text`) and either raise JSONDecodeError or silently
decode into ASCII control characters. This module repairs those payloads
before and after `json.loads`.
"""

from __future__ import annotations

import json
import re
from typing import Any

# Commands whose first letter is a JSON escape (`\n`, `\t`, `\b`, `\f`, `\r`).
# Exact match only: `\nNext` must stay a JSON newline plus the word Next.
_JSON_ESCAPE_LATEX_COMMANDS = frozenset(
    {
        # \n…
        "neq",
        "ne",
        "nu",
        "nabla",
        "neg",
        "not",
        "notin",
        "newline",
        "ni",
        "nmid",
        "nparallel",
        "nsubseteq",
        "nsupseteq",
        "ncong",
        "nsim",
        "nleq",
        "ngeq",
        "nless",
        "ngtr",
        "nrightarrow",
        "nleftarrow",
        "nwarrow",
        "nearrow",
        "nonumber",
        "normalsize",
        "nolimits",
        "natural",
        # \t…
        "times",
        "theta",
        "tan",
        "tanh",
        "text",
        "textbf",
        "textit",
        "textrm",
        "texttt",
        "textsf",
        "tfrac",
        "tilde",
        "to",
        "top",
        "triangle",
        "therefore",
        "tag",
        "tau",
        "tbinom",
        # \b…
        "begin",
        "beta",
        "binom",
        "boxed",
        "bar",
        "big",
        "bigl",
        "bigr",
        "bigm",
        "bigg",
        "biggl",
        "biggr",
        "biggm",
        "bmatrix",
        "bullet",
        "because",
        "boldsymbol",
        "bot",
        "breve",
        "bmod",
        "backslash",
        "bigcap",
        "bigcup",
        "bf",
        # \f…
        "frac",
        "forall",
        "flat",
        "frown",
        # \r…
        "right",
        "rho",
        "rangle",
        "rceil",
        "rfloor",
        "rvert",
        "rVert",
        "rightarrow",
        "Rightarrow",
        "rightharpoonup",
        "rightharpoondown",
        "rm",
        "rule",
    }
)

# JSON decoding consumes the first letter of these commands (`\f`, `\t`, `\b`, `\r`).
_CONTROL_LATEX_REPAIRS = (
    ("\x0c", "rac", "\\frac"),
    ("\x0c", "orall", "\\forall"),
    ("\x0c", "lat", "\\flat"),
    ("\x0c", "rown", "\\frown"),
    ("\x09", "imes", "\\times"),
    ("\x09", "heta", "\\theta"),
    ("\x09", "extbf", "\\textbf"),
    ("\x09", "extit", "\\textit"),
    ("\x09", "extrm", "\\textrm"),
    ("\x09", "exttt", "\\texttt"),
    ("\x09", "extsf", "\\textsf"),
    ("\x09", "ext", "\\text"),
    ("\x09", "frac", "\\tfrac"),
    ("\x09", "anh", "\\tanh"),
    ("\x09", "an", "\\tan"),
    ("\x09", "ilde", "\\tilde"),
    ("\x09", "herefore", "\\therefore"),
    ("\x09", "riangle", "\\triangle"),
    ("\x09", "binom", "\\tbinom"),
    ("\x09", "au", "\\tau"),
    ("\x09", "ag", "\\tag"),
    ("\x09", "op", "\\top"),
    ("\x09", "o", "\\to"),
    ("\x08", "egin", "\\begin"),
    ("\x08", "eta", "\\beta"),
    ("\x08", "inom", "\\binom"),
    ("\x08", "oxed", "\\boxed"),
    ("\x08", "matrix", "\\bmatrix"),
    ("\x08", "iggl", "\\biggl"),
    ("\x08", "iggr", "\\biggr"),
    ("\x08", "igg", "\\bigg"),
    ("\x08", "igl", "\\bigl"),
    ("\x08", "igr", "\\bigr"),
    ("\x08", "igm", "\\bigm"),
    ("\x08", "ig", "\\big"),
    ("\x08", "ullet", "\\bullet"),
    ("\x08", "ecause", "\\because"),
    ("\x08", "oldsymbol", "\\boldsymbol"),
    ("\x08", "ackslash", "\\backslash"),
    ("\x08", "igcap", "\\bigcap"),
    ("\x08", "igcup", "\\bigcup"),
    ("\x08", "reve", "\\breve"),
    ("\x08", "mod", "\\bmod"),
    ("\x08", "ar", "\\bar"),
    ("\x08", "ot", "\\bot"),
    ("\x08", "f", "\\bf"),
    ("\x0d", "ightarrow", "\\rightarrow"),
    ("\x0d", "ightleftharpoons", "\\rightleftharpoons"),
    ("\x0d", "ightharpoonup", "\\rightharpoonup"),
    ("\x0d", "ightharpoondown", "\\rightharpoondown"),
    ("\x0d", "ight", "\\right"),
    ("\x0d", "angle", "\\rangle"),
    ("\x0d", "ceil", "\\rceil"),
    ("\x0d", "floor", "\\rfloor"),
    ("\x0d", "Vert", "\\rVert"),
    ("\x0d", "vert", "\\rvert"),
    ("\x0d", "ho", "\\rho"),
    ("\x0d", "ule", "\\rule"),
    ("\x0d", "m", "\\rm"),
)

_NEWLINE_LATEX_REPAIRS = (
    ("eq", "\\neq"),
    ("abla", "\\nabla"),
    ("otin", "\\notin"),
    ("ewline", "\\newline"),
    ("subseteq", "\\nsubseteq"),
    ("supseteq", "\\nsupseteq"),
    ("parallel", "\\nparallel"),
    ("rightarrow", "\\nrightarrow"),
    ("leftarrow", "\\nleftarrow"),
    ("cong", "\\ncong"),
    ("leq", "\\nleq"),
    ("geq", "\\ngeq"),
    ("less", "\\nless"),
    ("gtr", "\\ngtr"),
    ("mid", "\\nmid"),
    ("sim", "\\nsim"),
    ("eg", "\\neg"),
    ("ot", "\\not"),
    ("u", "\\nu"),
    ("i", "\\ni"),
)

_JSON_SIMPLE_ESCAPES = frozenset({'"', "\\", "/"})
_LATEX_PUNCTUATION_ESCAPES = frozenset({"(", ")", "[", "]", "{", "}", ",", ";", "!", "|", " ", "%", "&", "#", "_"})
_HEX = frozenset("0123456789abcdefABCDEF")


def _replace_command_suffix(text: str, prefix: str, suffix: str, replacement: str) -> str:
    pattern = re.compile(re.escape(prefix + suffix) + r"(?![A-Za-z])")
    return pattern.sub(lambda _match: replacement, text)


def repair_latex_control_chars(text: str) -> str:
    """Restore LaTeX commands that JSON decoding turned into control characters."""
    if not text:
        return text
    repaired = text
    for control, suffix, replacement in _CONTROL_LATEX_REPAIRS:
        repaired = _replace_command_suffix(repaired, control, suffix, replacement)
    for suffix, replacement in _NEWLINE_LATEX_REPAIRS:
        repaired = _replace_command_suffix(repaired, "\n", suffix, replacement)
    return repaired


def _read_latex_identifier(text: str, start: int) -> str:
    index = start
    while index < len(text) and text[index].isalpha():
        index += 1
    return text[start:index]


def _is_unicode_escape(text: str, index: int) -> bool:
    return index + 4 <= len(text) and all(char in _HEX for char in text[index : index + 4])


def protect_latex_in_json(raw: str) -> str:
    """Double LaTeX backslashes inside JSON strings so `json.loads` cannot corrupt them."""
    out: list[str] = []
    index = 0
    in_string = False
    length = len(raw)

    while index < length:
        char = raw[index]
        if not in_string:
            out.append(char)
            if char == '"':
                in_string = True
            index += 1
            continue

        if char == '"':
            out.append(char)
            in_string = False
            index += 1
            continue

        if char in "\n\r":
            # Raw newlines inside a JSON string are illegal; encode them.
            out.append("\\n")
            if char == "\r" and index + 1 < length and raw[index + 1] == "\n":
                index += 2
            else:
                index += 1
            continue

        if char != "\\":
            out.append(char)
            index += 1
            continue

        if index + 1 >= length:
            out.append("\\\\")
            index += 1
            continue

        nxt = raw[index + 1]
        if nxt in _JSON_SIMPLE_ESCAPES:
            out.append(char)
            out.append(nxt)
            index += 2
            continue

        if nxt == "u" and _is_unicode_escape(raw, index + 2):
            out.append(raw[index : index + 6])
            index += 6
            continue

        if nxt in "ntrbf":
            identifier = _read_latex_identifier(raw, index + 1)
            if identifier in _JSON_ESCAPE_LATEX_COMMANDS:
                out.append("\\\\")
                out.append(identifier)
                index += 1 + len(identifier)
                continue
            out.append(char)
            out.append(nxt)
            index += 2
            continue

        if nxt.isalpha() or nxt in _LATEX_PUNCTUATION_ESCAPES or nxt == "u":
            out.append("\\\\")
            out.append(nxt)
            index += 2
            continue

        out.append("\\\\")
        out.append(nxt)
        index += 2

    return "".join(out)


def strip_json_fences(raw: str) -> str:
    candidate = raw.strip()
    if candidate.startswith("```"):
        candidate = candidate.removeprefix("```")
        if candidate.lower().startswith("json"):
            candidate = candidate[4:]
        candidate = candidate.strip()
        if candidate.endswith("```"):
            candidate = candidate[:-3].strip()
    return candidate


def extract_json_candidate(raw: str) -> str:
    candidate = strip_json_fences(raw)
    if candidate.startswith("{") or candidate.startswith("["):
        return candidate
    start_object = candidate.find("{")
    start_array = candidate.find("[")
    starts = [index for index in (start_object, start_array) if index >= 0]
    if not starts:
        return candidate
    start = min(starts)
    end_object = candidate.rfind("}")
    end_array = candidate.rfind("]")
    end = max(end_object, end_array)
    if end > start:
        return candidate[start : end + 1]
    return candidate[start:]


def _repair_json_value(value: Any) -> Any:
    if isinstance(value, str):
        return repair_latex_control_chars(value)
    if isinstance(value, list):
        return [_repair_json_value(item) for item in value]
    if isinstance(value, dict):
        return {key: _repair_json_value(item) for key, item in value.items()}
    return value


def parse_llm_json(raw: str) -> Any:
    """Parse model JSON after protecting LaTeX escapes. Raises JSONDecodeError on failure."""
    repaired = repair_latex_control_chars(raw)
    candidate = extract_json_candidate(repaired)
    protected = protect_latex_in_json(candidate)
    data = json.loads(protected)
    return _repair_json_value(data)


def try_parse_llm_json(raw: str) -> Any | None:
    try:
        return parse_llm_json(raw)
    except (json.JSONDecodeError, TypeError, ValueError):
        return None


def decode_json_string_fragment(fragment: str) -> str:
    """Decode a JSON string body, tolerating LaTeX escapes and truncation."""
    out: list[str] = []
    index = 0
    length = len(fragment)
    while index < length:
        char = fragment[index]
        if char != "\\":
            out.append(char)
            index += 1
            continue
        if index + 1 >= length:
            break
        nxt = fragment[index + 1]
        if nxt == "n":
            identifier = _read_latex_identifier(fragment, index + 1)
            if identifier in _JSON_ESCAPE_LATEX_COMMANDS:
                out.append("\\")
                out.append(identifier)
                index += 1 + len(identifier)
                continue
            out.append("\n")
            index += 2
            continue
        if nxt == "t":
            identifier = _read_latex_identifier(fragment, index + 1)
            if identifier in _JSON_ESCAPE_LATEX_COMMANDS:
                out.append("\\")
                out.append(identifier)
                index += 1 + len(identifier)
                continue
            out.append("\t")
            index += 2
            continue
        if nxt == "r":
            identifier = _read_latex_identifier(fragment, index + 1)
            if identifier in _JSON_ESCAPE_LATEX_COMMANDS:
                out.append("\\")
                out.append(identifier)
                index += 1 + len(identifier)
                continue
            out.append("\r")
            index += 2
            continue
        if nxt == "b":
            identifier = _read_latex_identifier(fragment, index + 1)
            if identifier in _JSON_ESCAPE_LATEX_COMMANDS:
                out.append("\\")
                out.append(identifier)
                index += 1 + len(identifier)
                continue
            out.append("\b")
            index += 2
            continue
        if nxt == "f":
            identifier = _read_latex_identifier(fragment, index + 1)
            if identifier in _JSON_ESCAPE_LATEX_COMMANDS:
                out.append("\\")
                out.append(identifier)
                index += 1 + len(identifier)
                continue
            out.append("\f")
            index += 2
            continue
        if nxt == "u" and _is_unicode_escape(fragment, index + 2):
            out.append(chr(int(fragment[index + 2 : index + 6], 16)))
            index += 6
            continue
        if nxt in {'"', "\\", "/"}:
            out.append(nxt)
            index += 2
            continue
        # Invalid JSON escape: keep the LaTeX command intact.
        out.append("\\")
        out.append(nxt)
        index += 2
    return repair_latex_control_chars("".join(out))


_REPLY_KEY = re.compile(r'"reply"\s*:\s*"', re.IGNORECASE)
_SUGGESTIONS_KEY = re.compile(r'"suggestions"\s*:\s*\[', re.IGNORECASE)


def _scan_json_string(raw: str, open_quote_index: int) -> tuple[str, int]:
    """Return (decoded, index_after_closing_quote_or_end)."""
    index = open_quote_index + 1
    body_start = index
    length = len(raw)
    while index < length:
        char = raw[index]
        if char == "\\":
            index += 2
            continue
        if char == '"':
            return decode_json_string_fragment(raw[body_start:index]), index + 1
        index += 1
    return decode_json_string_fragment(raw[body_start:]), length


def salvage_json_string_field(raw: str, field: str = "reply") -> str | None:
    pattern = _REPLY_KEY if field == "reply" else re.compile(rf'"{re.escape(field)}"\s*:\s*"', re.IGNORECASE)
    match = pattern.search(raw)
    if match is None:
        return None
    decoded, _ = _scan_json_string(raw, match.end() - 1)
    text = decoded.strip()
    return text or None


def salvage_json_string_array(raw: str, field: str = "suggestions") -> list[str]:
    pattern = _SUGGESTIONS_KEY if field == "suggestions" else re.compile(rf'"{re.escape(field)}"\s*:\s*\[', re.IGNORECASE)
    match = pattern.search(raw)
    if match is None:
        return []
    index = match.end()
    items: list[str] = []
    length = len(raw)
    while index < length:
        while index < length and raw[index] in " \t\r\n,":
            index += 1
        if index >= length or raw[index] == "]":
            break
        if raw[index] != '"':
            break
        decoded, index = _scan_json_string(raw, index)
        if decoded.strip():
            items.append(decoded.strip())
    return items


def looks_like_json_envelope(raw: str) -> bool:
    text = raw.strip()
    if not text:
        return False
    if text.startswith("{") and ('"reply"' in text or '"suggestions"' in text or '"prompt"' in text):
        return True
    return bool(re.search(r'\{\s*"reply"\s*:', text))


def normalize_ai_text(text: str) -> str:
    return repair_latex_control_chars(text).strip()

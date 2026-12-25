"""Course-aware placement catalogs. Canonical answers stay server-side."""

from __future__ import annotations

from typing import Any

CHAIN_RULE_ITEMS: list[dict[str, Any]] = [
    {
        "question_id": "chain_partial_x",
        "concept": "Partial derivatives",
        "prompt": "For z = x^2 + y^2, find ∂z/∂x.",
        "accepted_answers": {"2*x", "2x"},
    },
    {
        "question_id": "chain_partial_y",
        "concept": "Partial derivatives",
        "prompt": "For z = x^2 + y^2, find ∂z/∂y.",
        "accepted_answers": {"2*y", "2y"},
    },
    {
        "question_id": "chain_chain_rule",
        "concept": "Multivariable chain rule",
        "prompt": "If z = x^2 + y^2, x = s cos(t), y = s sin(t), find ∂z/∂s at s=1 and t=0.",
        "accepted_answers": {"2", "2.0", "2.00"},
    },
]

MATH_ITEMS: list[dict[str, Any]] = [
    *CHAIN_RULE_ITEMS,
    {
        "question_id": "limits_basic",
        "concept": "Limits",
        "prompt": "Find the limit of (x^2 - 1)/(x - 1) as x approaches 1.",
        "accepted_answers": {"2", "2.0"},
    },
    {
        "question_id": "derivative_power",
        "concept": "Differentiation",
        "prompt": "Differentiate x^3 with respect to x.",
        "accepted_answers": {"3x^2", "3*x^2", "3x**2"},
    },
]

CS_ITEMS: list[dict[str, Any]] = [
    {
        "question_id": "cs_binary_search",
        "concept": "Algorithmic complexity",
        "prompt": "What is the worst-case time complexity of binary search on a sorted array of n items? Use big-O notation.",
        "accepted_answers": {"o(logn)", "o(log n)", "logn", "log n"},
    },
    {
        "question_id": "cs_stack",
        "concept": "Data structures",
        "prompt": "Which data structure removes the most recently added item first? Answer stack or queue.",
        "accepted_answers": {"stack"},
    },
    {
        "question_id": "cs_hash",
        "concept": "Hash tables",
        "prompt": "What is the average-case lookup time of a well-sized hash table? Use big-O notation.",
        "accepted_answers": {"o(1)", "1", "constant"},
    },
]

PHYSICS_ITEMS: list[dict[str, Any]] = [
    {
        "question_id": "phys_newton2",
        "concept": "Newton's laws",
        "prompt": "If net force is 10 N and mass is 2 kg, what is the acceleration in m/s^2?",
        "accepted_answers": {"5", "5.0"},
    },
    {
        "question_id": "phys_velocity",
        "concept": "Kinematics",
        "prompt": "A car travels 100 m in 5 s at constant speed. What is its speed in m/s?",
        "accepted_answers": {"20", "20.0"},
    },
    {
        "question_id": "phys_energy",
        "concept": "Energy",
        "prompt": "Kinetic energy equals one-half times mass times which quantity squared?",
        "accepted_answers": {"velocity", "speed", "v"},
    },
]

GENERAL_ITEMS: list[dict[str, Any]] = [
    {
        "question_id": "general_retrieval",
        "concept": "Retrieval practice",
        "prompt": "Name the study technique of recalling information from memory without looking at notes.",
        "accepted_answers": {"retrieval", "retrieval practice", "active recall", "recall"},
    },
    {
        "question_id": "general_spacing",
        "concept": "Spaced repetition",
        "prompt": "Should review sessions be massed in one sitting or spaced over time? Answer spaced or massed.",
        "accepted_answers": {"spaced", "spacing", "spaced over time"},
    },
    {
        "question_id": "general_feedback",
        "concept": "Feedback",
        "prompt": "After an unaided attempt, what should you compare your answer against? Answer feedback or solution.",
        "accepted_answers": {"feedback", "solution", "worked solution"},
    },
]


def _normalize_subject(subject: str, name: str, code: str) -> str:
    blob = f"{subject} {name} {code}".lower()
    if any(token in blob for token in ("math", "calc", "algebra", "statistic")):
        return "math"
    if any(token in blob for token in ("computer", "cs", "program", "software")):
        return "cs"
    if "phys" in blob:
        return "physics"
    return "general"


def placement_items_for_course(course: Any | None) -> list[dict[str, Any]]:
    if course is None:
        return list(MATH_ITEMS)
    family = _normalize_subject(course.subject or "", course.name or "", course.code or "")
    if family == "math":
        return list(MATH_ITEMS)
    if family == "cs":
        return list(CS_ITEMS)
    if family == "physics":
        return list(PHYSICS_ITEMS)
    return list(GENERAL_ITEMS)


def public_questions(items: list[dict[str, Any]]) -> list[dict[str, str]]:
    return [
        {"question_id": item["question_id"], "concept": item["concept"], "prompt": item["prompt"]}
        for item in items
    ]

"""Curated resources, interactive explainers, material search, and planner recommendations."""

from __future__ import annotations

import math
import re
from collections import Counter
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.learner_context import load_learner_ai_context, planner_pacing
from app.models import Course, LearningEvent, Material, PlannerTask, ReviewItem, utc_now
from app.modules_dev1.learner_model.service import LearnerModelService

RESOURCE_CATALOG: list[dict[str, str]] = [
    {
        "id": "res-chain-video",
        "concept": "Multivariable chain rule",
        "kind": "video",
        "title": "Visual chain-rule dependency graph",
        "reason": "See how each branch contributes to ∂z/∂s.",
        "href": "/diagnosis?explainer=multivariable-chain-rule",
    },
    {
        "id": "res-partial-reading",
        "concept": "Partial derivatives",
        "kind": "reading",
        "title": "Partial derivatives as slopes in one variable",
        "reason": "Rebuild the one-variable view before combining branches.",
        "href": "/diagnosis?explainer=partial-derivatives",
    },
    {
        "id": "res-limits-exercise",
        "concept": "Limits",
        "kind": "exercise",
        "title": "Limit simplification drill",
        "reason": "Practice algebraic rewriting before substituting.",
        "href": "/quiz",
    },
    {
        "id": "res-diff-exercise",
        "concept": "Differentiation",
        "kind": "exercise",
        "title": "Power-rule retrieval set",
        "reason": "Short unaided derivatives rebuild fluency.",
        "href": "/quiz",
    },
    {
        "id": "res-complexity-reading",
        "concept": "Algorithmic complexity",
        "kind": "reading",
        "title": "Big-O comparison notes",
        "reason": "Contrast linear, logarithmic, and constant lookup costs.",
        "href": "/resources",
    },
    {
        "id": "res-retrieval",
        "concept": "Retrieval practice",
        "kind": "exercise",
        "title": "Closed-book recall sprint",
        "reason": "Unaided recall is the strongest mastery signal.",
        "href": "/quiz",
    },
    {
        "id": "res-spacing",
        "concept": "Spaced repetition",
        "kind": "reading",
        "title": "Why spacing beats cramming",
        "reason": "Schedule the next review before the memory trace fades.",
        "href": "/progress",
    },
    {
        "id": "res-newton",
        "concept": "Newton's laws",
        "kind": "video",
        "title": "Force, mass, and acceleration walkthrough",
        "reason": "Connect F = ma to a numeric check.",
        "href": "/diagnosis?explainer=newtons-laws",
    },
]

EXPLAINERS: dict[str, dict[str, Any]] = {
    "multivariable-chain-rule": {
        "id": "multivariable-chain-rule",
        "concept": "Multivariable chain rule",
        "title": "Follow both dependency branches",
        "widget": "graph",
        "summary": "z depends on x and y, and both depend on s. Move s and watch each branch contribute.",
        "steps": [
            {"id": "x-branch", "title": "x branch", "detail": "Compute (∂z/∂x)·(∂x/∂s)."},
            {"id": "y-branch", "title": "y branch", "detail": "Compute (∂z/∂y)·(∂y/∂s)."},
            {"id": "sum", "title": "Add the branches", "detail": "∂z/∂s is the sum of both contributions."},
        ],
        "graph": {
            "nodes": [
                {"id": "s", "label": "s"},
                {"id": "x", "label": "x(s,t)"},
                {"id": "y", "label": "y(s,t)"},
                {"id": "z", "label": "z(x,y)"},
            ],
            "edges": [
                {"from": "s", "to": "x"},
                {"from": "s", "to": "y"},
                {"from": "x", "to": "z"},
                {"from": "y", "to": "z"},
            ],
        },
    },
    "partial-derivatives": {
        "id": "partial-derivatives",
        "concept": "Partial derivatives",
        "title": "Hold one variable still",
        "widget": "slider",
        "summary": "Slide x while y stays fixed to see ∂z/∂x for z = x² + y².",
        "steps": [
            {"id": "freeze-y", "title": "Freeze y", "detail": "Treat y as a constant."},
            {"id": "diff-x", "title": "Differentiate in x", "detail": "The derivative of x² is 2x."},
        ],
    },
    "limits": {
        "id": "limits",
        "concept": "Limits",
        "title": "Rewrite before substituting",
        "widget": "steps",
        "summary": "A hole at x = 1 can still have a limit after factoring.",
        "steps": [
            {"id": "factor", "title": "Factor", "detail": "x² − 1 = (x − 1)(x + 1)."},
            {"id": "cancel", "title": "Cancel", "detail": "For x ≠ 1 the expression equals x + 1."},
            {"id": "limit", "title": "Take the limit", "detail": "As x approaches 1, the value approaches 2."},
        ],
    },
    "newtons-laws": {
        "id": "newtons-laws",
        "concept": "Newton's laws",
        "title": "See F = ma",
        "widget": "slider",
        "summary": "Change force or mass and watch acceleration update.",
        "steps": [
            {"id": "force", "title": "Net force", "detail": "Add forces as vectors first."},
            {"id": "accel", "title": "Acceleration", "detail": "a = F / m."},
        ],
    },
}


def _tokens(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", text.lower())


def search_materials(db: Session, owner_id: str, query: str, course_id: int | None) -> list[dict[str, Any]]:
    statement = select(Material).where(Material.owner_id == owner_id)
    if course_id is not None:
        statement = statement.where(Material.course_id == course_id)
    materials = db.scalars(statement).all()
    query_tokens = _tokens(query)
    if not query_tokens:
        return []
    documents = [_tokens(material.extracted_text or "") for material in materials]
    doc_count = max(len(documents), 1)
    df = Counter(token for document in documents for token in set(document))
    scored: list[tuple[float, Material, str]] = []
    for material, tokens in zip(materials, documents, strict=True):
        if not tokens:
            continue
        tf = Counter(tokens)
        score = 0.0
        for token in query_tokens:
            if tf[token] == 0:
                continue
            idf = math.log((1 + doc_count) / (1 + df[token])) + 1
            score += (tf[token] / len(tokens)) * idf
        haystack = (material.extracted_text or "").lower()
        if score <= 0 and query.lower() not in haystack and query.lower() not in material.filename.lower():
            continue
        snippet = _snippet(material.extracted_text or "", query)
        scored.append((score if score > 0 else 0.01, material, snippet))
    scored.sort(key=lambda item: item[0], reverse=True)
    return [
        {
            "id": material.id,
            "filename": material.filename,
            "course_id": material.course_id,
            "score": round(score, 4),
            "snippet": snippet,
        }
        for score, material, snippet in scored[:20]
    ]


def _snippet(text: str, query: str, radius: int = 80) -> str:
    lowered = text.lower()
    index = lowered.find(query.lower())
    if index < 0:
        for token in _tokens(query):
            index = lowered.find(token)
            if index >= 0:
                break
    if index < 0:
        return text[: radius * 2].strip()
    start = max(0, index - radius)
    end = min(len(text), index + len(query) + radius)
    snippet = text[start:end].strip()
    if start > 0:
        snippet = "…" + snippet
    if end < len(text):
        snippet = snippet + "…"
    return snippet


def recommend_resources(db: Session, user_id: str, course_id: int | None) -> list[dict[str, str]]:
    weak = LearnerModelService.get_weak_concepts(db, user_id, limit=8)
    if course_id is not None:
        weak = [item for item in weak if item.course_id == course_id]
    concepts = [item.concept_name for item in weak] or [item.concept_id for item in weak]
    event_query = select(LearningEvent).where(LearningEvent.owner_id == user_id, LearningEvent.score.is_not(None))
    if course_id is not None:
        event_query = event_query.where(LearningEvent.course_id == course_id)
    events = db.scalars(event_query).all()
    low_concepts = {
        event.concept
        for event in events
        if event.score is not None and event.score < 70
    }
    targets = list(dict.fromkeys([*concepts, *sorted(low_concepts)]))
    recommendations: list[dict[str, str]] = []
    for resource in RESOURCE_CATALOG:
        if not targets or any(resource["concept"].lower() in target.lower() or target.lower() in resource["concept"].lower() for target in targets):
            recommendations.append(resource)
    if not recommendations:
        recommendations = RESOURCE_CATALOG[:3]
    return recommendations[:8]


def planner_recommendations(db: Session, user_id: str, course_id: int | None) -> dict[str, Any]:
    now = utc_now()
    recommendations: list[dict[str, Any]] = []
    learner_context = load_learner_ai_context(db, user_id, course_id)
    pacing = planner_pacing(learner_context.weekly_study_goal_hours)
    weak = LearnerModelService.get_weak_concepts(db, user_id, limit=5)
    if course_id is not None:
        weak = [item for item in weak if item.course_id in {course_id, None}]
    for item in weak:
        recommendations.append({
            "source": "gap",
            "title": f"Repair {item.concept_name}",
            "reason": (
                f"Learner-model mastery is {round(item.mastery_score * 100)}% after unaided evidence. "
                f"Fit this into a {pacing['weekly_goal_hours']}h weekly study goal "
                f"(~{pacing['suggested_daily_minutes']} min/day)."
            ),
            "concept": item.concept_name,
            "priority": 1,
            "duration_minutes": pacing["gap_duration_minutes"],
            "href": "/diagnosis",
        })
    review_query = select(ReviewItem).where(ReviewItem.owner_id == user_id)
    if course_id is not None:
        review_query = review_query.where(ReviewItem.course_id == course_id)
    for review in db.scalars(review_query.order_by(ReviewItem.due_at)).all():
        due = review.due_at if review.due_at.tzinfo else review.due_at.replace(tzinfo=timezone.utc)
        if due <= now:
            recommendations.append({
                "source": "review",
                "title": f"Review {review.concept}",
                "reason": (
                    f"This FSRS card is due. Keep the session near "
                    f"{pacing['review_duration_minutes']} minutes to stay inside the "
                    f"{pacing['weekly_goal_hours']}h weekly study goal."
                ),
                "concept": review.concept,
                "priority": 2,
                "duration_minutes": pacing["review_duration_minutes"],
                "href": "/progress",
            })
    task_query = select(PlannerTask).where(PlannerTask.owner_id == user_id, PlannerTask.completed.is_(False))
    if course_id is not None:
        task_query = task_query.where(PlannerTask.course_id == course_id)
    for task in db.scalars(task_query.order_by(PlannerTask.due_at)).all():
        due = task.due_at if task.due_at.tzinfo else task.due_at.replace(tzinfo=timezone.utc)
        kind = getattr(task, "kind", "study") or "study"
        title_blob = f"{task.title} {task.description}".lower()
        if kind == "exam" or "exam" in title_blob or "midterm" in title_blob:
            source = "exam"
        elif kind == "deadline" or due <= now:
            source = "deadline"
        else:
            continue
        if due <= now or (due - now).days <= 7 or source == "exam":
            label = "Exam" if source == "exam" else "Deadline"
            recommendations.append({
                "source": source,
                "title": task.title,
                "reason": f"{label} due {due.date().isoformat()}.",
                "concept": None,
                "priority": 0 if source == "exam" else 3,
                "duration_minutes": task.duration_minutes,
                "href": "/study-planner",
                "task_id": task.id,
            })
    recommendations.sort(key=lambda item: (item["priority"], item["title"]))
    return {
        "generated_at": now.isoformat(),
        "weekly_goal_hours": pacing["weekly_goal_hours"],
        "suggested_daily_minutes": pacing["suggested_daily_minutes"],
        "suggested_weekly_minutes": pacing["suggested_weekly_minutes"],
        "preferred_learning_method": learner_context.preferred_learning_method_label,
        "recommendations": recommendations[:12],
    }

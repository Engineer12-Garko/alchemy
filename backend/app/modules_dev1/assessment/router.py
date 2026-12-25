from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models import AssessmentAttempt, Course, LearningEvent, QuizQuestion, ReviewItem, utc_now
from app.modules_dev1.assessment.service import AssessmentEngine, AssessmentSubmission, StepEvaluation
from app.modules_dev1.auth.models import User
from app.modules_dev1.auth.router import get_current_user
from app.modules_dev1.learner_model.service import LearnerModelService
from app.shared.review_event import ReviewEvent

router = APIRouter(prefix="/api/v1/assessment", tags=["Assessment & Grading"])


class StepWork(BaseModel):
    step_id: str = Field(min_length=1, max_length=80)
    step_name: str = Field(min_length=1, max_length=200)
    response: str = Field(default="", max_length=4000)
    diagnostic_message: str = ""
    is_correct: bool | None = None


class StepAssessmentRequest(BaseModel):
    attempt_id: str = Field(min_length=1, max_length=64)
    course_id: int | None = Field(default=None, gt=0)
    concept_id: str = Field(min_length=1, max_length=200)
    question_id: str = Field(min_length=1, max_length=64)
    raw_final_answer: str = Field(min_length=1, max_length=2000)
    canonical_answer: str | None = None
    step_evaluations: list[StepWork] = Field(min_length=1, max_length=20)
    turnaround_seconds: int = Field(default=0, ge=0, le=86400)
    assistance_condition: Literal["unaided", "hint-assisted", "ai-assisted"] = "unaided"


def _normalize(value: str) -> str:
    return value.strip().lower().replace(" ", "")


@router.post("/submit")
def submit_assessment(
    payload: StepAssessmentRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    question = db.scalar(
        select(QuizQuestion).where(
            QuizQuestion.id == payload.question_id,
            QuizQuestion.owner_id == current_user.id,
        )
    )
    if question is None:
        raise HTTPException(status_code=404, detail="Practice question not found")
    course_id = payload.course_id or question.course_id
    if course_id is None:
        raise HTTPException(status_code=400, detail="Select a course before submitting step grading.")
    if db.scalar(select(Course.id).where(Course.id == course_id, Course.owner_id == current_user.id)) is None:
        raise HTTPException(status_code=404, detail="Course not found")
    if question.course_id is not None and question.course_id != course_id:
        raise HTTPException(status_code=409, detail="Question is not available in the selected course")

    existing = db.get(AssessmentAttempt, payload.attempt_id)
    if existing is not None:
        if existing.owner_id != current_user.id or existing.question_id != payload.question_id:
            raise HTTPException(status_code=409, detail="Attempt ID has already been used for a different submission")
        return existing.result

    submission = AssessmentSubmission(
        user_id=current_user.id,
        course_id=str(course_id),
        concept_id=question.concept,
        question_id=question.id,
        raw_final_answer=payload.raw_final_answer,
        step_evaluations=[
            StepEvaluation(step_id=step.step_id, step_name=step.step_name, diagnostic_message=step.response or step.diagnostic_message)
            for step in payload.step_evaluations
        ],
        turnaround_seconds=payload.turnaround_seconds,
    )
    mastery = 0.2
    result = AssessmentEngine.evaluate_submission(submission, question.expected_answer, mastery)
    # Re-grade intermediate steps from the learner's written work rather than client flags.
    graded_steps = []
    expected = _normalize(question.expected_answer)
    for index, step in enumerate(payload.step_evaluations):
        response = _normalize(step.response)
        is_last = index == len(payload.step_evaluations) - 1
        if is_last:
            is_correct = _normalize(payload.raw_final_answer) == expected or response == expected
        elif question.grading_mode == "built_in_chain_rule":
            is_correct = any(token in response for token in ("dz/dx", "∂z/∂x", "branch", "partial"))
        else:
            is_correct = bool(response)
        graded_steps.append({
            "step_id": step.step_id,
            "step_name": step.step_name,
            "is_correct": is_correct,
            "diagnostic_message": "Matches the server rubric." if is_correct else "This step does not yet match the expected reasoning.",
        })
    correct_steps = sum(1 for step in graded_steps if step["is_correct"])
    final_correct = _normalize(payload.raw_final_answer) == expected
    score_ratio = round((0.60 * (correct_steps / len(graded_steps))) + (0.40 * (1.0 if final_correct else 0.0)), 2)
    if score_ratio >= 0.90:
        verdict = "Mastered"
    elif score_ratio >= 0.60:
        verdict = "Partially Correct"
    elif score_ratio >= 0.35:
        verdict = "Needs Review"
    else:
        verdict = "Unsuccessful Derivation"

    body = {
        "question_id": question.id,
        "score_ratio": score_ratio,
        "verdict": verdict,
        "mastery_posterior": result.mastery_posterior,
        "mastery_surge_label": result.mastery_surge_label,
        "next_review_interval_days": result.next_review_interval_days,
        "step_evaluations": graded_steps,
        "grading_method": "deterministic",
        "assistance_condition": payload.assistance_condition,
    }
    db.add(LearningEvent(
        owner_id=current_user.id,
        course_id=course_id,
        attempt_id=payload.attempt_id,
        assistance_condition=payload.assistance_condition,
        concept=question.concept,
        event_type="quiz_attempt",
        correct=final_correct,
        score=round(score_ratio * 100, 1),
        details={"grading_method": "deterministic", "step_grading": True, "assistance_condition": payload.assistance_condition},
    ))
    if payload.assistance_condition == "unaided":
        rating = 4 if score_ratio >= 0.9 else 3 if score_ratio >= 0.7 else 2 if score_ratio >= 0.35 else 1
        LearnerModelService.sync_review_event(db, ReviewEvent(
            user_id=current_user.id,
            course_id=course_id,
            concept_id=question.concept,
            question_id=question.id,
            is_correct=final_correct,
            rating=rating,
            score_ratio=score_ratio,
            turnaround_seconds=payload.turnaround_seconds,
            assistance_condition="unaided",
        ))
        review = db.scalar(select(ReviewItem).where(
            ReviewItem.owner_id == current_user.id,
            ReviewItem.course_id == course_id,
            ReviewItem.concept == question.concept,
        ))
        if review is None:
            db.add(ReviewItem(owner_id=current_user.id, course_id=course_id, concept=question.concept))
    db.add(AssessmentAttempt(
        id=payload.attempt_id,
        owner_id=current_user.id,
        course_id=course_id,
        attempt_type="derivation",
        question_id=question.id,
        assistance_condition=payload.assistance_condition,
        fingerprint=payload.attempt_id,
        result=body,
        completed_at=utc_now(),
    ))
    db.commit()
    return body

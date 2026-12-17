from datetime import datetime
from typing import List, Dict, Any
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.modules_dev1.auth.router import get_current_user
from app.modules_dev1.auth.models import User
from app.modules_dev1.learner_model.models import UserMastery, MisconceptionLog
from app.modules_dev1.scheduler.fsrs import calculate_retention

router = APIRouter(prefix="/api/v1/progress", tags=["Progress Analytics"])


class ProgressOverview(BaseModel):
    cognitive_mastery: float
    retention_index: float
    resolved_misconceptions: int
    weekly_focus_hours: float
    memory_decay_curve: List[Dict[str, Any]]
    mastery_distribution: Dict[str, int]


@router.get("/overview", response_model=ProgressOverview)
def get_progress_overview(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    masteries = db.query(UserMastery).filter(UserMastery.user_id == current_user.id).all()
    resolved_count = db.query(MisconceptionLog).filter(
        MisconceptionLog.user_id == current_user.id,
        MisconceptionLog.status == "resolved"
    ).count()

    if masteries:
        avg_mastery = round(sum(m.mastery_score for m in masteries) / len(masteries) * 100, 1)
        mastered_count = sum(1 for m in masteries if m.status == "mastered")
        bottleneck_count = sum(1 for m in masteries if m.status == "bottleneck")
        learning_count = len(masteries) - (mastered_count + bottleneck_count)
    else:
        avg_mastery = 0.0
        mastered_count = 0
        learning_count = 0
        bottleneck_count = 0

    retention_values = [
        calculate_retention(
            mastery.stability,
            max(0.1, (datetime.utcnow() - (mastery.last_reviewed_at or datetime.utcnow())).total_seconds() / 86400.0),
        )
        for mastery in masteries
    ]
    retention_index = round(sum(retention_values) / len(retention_values) * 100, 1) if retention_values else 0.0
    avg_stability = round(sum(mastery.stability for mastery in masteries) / len(masteries), 2) if masteries else 0.0
    memory_decay_curve = [
        {
            "day": day,
            "predicted_retention": round(calculate_retention(avg_stability, day) * 100, 1) if avg_stability > 0 else 0.0,
        }
        for day in (1, 3, 7, 14, 30)
    ] if avg_stability > 0 else []

    return ProgressOverview(
        cognitive_mastery=avg_mastery,
        retention_index=retention_index,
        resolved_misconceptions=resolved_count,
        weekly_focus_hours=0.0,
        memory_decay_curve=memory_decay_curve,
        mastery_distribution={
            "mastered": mastered_count,
            "learning": learning_count,
            "bottleneck": bottleneck_count
        }
    )
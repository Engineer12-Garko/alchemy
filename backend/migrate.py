"""Apply Alembic migrations for Vercel deployments.

Older deployments may already have a complete schema created by SQLAlchemy's
create_all but lack Alembic's version table. Baseline those databases at the
initial schema revision, then run pending migrations normally.
"""

import sys
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import inspect

BACKEND_ROOT = Path(__file__).resolve().parent
REPO_ROOT = BACKEND_ROOT.parent
sys.path.insert(0, str(BACKEND_ROOT))

from app.core.database import Base, engine  # noqa: E402
import app.models  # noqa: E402,F401
import app.modules_dev1.auth.models  # noqa: E402,F401
import app.modules_dev1.learner_model.models  # noqa: E402,F401


def main() -> None:
    # The root-level alembic.ini is intentionally excluded from Git, so it is
    # absent in clean deployment checkouts. Configure the migration script
    # location directly instead of relying on that local-only file.
    config = Config()
    config.set_main_option("script_location", str(BACKEND_ROOT / "alembic"))
    with engine.connect() as connection:
        tables = set(inspect(connection).get_table_names())

    expected_tables = set(Base.metadata.tables)
    if "alembic_version" not in tables:
        if not tables:
            command.upgrade(config, "head")
            return
        # Some legacy deployments contain SQLAlchemy-created tables but no
        # Alembic version table and may be missing later tables such as quiz_questions.
        if "quiz_questions" not in tables:
            from app.models import QuizQuestion
            QuizQuestion.__table__.create(bind=engine, checkfirst=True)
            tables.add("quiz_questions")

        with engine.connect() as connection:
            inspector = inspect(connection)
            review_constraints = {
                item.get("name") for item in inspector.get_unique_constraints("review_items")
            }
            review_indexes = {
                item.get("name") for item in inspector.get_indexes("review_items")
            }
            mastery_constraints = {
                item.get("name") for item in inspector.get_unique_constraints("user_mastery")
            }
            misconception_constraints = {
                item.get("name") for item in inspector.get_unique_constraints("misconception_logs")
            }
            has_new_integrity_tables = {"assessment_attempts", "placement_sessions"}.issubset(tables)
            learning_columns = {item["name"] for item in inspector.get_columns("learning_events")}
            quiz_columns = {item["name"] for item in inspector.get_columns("quiz_questions")}
            mastery_columns = {item["name"]: item["type"] for item in inspector.get_columns("user_mastery")}
            misconception_columns = {item["name"]: item["type"] for item in inspector.get_columns("misconception_logs")}
            mastery_course_integer = "course_id" in mastery_columns and "INT" in str(mastery_columns["course_id"]).upper()
            misconception_course_integer = "course_id" in misconception_columns and "INT" in str(misconception_columns["course_id"]).upper()
            planner_columns = {item["name"] for item in inspector.get_columns("planner_tasks")} if "planner_tasks" in tables else set()

        scoped_indexes = {
            "uq_review_owner_course_concept", "uq_review_owner_unscoped_concept"
        }
        if (
            scoped_indexes.issubset(review_indexes)
            and "uq_mastery_user_course_concept" in mastery_constraints
            and "uq_misconception_user_course_concept_tag" in misconception_constraints
            and has_new_integrity_tables
            and {"attempt_id", "assistance_condition"}.issubset(learning_columns)
            and "course_id" in quiz_columns
            and mastery_course_integer
            and misconception_course_integer
            and "kind" in planner_columns
        ):
            command.stamp(config, "head")
            return

        if "uq_review_owner_concept" in review_constraints:
            command.stamp(config, "dffe37253d0d")
        else:
            command.stamp(config, "8c2d1f4e7a10")

    command.upgrade(config, "head")


if __name__ == "__main__":
    main()

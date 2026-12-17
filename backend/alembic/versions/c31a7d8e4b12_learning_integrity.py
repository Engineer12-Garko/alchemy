"""Add placement sessions and attempt idempotency.

Revision ID: c31a7d8e4b12
Revises: 8c2d1f4e7a10
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c31a7d8e4b12"
down_revision: Union[str, Sequence[str], None] = "8c2d1f4e7a10"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "assessment_attempts",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("owner_id", sa.String(), nullable=True),
        sa.Column("course_id", sa.Integer(), nullable=True),
        sa.Column("attempt_type", sa.String(length=30), nullable=False),
        sa.Column("question_id", sa.String(length=64), nullable=True),
        sa.Column("assistance_condition", sa.String(length=20), nullable=False),
        sa.Column("fingerprint", sa.String(length=64), nullable=False),
        sa.Column("result", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["course_id"], ["courses.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_assessment_attempts_owner_id", "assessment_attempts", ["owner_id"], unique=False)
    op.create_index("ix_assessment_attempts_attempt_type", "assessment_attempts", ["attempt_type"], unique=False)

    op.create_table(
        "placement_sessions",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("owner_id", sa.String(), nullable=True),
        sa.Column("course_id", sa.Integer(), nullable=True),
        sa.Column("state", sa.String(length=20), nullable=False),
        sa.Column("fingerprint", sa.String(length=64), nullable=True),
        sa.Column("result", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["course_id"], ["courses.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.CheckConstraint("state IN ('in_progress', 'completed', 'expired')", name="ck_placement_sessions_state"),
    )
    op.create_index("ix_placement_sessions_owner_id", "placement_sessions", ["owner_id"], unique=False)

    op.add_column("learning_events", sa.Column("attempt_id", sa.String(length=64), nullable=True))
    op.add_column(
        "learning_events",
        sa.Column("assistance_condition", sa.String(length=20), nullable=False, server_default="unknown"),
    )
    op.create_index("ix_learning_events_attempt_id", "learning_events", ["attempt_id"], unique=False)

    with op.batch_alter_table("quiz_questions") as batch_op:
        batch_op.add_column(sa.Column("course_id", sa.Integer(), nullable=True))
        batch_op.create_foreign_key(
            "fk_quiz_questions_course_id_courses",
            "courses",
            ["course_id"],
            ["id"],
            ondelete="SET NULL",
        )

    # Preserve historical learning evidence if an account is later removed.
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        inspector = sa.inspect(bind)
        for foreign_key in inspector.get_foreign_keys("learning_events"):
            if foreign_key["constrained_columns"] == ["owner_id"]:
                name = foreign_key.get("name")
                if name:
                    op.drop_constraint(name, "learning_events", type_="foreignkey")
        op.alter_column("learning_events", "owner_id", nullable=True)
        op.create_foreign_key(
            "fk_learning_events_owner_id_users",
            "learning_events",
            "users",
            ["owner_id"],
            ["id"],
            ondelete="SET NULL",
        )
    else:
        with op.batch_alter_table("learning_events") as batch_op:
            batch_op.alter_column("owner_id", nullable=True)


def downgrade() -> None:
    op.drop_index("ix_learning_events_attempt_id", table_name="learning_events")
    op.drop_column("learning_events", "assistance_condition")
    op.drop_column("learning_events", "attempt_id")
    op.drop_constraint("fk_quiz_questions_course_id_courses", "quiz_questions", type_="foreignkey")
    op.drop_column("quiz_questions", "course_id")
    op.drop_index("ix_placement_sessions_owner_id", table_name="placement_sessions")
    op.drop_table("placement_sessions")
    op.drop_index("ix_assessment_attempts_attempt_type", table_name="assessment_attempts")
    op.drop_index("ix_assessment_attempts_owner_id", table_name="assessment_attempts")
    op.drop_table("assessment_attempts")

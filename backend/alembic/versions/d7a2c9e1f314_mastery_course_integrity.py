"""Normalize learner mastery course keys while preserving unscoped records.

Revision ID: d7a2c9e1f314
Revises: c31a7d8e4b12
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d7a2c9e1f314"
down_revision: Union[str, Sequence[str], None] = "c31a7d8e4b12"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _normalize_unscoped_values(table_name: str) -> None:
    bind = op.get_bind()
    rows = bind.execute(sa.text(f"SELECT id, course_id FROM {table_name}")).fetchall()
    for row in rows:
        value = row.course_id
        if isinstance(value, int):
            continue
        text = str(value).strip() if value is not None else ""
        if text.isdigit():
            bind.execute(
                sa.text(f"UPDATE {table_name} SET course_id = :course_id WHERE id = :id"),
                {"course_id": int(text), "id": row.id},
            )
        else:
            bind.execute(
                sa.text(f"UPDATE {table_name} SET course_id = NULL WHERE id = :id"),
                {"id": row.id},
            )


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "sqlite":
        op.execute("PRAGMA foreign_keys=OFF")
        op.execute("ALTER TABLE learning_events RENAME TO learning_events_batch_old")
        op.create_table(
            "learning_events",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("owner_id", sa.String(), nullable=True),
            sa.Column("course_id", sa.Integer(), nullable=True),
            sa.Column("attempt_id", sa.String(length=64), nullable=True),
            sa.Column("assistance_condition", sa.String(length=20), nullable=False, server_default="unknown"),
            sa.Column("concept", sa.String(length=200), nullable=False),
            sa.Column("event_type", sa.String(length=60), nullable=False),
            sa.Column("correct", sa.Boolean(), nullable=True),
            sa.Column("score", sa.Float(), nullable=True),
            sa.Column("details", sa.JSON(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["course_id"], ["courses.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.execute(
            "INSERT INTO learning_events "
            "(id, owner_id, course_id, attempt_id, assistance_condition, concept, event_type, correct, score, details, created_at) "
            "SELECT id, owner_id, course_id, attempt_id, assistance_condition, concept, event_type, correct, score, details, created_at "
            "FROM learning_events_batch_old"
        )
        op.execute("DROP TABLE learning_events_batch_old")
        op.create_index("ix_learning_events_attempt_id", "learning_events", ["attempt_id"], unique=False)
        op.create_index("ix_learning_events_owner_id", "learning_events", ["owner_id"], unique=False)
        op.create_index("ix_learning_events_concept", "learning_events", ["concept"], unique=False)
        op.create_index("ix_learning_events_created_at", "learning_events", ["created_at"], unique=False)
        op.execute("PRAGMA foreign_keys=ON")
    else:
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

    _normalize_unscoped_values("user_mastery")
    _normalize_unscoped_values("misconception_logs")

    with op.batch_alter_table("user_mastery") as batch_op:
        batch_op.alter_column(
            "course_id",
            existing_type=sa.String(),
            type_=sa.Integer(),
            existing_nullable=False,
            nullable=True,
        )
        batch_op.create_foreign_key(
            "fk_user_mastery_course_id_courses",
            "courses",
            ["course_id"],
            ["id"],
            ondelete="SET NULL",
        )

    with op.batch_alter_table("misconception_logs") as batch_op:
        batch_op.alter_column(
            "course_id",
            existing_type=sa.String(),
            type_=sa.Integer(),
            existing_nullable=False,
            nullable=True,
        )
        batch_op.create_foreign_key(
            "fk_misconception_logs_course_id_courses",
            "courses",
            ["course_id"],
            ["id"],
            ondelete="SET NULL",
        )


def downgrade() -> None:
    with op.batch_alter_table("misconception_logs") as batch_op:
        batch_op.drop_constraint("fk_misconception_logs_course_id_courses", type_="foreignkey")
        batch_op.alter_column(
            "course_id",
            existing_type=sa.Integer(),
            type_=sa.String(),
            existing_nullable=True,
            nullable=True,
        )
    with op.batch_alter_table("user_mastery") as batch_op:
        batch_op.drop_constraint("fk_user_mastery_course_id_courses", type_="foreignkey")
        batch_op.alter_column(
            "course_id",
            existing_type=sa.Integer(),
            type_=sa.String(),
            existing_nullable=True,
            nullable=True,
        )

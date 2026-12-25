"""Add planner task kind for exams and deadlines.

Revision ID: e8b1c4a7d902
Revises: d7a2c9e1f314
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e8b1c4a7d902"
down_revision: Union[str, Sequence[str], None] = "d7a2c9e1f314"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    columns = {column["name"] for column in sa.inspect(bind).get_columns("planner_tasks")}
    if "kind" not in columns:
        with op.batch_alter_table("planner_tasks") as batch_op:
            batch_op.add_column(sa.Column("kind", sa.String(length=20), nullable=False, server_default="study"))


def downgrade() -> None:
    with op.batch_alter_table("planner_tasks") as batch_op:
        batch_op.drop_column("kind")

"""Rubric flags for the feedback students get: rubrics.question_feedback, rubrics.general_feedback.

Existing rubrics keep today's behaviour (both on).

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-14 12:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0006"
down_revision: str | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    for column in ("question_feedback", "general_feedback"):
        op.add_column("rubrics", sa.Column(column, sa.Boolean(), nullable=False, server_default=sa.true()))
        # Defaults live in the models (Python-side), not in the schema.
        op.alter_column("rubrics", column, server_default=None)


def downgrade() -> None:
    op.drop_column("rubrics", "general_feedback")
    op.drop_column("rubrics", "question_feedback")

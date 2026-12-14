"""Decision models become a registry (`decision_models`), like `llm_models`.

Replaces the single-row `decision_model_settings`: its row, if any, is
carried over as the default decision model.

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-14 12:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "decision_models",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("provider", sa.String(length=64), nullable=False),
        sa.Column("model", sa.Text(), nullable=False),
        sa.Column("is_default", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("provider", "model", name="uq_decision_models_provider_model"),
    )
    op.create_index(
        "uq_decision_models_single_default",
        "decision_models",
        ["is_default"],
        unique=True,
        postgresql_where=sa.text("is_default"),
    )
    op.execute(
        "INSERT INTO decision_models (provider, model, is_default, created_at) "
        "SELECT provider, model, true, updated_at FROM decision_model_settings"
    )
    op.drop_table("decision_model_settings")


def downgrade() -> None:
    op.create_table(
        "decision_model_settings",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("scope", sa.String(length=32), nullable=False),
        sa.Column("provider", sa.String(length=64), nullable=False),
        sa.Column("model", sa.Text(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("scope"),
    )
    op.execute(
        "INSERT INTO decision_model_settings (scope, provider, model, updated_at) "
        "SELECT 'deployment', provider, model, created_at FROM decision_models WHERE is_default"
    )
    op.drop_index("uq_decision_models_single_default", table_name="decision_models")
    op.drop_table("decision_models")

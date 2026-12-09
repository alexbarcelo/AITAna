"""PostgreSQL persistence: ORM models (`models.py`), engine/session setup
(`session.py`) and the small query helpers shared by the API and the
worker."""

from dataclasses import dataclass
from typing import Literal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .models import (
    BATCH_LOADS,
    DEPLOYMENT_SCOPE,
    GLOBAL_USER_KEY,
    RUBRIC_LOADS,
    SUBMISSION_LOADS,
    AnsweredQuestion,
    Base,
    Batch,
    BatchType,
    Course,
    DecisionModelSetting,
    Edition,
    FavoriteLlmModel,
    GradingTrace,
    LlmModel,
    Rubric,
    SegmentationSource,
    Student,
    Submission,
    SubmissionStatus,
    utcnow,
)


class LlmModelNotFound(LookupError):
    pass


async def resolve_llm_model(session: AsyncSession, model_id: int | None) -> LlmModel:
    """The model `model_id` names, or the default one when it's `None`.
    Raises `LlmModelNotFound` (with a message fit for `Submission.error` / an
    HTTP detail) if neither resolves."""
    if model_id is not None:
        model = await session.get(LlmModel, model_id)
        if model is None:
            raise LlmModelNotFound(f"LLM model {model_id} not found")
        return model
    model = await session.scalar(select(LlmModel).where(LlmModel.is_default))
    if model is None:
        raise LlmModelNotFound("No default LLM model is configured -- add one from the model picker")
    return model


@dataclass(frozen=True)
class DecisionConfig:
    """Which decision model grades: `source` says where it came from --
    `"saved"` (chosen in the UI, `DecisionModelSetting`), `"environment"`
    (the `DECISION_*` settings), or `None` (neither: no decision model)."""

    provider: str | None
    model: str | None
    source: Literal["saved", "environment"] | None


async def get_decision_setting(session: AsyncSession) -> DecisionModelSetting | None:
    return await session.scalar(select(DecisionModelSetting).where(DecisionModelSetting.scope == DEPLOYMENT_SCOPE))


async def resolve_decision_config(
    session: AsyncSession, env_provider: str | None, env_model: str | None
) -> DecisionConfig:
    """The saved decision model, else the environment's (passed in by the
    caller, from its settings)."""
    if (saved := await get_decision_setting(session)) is not None:
        return DecisionConfig(saved.provider, saved.model, "saved")
    if env_provider or env_model:
        return DecisionConfig(env_provider or None, env_model or None, "environment")
    return DecisionConfig(None, None, None)


async def favorite_model_ids(session: AsyncSession, user_key: str = GLOBAL_USER_KEY) -> set[int]:
    rows = await session.scalars(select(FavoriteLlmModel.llm_model_id).where(FavoriteLlmModel.user_key == user_key))
    return set(rows)


__all__ = [
    "get_decision_setting",
    "resolve_decision_config",
    "BATCH_LOADS",
    "DEPLOYMENT_SCOPE",
    "DecisionConfig",
    "DecisionModelSetting",
    "GLOBAL_USER_KEY",
    "RUBRIC_LOADS",
    "SUBMISSION_LOADS",
    "AnsweredQuestion",
    "Base",
    "Batch",
    "BatchType",
    "Course",
    "Edition",
    "FavoriteLlmModel",
    "GradingTrace",
    "LlmModel",
    "LlmModelNotFound",
    "Rubric",
    "SegmentationSource",
    "Student",
    "Submission",
    "SubmissionStatus",
    "favorite_model_ids",
    "resolve_llm_model",
    "utcnow",
]

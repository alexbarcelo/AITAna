"""PostgreSQL persistence: ORM models (`models.py`), engine/session setup
(`session.py`) and the small query helpers shared by the API and the
worker."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .models import (
    BATCH_LOADS,
    GLOBAL_USER_KEY,
    RUBRIC_LOADS,
    SUBMISSION_LOADS,
    AnsweredQuestion,
    Base,
    Batch,
    BatchType,
    Course,
    DecisionModel,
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


class DecisionModelNotFound(LookupError):
    pass


async def resolve_decision_model(session: AsyncSession, decision_model_id: int | None) -> DecisionModel | None:
    """The decision model `decision_model_id` names, or the default one when
    it's `None` -- which may not exist (`None`): grading never needs a
    decision model, every decision then records why it couldn't be made.
    Raises `DecisionModelNotFound` for an id that doesn't exist."""
    if decision_model_id is not None:
        model = await session.get(DecisionModel, decision_model_id)
        if model is None:
            raise DecisionModelNotFound(f"Decision model {decision_model_id} not found")
        return model
    return await session.scalar(select(DecisionModel).where(DecisionModel.is_default))


async def favorite_model_ids(session: AsyncSession, user_key: str = GLOBAL_USER_KEY) -> set[int]:
    rows = await session.scalars(select(FavoriteLlmModel.llm_model_id).where(FavoriteLlmModel.user_key == user_key))
    return set(rows)


__all__ = [
    "DecisionModelNotFound",
    "resolve_decision_model",
    "BATCH_LOADS",
    "DecisionModel",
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

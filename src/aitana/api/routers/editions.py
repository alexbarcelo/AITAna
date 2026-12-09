from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ...db import Batch, Edition, Rubric, Submission
from ...db.session import get_session
from ...slugify import slugify
from ..schemas import EditionOut

router = APIRouter(prefix="/editions", tags=["editions"])


class EditionCreate(BaseModel):
    name: str
    slug: str | None = None


@router.get("", response_model=list[EditionOut])
async def list_editions(session: AsyncSession = Depends(get_session)) -> list[Edition]:
    return list(await session.scalars(select(Edition).order_by(Edition.id)))


@router.post("", response_model=EditionOut, status_code=201)
async def create_edition(payload: EditionCreate, session: AsyncSession = Depends(get_session)) -> Edition:
    slug = payload.slug or slugify(payload.name)
    if await session.scalar(select(Edition).where(Edition.slug == slug)):
        raise HTTPException(status_code=409, detail=f"Edition {slug!r} already exists")
    edition = Edition(name=payload.name, slug=slug)
    session.add(edition)
    await session.commit()
    return edition


@router.get("/{edition_id}", response_model=EditionOut)
async def get_edition(edition_id: int, session: AsyncSession = Depends(get_session)) -> Edition:
    edition = await session.get(Edition, edition_id)
    if edition is None:
        raise HTTPException(status_code=404, detail="Edition not found")
    return edition


async def _get_edition(session: AsyncSession, edition_id: int) -> Edition:
    edition = await session.get(Edition, edition_id)
    if edition is None:
        raise HTTPException(status_code=404, detail="Edition not found")
    return edition


@router.put("/{edition_id}", response_model=EditionOut)
async def update_edition(
    edition_id: int, payload: EditionCreate, session: AsyncSession = Depends(get_session)
) -> Edition:
    """Rename an edition. A blank `slug` is derived from `name`, as on
    creation; `409` only if another edition already has it."""
    edition = await _get_edition(session, edition_id)
    slug = payload.slug or slugify(payload.name)
    if await session.scalar(select(Edition).where(Edition.slug == slug, Edition.id != edition.id)):
        raise HTTPException(status_code=409, detail=f"Edition {slug!r} already exists")
    edition.name = payload.name
    edition.slug = slug
    await session.commit()
    return edition


@router.delete("/{edition_id}", status_code=204)
async def delete_edition(edition_id: int, session: AsyncSession = Depends(get_session)) -> None:
    """`409` while any rubric, submission or batch references the edition
    (counted first, for the message; the foreign keys would refuse anyway)."""
    edition = await _get_edition(session, edition_id)
    in_use = []
    for model, noun in ((Rubric, "rubric"), (Submission, "submission"), (Batch, "batch")):
        count = await session.scalar(select(func.count()).where(model.edition_id == edition.id))
        if count:
            in_use.append(f"{count} {noun}(s)")
    if in_use:
        raise HTTPException(
            status_code=409, detail=f"Cannot delete {edition.name}: {', '.join(in_use)} use this edition."
        )
    await session.delete(edition)
    await session.commit()

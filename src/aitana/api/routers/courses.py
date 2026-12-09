from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ...db import Course, Rubric
from ...db.session import get_session
from ...slugify import slugify
from ..schemas import CourseOut

router = APIRouter(prefix="/courses", tags=["courses"])


class CourseCreate(BaseModel):
    name: str
    slug: str | None = None


@router.get("", response_model=list[CourseOut])
async def list_courses(session: AsyncSession = Depends(get_session)) -> list[Course]:
    return list(await session.scalars(select(Course).order_by(Course.id)))


@router.post("", response_model=CourseOut, status_code=201)
async def create_course(payload: CourseCreate, session: AsyncSession = Depends(get_session)) -> Course:
    slug = payload.slug or slugify(payload.name)
    if await session.scalar(select(Course).where(Course.slug == slug)):
        raise HTTPException(status_code=409, detail=f"Course {slug!r} already exists")
    course = Course(name=payload.name, slug=slug)
    session.add(course)
    await session.commit()
    return course


@router.get("/{course_id}", response_model=CourseOut)
async def get_course(course_id: int, session: AsyncSession = Depends(get_session)) -> Course:
    course = await session.get(Course, course_id)
    if course is None:
        raise HTTPException(status_code=404, detail="Course not found")
    return course


async def _get_course(session: AsyncSession, course_id: int) -> Course:
    course = await session.get(Course, course_id)
    if course is None:
        raise HTTPException(status_code=404, detail="Course not found")
    return course


@router.put("/{course_id}", response_model=CourseOut)
async def update_course(course_id: int, payload: CourseCreate, session: AsyncSession = Depends(get_session)) -> Course:
    """Rename a course. A blank `slug` is derived from `name`, as on creation;
    `409` only if another course already has it."""
    course = await _get_course(session, course_id)
    slug = payload.slug or slugify(payload.name)
    if await session.scalar(select(Course).where(Course.slug == slug, Course.id != course.id)):
        raise HTTPException(status_code=409, detail=f"Course {slug!r} already exists")
    course.name = payload.name
    course.slug = slug
    await session.commit()
    return course


@router.delete("/{course_id}", status_code=204)
async def delete_course(course_id: int, session: AsyncSession = Depends(get_session)) -> None:
    """`409` while any rubric belongs to the course (counted first, for the
    message; the foreign key would refuse anyway)."""
    course = await _get_course(session, course_id)
    rubrics = await session.scalar(select(func.count()).where(Rubric.course_id == course.id))
    if rubrics:
        raise HTTPException(
            status_code=409, detail=f"Cannot delete {course.name}: {rubrics} rubric(s) belong to this course."
        )
    await session.delete(course)
    await session.commit()

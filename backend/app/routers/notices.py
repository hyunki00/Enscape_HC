from datetime import datetime

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select

from ..common import not_found, row
from ..db import Notice, Session

router = APIRouter(prefix="/api/notices")


class NoticeInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    title: str = Field(min_length=1, max_length=100)
    content: str = Field(min_length=1, max_length=5000)


@router.get("")
def list_notices():
    with Session() as session:
        return [row(item) for item in session.scalars(select(Notice).order_by(Notice.id.desc()))]


@router.post("")
def create_notice(body: NoticeInput):
    with Session.begin() as session:
        item = Notice(**body.model_dump())
        session.add(item)
        session.flush()
        return row(item)


@router.put("/{notice_id}")
def update_notice(notice_id: int, body: NoticeInput):
    with Session.begin() as session:
        item = session.get(Notice, notice_id) or not_found()
        item.title = body.title
        item.content = body.content
        item.updated_at = datetime.now()
        return row(item)


@router.delete("/{notice_id}")
def delete_notice(notice_id: int):
    with Session.begin() as session:
        session.delete(session.get(Notice, notice_id) or not_found())
    return {"ok": True}

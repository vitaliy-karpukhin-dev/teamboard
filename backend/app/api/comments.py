from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, field_validator
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile

from app.api.cards import find_card
from app.api.dependencies import BoardAccess, CurrentUser, Db, writable_board
from app.events import commit_board_change
from app.photos import photo_bytes, photo_form, photo_response, validate_photo
from app.models import Comment, CommentPhoto, User
from app.schemas import ResourceId

router = APIRouter(prefix="/boards/{board_id}/cards/{card_id}/comments", tags=["comments"])
MAX_BODY_CHARS = 2000


class CommentResponse(BaseModel):
    id: int
    author_email: str
    body: str
    created_at: datetime
    has_photo: bool

    @field_validator("created_at")
    @classmethod
    def normalize_timestamp(cls, value: datetime) -> datetime:
        return value.astimezone(UTC) if value.tzinfo else value.replace(tzinfo=UTC)


@router.get("")
def list_comments(card_id: ResourceId, board: BoardAccess, db: Db) -> list[CommentResponse]:
    find_card(board.id, card_id, db)
    rows = db.execute(
        select(Comment, User.email, CommentPhoto.comment_id.is_not(None))
        .join(User)
        .outerjoin(CommentPhoto)
        .where(Comment.card_id == card_id)
        .order_by(Comment.id)
    )
    return [
        CommentResponse(
            id=comment.id, author_email=email, body=comment.body,
            created_at=comment.created_at, has_photo=has_photo,
        )
        for comment, email, has_photo in rows
    ]


def save_comment(
    board_id: int, card_id: int, user: User, db: Db, body: str, photo: bytes | None,
) -> CommentResponse:
    content_type = validate_photo(photo) if photo is not None else None
    writable_board(board_id, user, db)
    find_card(board_id, card_id, db)
    comment = Comment(card_id=card_id, author_id=user.id, body=body)
    db.add(comment)
    db.flush()
    if content_type:
        db.add(CommentPhoto(comment_id=comment.id, content_type=content_type, data=photo))
    result = CommentResponse(
        id=comment.id, author_email=user.email, body=body,
        created_at=comment.created_at, has_photo=content_type is not None,
    )
    commit_board_change(db, board_id)
    return result


@router.post("", status_code=201)
async def create_comment(
    card_id: ResourceId, request: Request, board: BoardAccess, user: CurrentUser, db: Db,
) -> CommentResponse:
    async with photo_form(request, max_fields=1) as form:
        body = form.get("body", "")
        file = form.get("photo")
        if not isinstance(body, str) or "\x00" in body or (file is not None and not isinstance(file, UploadFile)):
            raise HTTPException(422, "Invalid comment upload")
        body = body.strip()
        if len(body) > MAX_BODY_CHARS or (not body and file is None):
            raise HTTPException(422, "Invalid comment text")
        photo = await photo_bytes(file)
        return await run_in_threadpool(save_comment, board.id, card_id, user, db, body, photo)


@router.get("/{comment_id}/photo")
def get_photo(
    card_id: ResourceId, comment_id: ResourceId, board: BoardAccess, db: Db,
) -> Response:
    find_card(board.id, card_id, db)
    photo = db.scalar(
        select(CommentPhoto).join(Comment)
        .where(CommentPhoto.comment_id == comment_id, Comment.card_id == card_id)
    )
    if photo is None:
        raise HTTPException(404, "Photo not found")
    return photo_response(photo.data, photo.content_type)

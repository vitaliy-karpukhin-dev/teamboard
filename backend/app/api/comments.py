from collections.abc import AsyncIterator
from datetime import UTC, datetime
from io import BytesIO

from fastapi import APIRouter, HTTPException, Request, Response
from PIL import Image
from pydantic import BaseModel, field_validator
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile
from starlette.formparsers import MultiPartException, MultiPartParser

from app.api.cards import find_card
from app.api.dependencies import BoardAccess, CurrentUser, Db, writable_board
from app.events import commit_board_change
from app.models import Comment, CommentPhoto, User
from app.schemas import ResourceId

router = APIRouter(prefix="/boards/{board_id}/cards/{card_id}/comments", tags=["comments"])
MAX_PHOTO_BYTES = 5 * 1024 * 1024
MAX_BODY_CHARS = 2000
PHOTO_TYPES = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp"}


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


class CommentUploadTooLarge(MultiPartException):
    pass


async def bounded_upload(request: Request) -> AsyncIterator[bytes]:
    remaining = MAX_PHOTO_BYTES + 32 * 1024
    async for chunk in request.stream():
        remaining -= len(chunk)
        if remaining < 0:
            raise CommentUploadTooLarge("Photo is too large")
        yield chunk


def validate_photo(data: bytes) -> str:
    try:
        with Image.open(BytesIO(data), formats=list(PHOTO_TYPES)) as image:
            if image.width * image.height > 25_000_000:
                raise HTTPException(422, "Photo dimensions are too large")
            content_type = PHOTO_TYPES[image.format]
            image.load()
    except (OSError, SyntaxError, ValueError, Image.DecompressionBombError):
        raise HTTPException(415, "Unsupported or invalid photo") from None
    return content_type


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
    if request.headers.get("content-type", "").split(";", 1)[0].lower() != "multipart/form-data":
        raise HTTPException(415, "Expected multipart form data")
    try:
        form = await MultiPartParser(
            request.headers, bounded_upload(request), max_files=1, max_fields=1,
        ).parse()
    except CommentUploadTooLarge:
        raise HTTPException(413, "Photo is too large") from None
    except MultiPartException:
        raise HTTPException(422, "Invalid comment upload") from None
    try:
        body = form.get("body", "")
        file = form.get("photo")
        if not isinstance(body, str) or "\x00" in body or (file is not None and not isinstance(file, UploadFile)):
            raise HTTPException(422, "Invalid comment upload")
        body = body.strip()
        if len(body) > MAX_BODY_CHARS or (not body and file is None):
            raise HTTPException(422, "Invalid comment text")
        photo = await file.read(MAX_PHOTO_BYTES + 1) if file is not None else None
        if photo is not None and len(photo) > MAX_PHOTO_BYTES:
            raise HTTPException(413, "Photo is too large")
        return await run_in_threadpool(save_comment, board.id, card_id, user, db, body, photo)
    finally:
        await form.close()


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
    return Response(
        photo.data,
        media_type=photo.content_type,
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
    )

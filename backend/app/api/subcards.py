from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import undefer
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile

from app.api.cards import find_card
from app.api.dependencies import BoardAccess, BoardWriteAccess, CurrentUser, Db, writable_board
from app.events import commit_board_change
from app.models import Subcard, User
from app.photos import photo_bytes, photo_form, photo_response, validate_photo
from app.schemas import ResourceId

router = APIRouter(prefix="/boards/{board_id}/cards/{card_id}/subcards", tags=["subcards"])


class SubcardResponse(BaseModel):
    id: int
    title: str
    description: str
    has_photo: bool
    photo_version: int


def response(subcard: Subcard) -> SubcardResponse:
    return SubcardResponse(
        id=subcard.id, title=subcard.title, description=subcard.description,
        has_photo=subcard.photo_type is not None, photo_version=subcard.photo_version,
    )


def find_subcard(card_id: int, subcard_id: int, db: Db, *, include_photo: bool = False) -> Subcard:
    query = select(Subcard).where(Subcard.card_id == card_id, Subcard.id == subcard_id)
    if include_photo:
        query = query.options(undefer(Subcard.photo_data))
    subcard = db.scalar(query)
    if subcard is None:
        raise HTTPException(404, "Subcard not found")
    return subcard


@router.get("")
def list_subcards(card_id: ResourceId, board: BoardAccess, db: Db) -> list[SubcardResponse]:
    find_card(board.id, card_id, db)
    items = db.scalars(select(Subcard).where(Subcard.card_id == card_id).order_by(Subcard.id))
    return [response(item) for item in items]


@router.get("/{subcard_id}")
def get_subcard(
    card_id: ResourceId, subcard_id: ResourceId, board: BoardAccess, db: Db,
) -> SubcardResponse:
    find_card(board.id, card_id, db)
    return response(find_subcard(card_id, subcard_id, db))


def save_subcard(
    board_id: int, card_id: int, subcard_id: int | None, user: User, db: Db, title: str,
    description: str, photo: bytes | None, remove_photo: bool,
) -> SubcardResponse:
    content_type = validate_photo(photo) if photo is not None else None
    writable_board(board_id, user, db)
    find_card(board_id, card_id, db)
    item = Subcard(card_id=card_id, photo_version=0) if subcard_id is None else find_subcard(card_id, subcard_id, db)
    item.title = title
    item.description = description
    if content_type or remove_photo:
        item.photo_type = content_type
        item.photo_data = photo
        item.photo_version += 1
    db.add(item)
    db.flush()
    result = response(item)
    commit_board_change(db, board_id)
    return result


async def parse_subcard(
    request: Request, board_id: int, card_id: int, subcard_id: int | None, user: User, db: Db,
) -> SubcardResponse:
    async with photo_form(request, max_fields=3) as form:
        title = form.get("title")
        description = form.get("description", "")
        file = form.get("photo")
        remove_photo = form.get("remove_photo", "false")
        if (not isinstance(title, str) or not 1 <= len(title.strip()) <= 200 or "\x00" in title
                or not isinstance(description, str) or len(description) > 5000 or "\x00" in description
                or (file is not None and not isinstance(file, UploadFile))
                or remove_photo not in ("true", "false") or (file is not None and remove_photo == "true")):
            raise HTTPException(422, "Invalid subcard")
        data = await photo_bytes(file)
        return await run_in_threadpool(
            save_subcard, board_id, card_id, subcard_id, user, db, title.strip(),
            description.strip(), data, remove_photo == "true",
        )


@router.post("", status_code=201)
async def create_subcard(
    request: Request, card_id: ResourceId, board: BoardAccess, user: CurrentUser, db: Db,
) -> SubcardResponse:
    return await parse_subcard(request, board.id, card_id, None, user, db)


@router.put("/{subcard_id}")
async def update_subcard(
    request: Request, card_id: ResourceId, subcard_id: ResourceId,
    board: BoardAccess, user: CurrentUser, db: Db,
) -> SubcardResponse:
    return await parse_subcard(request, board.id, card_id, subcard_id, user, db)


@router.delete("/{subcard_id}", status_code=204)
def delete_subcard(
    card_id: ResourceId, subcard_id: ResourceId, board: BoardWriteAccess, db: Db,
) -> Response:
    find_card(board.id, card_id, db)
    db.delete(find_subcard(card_id, subcard_id, db))
    commit_board_change(db, board.id)
    return Response(status_code=204)


@router.get("/{subcard_id}/photo")
def get_subcard_photo(
    card_id: ResourceId, subcard_id: ResourceId, board: BoardAccess, db: Db,
) -> Response:
    find_card(board.id, card_id, db)
    item = find_subcard(card_id, subcard_id, db, include_photo=True)
    if item.photo_type is None or item.photo_data is None:
        raise HTTPException(404, "Photo not found")
    return photo_response(item.photo_data, item.photo_type)

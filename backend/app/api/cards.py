from fastapi import APIRouter, HTTPException, Response
from sqlalchemy import select

from app.api.columns import find_column
from app.api.dependencies import BoardAccess, BoardWriteAccess, Db
from app.events import commit_board_change
from app.models import Card, Column
from app.schemas import CardInput, CardResponse, ResourceId

router = APIRouter(prefix="/boards/{board_id}/cards", tags=["cards"])


def ordered_cards(column_id: int, db: Db) -> list[Card]:
    return list(db.scalars(
        select(Card).where(Card.column_id == column_id).order_by(Card.position, Card.id)
    ))


def find_card(board_id: int, card_id: int, db: Db) -> Card:
    card = db.scalar(
        select(Card).join(Column).where(Column.board_id == board_id, Card.id == card_id)
    )
    if card is None:
        raise HTTPException(404, "Card not found")
    return card


@router.post("", status_code=201)
def create_card(data: CardInput, board: BoardWriteAccess, db: Db) -> CardResponse:
    column = find_column(board.id, data.column_id, db)
    cards = ordered_cards(column.id, db)
    card = Card(column_id=column.id, title=data.title, description=data.description)
    cards.insert(data.position, card)
    for position, item in enumerate(cards):
        item.position = position
    db.add(card)
    db.flush()
    result = CardResponse.model_validate(card)
    commit_board_change(db, board.id)
    return result


@router.get("")
def list_cards(board: BoardAccess, db: Db) -> list[CardResponse]:
    cards = db.scalars(
        select(Card).join(Column).where(Column.board_id == board.id)
        .order_by(Column.position, Column.id, Card.position, Card.id)
    )
    return [CardResponse.model_validate(card) for card in cards]


@router.get("/{card_id}")
def get_card(card_id: ResourceId, board: BoardAccess, db: Db) -> CardResponse:
    return CardResponse.model_validate(find_card(board.id, card_id, db))


@router.put("/{card_id}")
def update_card(
    card_id: ResourceId, data: CardInput, board: BoardWriteAccess, db: Db
) -> CardResponse:
    card = find_card(board.id, card_id, db)
    destination = find_column(board.id, data.column_id, db)
    source_cards = ordered_cards(card.column_id, db)
    source_cards.remove(card)
    destination_cards = source_cards
    if card.column_id != destination.id:
        destination_cards = ordered_cards(destination.id, db)
        for position, item in enumerate(source_cards):
            item.position = position

    destination_cards.insert(data.position, card)
    for position, item in enumerate(destination_cards):
        item.position = position
    card.column_id = destination.id
    card.title = data.title
    card.description = data.description
    result = CardResponse.model_validate(card)
    commit_board_change(db, board.id)
    return result


@router.delete("/{card_id}", status_code=204)
def delete_card(card_id: ResourceId, board: BoardWriteAccess, db: Db) -> Response:
    card = find_card(board.id, card_id, db)
    cards = ordered_cards(card.column_id, db)
    cards.remove(card)
    for position, item in enumerate(cards):
        item.position = position
    db.delete(card)
    commit_board_change(db, board.id)
    return Response(status_code=204)

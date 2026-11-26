from fastapi import APIRouter, HTTPException, Response
from sqlalchemy import select

from app.api.dependencies import BoardAccess, BoardWriteAccess, Db
from app.events import commit_board_change
from app.models import Column
from app.schemas import ColumnInput, ColumnResponse, ResourceId

router = APIRouter(prefix="/boards/{board_id}/columns", tags=["columns"])


def ordered_columns(board_id: int, db: Db) -> list[Column]:
    return list(db.scalars(
        select(Column).where(Column.board_id == board_id).order_by(Column.position, Column.id)
    ))


def find_column(board_id: int, column_id: int, db: Db) -> Column:
    column = db.scalar(select(Column).where(Column.board_id == board_id, Column.id == column_id))
    if column is None:
        raise HTTPException(404, "Column not found")
    return column


@router.post("", status_code=201)
def create_column(data: ColumnInput, board: BoardWriteAccess, db: Db) -> ColumnResponse:
    columns = ordered_columns(board.id, db)
    column = Column(board_id=board.id, title=data.title)
    columns.insert(data.position, column)
    for position, item in enumerate(columns):
        item.position = position
    db.add(column)
    db.flush()
    result = ColumnResponse.model_validate(column)
    commit_board_change(db, board.id)
    return result


@router.get("")
def list_columns(board: BoardAccess, db: Db) -> list[ColumnResponse]:
    return [ColumnResponse.model_validate(column) for column in ordered_columns(board.id, db)]


@router.get("/{column_id}")
def get_column(column_id: ResourceId, board: BoardAccess, db: Db) -> ColumnResponse:
    return ColumnResponse.model_validate(find_column(board.id, column_id, db))


@router.put("/{column_id}")
def update_column(
    column_id: ResourceId, data: ColumnInput, board: BoardWriteAccess, db: Db
) -> ColumnResponse:
    column = find_column(board.id, column_id, db)
    columns = ordered_columns(board.id, db)
    columns.remove(column)
    columns.insert(data.position, column)
    column.title = data.title
    for position, item in enumerate(columns):
        item.position = position
    result = ColumnResponse.model_validate(column)
    commit_board_change(db, board.id)
    return result


@router.delete("/{column_id}", status_code=204)
def delete_column(column_id: ResourceId, board: BoardWriteAccess, db: Db) -> Response:
    column = find_column(board.id, column_id, db)
    columns = ordered_columns(board.id, db)
    columns.remove(column)
    for position, item in enumerate(columns):
        item.position = position
    db.delete(column)
    commit_board_change(db, board.id)
    return Response(status_code=204)

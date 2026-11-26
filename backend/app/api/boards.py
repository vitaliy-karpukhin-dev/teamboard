from fastapi import APIRouter, Response
from sqlalchemy import select

from app.api.dependencies import BoardAccess, CurrentUser, Db, OwnerAccess
from app.events import commit_board_change
from app.models import Board, BoardMember, Role
from app.schemas import BoardInput, BoardResponse

router = APIRouter(prefix="/boards", tags=["boards"])


@router.post("", status_code=201)
def create_board(data: BoardInput, db: Db, user: CurrentUser) -> BoardResponse:
    board = Board(title=data.title)
    db.add(board)
    db.flush()
    db.add(BoardMember(board_id=board.id, user_id=user.id, role=Role.OWNER))
    result = BoardResponse.model_validate(board)
    db.commit()
    return result


@router.get("")
def list_boards(db: Db, user: CurrentUser) -> list[BoardResponse]:
    boards = db.scalars(
        select(Board).join(BoardMember).where(BoardMember.user_id == user.id).order_by(Board.id)
    )
    return [BoardResponse.model_validate(board) for board in boards]


@router.get("/{board_id}")
def get_board(board: BoardAccess) -> BoardResponse:
    return BoardResponse.model_validate(board)


@router.put("/{board_id}")
def update_board(data: BoardInput, board: OwnerAccess, db: Db) -> BoardResponse:
    board.title = data.title
    result = BoardResponse.model_validate(board)
    commit_board_change(db, board.id)
    return result


@router.delete("/{board_id}", status_code=204)
def delete_board(board: OwnerAccess, db: Db) -> Response:
    db.delete(board)
    commit_board_change(db, board.id)
    return Response(status_code=204)

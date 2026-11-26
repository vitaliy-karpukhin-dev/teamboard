from typing import Annotated

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Board, BoardMember, Role, User
from app.schemas import ResourceId
from app.security import decode_token

Db = Annotated[Session, Depends(get_db)]
bearer = HTTPBearer(auto_error=False)


def unauthorized() -> HTTPException:
    return HTTPException(401, "Invalid credentials", headers={"WWW-Authenticate": "Bearer"})


def get_current_user(
    db: Db, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]
) -> User:
    if credentials is None:
        raise unauthorized()
    try:
        user_id = decode_token(credentials.credentials)
    except (jwt.InvalidTokenError, ValueError, TypeError):
        raise unauthorized() from None
    user = db.get(User, user_id)
    if user is None:
        raise unauthorized()
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def find_board(board_id: int, user_id: int, db: Session, *, lock: bool = False) -> Board:
    query = (
        select(Board)
        .join(BoardMember)
        .where(Board.id == board_id, BoardMember.user_id == user_id)
    )
    if lock:
        query = query.with_for_update(of=Board)
    board = db.scalar(query)
    if board is None:
        raise HTTPException(404, "Board not found")
    return board


def member_board(board_id: ResourceId, user: CurrentUser, db: Db) -> Board:
    return find_board(board_id, user.id, db)


def writable_board(board_id: ResourceId, user: CurrentUser, db: Db) -> Board:
    board = find_board(board_id, user.id, db, lock=True)
    # Recheck membership after waiting for an earlier board write to finish.
    if db.get(BoardMember, (board.id, user.id)) is None:
        raise HTTPException(404, "Board not found")
    return board


def owned_board(board: Annotated[Board, Depends(writable_board)], user: CurrentUser, db: Db) -> Board:
    if db.get(BoardMember, (board.id, user.id)).role != Role.OWNER:
        raise HTTPException(403, "Only the board owner can perform this action")
    return board


BoardAccess = Annotated[Board, Depends(member_board)]
BoardWriteAccess = Annotated[Board, Depends(writable_board)]
OwnerAccess = Annotated[Board, Depends(owned_board)]

from fastapi import APIRouter, HTTPException, Response
from sqlalchemy import select

from app.api.dependencies import BoardAccess, Db, OwnerAccess
from app.events import commit_board_change
from app.models import BoardMember, Role, User
from app.schemas import MemberInput, MemberResponse, ResourceId

router = APIRouter(prefix="/boards/{board_id}/members", tags=["members"])


@router.get("")
def list_members(board: BoardAccess, db: Db) -> list[MemberResponse]:
    rows = db.execute(
        select(BoardMember.user_id, User.email, BoardMember.role)
        .join(User)
        .where(BoardMember.board_id == board.id)
        .order_by(BoardMember.user_id)
    )
    return [MemberResponse(user_id=user_id, email=email, role=role) for user_id, email, role in rows]


@router.post("", status_code=201)
def add_member(data: MemberInput, board: OwnerAccess, db: Db) -> MemberResponse:
    user = db.scalar(select(User).where(User.email == data.email.lower()))
    if user is None:
        raise HTTPException(404, "User not found")
    if db.get(BoardMember, (board.id, user.id)) is not None:
        raise HTTPException(409, "User is already a board member")
    db.add(BoardMember(board_id=board.id, user_id=user.id, role=Role.MEMBER))
    result = MemberResponse(user_id=user.id, email=user.email, role=Role.MEMBER)
    commit_board_change(db, board.id)
    return result


@router.delete("/{user_id}", status_code=204)
def remove_member(user_id: ResourceId, board: OwnerAccess, db: Db) -> Response:
    member = db.get(BoardMember, (board.id, user_id))
    if member is None:
        raise HTTPException(404, "Member not found")
    if member.role == Role.OWNER:
        raise HTTPException(403, "The board owner cannot be removed")
    db.delete(member)
    commit_board_change(db, board.id)
    return Response(status_code=204)

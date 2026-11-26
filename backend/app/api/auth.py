from fastapi import APIRouter, HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.api.dependencies import Db, unauthorized
from app.models import User
from app.schemas import Credentials, Token, UserResponse
from app.security import create_token, dummy_hash, password_hasher, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", status_code=201)
def register(data: Credentials, db: Db) -> UserResponse:
    user = User(email=data.email.lower(), password_hash=password_hasher.hash(data.password))
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Email is already registered") from None
    return UserResponse.model_validate(user)


@router.post("/login")
def login(data: Credentials, db: Db) -> Token:
    user = db.scalar(select(User).where(User.email == data.email.lower()))
    valid = verify_password(data.password, user.password_hash if user else dummy_hash)
    if user is None or not valid:
        raise unauthorized()
    return Token(access_token=create_token(user.id))

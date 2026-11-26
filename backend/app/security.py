from datetime import UTC, datetime, timedelta

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError

from app.settings import JWT_SECRET

password_hasher = PasswordHasher()
dummy_hash = password_hasher.hash("unused password")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return password_hasher.verify(password_hash, password)
    except VerifyMismatchError:
        return False


def create_token(user_id: int) -> str:
    expires = datetime.now(UTC) + timedelta(hours=1)
    return jwt.encode({"sub": str(user_id), "exp": expires}, JWT_SECRET, algorithm="HS256")


def decode_token(token: str) -> int:
    payload = jwt.decode(
        token, JWT_SECRET, algorithms=["HS256"], options={"require": ["sub", "exp"]}
    )
    user_id = int(payload["sub"])
    if not 0 < user_id <= 2_147_483_647:
        raise ValueError("Invalid user ID")
    return user_id

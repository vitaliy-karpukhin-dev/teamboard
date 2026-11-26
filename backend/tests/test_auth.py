from datetime import UTC, datetime, timedelta

import jwt
import pytest
from sqlalchemy import select

from app.models import User
from app.settings import JWT_SECRET


def test_register_and_login(client, db_connection):
    credentials = {"email": "Alice@example.com", "password": "strong-password"}
    response = client.post("/auth/register", json=credentials)
    assert response.status_code == 201
    assert response.json() == {"id": response.json()["id"], "email": "alice@example.com"}

    user_id = response.json()["id"]
    password_hash = db_connection.scalar(select(User.password_hash).where(User.id == user_id))
    assert password_hash.startswith("$argon2id$")
    assert credentials["password"] not in password_hash

    duplicate = client.post("/auth/register", json={**credentials, "email": "alice@example.com"})
    assert duplicate.status_code == 409

    login = client.post("/auth/login", json=credentials)
    assert login.status_code == 200
    assert login.json()["token_type"] == "bearer"
    token = login.json()["access_token"]
    assert client.get("/boards", headers={"Authorization": f"Bearer {token}"}).status_code == 200

@pytest.mark.parametrize("email", ["alice@example.com", "unknown@example.com"])
def test_login_invalid_credentials(client, make_user, email):
    make_user("alice@example.com")
    response = client.post("/auth/login", json={"email": email, "password": "wrong-password"})
    assert response.status_code == 401
    assert response.headers["WWW-Authenticate"] == "Bearer"

@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer invalid"}])
def test_rejects_missing_and_invalid_tokens(client, headers):
    response = client.get("/boards", headers=headers)
    assert response.status_code == 401
    assert response.headers["WWW-Authenticate"] == "Bearer"


def test_rejects_expired_token(client, make_user):
    user_id, _ = make_user("alice@example.com")
    token = jwt.encode(
        {"sub": str(user_id), "exp": datetime.now(UTC) - timedelta(seconds=1)},
        JWT_SECRET,
        algorithm="HS256",
    )
    assert client.get("/boards", headers={"Authorization": f"Bearer {token}"}).status_code == 401

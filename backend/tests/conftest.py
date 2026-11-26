import os
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Connection, Engine, create_engine, event
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.db import get_db
from app.main import app
from app.models import Base


@pytest.fixture(scope="session")
def test_engine() -> Iterator[Engine]:
    url = os.getenv("TEST_DATABASE_URL")
    if url:
        engine = create_engine(url)
    else:
        engine = create_engine(
            "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
        )

        @event.listens_for(engine, "connect")
        def enable_foreign_keys(connection, _record):
            connection.isolation_level = None
            connection.execute("PRAGMA foreign_keys=ON")

        @event.listens_for(engine, "begin")
        def begin_transaction(connection):
            connection.exec_driver_sql("BEGIN")

        Base.metadata.create_all(engine)

    try:
        yield engine
    finally:
        engine.dispose()


@pytest.fixture
def db_connection(test_engine: Engine) -> Iterator[Connection]:
    with test_engine.connect() as connection, connection.begin() as transaction:
        try:
            yield connection
        finally:
            transaction.rollback()


@pytest.fixture
def client(db_connection: Connection) -> Iterator[TestClient]:
    def override_db() -> Iterator[Session]:
        with Session(db_connection, join_transaction_mode="create_savepoint") as session:
            yield session

    app.dependency_overrides[get_db] = override_db
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.pop(get_db)


@pytest.fixture
def make_user(client: TestClient):
    def create(email: str) -> tuple[int, dict[str, str]]:
        credentials = {"email": email, "password": "board-password"}
        response = client.post("/auth/register", json=credentials)
        assert response.status_code == 201, response.text
        login = client.post("/auth/login", json=credentials)
        assert login.status_code == 200, login.text
        return response.json()["id"], {"Authorization": f"Bearer {login.json()['access_token']}"}

    return create

import pytest
from fastapi import WebSocketDisconnect

from app.api import realtime
from app import events


def test_board_events_reject_invalid_tokens_and_outside_users(
    client, db_connection, make_user, monkeypatch
):
    _, owner = make_user("owner@example.com")
    _, outsider = make_user("outsider@example.com")
    monkeypatch.setattr(realtime, "engine", db_connection)
    board_id = client.post("/boards", headers=owner, json={"title": "Project"}).json()["id"]
    url = f"/boards/{board_id}/events"
    for token in ("invalid", outsider["Authorization"].split()[1]):
        with client.websocket_connect(url) as socket:
            socket.send_text(token)
            with pytest.raises(WebSocketDisconnect) as closed:
                socket.receive_text()
        assert closed.value.code == 1008


def test_mutations_publish_only_to_the_board(client, make_user, monkeypatch):
    _, user = make_user("owner@example.com")
    published = []

    class Publisher:
        def publish(self, channel, message):
            published.append((channel, message))

    monkeypatch.setattr(events, "publisher", Publisher())
    board_id = client.post("/boards", headers=user, json={"title": "Project"}).json()["id"]
    path = f"/boards/{board_id}/columns"
    assert client.post(path, headers=user, json={"title": "Open", "position": 0}).status_code == 201
    assert client.delete(f"{path}/999999", headers=user).status_code == 404
    assert published == [(events.board_channel(board_id), "changed")]

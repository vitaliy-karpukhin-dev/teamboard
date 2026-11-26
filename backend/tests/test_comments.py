from io import BytesIO

import pytest
from PIL import Image


@pytest.fixture
def comment_board(client, make_user):
    _, owner = make_user("owner@example.com")
    member_id, member = make_user("member@example.com")
    _, outsider = make_user("outsider@example.com")
    board_id = client.post("/boards", headers=owner, json={"title": "Project"}).json()["id"]
    board = f"/boards/{board_id}"
    assert client.post(
        f"{board}/members", headers=owner, json={"email": "member@example.com"}
    ).status_code == 201
    column_id = client.post(
        f"{board}/columns", headers=owner, json={"title": "Open", "position": 0}
    ).json()["id"]
    card = client.post(
        f"{board}/cards", headers=owner, json={"title": "Task", "column_id": column_id, "position": 0}
    ).json()["id"]
    return board, column_id, card, owner, member_id, member, outsider


def png() -> bytes:
    buffer = BytesIO()
    Image.new("RGB", (3, 2), "blue").save(buffer, "PNG")
    return buffer.getvalue()


def test_members_share_comments_and_photo(client, comment_board):
    board, _, card, owner, member_id, member, outsider = comment_board
    path = f"{board}/cards/{card}/comments"
    photo = png()
    created = client.post(path, headers=member, files={
        "body": (None, "  Updated the draft.  "),
        "photo": ("test.png", photo, "image/png"),
    })
    assert created.status_code == 201, created.text
    comment = created.json()
    assert comment["body"] == "Updated the draft."
    assert comment["author_email"] == "member@example.com"
    assert comment["has_photo"] is True
    assert client.get(path, headers=owner).json() == [comment]

    photo_path = f"{path}/{comment['id']}/photo"
    download = client.get(photo_path, headers=owner)
    assert download.status_code == 200
    assert download.headers["content-type"] == "image/png"
    assert download.headers["cache-control"] == "private, no-store"
    assert download.content == photo
    assert client.get(photo_path).status_code == 401
    assert client.get(photo_path, headers=outsider).status_code == 404
    assert client.get(path, headers=outsider).status_code == 404
    assert client.post(path, headers=outsider, files={"body": (None, "Blocked")}).status_code == 404

    assert client.delete(f"{board}/members/{member_id}", headers=owner).status_code == 204
    assert client.get(photo_path, headers=member).status_code == 404


def test_text_only_and_card_scoped_photo(client, comment_board):
    board, column, card, owner, _, _, _ = comment_board
    path = f"{board}/cards/{card}/comments"
    note = client.post(path, headers=owner, files={"body": (None, "A note.")})
    assert note.status_code == 201
    assert note.json()["has_photo"] is False
    photo = client.post(path, headers=owner, files={"photo": ("test.png", png(), "image/png")})
    assert photo.status_code == 201
    other_card = client.post(f"{board}/cards", headers=owner, json={
        "title": "Other task", "column_id": column, "position": 1,
    }).json()["id"]
    assert client.get(
        f"{board}/cards/{other_card}/comments/{photo.json()['id']}/photo", headers=owner
    ).status_code == 404
    assert client.delete(f"{board}/cards/{card}", headers=owner).status_code == 204
    assert client.get(path, headers=owner).status_code == 404


def test_rejects_invalid_photo_and_empty_comment(client, comment_board):
    board, _, card, owner, _, _, _ = comment_board
    path = f"{board}/cards/{card}/comments"
    assert client.post(path, headers=owner, files={"body": (None, "   ")}).status_code == 422
    assert client.post(path, headers=owner, files={
        "photo": ("fake.png", b"<svg></svg>", "image/png"),
    }).status_code == 415
    assert client.post(path, headers=owner, files={
        "photo": ("big.png", b"0" * (5 * 1024 * 1024 + 1), "image/png"),
    }).status_code == 413
    assert client.get(path, headers=owner).json() == []

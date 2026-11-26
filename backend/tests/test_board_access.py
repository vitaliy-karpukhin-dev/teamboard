import pytest


@pytest.fixture
def board_access(client, make_user):
    owner_id, owner = make_user("owner@example.com")
    member_id, member = make_user("member@example.com")
    outsider_id, outsider = make_user("outsider@example.com")
    response = client.post("/boards", headers=owner, json={"title": "Projekt"})
    assert response.status_code == 201
    path = f"/boards/{response.json()['id']}"
    added = client.post(f"{path}/members", headers=owner, json={"email": "Member@example.com"})
    assert added.status_code == 201
    assert added.json() == {"user_id": member_id, "email": "member@example.com", "role": "member"}
    return path, (owner_id, owner), (member_id, member), (outsider_id, outsider)


def test_member_can_read_but_cannot_manage_board_or_members(client, board_access):
    path, (owner_id, _), (member_id, member), _ = board_access
    board = client.get(path, headers=member)
    assert board.status_code == 200
    assert client.get("/boards", headers=member).json() == [board.json()]

    members = client.get(f"{path}/members", headers=member)
    assert members.status_code == 200
    assert {item["user_id"]: item["role"] for item in members.json()} == {
        owner_id: "owner",
        member_id: "member",
    }
    assert client.put(path, headers=member, json={"title": "New title"}).status_code == 403
    assert client.delete(path, headers=member).status_code == 403
    assert client.post(
        f"{path}/members", headers=member, json={"email": "outsider@example.com"}
    ).status_code == 403
    assert client.delete(f"{path}/members/{member_id}", headers=member).status_code == 403


def test_outsider_gets_404(client, board_access):
    path, (_, owner), (member_id, _), (_, outsider) = board_access
    columns = f"{path}/columns"
    cards = f"{path}/cards"
    column = client.post(columns, headers=owner, json={"title": "Offen", "position": 0}).json()
    card_input = {"column_id": column["id"], "title": "Aufgabe", "position": 0}
    card = client.post(cards, headers=owner, json=card_input).json()
    for endpoint in (
        path, f"{path}/members", columns, f"{columns}/{column['id']}", cards, f"{cards}/{card['id']}"
    ):
        assert client.get(endpoint, headers=outsider).status_code == 404
    assert client.get("/boards", headers=outsider).json() == []
    assert client.delete(path, headers=outsider).status_code == 404
    assert client.delete(f"{path}/members/{member_id}", headers=outsider).status_code == 404
    assert client.post(cards, headers=outsider, json=card_input).status_code == 404


def test_owner_manages_members_and_board(client, board_access):
    path, (owner_id, owner), (member_id, member), _ = board_access
    members = f"{path}/members"
    assert client.post(
        members, headers=owner, json={"email": "unregistered@example.com"}
    ).status_code == 404
    assert client.post(
        members, headers=owner, json={"email": "member@example.com"}
    ).status_code == 409
    assert client.delete(f"{members}/{owner_id}", headers=owner).status_code == 403
    assert client.delete(f"{members}/{member_id}", headers=owner).status_code == 204
    assert client.get(path, headers=member).status_code == 404

    updated = client.put(path, headers=owner, json={"title": "Neuer Titel"})
    assert updated.status_code == 200
    assert updated.json()["title"] == "Neuer Titel"
    assert client.delete(path, headers=owner).status_code == 204
    assert client.get(path, headers=owner).status_code == 404


def test_member_can_manage_columns_and_move_cards(client, board_access):
    path, _, (_, member), _ = board_access
    columns = f"{path}/columns"
    cards = f"{path}/cards"

    def add_column(title: str) -> int:
        response = client.post(columns, headers=member, json={"title": title, "position": 99})
        assert response.status_code == 201
        return response.json()["id"]

    source_id = add_column("Offen")
    target_id = add_column("Fertig")
    target_path = f"{columns}/{target_id}"
    reordered = client.put(target_path, headers=member, json={"title": "Erledigt", "position": 0})
    assert reordered.status_code == 200
    assert client.get(target_path, headers=member).json()["title"] == "Erledigt"
    assert [item["id"] for item in client.get(columns, headers=member).json()] == [target_id, source_id]

    payload = {"title": "Aufgabe", "description": "Details", "column_id": source_id, "position": 0}
    created = client.post(cards, headers=member, json=payload)
    assert created.status_code == 201
    card_id = created.json()["id"]
    card_path = f"{cards}/{card_id}"
    assert client.post(cards, headers=member, json={**payload, "position": 1}).status_code == 201
    assert client.post(cards, headers=member, json={**payload, "column_id": target_id}).status_code == 201

    moved = client.put(card_path, headers=member, json={**payload, "column_id": target_id, "title": "Neu"})
    assert moved.status_code == 200
    assert client.get(card_path, headers=member).json() == {
        **payload, "id": card_id, "column_id": target_id, "title": "Neu", "subcard_count": 0
    }
    assert [(item["column_id"], item["position"]) for item in client.get(cards, headers=member).json()] == [
        (target_id, 0), (target_id, 1), (source_id, 0)
    ]
    assert client.delete(card_path, headers=member).status_code == 204
    assert client.get(card_path, headers=member).status_code == 404
    assert client.delete(target_path, headers=member).status_code == 204
    assert [item["column_id"] for item in client.get(cards, headers=member).json()] == [source_id]


def test_card_cannot_move_to_another_board(client, board_access):
    path, _, (_, member), _ = board_access
    other_board = client.post("/boards", headers=member, json={"title": "Other"}).json()
    other_column = client.post(
        f"/boards/{other_board['id']}/columns", headers=member, json={"title": "Other", "position": 0}
    ).json()
    column = client.post(
        f"{path}/columns", headers=member, json={"title": "Offen", "position": 0}
    ).json()
    data = {"title": "Aufgabe", "column_id": column["id"], "position": 0}
    card = client.post(f"{path}/cards", headers=member, json=data).json()
    endpoint = f"{path}/cards/{card['id']}"
    response = client.put(endpoint, headers=member, json={**data, "column_id": other_column["id"]})
    assert response.status_code == 404
    assert client.get(endpoint, headers=member).json()["column_id"] == column["id"]

from io import BytesIO

from PIL import Image


def test_subcard_lifecycle_and_photo_access(client, make_user):
    _, owner = make_user("subcard-owner@example.com")
    _, member = make_user("subcard-member@example.com")
    _, outsider = make_user("subcard-outsider@example.com")
    board = client.post("/boards", headers=owner, json={"title": "Bruges"}).json()["id"]
    base = f"/boards/{board}"
    joined = client.post(
        f"{base}/members", headers=owner, json={"email": "subcard-member@example.com"},
    )
    assert joined.status_code == 201
    column = client.post(
        f"{base}/columns", headers=owner, json={"title": "Places", "position": 0},
    ).json()["id"]
    parent = client.post(
        f"{base}/cards", headers=owner, json={"title": "Market", "position": 0, "column_id": column},
    ).json()
    assert parent["subcard_count"] == 0
    path = f"{base}/cards/{parent['id']}/subcards"
    upload = BytesIO()
    Image.new("RGB", (4, 3), "blue").save(upload, "PNG")
    png = upload.getvalue()
    fields = {"title": (None, "Market Square"), "description": (None, "Things to see")}
    created = client.post(path, headers=member, files={**fields, "photo": ("square.png", png, "image/png")})
    assert created.status_code == 201, created.text
    item = created.json()
    assert item["has_photo"]
    assert client.get(path, headers=owner).json() == [item]
    assert client.get(f"{base}/cards", headers=member).json()[0]["subcard_count"] == 1

    detail = f"{path}/{item['id']}"
    assert client.get(detail, headers=owner).json() == item
    photo = client.get(f"{detail}/photo", headers=member)
    assert photo.content == png
    assert photo.headers["content-type"] == "image/png"
    assert client.get(f"{detail}/photo", headers=outsider).status_code == 404
    assert client.post(path, headers=outsider, files=fields).status_code == 404
    assert client.put(detail, headers=outsider, files=fields).status_code == 404
    assert client.delete(detail, headers=outsider).status_code == 404
    assert client.post(path, headers=member, files={
        **fields, "photo": ("invalid.png", b"invalid", "image/png"),
    }).status_code == 415

    renamed = client.put(detail, headers=member, files={"title": (None, "Markt")}).json()
    assert renamed["title"] == "Markt"
    assert renamed["photo_version"] == item["photo_version"]
    cleared = client.put(
        detail, headers=owner, files={"title": (None, "Markt"), "remove_photo": (None, "true")},
    ).json()
    assert not cleared["has_photo"]
    assert cleared["photo_version"] > renamed["photo_version"]
    assert client.get(f"{detail}/photo", headers=member).status_code == 404
    assert client.delete(detail, headers=member).status_code == 204
    assert client.get(f"{base}/cards/{parent['id']}", headers=owner).json()["subcard_count"] == 0

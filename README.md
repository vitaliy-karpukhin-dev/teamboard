# TeamBoard

Start the local development stack with Docker Compose.

```sh
docker compose up
```

The frontend is available at http://localhost:5173 and the API documentation at
http://localhost:8000/docs. The API applies database migrations on startup.

By default, the API generates a signing secret on startup, so restarting it
invalidates existing tokens. Set `JWT_SECRET` in your shell or in a root `.env`
file to keep tokens valid across restarts.

## REST API

Register with `POST /auth/register` and log in with `POST /auth/login`. Both
accept a JSON object with `email` and `password`. Send the returned access token
as `Authorization: Bearer <token>` on requests to `/boards`.

| Resource | Endpoints |
| --- | --- |
| Boards | `GET /boards`, `POST /boards`, `GET /boards/{board_id}`, `PUT /boards/{board_id}`, `DELETE /boards/{board_id}` |
| Members | `GET /boards/{board_id}/members`, `POST /boards/{board_id}/members`, `DELETE /boards/{board_id}/members/{user_id}` |
| Columns | `GET` and `POST` on `/boards/{board_id}/columns`, `GET`, `PUT`, and `DELETE` on `/boards/{board_id}/columns/{column_id}` |
| Cards | `GET` and `POST` on `/boards/{board_id}/cards`, `GET`, `PUT`, and `DELETE` on `/boards/{board_id}/cards/{card_id}` |

Creating a board grants the creator the `owner` role. Owners can update or
delete the board and add or remove members. A new member must already have an
account. Supply their `email` when adding them. The owner cannot be removed.
Both roles can read the board and its members and manage columns and cards.
Users outside the board receive `404` on board-specific requests.

Use a zero-based `position` in column and card requests. Positions beyond the
end append the item. To move a card, send its new `column_id` and `position`
with its `title` and `description` in the `PUT` request. The destination
column must belong to the same board.

## Live updates and comments

Open the same board with two member accounts to see changes to columns, cards
and open comment threads as they happen. The frontend subscribes to
`/boards/{board_id}/events` through its proxy, sends the JWT as the first
WebSocket message and refreshes via REST when it receives `sync`. Compose
configures Redis through `REDIS_URL`.

Open an existing card to add a comment or attach one JPG, PNG or WebP photo
up to 5 MB. Photos are stored with comments in PostgreSQL and are available
only to current members of the board. The comments API uses
`GET /boards/{board_id}/cards/{card_id}/comments` to list comments and
`POST` on the same path to add a comment with multipart fields `body`
and/or `photo`. Fetch a photo with `GET .../comments/{comment_id}/photo`
using the same Bearer token as for the board.

## Tests

From the repository root with Python 3.11 or later:

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -e './backend[test]'
pytest backend/tests
```

Tests use in-memory SQLite by default. To run the same suite on PostgreSQL,
export `TEST_DATABASE_URL` to a dedicated empty test database and migrate it first.

```sh
DATABASE_URL="$TEST_DATABASE_URL" alembic -c backend/alembic.ini upgrade head
pytest backend/tests
```

# TeamBoard

TeamBoard is a collaborative Kanban app with a German interface. Create a board,
organize cards in columns, and work with other board members in real time. Cards
keep their full description, discussion, and subcards together while the board
shows a compact preview.

![Kanban board for a renovation project with two columns and cards](docs/screenshots/02-kanban-board.png)

## Features

- **Boards and membership** — register or sign in, create boards, and add existing
  users by email. Boards are visible to their members.
- **Kanban workflow** — create, edit, and delete columns and cards. Drag columns
  to reorder them and move cards within or between columns on the same board.
  The edit form also lets you set a card’s column and position.
- **Card details** — open a card to read its full description and discussion.
  The board preview shows up to two lines of description and the subcard count.
- **Subcards** — give each subtask its own page, description, and optional JPG,
  PNG, or WebP photo up to 5 MB. Click the preview to see the full image.
- **Comments** — write text comments inside a card. Consecutive blank lines
  from pasted text collapse to one paragraph break.
- **Live collaboration** — board changes and open discussions refresh across
  connected sessions. The frontend reconnects and refreshes the board after a
  connection interruption.

| Action | Owner | Member |
| --- | :---: | :---: |
| Read the board and view its members | ✓ | ✓ |
| Manage columns, cards, and subcards | ✓ | ✓ |
| Read and post comments | ✓ | ✓ |
| Rename or delete the board | ✓ | |
| Add or remove members | ✓ | |

Any signed-in user can create a board and becomes its owner. Owners cannot be
removed from their board. A board-specific request from an authenticated
non-member returns `404`.

## Screenshots

| Sign-in | Empty board |
| --- | --- |
| ![German sign-in form with a Kanban illustration](docs/screenshots/01-sign-in.png) | ![New board with a prompt to add its first column](docs/screenshots/05-empty-board.png) |

| Card details and comments | Subcard with a photo |
| --- | --- |
| ![Full-screen card details with a subcard list and discussion](docs/screenshots/03-card-details.png) | ![Subcard detail page with its description and photo side by side](docs/screenshots/04-subcard-details.png) |

| Board members |
| --- |
| ![Board membership view with an email field and the current owner](docs/screenshots/06-board-members.png) |

## Run locally

With Docker and Docker Compose available, run this from the repository root:

```sh
docker compose up --build
```

| Service | Purpose | Local URL |
| --- | --- | --- |
| `frontend` | React app served by Vite | [TeamBoard](http://localhost:5173) |
| `api` | FastAPI app and WebSocket endpoint | [OpenAPI docs](http://localhost:8000/docs) |
| `db` | PostgreSQL data and photo storage | Internal to Compose |
| `redis` | Board update notifications | Internal to Compose |

The API applies Alembic migrations on startup. PostgreSQL persists data in the
`postgres-data` volume. To keep JWTs valid across API restarts, set a stable,
random `JWT_SECRET` in your shell or a root `.env` file. Without it, the API
generates a new signing secret on each start.

To try collaboration, register two accounts using separate browser profiles
or a standard and a private window. In the first account, create a board and
add the second account under **Mitglieder**. Open the same board in both
sessions and move a card. Its position updates in both views.

## Architecture

- **Frontend** — React and TypeScript with Vite, dnd-kit for drag and drop, and a
  same-origin proxy for REST and WebSocket requests.
- **Backend** — FastAPI with SQLAlchemy 2, Alembic, PostgreSQL, JWT bearer
  authentication, and Argon2 password hashing.
- **Live updates** — after a successful database commit, the API publishes a
  board-scoped notification through Redis Pub/Sub. The WebSocket endpoint
  checks the current membership before it sends a sync message. The browser
  then reloads the relevant data via REST.
- **Storage** — PostgreSQL stores boards, members, columns, cards, comments,
  subcards, and their photo data. Photo endpoints check board membership.

### Repository structure

```text
TeamBoard/
├── backend/
│   ├── app/
│   │   ├── api/              # Auth, REST resources, membership and WebSocket routes
│   │   ├── main.py           # FastAPI application and router registration
│   │   ├── models.py         # SQLAlchemy models
│   │   ├── schemas.py        # API request and response schemas
│   │   ├── events.py         # Board-scoped Redis notifications
│   │   └── photos.py         # Photo upload validation and responses
│   ├── alembic/versions/     # Database migrations
│   ├── tests/                # Auth, access, live updates, comments and subcards
│   ├── Dockerfile
│   └── pyproject.toml
├── frontend/
│   ├── src/                  # Sign-in, boards, cards, subcards and comments
│   ├── vite.config.ts        # Local proxy for HTTP and WebSocket requests
│   └── Dockerfile
├── docs/screenshots/
├── docker-compose.yml
└── README.md
```

## API overview

For protected REST requests, use the access token returned by
`POST /auth/login` as `Authorization: Bearer <token>`. Explore request and
response schemas in the [OpenAPI docs](http://localhost:8000/docs).

| Resource | Collection and detail paths |
| --- | --- |
| Authentication | `POST /auth/register`, `POST /auth/login` |
| Boards | `/boards`, `/boards/{board_id}` |
| Members | `/boards/{board_id}/members`, `/boards/{board_id}/members/{user_id}` |
| Columns | `/boards/{board_id}/columns`, `/boards/{board_id}/columns/{column_id}` |
| Cards | `/boards/{board_id}/cards`, `/boards/{board_id}/cards/{card_id}` |
| Comments | `/boards/{board_id}/cards/{card_id}/comments` |
| Subcards | `/boards/{board_id}/cards/{card_id}/subcards`, `/boards/{board_id}/cards/{card_id}/subcards/{subcard_id}` |
| Live updates | WebSocket at `/boards/{board_id}/events`. Send the JWT as the first message. |

Column and card positions are zero-based. To move a card, send the destination
`column_id` and `position` together with its `title` and `description` in the
card’s `PUT` request. Subcard create and update requests use multipart form
data with `title`, optional `description`, and optional `photo`. The current
comment form sends text. The API still serves previously attached comment
photos.

## Verification

Run the backend suite from the repository root with Python 3.11 or newer:

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -e './backend[test]'
pytest backend/tests
```

The suite uses in-memory SQLite by default. To test PostgreSQL, export
`TEST_DATABASE_URL` for a dedicated test database, then run:

```sh
DATABASE_URL="$TEST_DATABASE_URL" alembic -c backend/alembic.ini upgrade head
pytest backend/tests
```

Build the frontend from the repository root:

```sh
npm --prefix frontend ci
npm --prefix frontend run build
```

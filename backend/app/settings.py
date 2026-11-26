import os
import secrets

DATABASE_URL = os.getenv(
    "DATABASE_URL", "postgresql+psycopg://teamboard:teamboard@localhost/teamboard"
)
JWT_SECRET = os.getenv("JWT_SECRET") or secrets.token_urlsafe(48)

REDIS_URL = os.getenv("REDIS_URL")

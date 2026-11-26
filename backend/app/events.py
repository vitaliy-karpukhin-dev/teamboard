import logging

from redis import Redis
from redis.backoff import NoBackoff
from redis.exceptions import RedisError
from redis.retry import Retry
from sqlalchemy.orm import Session

from app.settings import REDIS_URL

logger = logging.getLogger(__name__)
publisher = (
    Redis.from_url(REDIS_URL, socket_connect_timeout=1, socket_timeout=1, retry=Retry(NoBackoff(), 0))
    if REDIS_URL else None
)


def board_channel(board_id: int) -> str:
    return f"teamboard:board:{board_id}"


def commit_board_change(db: Session, board_id: int) -> None:
    db.commit()
    if publisher is not None:
        try:
            publisher.publish(board_channel(board_id), "changed")
        except RedisError:
            logger.warning("Could not publish change for board %s", board_id, exc_info=True)

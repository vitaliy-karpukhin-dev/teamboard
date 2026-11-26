import asyncio
from contextlib import suppress

import jwt
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.db import engine
from app.events import board_channel
from app.models import BoardMember
from app.schemas import ResourceId
from app.security import decode_token
from app.settings import REDIS_URL

router = APIRouter()
AUTH_TIMEOUT = 5
SYNC_INTERVAL = 15


def can_subscribe(token: str, board_id: int) -> bool:
    try:
        if len(token) > 4096:
            return False
        user_id = decode_token(token)
    except (jwt.InvalidTokenError, ValueError, TypeError):
        return False
    with Session(engine) as session:
        return session.get(BoardMember, (board_id, user_id)) is not None


@router.websocket("/boards/{board_id}/events")
async def board_events(socket: WebSocket, board_id: ResourceId) -> None:
    await socket.accept()
    try:
        message = await asyncio.wait_for(socket.receive(), timeout=AUTH_TIMEOUT)
        if message["type"] == "websocket.disconnect":
            return
        token = message.get("text")
        if token is None or not await run_in_threadpool(can_subscribe, token, board_id):
            await socket.close(1008)
            return
        if REDIS_URL is None:
            await socket.close(1013)
            return

        async with Redis.from_url(REDIS_URL, socket_connect_timeout=2) as redis, redis.pubsub() as stream:
            await stream.subscribe(board_channel(board_id))
            ack = await stream.get_message(timeout=2)
            if not ack or ack["type"] != "subscribe":
                await socket.close(1013)
                return

            receiver = asyncio.create_task(socket.receive())
            try:
                loop = asyncio.get_running_loop()
                next_sync = 0.0
                changed = False
                while not receiver.done():
                    if changed or loop.time() >= next_sync:
                        if not await run_in_threadpool(can_subscribe, token, board_id):
                            await socket.close(1008)
                            return
                        await socket.send_text("sync")
                        next_sync = loop.time() + SYNC_INTERVAL
                    message = await stream.get_message(timeout=1)
                    changed = bool(message and message["type"] == "message")
                if receiver.result()["type"] != "websocket.disconnect":
                    await socket.close(1008)
            finally:
                receiver.cancel()
                with suppress(asyncio.CancelledError):
                    await receiver
    except TimeoutError:
        await socket.close(1008)
    except RedisError:
        with suppress(WebSocketDisconnect, RuntimeError):
            await socket.close(1013)
    except WebSocketDisconnect:
        pass

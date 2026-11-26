from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from io import BytesIO

from fastapi import HTTPException, Request, Response
from PIL import Image
from starlette.datastructures import FormData, UploadFile
from starlette.formparsers import MultiPartException, MultiPartParser

MAX_PHOTO_BYTES = 5 * 1024 * 1024
PHOTO_TYPES = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp"}


class UploadTooLarge(MultiPartException):
    pass


async def bounded_upload(request: Request) -> AsyncIterator[bytes]:
    remaining = MAX_PHOTO_BYTES + 32 * 1024
    async for chunk in request.stream():
        remaining -= len(chunk)
        if remaining < 0:
            raise UploadTooLarge("Photo is too large")
        yield chunk


@asynccontextmanager
async def photo_form(request: Request, max_fields: int) -> AsyncIterator[FormData]:
    if request.headers.get("content-type", "").split(";", 1)[0].lower() != "multipart/form-data":
        raise HTTPException(415, "Expected multipart form data")
    try:
        form = await MultiPartParser(
            request.headers, bounded_upload(request), max_files=1, max_fields=max_fields,
        ).parse()
    except UploadTooLarge:
        raise HTTPException(413, "Photo is too large") from None
    except MultiPartException:
        raise HTTPException(422, "Invalid photo upload") from None
    try:
        yield form
    finally:
        await form.close()


async def photo_bytes(file: UploadFile | None) -> bytes | None:
    if file is None:
        return None
    data = await file.read(MAX_PHOTO_BYTES + 1)
    if len(data) > MAX_PHOTO_BYTES:
        raise HTTPException(413, "Photo is too large")
    return data


def validate_photo(data: bytes) -> str:
    try:
        with Image.open(BytesIO(data), formats=list(PHOTO_TYPES)) as image:
            if image.width * image.height > 25_000_000:
                raise HTTPException(422, "Photo dimensions are too large")
            content_type = PHOTO_TYPES[image.format]
            image.load()
    except (OSError, SyntaxError, ValueError, Image.DecompressionBombError):
        raise HTTPException(415, "Unsupported or invalid photo") from None
    return content_type


def photo_response(data: bytes, content_type: str) -> Response:
    return Response(
        data,
        media_type=content_type,
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
    )

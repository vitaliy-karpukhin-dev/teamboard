from typing import Annotated

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StringConstraints

from app.models import Role

Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Position = Annotated[int, Field(ge=0, le=2_147_483_647)]
ResourceId = Annotated[int, Field(gt=0, le=2_147_483_647)]


class Credentials(BaseModel):
    email: EmailStr
    password: Annotated[str, Field(min_length=8, max_length=128)]


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: EmailStr


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class BoardInput(BaseModel):
    title: Title


class BoardResponse(BoardInput):
    model_config = ConfigDict(from_attributes=True)

    id: int


class MemberInput(BaseModel):
    email: EmailStr


class MemberResponse(BaseModel):
    user_id: int
    email: EmailStr
    role: Role


class ColumnInput(BoardInput):
    position: Position


class ColumnResponse(ColumnInput):
    model_config = ConfigDict(from_attributes=True)

    id: int
    board_id: int


class CardInput(ColumnInput):
    column_id: ResourceId
    description: str = ""


class CardResponse(CardInput):
    model_config = ConfigDict(from_attributes=True)

    id: int
    subcard_count: int

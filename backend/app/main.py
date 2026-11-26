from fastapi import FastAPI

from app.api import auth, boards, cards, columns, comments, members, realtime

app = FastAPI(title="TeamBoard")
app.include_router(auth.router)
app.include_router(boards.router)
app.include_router(members.router)
app.include_router(columns.router)
app.include_router(cards.router)
app.include_router(realtime.router)
app.include_router(comments.router)

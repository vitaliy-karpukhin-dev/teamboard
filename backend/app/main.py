from fastapi import FastAPI

from app.api import auth

app = FastAPI(title="TeamBoard")
app.include_router(auth.router)

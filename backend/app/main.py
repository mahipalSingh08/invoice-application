# Filename: main.py
# Project: Invoice Application
# Author: Mahipal Singh
# Website: https://www.mahipal.tech/
# Purpose: FastAPI application entrypoint configuring CORS, lifespan index setup, API routers, and health check.

from contextlib import asynccontextmanager
from typing import Any

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pymongo.database import Database

from app.config import get_settings
from app.database import close_mongo_client, ensure_indexes, get_db
from app.routers import (
    auth_router,
    bills_router,
    business_router,
    expenses_router,
    items_router,
    parties_router,
    payments_router,
    reports_router,
)


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Ensure MongoDB indexes on startup and close client on shutdown."""
    try:
        db = get_db()
        ensure_indexes(db)
    except Exception:
        # Allow health checks and tests to boot even if Atlas is unreachable at import time
        pass
    yield
    close_mongo_client()


settings = get_settings()

app = FastAPI(
    title="Vyapar-Style Single-Shop Billing API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list or ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router.router)
app.include_router(business_router.router)
app.include_router(parties_router.router)
app.include_router(items_router.router)
app.include_router(bills_router.router)
app.include_router(expenses_router.router)
app.include_router(payments_router.router)
app.include_router(reports_router.router)


@app.get("/api/health")
def health_check(db: Database = Depends(get_db)) -> dict[str, Any]:
    """Lightweight health check endpoint for Render & frontend cold-start detection."""
    db_ok = True
    try:
        db.command("ping")
    except Exception:
        db_ok = False
    return {"status": "ok", "database": "connected" if db_ok else "unavailable"}

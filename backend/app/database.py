# Filename: database.py
# Project: Invoice Application
# Author: Mahipal Singh
# Website: https://www.mahipal.tech/
# Purpose: MongoDB client lifecycle, index initialization, ObjectId parsing, and JSON document serialization helpers.

from typing import Any
from bson import ObjectId
from bson.errors import InvalidId
from fastapi import HTTPException, status
from pymongo import ASCENDING, DESCENDING, MongoClient
from pymongo.database import Database

from app.config import get_settings

_client: MongoClient | None = None
_override_db: Database | None = None


def set_db_override(db: Database | None) -> None:
    """Override database instance (used in automated tests)."""
    global _override_db
    _override_db = db


def get_mongo_client() -> MongoClient:
    """Get or create singleton MongoClient."""
    global _client
    if _client is None:
        settings = get_settings()
        _client = MongoClient(settings.mongodb_uri, serverSelectionTimeoutMS=5000)
    return _client


def get_db() -> Database:
    """FastAPI dependency returning active MongoDB database."""
    if _override_db is not None:
        return _override_db
    settings = get_settings()
    return get_mongo_client()[settings.mongodb_db_name]


def close_mongo_client() -> None:
    """Close singleton MongoClient on application shutdown."""
    global _client
    if _client is not None:
        _client.close()
        _client = None


def ensure_indexes(db: Database) -> None:
    """Create indexes required for fast queries and unique constraints."""
    db.users.create_index([("username", ASCENDING)], unique=True)
    db.parties.create_index([("type", ASCENDING), ("name", ASCENDING)])
    db.items.create_index([("name", ASCENDING)])
    db.items.create_index([("sku", ASCENDING)])
    db.bills.create_index(
        [("direction", ASCENDING), ("is_gst", ASCENDING), ("bill_no", ASCENDING)],
        unique=True,
    )
    db.bills.create_index([("direction", ASCENDING), ("bill_date", DESCENDING)])
    db.bills.create_index([("financial_year", ASCENDING), ("direction", ASCENDING)])
    db.bills.create_index([("party_id", ASCENDING), ("bill_date", DESCENDING)])
    db.stock_movements.create_index([("item_id", ASCENDING), ("date", DESCENDING)])
    db.expenses.create_index([("expense_date", DESCENDING), ("category", ASCENDING)])
    db.payments.create_index([("party_id", ASCENDING), ("payment_date", DESCENDING)])
    db.payments.create_index([("bill_id", ASCENDING)])


def parse_object_id(id_str: str, label: str = "ID") -> ObjectId:
    """Parse string into Mongo ObjectId or raise 400 HTTPException."""
    try:
        return ObjectId(id_str)
    except (InvalidId, TypeError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid {label}: {id_str}",
        ) from exc


def serialize_doc(doc: dict[str, Any] | None) -> dict[str, Any] | None:
    """Convert Mongo ObjectId fields recursively to strings for JSON output."""
    if doc is None:
        return None
    out: dict[str, Any] = {}
    for key, val in doc.items():
        target_key = "id" if key == "_id" else key
        if isinstance(val, ObjectId):
            out[target_key] = str(val)
        elif isinstance(val, list):
            out[target_key] = [
                serialize_doc(item) if isinstance(item, dict) else (str(item) if isinstance(item, ObjectId) else item)
                for item in val
            ]
        elif isinstance(val, dict):
            out[target_key] = serialize_doc(val)
        else:
            out[target_key] = val
    return out

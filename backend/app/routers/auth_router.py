# Filename: auth_router.py
# Project: Invoice Application
# Author: Mahipal Singh
# Website: https://www.mahipal.tech/
# Purpose: Endpoints for initial single-shop admin setup, login, current profile, and viewer user management.

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pymongo.database import Database

from app.auth import (
    create_access_token,
    get_current_user,
    hash_password,
    require_admin,
    verify_password,
)
from app.database import get_db, serialize_doc
from app.models.schemas import (
    LoginRequest,
    SetupShopRequest,
    ViewerCreateRequest,
    ViewerUpdateRequest,
)
from app.utils.gst import INDIAN_STATES

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.get("/status")
def auth_status(db: Database = Depends(get_db)) -> dict[str, Any]:
    """Check whether the single-shop admin account has been set up."""
    admin_exists = db.users.count_documents({"role": "admin"}) > 0
    return {"initialized": admin_exists}


@router.post("/setup", status_code=status.HTTP_201_CREATED)
def setup_shop(payload: SetupShopRequest, db: Database = Depends(get_db)) -> dict[str, Any]:
    """Create initial shop admin user and shop settings (allowed only once)."""
    if db.users.count_documents({"role": "admin"}) > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Shop is already initialized. Please sign in.",
        )
    if payload.state_code not in INDIAN_STATES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid Indian state code: {payload.state_code}",
        )

    now = datetime.now(timezone.utc)
    username = payload.username.strip().lower()
    user_doc = {
        "username": username,
        "password_hash": hash_password(payload.password),
        "full_name": payload.full_name.strip(),
        "role": "admin",
        "is_active": True,
        "created_at": now,
    }
    res = db.users.insert_one(user_doc)

    business_doc = {
        "shop_name": payload.shop_name.strip(),
        "gstin": payload.gstin.strip().upper(),
        "state_code": payload.state_code,
        "phone": payload.phone.strip(),
        "email": payload.email.strip(),
        "address": payload.address.strip(),
        "gst_out_prefix": "INV",
        "non_gst_out_prefix": "BILL",
        "bill_in_prefix": "PUR",
        "bank_details": "",
        "upi_id": "",
        "terms_and_conditions": "Thanks for doing business with us!",
        "counters": {},
        "updated_at": now,
    }
    db.business_settings.insert_one(business_doc)

    user_id = str(res.inserted_id)
    token = create_access_token(user_id=user_id, username=username, role="admin")
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user_id,
            "username": username,
            "full_name": user_doc["full_name"],
            "role": "admin",
            "is_active": True,
        },
    }


@router.post("/login")
def login(payload: LoginRequest, db: Database = Depends(get_db)) -> dict[str, Any]:
    """Authenticate admin or report-viewer user."""
    username = payload.username.strip().lower()
    user = db.users.find_one({"username": username})
    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password.",
        )
    if not user.get("is_active", True):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been disabled by the shop admin.",
        )

    user_id = str(user["_id"])
    token = create_access_token(user_id=user_id, username=user["username"], role=user["role"])
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user_id,
            "username": user["username"],
            "full_name": user.get("full_name", user["username"]),
            "role": user["role"],
            "is_active": user.get("is_active", True),
        },
    }


@router.get("/me")
def get_me(current_user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    """Return currently authenticated user profile."""
    return {"user": current_user}


@router.get("/users")
def list_users(
    _: dict[str, Any] = Depends(require_admin),
    db: Database = Depends(get_db),
) -> list[dict[str, Any]]:
    """List shop users (admin and viewer) for admin management."""
    users = list(db.users.find({}, {"password_hash": 0}).sort("role", 1))
    return [serialize_doc(u) for u in users if u is not None]


@router.post("/viewer", status_code=status.HTTP_201_CREATED)
def create_viewer(
    payload: ViewerCreateRequest,
    _: dict[str, Any] = Depends(require_admin),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Create the report-only viewer user (at most one viewer account)."""
    if db.users.count_documents({"role": "viewer"}) > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Report viewer account already exists. Update it instead.",
        )
    username = payload.username.strip().lower()
    if db.users.find_one({"username": username}):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Username is already taken.",
        )
    doc = {
        "username": username,
        "password_hash": hash_password(payload.password),
        "full_name": payload.full_name.strip(),
        "role": "viewer",
        "is_active": True,
        "created_at": datetime.now(timezone.utc),
    }
    res = db.users.insert_one(doc)
    created = db.users.find_one({"_id": res.inserted_id}, {"password_hash": 0})
    result = serialize_doc(created)
    assert result is not None
    return result


@router.patch("/viewer")
def update_viewer(
    payload: ViewerUpdateRequest,
    _: dict[str, Any] = Depends(require_admin),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Update viewer display name, password, or active status."""
    viewer = db.users.find_one({"role": "viewer"})
    if not viewer:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Report viewer account has not been created yet.",
        )
    updates: dict[str, Any] = {}
    if payload.full_name is not None:
        updates["full_name"] = payload.full_name.strip()
    if payload.password is not None:
        updates["password_hash"] = hash_password(payload.password)
    if payload.is_active is not None:
        updates["is_active"] = payload.is_active

    if updates:
        db.users.update_one({"_id": viewer["_id"]}, {"$set": updates})
    updated = db.users.find_one({"_id": viewer["_id"]}, {"password_hash": 0})
    result = serialize_doc(updated)
    assert result is not None
    return result

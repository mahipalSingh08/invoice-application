# Filename: business_router.py
# Project: Invoice Application
# Author: Mahipal Singh
# Website: https://www.mahipal.tech/
# Purpose: Endpoints for reading/updating shop profile, GSTIN, prefixes, and exporting full JSON backups.

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pymongo.database import Database

from app.auth import get_current_user, require_admin
from app.database import get_db, serialize_doc
from app.models.schemas import BusinessUpdateRequest
from app.utils.gst import INDIAN_STATES

router = APIRouter(prefix="/api/business", tags=["business"])


@router.get("")
def get_business_settings(
    _: dict[str, Any] = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Get shop profile and Indian state code list."""
    doc = db.business_settings.find_one({})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Business settings not initialized.")
    serialized = serialize_doc(doc)
    assert serialized is not None
    serialized["states"] = INDIAN_STATES
    return serialized


@router.put("")
def update_business_settings(
    payload: BusinessUpdateRequest,
    _: dict[str, Any] = Depends(require_admin),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Update shop GSTIN, state code, prefixes, and bank/terms details (admin only)."""
    if payload.state_code not in INDIAN_STATES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid state code: {payload.state_code}",
        )
    doc = db.business_settings.find_one({})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Business settings not initialized.")

    updates = {
        "shop_name": payload.shop_name.strip(),
        "gstin": payload.gstin.strip().upper(),
        "state_code": payload.state_code,
        "phone": payload.phone.strip(),
        "email": payload.email.strip(),
        "address": payload.address.strip(),
        "gst_out_prefix": payload.gst_out_prefix.strip().upper(),
        "non_gst_out_prefix": payload.non_gst_out_prefix.strip().upper(),
        "bill_in_prefix": payload.bill_in_prefix.strip().upper(),
        "bank_details": payload.bank_details.strip(),
        "upi_id": payload.upi_id.strip(),
        "terms_and_conditions": payload.terms_and_conditions.strip(),
        "updated_at": datetime.now(timezone.utc),
    }
    db.business_settings.update_one({"_id": doc["_id"]}, {"$set": updates})
    updated = db.business_settings.find_one({"_id": doc["_id"]})
    serialized = serialize_doc(updated)
    assert serialized is not None
    serialized["states"] = INDIAN_STATES
    return serialized


@router.get("/backup")
def export_backup(
    _: dict[str, Any] = Depends(require_admin),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Export full shop data backup as JSON (admin only)."""
    collections = ["business_settings", "parties", "items", "bills", "expenses", "payments", "stock_movements"]
    backup: dict[str, Any] = {"exported_at": datetime.now(timezone.utc).isoformat()}
    for name in collections:
        docs = list(db[name].find({}))
        backup[name] = [serialize_doc(d) for d in docs if d is not None]
    return backup

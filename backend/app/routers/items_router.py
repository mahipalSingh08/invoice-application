# Filename: items_router.py
# Project: Invoice Application
# Author: Mahipal Singh
# Website: https://www.mahipal.tech/
# Purpose: Endpoints for inventory item CRUD, low-stock filtering, manual stock adjustments, and movement logs.

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pymongo.database import Database

from app.auth import get_current_user, require_admin
from app.database import get_db, parse_object_id, serialize_doc
from app.models.schemas import ItemCreate, ItemUpdate, StockAdjustRequest
from app.utils.gst import r2

router = APIRouter(prefix="/api/items", tags=["items"])


def enrich_item(doc: dict[str, Any]) -> dict[str, Any]:
    """Attach computed low-stock flag and stock valuation."""
    item = serialize_doc(doc)
    assert item is not None
    qty = float(item.get("stock_qty", 0.0))
    threshold = float(item.get("low_stock_threshold", 0.0))
    item["is_low_stock"] = qty <= threshold
    item["stock_value_purchase"] = r2(qty * float(item.get("purchase_price", 0.0)))
    item["stock_value_sale"] = r2(qty * float(item.get("sale_price", 0.0)))
    return item


@router.get("")
def list_items(
    q: str | None = Query(default=None),
    low_stock_only: bool = Query(default=False),
    _: dict[str, Any] = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> list[dict[str, Any]]:
    """List inventory items with optional search and low-stock filter."""
    filt: dict[str, Any] = {}
    if q and q.strip():
        regex = {"$regex": q.strip(), "$options": "i"}
        filt["$or"] = [{"name": regex}, {"sku": regex}, {"hsn_sac": regex}]

    docs = [enrich_item(d) for d in db.items.find(filt).sort("name", 1)]
    if low_stock_only:
        docs = [d for d in docs if d["is_low_stock"]]
    return docs


@router.post("", status_code=status.HTTP_201_CREATED)
def create_item(
    payload: ItemCreate,
    _: dict[str, Any] = Depends(require_admin),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Create a new inventory item and log opening stock movement if > 0."""
    now = datetime.now(timezone.utc)
    doc = {
        "name": payload.name.strip(),
        "sku": payload.sku.strip(),
        "hsn_sac": payload.hsn_sac.strip(),
        "unit": payload.unit.strip(),
        "purchase_price": r2(payload.purchase_price),
        "sale_price": r2(payload.sale_price),
        "gst_rate": r2(payload.gst_rate),
        "tax_inclusive": payload.tax_inclusive,
        "stock_qty": round(float(payload.stock_qty), 3),
        "low_stock_threshold": round(float(payload.low_stock_threshold), 3),
        "created_at": now,
        "updated_at": now,
    }
    res = db.items.insert_one(doc)
    if doc["stock_qty"] > 0:
        db.stock_movements.insert_one(
            {
                "item_id": res.inserted_id,
                "item_name": doc["name"],
                "movement_type": "opening",
                "qty_delta": doc["stock_qty"],
                "balance_after": doc["stock_qty"],
                "reason": "Opening stock",
                "ref_id": None,
                "date": now,
            }
        )
    created = db.items.find_one({"_id": res.inserted_id})
    assert created is not None
    return enrich_item(created)


@router.put("/{item_id}")
def update_item(
    item_id: str,
    payload: ItemUpdate,
    _: dict[str, Any] = Depends(require_admin),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Update item catalog properties (use /adjust for stock quantity changes)."""
    oid = parse_object_id(item_id, "item id")
    existing = db.items.find_one({"_id": oid})
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Item not found.")

    data = payload.model_dump(exclude_none=True)
    if "name" in data:
        data["name"] = data["name"].strip()
    for price_key in ("purchase_price", "sale_price", "gst_rate"):
        if price_key in data:
            data[price_key] = r2(data[price_key])
    data["updated_at"] = datetime.now(timezone.utc)

    db.items.update_one({"_id": oid}, {"$set": data})
    updated = db.items.find_one({"_id": oid})
    assert updated is not None
    return enrich_item(updated)


@router.delete("/{item_id}")
def delete_item(
    item_id: str,
    _: dict[str, Any] = Depends(require_admin),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Delete an item from the catalog (historical bills retain snapshots)."""
    oid = parse_object_id(item_id, "item id")
    existing = db.items.find_one({"_id": oid})
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Item not found.")
    db.items.delete_one({"_id": oid})
    return {"deleted": True, "id": item_id}


@router.post("/{item_id}/adjust")
def adjust_stock(
    item_id: str,
    payload: StockAdjustRequest,
    _: dict[str, Any] = Depends(require_admin),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Manually adjust stock quantity and record an audit movement."""
    oid = parse_object_id(item_id, "item id")
    existing = db.items.find_one({"_id": oid})
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Item not found.")

    current_qty = float(existing.get("stock_qty", 0.0))
    new_qty = round(current_qty + float(payload.qty_delta), 3)
    if new_qty < 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Stock cannot go below zero (current: {current_qty}, delta: {payload.qty_delta}).",
        )

    now = datetime.now(timezone.utc)
    db.items.update_one({"_id": oid}, {"$set": {"stock_qty": new_qty, "updated_at": now}})
    db.stock_movements.insert_one(
        {
            "item_id": oid,
            "item_name": existing["name"],
            "movement_type": "adjustment",
            "qty_delta": round(float(payload.qty_delta), 3),
            "balance_after": new_qty,
            "reason": payload.reason.strip(),
            "ref_id": None,
            "date": now,
        }
    )
    updated = db.items.find_one({"_id": oid})
    assert updated is not None
    return enrich_item(updated)


@router.get("/{item_id}/movements")
def list_item_movements(
    item_id: str,
    _: dict[str, Any] = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> list[dict[str, Any]]:
    """List stock movements for an item (newest first)."""
    oid = parse_object_id(item_id, "item id")
    docs = list(db.stock_movements.find({"item_id": oid}).sort("date", -1).limit(100))
    return [serialize_doc(d) for d in docs if d is not None]

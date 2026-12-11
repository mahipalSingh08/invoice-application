# Filename: bills_router.py
# Project: Invoice Application
# Author: Mahipal Singh
# Website: https://www.mahipal.tech/
# Purpose: Endpoints for Bill Out (sales) and Bill In (purchases) creation, listing, and stock/balance-reversing cancellation.

from datetime import datetime, time, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pymongo import ReturnDocument
from pymongo.database import Database

from app.auth import get_current_user, require_admin
from app.database import get_db, parse_object_id, serialize_doc
from app.models.schemas import BillCreate
from app.utils.fy import (
    get_financial_year,
    get_fy_date_range,
    get_fy_short,
    get_month_date_range,
    get_quarter,
    get_quarter_date_range,
)
from app.utils.gst import INDIAN_STATES, calculate_bill_totals, r2

router = APIRouter(prefix="/api/bills", tags=["bills"])


def _next_bill_number(db: Database, business: dict[str, Any], direction: str, is_gst: bool, fy: str) -> str:
    """Atomically increment per-FY sequence counter and format bill number."""
    if direction == "bill_out":
        prefix = business.get("gst_out_prefix", "INV") if is_gst else business.get("non_gst_out_prefix", "BILL")
        counter_key = f"bill_out_{'gst' if is_gst else 'nongst'}_{fy}"
    else:
        prefix = business.get("bill_in_prefix", "PUR")
        counter_key = f"bill_in_{fy}"

    updated = db.business_settings.find_one_and_update(
        {"_id": business["_id"]},
        {"$inc": {f"counters.{counter_key}": 1}},
        return_document=ReturnDocument.AFTER,
    )
    seq = int((updated or {}).get("counters", {}).get(counter_key, 1))
    return f"{prefix}-{get_fy_short(fy)}-{seq:04d}"


@router.get("")
def list_bills(
    direction: str | None = Query(default=None),
    is_gst: bool | None = Query(default=None),
    fy: str | None = Query(default=None),
    quarter: str | None = Query(default=None),
    year: int | None = Query(default=None),
    month: int | None = Query(default=None),
    bill_status: str | None = Query(default=None, alias="status"),
    party_id: str | None = Query(default=None),
    q: str | None = Query(default=None),
    _: dict[str, Any] = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> list[dict[str, Any]]:
    """List Bill Out (sales) and Bill In (purchases) with filters."""
    filt: dict[str, Any] = {}
    if direction in {"bill_out", "bill_in"}:
        filt["direction"] = direction
    if is_gst is not None:
        filt["is_gst"] = is_gst
    if bill_status in {"paid", "partial", "unpaid", "cancelled"}:
        filt["status"] = bill_status
    if party_id:
        filt["party_id"] = parse_object_id(party_id, "party id")

    try:
        if year is not None and month is not None:
            start_dt, end_dt = get_month_date_range(year, month)
            filt["bill_date"] = {"$gte": start_dt, "$lte": end_dt}
        elif fy and quarter:
            start_dt, end_dt = get_quarter_date_range(fy, quarter)
            filt["bill_date"] = {"$gte": start_dt, "$lte": end_dt}
        elif fy:
            start_dt, end_dt = get_fy_date_range(fy)
            filt["bill_date"] = {"$gte": start_dt, "$lte": end_dt}
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    if q and q.strip():
        regex = {"$regex": q.strip(), "$options": "i"}
        filt["$or"] = [{"bill_no": regex}, {"party_snapshot.name": regex}]

    docs = list(db.bills.find(filt).sort([("bill_date", -1), ("created_at", -1)]).limit(500))
    return [serialize_doc(d) for d in docs if d is not None]


@router.get("/{bill_id}")
def get_bill(
    bill_id: str,
    _: dict[str, Any] = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Get full bill details for A4 viewing and PDF generation."""
    oid = parse_object_id(bill_id, "bill id")
    bill = db.bills.find_one({"_id": oid})
    if not bill:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Bill not found.")
    result = serialize_doc(bill)
    assert result is not None
    return result


@router.post("", status_code=status.HTTP_201_CREATED)
def create_bill(
    payload: BillCreate,
    _: dict[str, Any] = Depends(require_admin),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Create a Bill Out (Sale) or Bill In (Purchase), updating stock and party balance."""
    business = db.business_settings.find_one({})
    if not business:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Business settings not initialized.")

    shop_state_code = business.get("state_code", "27")

    # Resolve party snapshot
    party_oid = None
    party_snapshot: dict[str, Any]
    if payload.party_id:
        party_oid = parse_object_id(payload.party_id, "party id")
        party = db.parties.find_one({"_id": party_oid})
        if not party:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Selected party not found.")
        party_snapshot = {
            "id": str(party["_id"]),
            "name": party["name"],
            "phone": party.get("phone", ""),
            "address": party.get("address", ""),
            "gstin": party.get("gstin", ""),
            "state_code": party.get("state_code", shop_state_code),
        }
    else:
        if payload.direction == "bill_in":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Supplier selection is required for Bill In (Purchases).",
            )
        party_snapshot = {
            "id": None,
            "name": (payload.party_name or "Walk-in Customer").strip() or "Walk-in Customer",
            "phone": "",
            "address": "",
            "gstin": "",
            "state_code": shop_state_code,
        }

    place_of_supply = payload.place_of_supply or party_snapshot["state_code"] or shop_state_code
    if place_of_supply not in INDIAN_STATES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid place of supply state code.")

    # Verify inventory items exist and have sufficient stock for bill_out
    resolved_lines: list[dict[str, Any]] = []
    stock_checks: list[tuple[Any, dict[str, Any], float]] = []
    requested_qty_by_item: dict[str, float] = {}

    for line in payload.line_items:
        line_dict = line.model_dump()
        if line.item_id:
            item_oid = parse_object_id(line.item_id, "item id")
            item_doc = db.items.find_one({"_id": item_oid})
            if not item_doc:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Inventory item not found: {line.name}",
                )
            key = str(item_oid)
            requested_qty_by_item[key] = requested_qty_by_item.get(key, 0.0) + float(line.qty)
            if payload.direction == "bill_out" and float(item_doc.get("stock_qty", 0.0)) < requested_qty_by_item[key]:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Insufficient stock for '{item_doc['name']}' (available: {item_doc.get('stock_qty', 0)}).",
                )
            stock_checks.append((item_oid, item_doc, float(line.qty)))
        resolved_lines.append(line_dict)

    calc = calculate_bill_totals(
        line_items=resolved_lines,
        shop_state_code=shop_state_code,
        place_of_supply=place_of_supply,
        is_gst=payload.is_gst,
        additional_charges=payload.additional_charges,
        apply_round_off=payload.apply_round_off,
    )

    grand_total = float(calc["grand_total"])
    paid_amount = r2(payload.paid_amount)
    if paid_amount > grand_total:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Paid amount ({paid_amount}) cannot exceed grand total ({grand_total}).",
        )
    if party_oid is None and paid_amount < grand_total:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Select a customer party for unpaid or partial credit bills.",
        )

    if grand_total == 0 or paid_amount >= grand_total:
        bill_status = "paid"
    elif paid_amount > 0:
        bill_status = "partial"
    else:
        bill_status = "unpaid"

    bill_dt = datetime.combine(payload.bill_date, time.min)
    fy = get_financial_year(payload.bill_date)
    quarter = get_quarter(payload.bill_date)
    bill_no = _next_bill_number(db, business, payload.direction, payload.is_gst, fy)
    now = datetime.now(timezone.utc)

    bill_doc = {
        "direction": payload.direction,
        "is_gst": payload.is_gst,
        "bill_no": bill_no,
        "financial_year": fy,
        "quarter": quarter,
        "bill_date": bill_dt,
        "party_id": party_oid,
        "party_snapshot": party_snapshot,
        "shop_snapshot": {
            "shop_name": business.get("shop_name", ""),
            "gstin": business.get("gstin", ""),
            "state_code": shop_state_code,
            "phone": business.get("phone", ""),
            "email": business.get("email", ""),
            "address": business.get("address", ""),
            "bank_details": business.get("bank_details", ""),
            "upi_id": business.get("upi_id", ""),
            "terms_and_conditions": business.get("terms_and_conditions", ""),
        },
        "place_of_supply": place_of_supply,
        "is_interstate": calc["is_interstate"],
        "line_items": calc["line_items"],
        "subtotal": calc["subtotal"],
        "discount_total": calc["discount_total"],
        "cgst_total": calc["cgst_total"],
        "sgst_total": calc["sgst_total"],
        "igst_total": calc["igst_total"],
        "tax_total": calc["tax_total"],
        "additional_charges": calc["additional_charges"],
        "round_off": calc["round_off"],
        "grand_total": grand_total,
        "initial_paid_amount": paid_amount,
        "paid_amount": paid_amount,
        "payment_mode": payload.payment_mode,
        "transaction_id": payload.transaction_id,
        "status": bill_status,
        "notes": (payload.notes or "").strip(),
        "created_at": now,
    }
    res = db.bills.insert_one(bill_doc)
    bill_oid = res.inserted_id

    # Update inventory and log stock movements
    for item_oid, _, qty in stock_checks:
        delta = -qty if payload.direction == "bill_out" else qty
        updated_item = db.items.find_one_and_update(
            {"_id": item_oid},
            {"$inc": {"stock_qty": delta}, "$set": {"updated_at": now}},
            return_document=ReturnDocument.AFTER,
        )
        if updated_item:
            db.stock_movements.insert_one(
                {
                    "item_id": item_oid,
                    "item_name": updated_item["name"],
                    "movement_type": payload.direction,
                    "qty_delta": round(delta, 3),
                    "balance_after": round(float(updated_item["stock_qty"]), 3),
                    "reason": f"{'Sale' if payload.direction == 'bill_out' else 'Purchase'} ({bill_no})",
                    "ref_id": bill_oid,
                    "date": bill_dt,
                }
            )

    # Update party net_balance for unpaid portion
    unpaid = r2(grand_total - paid_amount)
    if party_oid is not None and unpaid != 0:
        balance_delta = unpaid if payload.direction == "bill_out" else -unpaid
        db.parties.update_one(
            {"_id": party_oid},
            {"$inc": {"net_balance": balance_delta}, "$set": {"updated_at": now}},
        )

    created = db.bills.find_one({"_id": bill_oid})
    result = serialize_doc(created)
    assert result is not None
    return result


@router.patch("/{bill_id}/cancel")
def cancel_bill(
    bill_id: str,
    _: dict[str, Any] = Depends(require_admin),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Cancel a bill and reverse its inventory and party balance impacts."""
    oid = parse_object_id(bill_id, "bill id")
    bill = db.bills.find_one({"_id": oid})
    if not bill:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Bill not found.")
    if bill.get("status") == "cancelled":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Bill is already cancelled.")

    if db.payments.count_documents({"bill_id": oid}) > 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Delete linked standalone payments before cancelling this bill.",
        )

    now = datetime.now(timezone.utc)
    direction = bill["direction"]
    bill_no = bill["bill_no"]

    # Reverse stock movements
    for line in bill.get("line_items", []):
        if line.get("item_id"):
            item_oid = parse_object_id(str(line["item_id"]), "item id")
            qty = float(line["qty"])
            reverse_delta = qty if direction == "bill_out" else -qty
            updated_item = db.items.find_one_and_update(
                {"_id": item_oid},
                {"$inc": {"stock_qty": reverse_delta}, "$set": {"updated_at": now}},
                return_document=ReturnDocument.AFTER,
            )
            if updated_item:
                db.stock_movements.insert_one(
                    {
                        "item_id": item_oid,
                        "item_name": updated_item["name"],
                        "movement_type": f"{direction}_cancel",
                        "qty_delta": round(reverse_delta, 3),
                        "balance_after": round(float(updated_item["stock_qty"]), 3),
                        "reason": f"Cancelled {bill_no}",
                        "ref_id": oid,
                        "date": now,
                    }
                )

    # Reverse party balance
    if bill.get("party_id") is not None:
        unpaid = r2(float(bill["grand_total"]) - float(bill.get("paid_amount", 0.0)))
        if unpaid != 0:
            reverse_balance_delta = -unpaid if direction == "bill_out" else unpaid
            db.parties.update_one(
                {"_id": bill["party_id"]},
                {"$inc": {"net_balance": reverse_balance_delta}, "$set": {"updated_at": now}},
            )

    db.bills.update_one(
        {"_id": oid},
        {"$set": {"status": "cancelled", "cancelled_at": now}},
    )
    updated = db.bills.find_one({"_id": oid})
    result = serialize_doc(updated)
    assert result is not None
    return result

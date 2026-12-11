# Filename: parties_router.py
# Project: Invoice Application
# Author: Mahipal Singh
# Website: https://www.mahipal.tech/
# Purpose: Endpoints for customer/supplier CRUD and chronological party Khata ledger computation.

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pymongo.database import Database

from app.auth import get_current_user, require_admin
from app.database import get_db, parse_object_id, serialize_doc
from app.models.schemas import PartyCreate, PartyUpdate
from app.utils.gst import INDIAN_STATES, r2

router = APIRouter(prefix="/api/parties", tags=["parties"])


def enrich_party(doc: dict[str, Any]) -> dict[str, Any]:
    """Add friendly to_receive and to_pay fields from signed net_balance."""
    serialized = serialize_doc(doc)
    assert serialized is not None
    net = float(serialized.get("net_balance", 0.0))
    serialized["to_receive"] = r2(max(0.0, net))
    serialized["to_pay"] = r2(max(0.0, -net))
    return serialized


@router.get("")
def list_parties(
    party_type: str | None = Query(default=None, alias="type"),
    q: str | None = Query(default=None),
    _: dict[str, Any] = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> list[dict[str, Any]]:
    """List customers and/or suppliers with optional search."""
    filt: dict[str, Any] = {}
    if party_type in {"customer", "supplier"}:
        filt["type"] = {"$in": [party_type, "both"]}
    elif party_type == "both":
        filt["type"] = "both"

    if q and q.strip():
        regex = {"$regex": q.strip(), "$options": "i"}
        filt["$or"] = [{"name": regex}, {"phone": regex}, {"gstin": regex}]

    docs = list(db.parties.find(filt).sort("name", 1))
    return [enrich_party(d) for d in docs]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_party(
    payload: PartyCreate,
    _: dict[str, Any] = Depends(require_admin),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Create a new customer or supplier."""
    if payload.state_code not in INDIAN_STATES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid state code.")

    # Positive net_balance = customer owes shop; negative = shop owes supplier
    opening = r2(payload.opening_balance)
    net_balance = -abs(opening) if payload.type == "supplier" and opening > 0 else opening

    now = datetime.now(timezone.utc)
    doc = {
        "name": payload.name.strip(),
        "type": payload.type,
        "phone": payload.phone.strip(),
        "email": payload.email.strip(),
        "address": payload.address.strip(),
        "gstin": payload.gstin.strip().upper(),
        "state_code": payload.state_code,
        "opening_balance": opening,
        "net_balance": net_balance,
        "created_at": now,
        "updated_at": now,
    }
    res = db.parties.insert_one(doc)
    created = db.parties.find_one({"_id": res.inserted_id})
    assert created is not None
    return enrich_party(created)


@router.put("/{party_id}")
def update_party(
    party_id: str,
    payload: PartyUpdate,
    _: dict[str, Any] = Depends(require_admin),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Update party details."""
    oid = parse_object_id(party_id, "party id")
    existing = db.parties.find_one({"_id": oid})
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Party not found.")

    updates: dict[str, Any] = {"updated_at": datetime.now(timezone.utc)}
    data = payload.model_dump(exclude_none=True)
    if "state_code" in data and data["state_code"] not in INDIAN_STATES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid state code.")
    if "gstin" in data:
        data["gstin"] = data["gstin"].strip().upper()
    if "name" in data:
        data["name"] = data["name"].strip()
    updates.update(data)

    db.parties.update_one({"_id": oid}, {"$set": updates})
    updated = db.parties.find_one({"_id": oid})
    assert updated is not None
    return enrich_party(updated)


@router.delete("/{party_id}")
def delete_party(
    party_id: str,
    _: dict[str, Any] = Depends(require_admin),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Delete party if it has no linked bills or payments."""
    oid = parse_object_id(party_id, "party id")
    existing = db.parties.find_one({"_id": oid})
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Party not found.")

    if db.bills.count_documents({"party_id": oid}) > 0 or db.payments.count_documents({"party_id": oid}) > 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete party with existing bills or payments.",
        )
    db.parties.delete_one({"_id": oid})
    return {"deleted": True, "id": party_id}


@router.get("/{party_id}/ledger")
def get_party_ledger(
    party_id: str,
    _: dict[str, Any] = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Return chronological transaction ledger and running balance for a party."""
    oid = parse_object_id(party_id, "party id")
    party = db.parties.find_one({"_id": oid})
    if not party:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Party not found.")

    opening = float(party.get("opening_balance", 0.0))
    running = -abs(opening) if party.get("type") == "supplier" and opening > 0 else opening

    entries: list[dict[str, Any]] = []
    bills = list(db.bills.find({"party_id": oid, "status": {"$ne": "cancelled"}}))
    for b in bills:
        grand = float(b["grand_total"])
        paid = float(b.get("initial_paid_amount", b.get("paid_amount", 0.0)))
        if b["direction"] == "bill_out":
            # Customer billed grand_total (+), paid at billing (-)
            delta = r2(grand - paid)
            label = f"Bill Out ({b['bill_no']})"
        else:
            # Supplier bill_in: shop owes grand_total (-), paid at billing (+)
            delta = r2(-(grand - paid))
            label = f"Bill In ({b['bill_no']})"
        entries.append(
            {
                "date": b["bill_date"],
                "created_at": b.get("created_at", b["bill_date"]),
                "entry_type": b["direction"],
                "reference": b["bill_no"],
                "description": label,
                "bill_total": grand,
                "paid_at_bill": paid,
                "payment_mode": b.get("payment_mode"),
                "transaction_id": b.get("transaction_id"),
                "delta": delta,
                "ref_id": str(b["_id"]),
            }
        )

    payments = list(db.payments.find({"party_id": oid}))
    for p in payments:
        amt = float(p["amount"])
        delta = -amt if p["direction"] == "in" else amt
        entries.append(
            {
                "date": p["payment_date"],
                "created_at": p.get("created_at", p["payment_date"]),
                "entry_type": f"payment_{p['direction']}",
                "reference": p.get("transaction_id") or p["payment_mode"].upper(),
                "description": f"Payment {'Received' if p['direction'] == 'in' else 'Paid'} ({p['payment_mode'].upper()})",
                "bill_total": 0.0,
                "paid_at_bill": amt,
                "payment_mode": p["payment_mode"],
                "transaction_id": p.get("transaction_id"),
                "delta": r2(delta),
                "ref_id": str(p["_id"]),
            }
        )

    entries.sort(key=lambda e: (e["date"], e["created_at"]))
    for entry in entries:
        running = r2(running + entry["delta"])
        entry["running_balance"] = running
        entry["date"] = entry["date"].isoformat() if isinstance(entry["date"], datetime) else str(entry["date"])
        entry.pop("created_at", None)

    return {
        "party": enrich_party(party),
        "opening_net_balance": r2(-abs(opening) if party.get("type") == "supplier" and opening > 0 else opening),
        "entries": entries,
    }

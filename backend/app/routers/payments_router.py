# Filename: payments_router.py
# Project: Invoice Application
# Author: Mahipal Singh
# Website: https://www.mahipal.tech/
# Purpose: Endpoints for recording and deleting standalone payments in/out against parties and bills.

from datetime import datetime, time, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pymongo.database import Database

from app.auth import get_current_user, require_admin
from app.database import get_db, parse_object_id, serialize_doc
from app.models.schemas import PaymentCreate
from app.utils.fy import get_financial_year, get_quarter
from app.utils.gst import r2

router = APIRouter(prefix="/api/payments", tags=["payments"])


@router.get("")
def list_payments(
    direction: str | None = Query(default=None),
    party_id: str | None = Query(default=None),
    payment_mode: str | None = Query(default=None),
    _: dict[str, Any] = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> list[dict[str, Any]]:
    """List standalone payments in/out."""
    filt: dict[str, Any] = {}
    if direction in {"in", "out"}:
        filt["direction"] = direction
    if party_id:
        filt["party_id"] = parse_object_id(party_id, "party id")
    if payment_mode in {"cash", "upi", "card", "online"}:
        filt["payment_mode"] = payment_mode

    docs = list(db.payments.find(filt).sort([("payment_date", -1), ("created_at", -1)]).limit(500))
    return [serialize_doc(d) for d in docs if d is not None]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_payment(
    payload: PaymentCreate,
    _: dict[str, Any] = Depends(require_admin),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Record a payment received (in) or paid (out) and update party/bill balances."""
    party_oid = parse_object_id(payload.party_id, "party id")
    party = db.parties.find_one({"_id": party_oid})
    if not party:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Party not found.")

    amt = r2(payload.amount)
    bill_oid = None
    bill_no = None

    if payload.bill_id:
        bill_oid = parse_object_id(payload.bill_id, "bill id")
        bill = db.bills.find_one({"_id": bill_oid})
        if not bill:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Linked bill not found.")
        if bill.get("status") == "cancelled":
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot apply payment to a cancelled bill.")
        if bill.get("party_id") != party_oid:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Bill does not belong to selected party.")
        expected_dir = "in" if bill["direction"] == "bill_out" else "out"
        if payload.direction != expected_dir:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Payment direction '{payload.direction}' does not match {bill['direction']}.",
            )
        due = r2(float(bill["grand_total"]) - float(bill.get("paid_amount", 0.0)))
        if amt > due:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Payment ({amt}) exceeds remaining bill due ({due}).",
            )
        new_paid = r2(float(bill.get("paid_amount", 0.0)) + amt)
        new_status = "paid" if new_paid >= float(bill["grand_total"]) else "partial"
        db.bills.update_one({"_id": bill_oid}, {"$set": {"paid_amount": new_paid, "status": new_status}})
        bill_no = bill["bill_no"]

    now = datetime.now(timezone.utc)
    pay_dt = datetime.combine(payload.payment_date, time.min)
    doc = {
        "direction": payload.direction,
        "party_id": party_oid,
        "party_name": party["name"],
        "bill_id": bill_oid,
        "bill_no": bill_no,
        "amount": amt,
        "payment_date": pay_dt,
        "financial_year": get_financial_year(payload.payment_date),
        "quarter": get_quarter(payload.payment_date),
        "payment_mode": payload.payment_mode,
        "transaction_id": payload.transaction_id,
        "notes": payload.notes.strip(),
        "created_at": now,
    }
    res = db.payments.insert_one(doc)

    # Payment In reduces receivable (+ -> -); Payment Out reduces payable (- -> +)
    balance_delta = -amt if payload.direction == "in" else amt
    db.parties.update_one(
        {"_id": party_oid},
        {"$inc": {"net_balance": balance_delta}, "$set": {"updated_at": now}},
    )

    created = db.payments.find_one({"_id": res.inserted_id})
    result = serialize_doc(created)
    assert result is not None
    return result


@router.delete("/{payment_id}")
def delete_payment(
    payment_id: str,
    _: dict[str, Any] = Depends(require_admin),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Delete a payment and reverse party and bill balance impacts."""
    oid = parse_object_id(payment_id, "payment id")
    payment = db.payments.find_one({"_id": oid})
    if not payment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Payment not found.")

    amt = float(payment["amount"])
    now = datetime.now(timezone.utc)

    if payment.get("bill_id") is not None:
        bill = db.bills.find_one({"_id": payment["bill_id"]})
        if bill:
            new_paid = r2(max(0.0, float(bill.get("paid_amount", 0.0)) - amt))
            new_status = "unpaid" if new_paid == 0 else ("paid" if new_paid >= float(bill["grand_total"]) else "partial")
            db.bills.update_one({"_id": bill["_id"]}, {"$set": {"paid_amount": new_paid, "status": new_status}})

    reverse_delta = amt if payment["direction"] == "in" else -amt
    db.parties.update_one(
        {"_id": payment["party_id"]},
        {"$inc": {"net_balance": reverse_delta}, "$set": {"updated_at": now}},
    )
    db.payments.delete_one({"_id": oid})
    return {"deleted": True, "id": payment_id}

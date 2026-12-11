# Filename: expenses_router.py
# Project: Invoice Application
# Author: Mahipal Singh
# Website: https://www.mahipal.tech/
# Purpose: Endpoints for monthly operating expense CRUD with payment mode and transaction ID validation.

from datetime import datetime, time, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pymongo.database import Database

from app.auth import get_current_user, require_admin
from app.database import get_db, parse_object_id, serialize_doc
from app.models.schemas import ExpenseCreate, ExpenseUpdate, validate_transaction_id_rule
from app.utils.fy import (
    get_financial_year,
    get_fy_date_range,
    get_month_date_range,
    get_quarter,
    get_quarter_date_range,
)
from app.utils.gst import r2

router = APIRouter(prefix="/api/expenses", tags=["expenses"])


@router.get("")
def list_expenses(
    fy: str | None = Query(default=None),
    quarter: str | None = Query(default=None),
    year: int | None = Query(default=None),
    month: int | None = Query(default=None),
    category: str | None = Query(default=None),
    payment_mode: str | None = Query(default=None),
    _: dict[str, Any] = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> list[dict[str, Any]]:
    """List expenses filtered by month, quarter, FY, category, or payment mode."""
    filt: dict[str, Any] = {}
    if category and category.strip():
        filt["category"] = category.strip()
    if payment_mode in {"cash", "upi", "card", "online"}:
        filt["payment_mode"] = payment_mode

    try:
        if year is not None and month is not None:
            start_dt, end_dt = get_month_date_range(year, month)
            filt["expense_date"] = {"$gte": start_dt, "$lte": end_dt}
        elif fy and quarter:
            start_dt, end_dt = get_quarter_date_range(fy, quarter)
            filt["expense_date"] = {"$gte": start_dt, "$lte": end_dt}
        elif fy:
            start_dt, end_dt = get_fy_date_range(fy)
            filt["expense_date"] = {"$gte": start_dt, "$lte": end_dt}
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    docs = list(db.expenses.find(filt).sort([("expense_date", -1), ("created_at", -1)]).limit(500))
    return [serialize_doc(d) for d in docs if d is not None]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_expense(
    payload: ExpenseCreate,
    _: dict[str, Any] = Depends(require_admin),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Record a new operating expense (admin only)."""
    now = datetime.now(timezone.utc)
    exp_dt = datetime.combine(payload.expense_date, time.min)
    doc = {
        "category": payload.category.strip(),
        "amount": r2(payload.amount),
        "expense_date": exp_dt,
        "financial_year": get_financial_year(payload.expense_date),
        "quarter": get_quarter(payload.expense_date),
        "payment_mode": payload.payment_mode,
        "transaction_id": payload.transaction_id,
        "payee": payload.payee.strip(),
        "is_gst_input": payload.is_gst_input,
        "gst_amount": r2(payload.gst_amount) if payload.is_gst_input else 0.0,
        "notes": payload.notes.strip(),
        "created_at": now,
        "updated_at": now,
    }
    res = db.expenses.insert_one(doc)
    created = db.expenses.find_one({"_id": res.inserted_id})
    result = serialize_doc(created)
    assert result is not None
    return result


@router.put("/{expense_id}")
def update_expense(
    expense_id: str,
    payload: ExpenseUpdate,
    _: dict[str, Any] = Depends(require_admin),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Update an existing expense with payment_mode/transaction_id validation."""
    oid = parse_object_id(expense_id, "expense id")
    existing = db.expenses.find_one({"_id": oid})
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Expense not found.")

    updates = payload.model_dump(exclude_none=True)
    new_amount = float(updates.get("amount", existing["amount"]))
    new_mode = updates.get("payment_mode", existing["payment_mode"])
    new_tx = updates.get("transaction_id", existing.get("transaction_id"))

    try:
        validated_mode, validated_tx = validate_transaction_id_rule(new_amount, new_mode, new_tx)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc

    updates["payment_mode"] = validated_mode
    updates["transaction_id"] = validated_tx

    if "amount" in updates:
        updates["amount"] = r2(updates["amount"])
    if "category" in updates:
        updates["category"] = updates["category"].strip()
    if "payee" in updates:
        updates["payee"] = updates["payee"].strip()
    if "notes" in updates:
        updates["notes"] = updates["notes"].strip()
    if "expense_date" in updates:
        d = updates["expense_date"]
        updates["expense_date"] = datetime.combine(d, time.min)
        updates["financial_year"] = get_financial_year(d)
        updates["quarter"] = get_quarter(d)
    if updates.get("is_gst_input") is False:
        updates["gst_amount"] = 0.0
    elif "gst_amount" in updates:
        updates["gst_amount"] = r2(updates["gst_amount"])

    updates["updated_at"] = datetime.now(timezone.utc)
    db.expenses.update_one({"_id": oid}, {"$set": updates})
    updated = db.expenses.find_one({"_id": oid})
    result = serialize_doc(updated)
    assert result is not None
    return result


@router.delete("/{expense_id}")
def delete_expense(
    expense_id: str,
    _: dict[str, Any] = Depends(require_admin),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Delete an expense entry (admin only)."""
    oid = parse_object_id(expense_id, "expense id")
    existing = db.expenses.find_one({"_id": oid})
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Expense not found.")
    db.expenses.delete_one({"_id": oid})
    return {"deleted": True, "id": expense_id}

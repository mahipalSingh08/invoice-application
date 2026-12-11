# Filename: reports_router.py
# Project: Invoice Application
# Author: Mahipal Singh
# Website: https://www.mahipal.tech/
# Purpose: Endpoints for dashboard KPIs, monthly/quarterly/yearly P&L, customer report, GST summary, and expense analytics.

from datetime import date, datetime
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pymongo.database import Database

from app.auth import get_current_user
from app.database import get_db, serialize_doc
from app.utils.fy import (
    get_financial_year,
    get_fy_date_range,
    get_fy_months,
    get_month_date_range,
    get_quarter,
    get_quarter_date_range,
)
from app.utils.gst import r2

router = APIRouter(prefix="/api/reports", tags=["reports"])


def _resolve_range(
    period: Literal["monthly", "quarterly", "yearly"],
    fy: str | None,
    quarter: str | None,
    year: int | None,
    month: int | None,
) -> tuple[datetime, datetime, str, str]:
    """Resolve start/end datetimes and human label for monthly/quarterly/yearly queries."""
    today = date.today()
    active_fy = fy or get_financial_year(today)
    active_q = (quarter or get_quarter(today)).upper()
    active_year = year or today.year
    active_month = month or today.month

    try:
        if period == "monthly":
            start_dt, end_dt = get_month_date_range(active_year, active_month)
            label = start_dt.strftime("%b %Y")
            return start_dt, end_dt, label, get_financial_year(start_dt)
        if period == "quarterly":
            start_dt, end_dt = get_quarter_date_range(active_fy, active_q)
            return start_dt, end_dt, f"{active_q} (FY {active_fy})", active_fy
        start_dt, end_dt = get_fy_date_range(active_fy)
        return start_dt, end_dt, f"FY {active_fy}", active_fy
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


def _compute_period_metrics(db: Database, start_dt: datetime, end_dt: datetime) -> dict[str, Any]:
    """Compute sales, purchases, expenses, GST, collections, and profit for a date window."""
    bills = list(
        db.bills.find(
            {"status": {"$ne": "cancelled"}, "bill_date": {"$gte": start_dt, "$lte": end_dt}}
        )
    )
    expenses = list(db.expenses.find({"expense_date": {"$gte": start_dt, "$lte": end_dt}}))
    payments = list(db.payments.find({"payment_date": {"$gte": start_dt, "$lte": end_dt}}))

    bill_out_count = 0
    bill_out_gst_count = 0
    bill_out_non_gst_count = 0
    sales_gross = 0.0
    sales_taxable = 0.0
    output_cgst = 0.0
    output_sgst = 0.0
    output_igst = 0.0
    collections_at_bill = 0.0

    bill_in_count = 0
    purchases_gross = 0.0
    purchases_taxable = 0.0
    input_cgst = 0.0
    input_sgst = 0.0
    input_igst = 0.0
    payouts_at_bill = 0.0

    for b in bills:
        if b["direction"] == "bill_out":
            bill_out_count += 1
            if b.get("is_gst"):
                bill_out_gst_count += 1
            else:
                bill_out_non_gst_count += 1
            sales_gross = r2(sales_gross + float(b["grand_total"]))
            sales_taxable = r2(sales_taxable + float(b["subtotal"]) + float(b.get("additional_charges", 0.0)))
            output_cgst = r2(output_cgst + float(b.get("cgst_total", 0.0)))
            output_sgst = r2(output_sgst + float(b.get("sgst_total", 0.0)))
            output_igst = r2(output_igst + float(b.get("igst_total", 0.0)))
            collections_at_bill = r2(collections_at_bill + float(b.get("initial_paid_amount", b.get("paid_amount", 0.0))))
        else:
            bill_in_count += 1
            purchases_gross = r2(purchases_gross + float(b["grand_total"]))
            purchases_taxable = r2(purchases_taxable + float(b["subtotal"]) + float(b.get("additional_charges", 0.0)))
            input_cgst = r2(input_cgst + float(b.get("cgst_total", 0.0)))
            input_sgst = r2(input_sgst + float(b.get("sgst_total", 0.0)))
            input_igst = r2(input_igst + float(b.get("igst_total", 0.0)))
            payouts_at_bill = r2(payouts_at_bill + float(b.get("initial_paid_amount", b.get("paid_amount", 0.0))))

    operating_expenses = r2(sum(float(e["amount"]) for e in expenses))
    expense_gst_input = r2(sum(float(e.get("gst_amount", 0.0)) for e in expenses if e.get("is_gst_input")))

    payments_in = r2(sum(float(p["amount"]) for p in payments if p["direction"] == "in"))
    payments_out = r2(sum(float(p["amount"]) for p in payments if p["direction"] == "out"))

    output_gst_total = r2(output_cgst + output_sgst + output_igst)
    input_gst_total = r2(input_cgst + input_sgst + input_igst + expense_gst_input)
    gross_profit = r2(sales_taxable - purchases_taxable)
    net_profit = r2(gross_profit - operating_expenses)

    return {
        "bill_out_count": bill_out_count,
        "bill_out_gst_count": bill_out_gst_count,
        "bill_out_non_gst_count": bill_out_non_gst_count,
        "sales_gross": sales_gross,
        "sales_taxable": sales_taxable,
        "output_gst": {
            "cgst": output_cgst,
            "sgst": output_sgst,
            "igst": output_igst,
            "total": output_gst_total,
        },
        "bill_in_count": bill_in_count,
        "purchases_gross": purchases_gross,
        "purchases_taxable": purchases_taxable,
        "input_gst": {
            "cgst": input_cgst,
            "sgst": input_sgst,
            "igst": input_igst,
            "expense_gst": expense_gst_input,
            "total": input_gst_total,
        },
        "net_gst_payable": r2(output_gst_total - input_gst_total),
        "operating_expenses": operating_expenses,
        "expense_count": len(expenses),
        "gross_profit": gross_profit,
        "net_profit": net_profit,
        "total_collections": r2(collections_at_bill + payments_in),
        "total_payouts": r2(payouts_at_bill + payments_out + operating_expenses),
    }


@router.get("/dashboard")
def dashboard_summary(
    period: Literal["monthly", "quarterly", "yearly"] = Query(default="monthly"),
    fy: str | None = Query(default=None),
    quarter: str | None = Query(default=None),
    year: int | None = Query(default=None),
    month: int | None = Query(default=None),
    _: dict[str, Any] = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Return dashboard KPIs, 12-month FY chart series, low-stock alerts, and recent bills."""
    start_dt, end_dt, label, active_fy = _resolve_range(period, fy, quarter, year, month)
    metrics = _compute_period_metrics(db, start_dt, end_dt)

    # Party outstanding totals (all-time current state)
    parties = list(db.parties.find({}))
    total_to_receive = r2(sum(max(0.0, float(p.get("net_balance", 0.0))) for p in parties))
    total_to_pay = r2(sum(max(0.0, -float(p.get("net_balance", 0.0))) for p in parties))

    # Low stock items
    items = list(db.items.find({}))
    low_stock_items = [
        serialize_doc(it)
        for it in items
        if float(it.get("stock_qty", 0.0)) <= float(it.get("low_stock_threshold", 0.0))
    ]
    total_stock_value = r2(
        sum(float(it.get("stock_qty", 0.0)) * float(it.get("purchase_price", 0.0)) for it in items)
    )

    # 12-month FY trend for charts
    monthly_series: list[dict[str, Any]] = []
    for y, m, m_label in get_fy_months(active_fy):
        m_start, m_end = get_month_date_range(y, m)
        m_metrics = _compute_period_metrics(db, m_start, m_end)
        monthly_series.append(
            {
                "year": y,
                "month": m,
                "label": m_label,
                "sales_gross": m_metrics["sales_gross"],
                "sales_taxable": m_metrics["sales_taxable"],
                "purchases_taxable": m_metrics["purchases_taxable"],
                "expenses": m_metrics["operating_expenses"],
                "net_profit": m_metrics["net_profit"],
            }
        )

    recent_bills = [
        serialize_doc(b)
        for b in db.bills.find({}).sort([("bill_date", -1), ("created_at", -1)]).limit(6)
        if b is not None
    ]

    return {
        "period": period,
        "period_label": label,
        "financial_year": active_fy,
        "metrics": metrics,
        "receivables_total": total_to_receive,
        "payables_total": total_to_pay,
        "inventory_count": len(items),
        "inventory_value": total_stock_value,
        "low_stock_count": len(low_stock_items),
        "low_stock_items": low_stock_items[:6],
        "recent_bills": recent_bills,
        "monthly_series": monthly_series,
    }


@router.get("/pnl")
def profit_and_loss_report(
    period: Literal["monthly", "quarterly", "yearly"] = Query(default="yearly"),
    fy: str | None = Query(default=None),
    quarter: str | None = Query(default=None),
    year: int | None = Query(default=None),
    month: int | None = Query(default=None),
    _: dict[str, Any] = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Return P&L summary plus quarterly and monthly breakdown for the financial year."""
    start_dt, end_dt, label, active_fy = _resolve_range(period, fy, quarter, year, month)
    summary = _compute_period_metrics(db, start_dt, end_dt)

    quarterly_breakdown: list[dict[str, Any]] = []
    for q in ("Q1", "Q2", "Q3", "Q4"):
        q_start, q_end = get_quarter_date_range(active_fy, q)
        quarterly_breakdown.append(
            {
                "quarter": q,
                "label": f"{q} ({active_fy})",
                **_compute_period_metrics(db, q_start, q_end),
            }
        )

    monthly_breakdown: list[dict[str, Any]] = []
    for y, m, m_label in get_fy_months(active_fy):
        m_start, m_end = get_month_date_range(y, m)
        monthly_breakdown.append(
            {
                "year": y,
                "month": m,
                "label": m_label,
                **_compute_period_metrics(db, m_start, m_end),
            }
        )

    return {
        "period": period,
        "period_label": label,
        "financial_year": active_fy,
        "summary": summary,
        "quarterly_breakdown": quarterly_breakdown,
        "monthly_breakdown": monthly_breakdown,
    }


@router.get("/customers")
def customer_report(
    period: Literal["monthly", "quarterly", "yearly", "all"] = Query(default="yearly"),
    fy: str | None = Query(default=None),
    quarter: str | None = Query(default=None),
    year: int | None = Query(default=None),
    month: int | None = Query(default=None),
    q: str | None = Query(default=None),
    _: dict[str, Any] = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Return customer-wise sales, GST vs Non-GST count, collections, and pending dues."""
    bill_filt: dict[str, Any] = {"direction": "bill_out", "status": {"$ne": "cancelled"}}
    pay_filt: dict[str, Any] = {"direction": "in"}

    label = "All Time"
    active_fy = fy or get_financial_year(date.today())
    if period != "all":
        start_dt, end_dt, label, active_fy = _resolve_range(period, fy, quarter, year, month)
        bill_filt["bill_date"] = {"$gte": start_dt, "$lte": end_dt}
        pay_filt["payment_date"] = {"$gte": start_dt, "$lte": end_dt}

    parties = {
        str(p["_id"]): p
        for p in db.parties.find({"type": {"$in": ["customer", "both"]}})
    }
    rows: dict[str, dict[str, Any]] = {}

    for pid, p in parties.items():
        rows[pid] = {
            "party_id": pid,
            "customer_name": p["name"],
            "phone": p.get("phone", ""),
            "gstin": p.get("gstin", ""),
            "bill_count": 0,
            "gst_bill_count": 0,
            "non_gst_bill_count": 0,
            "total_taxable": 0.0,
            "total_gst": 0.0,
            "total_billed": 0.0,
            "paid_on_bills": 0.0,
            "payments_in": 0.0,
            "total_collected": 0.0,
            "current_to_receive": r2(max(0.0, float(p.get("net_balance", 0.0)))),
            "last_bill_date": None,
        }

    for b in db.bills.find(bill_filt):
        pid = str(b["party_id"]) if b.get("party_id") else "walkin"
        if pid not in rows:
            snap = b.get("party_snapshot", {})
            rows[pid] = {
                "party_id": None if pid == "walkin" else pid,
                "customer_name": snap.get("name", "Walk-in Customer"),
                "phone": snap.get("phone", ""),
                "gstin": snap.get("gstin", ""),
                "bill_count": 0,
                "gst_bill_count": 0,
                "non_gst_bill_count": 0,
                "total_taxable": 0.0,
                "total_gst": 0.0,
                "total_billed": 0.0,
                "paid_on_bills": 0.0,
                "payments_in": 0.0,
                "total_collected": 0.0,
                "current_to_receive": 0.0,
                "last_bill_date": None,
            }
        row = rows[pid]
        row["bill_count"] += 1
        if b.get("is_gst"):
            row["gst_bill_count"] += 1
        else:
            row["non_gst_bill_count"] += 1
        row["total_taxable"] = r2(row["total_taxable"] + float(b["subtotal"]))
        row["total_gst"] = r2(row["total_gst"] + float(b.get("tax_total", 0.0)))
        row["total_billed"] = r2(row["total_billed"] + float(b["grand_total"]))
        row["paid_on_bills"] = r2(row["paid_on_bills"] + float(b.get("initial_paid_amount", b.get("paid_amount", 0.0))))
        b_date_str = b["bill_date"].date().isoformat() if isinstance(b["bill_date"], datetime) else str(b["bill_date"])
        if row["last_bill_date"] is None or b_date_str > row["last_bill_date"]:
            row["last_bill_date"] = b_date_str

    for p in db.payments.find(pay_filt):
        pid = str(p["party_id"])
        if pid in rows:
            rows[pid]["payments_in"] = r2(rows[pid]["payments_in"] + float(p["amount"]))

    result_list: list[dict[str, Any]] = []
    search_term = (q or "").strip().lower()
    for row in rows.values():
        row["total_collected"] = r2(row["paid_on_bills"] + row["payments_in"])
        if search_term:
            haystack = f"{row['customer_name']} {row['phone']} {row['gstin']}".lower()
            if search_term not in haystack:
                continue
        result_list.append(row)

    result_list.sort(key=lambda r: (r["total_billed"], r["current_to_receive"]), reverse=True)

    totals = {
        "customer_count": len(result_list),
        "bill_count": sum(r["bill_count"] for r in result_list),
        "total_billed": r2(sum(r["total_billed"] for r in result_list)),
        "total_gst": r2(sum(r["total_gst"] for r in result_list)),
        "total_collected": r2(sum(r["total_collected"] for r in result_list)),
        "total_to_receive": r2(sum(r["current_to_receive"] for r in result_list)),
    }
    return {
        "period": period,
        "period_label": label,
        "financial_year": active_fy,
        "totals": totals,
        "customers": result_list,
    }


@router.get("/gst")
def gst_summary_report(
    period: Literal["monthly", "quarterly", "yearly"] = Query(default="monthly"),
    fy: str | None = Query(default=None),
    quarter: str | None = Query(default=None),
    year: int | None = Query(default=None),
    month: int | None = Query(default=None),
    _: dict[str, Any] = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Return GST Output vs Input summary, B2B/B2C split, and HSN summary."""
    start_dt, end_dt, label, active_fy = _resolve_range(period, fy, quarter, year, month)
    metrics = _compute_period_metrics(db, start_dt, end_dt)

    gst_out_bills = list(
        db.bills.find(
            {
                "direction": "bill_out",
                "is_gst": True,
                "status": {"$ne": "cancelled"},
                "bill_date": {"$gte": start_dt, "$lte": end_dt},
            }
        )
    )

    b2b = {"count": 0, "taxable": 0.0, "cgst": 0.0, "sgst": 0.0, "igst": 0.0, "total": 0.0}
    b2c = {"count": 0, "taxable": 0.0, "cgst": 0.0, "sgst": 0.0, "igst": 0.0, "total": 0.0}
    hsn_map: dict[str, dict[str, Any]] = {}

    for b in gst_out_bills:
        has_gstin = bool((b.get("party_snapshot", {}).get("gstin") or "").strip())
        bucket = b2b if has_gstin else b2c
        bucket["count"] += 1
        bucket["taxable"] = r2(bucket["taxable"] + float(b["subtotal"]))
        bucket["cgst"] = r2(bucket["cgst"] + float(b.get("cgst_total", 0.0)))
        bucket["sgst"] = r2(bucket["sgst"] + float(b.get("sgst_total", 0.0)))
        bucket["igst"] = r2(bucket["igst"] + float(b.get("igst_total", 0.0)))
        bucket["total"] = r2(bucket["total"] + float(b["grand_total"]))

        for line in b.get("line_items", []):
            hsn = (line.get("hsn_sac") or "N/A").strip() or "N/A"
            rate = float(line.get("gst_rate", 0.0))
            key = f"{hsn}|{rate}"
            if key not in hsn_map:
                hsn_map[key] = {
                    "hsn_sac": hsn,
                    "gst_rate": rate,
                    "qty": 0.0,
                    "taxable_value": 0.0,
                    "cgst": 0.0,
                    "sgst": 0.0,
                    "igst": 0.0,
                    "total_value": 0.0,
                }
            row = hsn_map[key]
            row["qty"] = round(row["qty"] + float(line["qty"]), 3)
            row["taxable_value"] = r2(row["taxable_value"] + float(line["taxable_value"]))
            row["cgst"] = r2(row["cgst"] + float(line.get("cgst_amount", 0.0)))
            row["sgst"] = r2(row["sgst"] + float(line.get("sgst_amount", 0.0)))
            row["igst"] = r2(row["igst"] + float(line.get("igst_amount", 0.0)))
            row["total_value"] = r2(row["total_value"] + float(line["line_total"]))

    return {
        "period": period,
        "period_label": label,
        "financial_year": active_fy,
        "output_gst": metrics["output_gst"],
        "input_gst": metrics["input_gst"],
        "net_gst_payable": metrics["net_gst_payable"],
        "b2b": b2b,
        "b2c": b2c,
        "hsn_summary": sorted(hsn_map.values(), key=lambda x: x["taxable_value"], reverse=True),
    }


@router.get("/expenses")
def expense_report(
    period: Literal["monthly", "quarterly", "yearly"] = Query(default="monthly"),
    fy: str | None = Query(default=None),
    quarter: str | None = Query(default=None),
    year: int | None = Query(default=None),
    month: int | None = Query(default=None),
    _: dict[str, Any] = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Return category and payment-mode expense breakdown."""
    start_dt, end_dt, label, active_fy = _resolve_range(period, fy, quarter, year, month)
    docs = list(db.expenses.find({"expense_date": {"$gte": start_dt, "$lte": end_dt}}))

    by_category: dict[str, dict[str, Any]] = {}
    by_mode: dict[str, float] = {"cash": 0.0, "upi": 0.0, "card": 0.0, "online": 0.0}
    total = 0.0

    for d in docs:
        amt = float(d["amount"])
        total = r2(total + amt)
        cat = d["category"]
        if cat not in by_category:
            by_category[cat] = {"category": cat, "count": 0, "amount": 0.0}
        by_category[cat]["count"] += 1
        by_category[cat]["amount"] = r2(by_category[cat]["amount"] + amt)

        mode = d.get("payment_mode", "cash")
        by_mode[mode] = r2(by_mode.get(mode, 0.0) + amt)

    return {
        "period": period,
        "period_label": label,
        "financial_year": active_fy,
        "total_expenses": total,
        "count": len(docs),
        "by_category": sorted(by_category.values(), key=lambda x: x["amount"], reverse=True),
        "by_payment_mode": by_mode,
    }

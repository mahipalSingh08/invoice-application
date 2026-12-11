# Filename: test_api_flow.py
# Project: Invoice Application
# Author: Mahipal Singh
# Website: https://www.mahipal.tech/
# Purpose: End-to-end API integration tests covering RBAC, transaction_id rules, Bill In/Out, inventory, and reports.

import mongomock
import pytest
from fastapi.testclient import TestClient

from app.database import ensure_indexes, set_db_override
from app.main import app


@pytest.fixture()
def client():
    mock_client = mongomock.MongoClient()
    db = mock_client["vyapar_test_db"]
    ensure_indexes(db)
    set_db_override(db)
    with TestClient(app) as c:
        yield c
    set_db_override(None)


def _setup_admin_and_viewer(client: TestClient) -> tuple[dict[str, str], dict[str, str]]:
    status_res = client.get("/api/auth/status")
    assert status_res.status_code == 200
    assert status_res.json()["initialized"] is False

    setup_res = client.post(
        "/api/auth/setup",
        json={
            "username": "shopadmin",
            "password": "adminpass123",
            "full_name": "Rajesh Sharma",
            "shop_name": "Sharma Traders",
            "gstin": "27ABCDE1234F1Z5",
            "state_code": "27",
            "phone": "9876543210",
            "address": "Pune, Maharashtra",
        },
    )
    assert setup_res.status_code == 201
    admin_token = setup_res.json()["access_token"]
    admin_headers = {"Authorization": f"Bearer {admin_token}"}

    # Second setup must fail
    dup_setup = client.post(
        "/api/auth/setup",
        json={
            "username": "other",
            "password": "password123",
            "shop_name": "Other Shop",
            "state_code": "27",
        },
    )
    assert dup_setup.status_code == 409

    # Create viewer user as admin
    viewer_res = client.post(
        "/api/auth/viewer",
        headers=admin_headers,
        json={
            "username": "reportviewer",
            "password": "viewerpass123",
            "full_name": "CA Auditor",
        },
    )
    assert viewer_res.status_code == 201

    login_viewer = client.post(
        "/api/auth/login",
        json={"username": "reportviewer", "password": "viewerpass123"},
    )
    assert login_viewer.status_code == 200
    viewer_token = login_viewer.json()["access_token"]
    viewer_headers = {"Authorization": f"Bearer {viewer_token}"}

    return admin_headers, viewer_headers


def test_rbac_and_payment_transaction_id_rules(client: TestClient):
    admin_headers, viewer_headers = _setup_admin_and_viewer(client)

    # Viewer blocked from write operations
    assert client.post(
        "/api/parties",
        headers=viewer_headers,
        json={"name": "Blocked Customer", "type": "customer", "state_code": "27"},
    ).status_code == 403

    assert client.post(
        "/api/expenses",
        headers=viewer_headers,
        json={
            "category": "Rent",
            "amount": 5000,
            "expense_date": "2026-12-01",
            "payment_mode": "cash",
        },
    ).status_code == 403

    assert client.get("/api/business/backup", headers=viewer_headers).status_code == 403

    # Viewer CAN view reports
    assert client.get("/api/reports/dashboard", headers=viewer_headers).status_code == 200
    assert client.get("/api/reports/customers", headers=viewer_headers).status_code == 200
    assert client.get("/api/reports/pnl", headers=viewer_headers).status_code == 200

    # Non-cash expense without transaction_id must fail validation (422)
    bad_expense = client.post(
        "/api/expenses",
        headers=admin_headers,
        json={
            "category": "Electricity",
            "amount": 1200,
            "expense_date": "2026-12-05",
            "payment_mode": "upi",
            "transaction_id": "",
        },
    )
    assert bad_expense.status_code == 422

    # Non-cash expense WITH transaction_id succeeds
    good_expense = client.post(
        "/api/expenses",
        headers=admin_headers,
        json={
            "category": "Electricity",
            "amount": 1200,
            "expense_date": "2026-12-05",
            "payment_mode": "upi",
            "transaction_id": "UPI-88990011",
        },
    )
    assert good_expense.status_code == 201
    assert good_expense.json()["transaction_id"] == "UPI-88990011"


def test_bill_in_bill_out_inventory_customer_report_and_cancel(client: TestClient):
    admin_headers, viewer_headers = _setup_admin_and_viewer(client)

    # Create Supplier, Customer, and Inventory Item
    sup_res = client.post(
        "/api/parties",
        headers=admin_headers,
        json={
            "name": "Metro Distributors",
            "type": "supplier",
            "state_code": "27",
            "gstin": "27SUPPL1234A1Z1",
            "phone": "9000011111",
        },
    )
    assert sup_res.status_code == 201
    supplier_id = sup_res.json()["id"]

    cust_res = client.post(
        "/api/parties",
        headers=admin_headers,
        json={
            "name": "Kiran Electronics",
            "type": "customer",
            "state_code": "29",
            "gstin": "29CUSTM5678B1Z2",
            "phone": "9888877777",
        },
    )
    assert cust_res.status_code == 201
    customer_id = cust_res.json()["id"]

    item_res = client.post(
        "/api/items",
        headers=admin_headers,
        json={
            "name": "LED Monitor 24in",
            "sku": "MON-24",
            "hsn_sac": "8528",
            "unit": "pcs",
            "purchase_price": 8000,
            "sale_price": 10000,
            "gst_rate": 18,
            "stock_qty": 10,
            "low_stock_threshold": 3,
        },
    )
    assert item_res.status_code == 201
    item_id = item_res.json()["id"]

    # Bill In (Purchase 5 pcs @ 8000 + 18% GST = 47200, pay 20000 via online -> requires transaction_id)
    bad_bill_in = client.post(
        "/api/bills",
        headers=admin_headers,
        json={
            "direction": "bill_in",
            "is_gst": True,
            "bill_date": "2026-12-02",
            "party_id": supplier_id,
            "line_items": [
                {
                    "item_id": item_id,
                    "name": "LED Monitor 24in",
                    "hsn_sac": "8528",
                    "unit": "pcs",
                    "qty": 5,
                    "unit_price": 8000,
                    "gst_rate": 18,
                }
            ],
            "paid_amount": 20000,
            "payment_mode": "online",
        },
    )
    assert bad_bill_in.status_code == 422

    bill_in = client.post(
        "/api/bills",
        headers=admin_headers,
        json={
            "direction": "bill_in",
            "is_gst": True,
            "bill_date": "2026-12-02",
            "party_id": supplier_id,
            "line_items": [
                {
                    "item_id": item_id,
                    "name": "LED Monitor 24in",
                    "hsn_sac": "8528",
                    "unit": "pcs",
                    "qty": 5,
                    "unit_price": 8000,
                    "gst_rate": 18,
                }
            ],
            "paid_amount": 20000,
            "payment_mode": "online",
            "transaction_id": "NEFT-776655",
        },
    )
    assert bill_in.status_code == 201
    bill_in_data = bill_in.json()
    assert bill_in_data["bill_no"] == "PUR-2627-0001"
    assert bill_in_data["grand_total"] == 47200.0
    assert bill_in_data["cgst_total"] == 3600.0
    assert bill_in_data["sgst_total"] == 3600.0
    assert bill_in_data["status"] == "partial"

    # Stock should now be 15
    items = client.get("/api/items", headers=admin_headers).json()
    assert items[0]["stock_qty"] == 15.0

    # Bill Out (GST Sale 4 pcs @ 10000 + 18% IGST = 47200, paid 17200 cash)
    bill_out_gst = client.post(
        "/api/bills",
        headers=admin_headers,
        json={
            "direction": "bill_out",
            "is_gst": True,
            "bill_date": "2026-12-05",
            "party_id": customer_id,
            "line_items": [
                {
                    "item_id": item_id,
                    "name": "LED Monitor 24in",
                    "hsn_sac": "8528",
                    "unit": "pcs",
                    "qty": 4,
                    "unit_price": 10000,
                    "gst_rate": 18,
                }
            ],
            "paid_amount": 17200,
            "payment_mode": "cash",
        },
    )
    assert bill_out_gst.status_code == 201
    bill_out_data = bill_out_gst.json()
    assert bill_out_data["bill_no"] == "INV-2627-0001"
    assert bill_out_data["igst_total"] == 7200.0
    assert bill_out_data["grand_total"] == 47200.0

    # Bill Out (Non-GST Sale 1 pc @ 10000, paid 10000 via card)
    bill_out_nongst = client.post(
        "/api/bills",
        headers=admin_headers,
        json={
            "direction": "bill_out",
            "is_gst": False,
            "bill_date": "2026-12-06",
            "party_id": customer_id,
            "line_items": [
                {
                    "item_id": item_id,
                    "name": "LED Monitor 24in",
                    "hsn_sac": "8528",
                    "unit": "pcs",
                    "qty": 1,
                    "unit_price": 10000,
                    "gst_rate": 18,
                }
            ],
            "paid_amount": 10000,
            "payment_mode": "card",
            "transaction_id": "POS-441122",
        },
    )
    assert bill_out_nongst.status_code == 201
    assert bill_out_nongst.json()["bill_no"] == "BILL-2627-0001"
    assert bill_out_nongst.json()["tax_total"] == 0.0

    # Settle remaining 30000 on GST Bill Out via UPI
    pay_res = client.post(
        "/api/payments",
        headers=admin_headers,
        json={
            "direction": "in",
            "party_id": customer_id,
            "bill_id": bill_out_data["id"],
            "amount": 30000,
            "payment_date": "2026-12-07",
            "payment_mode": "upi",
            "transaction_id": "UPI-998877",
        },
    )
    assert pay_res.status_code == 201

    # Check Customer Report as Viewer
    cust_rep = client.get(
        "/api/reports/customers?period=monthly&year=2026&month=12",
        headers=viewer_headers,
    )
    assert cust_rep.status_code == 200
    rep_data = cust_rep.json()
    assert rep_data["totals"]["bill_count"] == 2
    assert rep_data["totals"]["total_billed"] == 57200.0
    assert rep_data["totals"]["total_collected"] == 57200.0
    assert rep_data["totals"]["total_to_receive"] == 0.0

    # Check GST & P&L reports
    gst_rep = client.get(
        "/api/reports/gst?period=quarterly&fy=2026-27&quarter=Q3",
        headers=viewer_headers,
    ).json()
    assert gst_rep["output_gst"]["total"] == 7200.0
    assert gst_rep["input_gst"]["total"] == 7200.0
    assert gst_rep["net_gst_payable"] == 0.0

    # Cancel Non-GST bill and verify stock restores from 10 -> 11
    cancel_res = client.patch(
        f"/api/bills/{bill_out_nongst.json()['id']}/cancel",
        headers=admin_headers,
    )
    assert cancel_res.status_code == 200
    assert cancel_res.json()["status"] == "cancelled"
    items_after = client.get("/api/items", headers=viewer_headers).json()
    assert items_after[0]["stock_qty"] == 11.0

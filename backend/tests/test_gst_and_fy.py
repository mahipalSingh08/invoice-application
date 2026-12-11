# Filename: test_gst_and_fy.py
# Project: Invoice Application
# Author: Mahipal Singh
# Website: https://www.mahipal.tech/
# Purpose: Unit tests for Indian Financial Year quarters, CGST/SGST/IGST splits, and Non-GST tax calculations.

from datetime import date

from app.utils.fy import (
    get_financial_year,
    get_fy_date_range,
    get_fy_months,
    get_fy_short,
    get_quarter,
    get_quarter_date_range,
)
from app.utils.gst import calculate_bill_totals


def test_indian_financial_year_and_quarters():
    assert get_financial_year(date(2026, 4, 1)) == "2026-27"
    assert get_quarter(date(2026, 4, 1)) == "Q1"

    assert get_financial_year(date(2026, 8, 15)) == "2026-27"
    assert get_quarter(date(2026, 8, 15)) == "Q2"

    assert get_financial_year(date(2026, 12, 10)) == "2026-27"
    assert get_quarter(date(2026, 12, 10)) == "Q3"

    assert get_financial_year(date(2027, 1, 20)) == "2026-27"
    assert get_quarter(date(2027, 1, 20)) == "Q4"

    assert get_financial_year(date(2027, 3, 31)) == "2026-27"
    assert get_quarter(date(2027, 3, 31)) == "Q4"

    assert get_fy_short("2026-27") == "2627"

    fy_start, fy_end = get_fy_date_range("2026-27")
    assert fy_start.year == 2026 and fy_start.month == 4 and fy_start.day == 1
    assert fy_end.year == 2027 and fy_end.month == 3 and fy_end.day == 31

    q4_start, q4_end = get_quarter_date_range("2026-27", "Q4")
    assert q4_start.year == 2027 and q4_start.month == 1 and q4_start.day == 1
    assert q4_end.year == 2027 and q4_end.month == 3 and q4_end.day == 31

    months = get_fy_months("2026-27")
    assert len(months) == 12
    assert months[0] == (2026, 4, "Apr 26")
    assert months[-1] == (2027, 3, "Mar 27")


def test_gst_intrastate_cgst_sgst():
    res = calculate_bill_totals(
        line_items=[
            {
                "name": "Wireless Mouse",
                "qty": 2,
                "unit_price": 500.0,
                "discount_percent": 10.0,
                "gst_rate": 18.0,
                "tax_inclusive": False,
            }
        ],
        shop_state_code="27",
        place_of_supply="27",
        is_gst=True,
        apply_round_off=True,
    )
    assert res["is_interstate"] is False
    assert res["discount_total"] == 100.0
    assert res["subtotal"] == 900.0
    assert res["cgst_total"] == 81.0
    assert res["sgst_total"] == 81.0
    assert res["igst_total"] == 0.0
    assert res["grand_total"] == 1062.0


def test_gst_interstate_igst_and_inclusive():
    res = calculate_bill_totals(
        line_items=[
            {
                "name": "Keyboard",
                "qty": 1,
                "unit_price": 1180.0,
                "discount_percent": 0.0,
                "gst_rate": 18.0,
                "tax_inclusive": True,
            }
        ],
        shop_state_code="27",
        place_of_supply="29",
        is_gst=True,
        apply_round_off=True,
    )
    assert res["is_interstate"] is True
    assert res["subtotal"] == 1000.0
    assert res["cgst_total"] == 0.0
    assert res["sgst_total"] == 0.0
    assert res["igst_total"] == 180.0
    assert res["grand_total"] == 1180.0


def test_non_gst_bill_zero_tax():
    res = calculate_bill_totals(
        line_items=[
            {
                "name": "Notebook",
                "qty": 5,
                "unit_price": 100.0,
                "discount_percent": 0.0,
                "gst_rate": 18.0,
                "tax_inclusive": False,
            }
        ],
        shop_state_code="27",
        place_of_supply="29",
        is_gst=False,
    )
    assert res["is_interstate"] is False
    assert res["subtotal"] == 500.0
    assert res["cgst_total"] == 0.0
    assert res["sgst_total"] == 0.0
    assert res["igst_total"] == 0.0
    assert res["grand_total"] == 500.0

# Filename: fy.py
# Project: Invoice Application
# Author: Mahipal Singh
# Website: https://www.mahipal.tech/
# Purpose: Indian Financial Year (Apr-Mar) and Q1-Q4 quarter date range calculation helpers.

from calendar import monthrange
from datetime import date, datetime


def get_financial_year(d: date | datetime) -> str:
    """Return Indian Financial Year string (Apr-Mar), e.g. '2026-27'."""
    year = d.year
    if d.month >= 4:
        return f"{year}-{str(year + 1)[-2:]}"
    return f"{year - 1}-{str(year)[-2:]}"


def get_fy_short(fy: str) -> str:
    """Return compact FY code, e.g. '2026-27' -> '2627'."""
    start_year, end_short = fy.split("-")
    return f"{start_year[-2:]}{end_short}"


def get_quarter(d: date | datetime) -> str:
    """Return Indian FY quarter (Q1: Apr-Jun, Q2: Jul-Sep, Q3: Oct-Dec, Q4: Jan-Mar)."""
    m = d.month
    if 4 <= m <= 6:
        return "Q1"
    if 7 <= m <= 9:
        return "Q2"
    if 10 <= m <= 12:
        return "Q3"
    return "Q4"


def parse_fy_start_year(fy: str) -> int:
    """Validate and parse start year from FY string like '2026-27'."""
    parts = fy.split("-")
    if len(parts) != 2 or len(parts[0]) != 4 or len(parts[1]) != 2:
        raise ValueError(f"Invalid financial year format: {fy}. Expected YYYY-YY.")
    start_year = int(parts[0])
    expected_end = str(start_year + 1)[-2:]
    if parts[1] != expected_end:
        raise ValueError(f"Invalid financial year range: {fy}.")
    return start_year


def get_fy_date_range(fy: str) -> tuple[datetime, datetime]:
    """Return inclusive start and end datetimes for an Indian Financial Year."""
    start_year = parse_fy_start_year(fy)
    start_dt = datetime(start_year, 4, 1, 0, 0, 0)
    end_dt = datetime(start_year + 1, 3, 31, 23, 59, 59, 999999)
    return start_dt, end_dt


def get_quarter_date_range(fy: str, quarter: str) -> tuple[datetime, datetime]:
    """Return inclusive start and end datetimes for a quarter within an Indian FY."""
    start_year = parse_fy_start_year(fy)
    q = quarter.upper()
    if q == "Q1":
        return datetime(start_year, 4, 1, 0, 0, 0), datetime(start_year, 6, 30, 23, 59, 59, 999999)
    if q == "Q2":
        return datetime(start_year, 7, 1, 0, 0, 0), datetime(start_year, 9, 30, 23, 59, 59, 999999)
    if q == "Q3":
        return datetime(start_year, 10, 1, 0, 0, 0), datetime(start_year, 12, 31, 23, 59, 59, 999999)
    if q == "Q4":
        last_day = monthrange(start_year + 1, 3)[1]
        return datetime(start_year + 1, 1, 1, 0, 0, 0), datetime(start_year + 1, 3, last_day, 23, 59, 59, 999999)
    raise ValueError(f"Invalid quarter: {quarter}. Expected Q1, Q2, Q3, or Q4.")


def get_month_date_range(year: int, month: int) -> tuple[datetime, datetime]:
    """Return inclusive start and end datetimes for a calendar month."""
    if not 1 <= month <= 12:
        raise ValueError(f"Invalid month: {month}. Must be 1..12.")
    last_day = monthrange(year, month)[1]
    return datetime(year, month, 1, 0, 0, 0), datetime(year, month, last_day, 23, 59, 59, 999999)


def get_fy_months(fy: str) -> list[tuple[int, int, str]]:
    """Return ordered list of (year, month, label) for all 12 months in the FY."""
    start_year = parse_fy_start_year(fy)
    month_names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    months: list[tuple[int, int, str]] = []
    for m in range(4, 13):
        months.append((start_year, m, f"{month_names[m - 1]} {str(start_year)[-2:]}"))
    for m in range(1, 4):
        months.append((start_year + 1, m, f"{month_names[m - 1]} {str(start_year + 1)[-2:]}"))
    return months

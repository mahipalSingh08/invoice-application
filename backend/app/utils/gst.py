# Filename: gst.py
# Project: Invoice Application
# Author: Mahipal Singh
# Website: https://www.mahipal.tech/
# Purpose: Indian state lookup and server-verified CGST/SGST vs IGST bill calculation with round-off.

from typing import Any

INDIAN_STATES: dict[str, str] = {
    "01": "Jammu & Kashmir",
    "02": "Himachal Pradesh",
    "03": "Punjab",
    "04": "Chandigarh",
    "05": "Uttarakhand",
    "06": "Haryana",
    "07": "Delhi",
    "08": "Rajasthan",
    "09": "Uttar Pradesh",
    "10": "Bihar",
    "11": "Sikkim",
    "12": "Arunachal Pradesh",
    "13": "Nagaland",
    "14": "Manipur",
    "15": "Mizoram",
    "16": "Tripura",
    "17": "Meghalaya",
    "18": "Assam",
    "19": "West Bengal",
    "20": "Jharkhand",
    "21": "Odisha",
    "22": "Chhattisgarh",
    "23": "Madhya Pradesh",
    "24": "Gujarat",
    "26": "Dadra & Nagar Haveli and Daman & Diu",
    "27": "Maharashtra",
    "29": "Karnataka",
    "30": "Goa",
    "31": "Lakshadweep",
    "32": "Kerala",
    "33": "Tamil Nadu",
    "34": "Puducherry",
    "35": "Andaman & Nicobar Islands",
    "36": "Telangana",
    "37": "Andhra Pradesh",
    "38": "Ladakh",
}


def r2(value: float) -> float:
    """Round currency value to 2 decimal places."""
    return round(float(value) + 1e-12, 2)


def calculate_bill_totals(
    line_items: list[dict[str, Any]],
    shop_state_code: str,
    place_of_supply: str,
    is_gst: bool,
    additional_charges: float = 0.0,
    apply_round_off: bool = True,
) -> dict[str, Any]:
    """Compute server-verified line item taxes (CGST+SGST vs IGST) and bill totals."""
    is_interstate = is_gst and (shop_state_code != place_of_supply)

    computed_lines: list[dict[str, Any]] = []
    subtotal = 0.0
    total_discount = 0.0
    cgst_total = 0.0
    sgst_total = 0.0
    igst_total = 0.0

    for item in line_items:
        qty = float(item["qty"])
        unit_price = float(item["unit_price"])
        discount_pct = float(item.get("discount_percent") or 0.0)
        gst_rate = float(item.get("gst_rate") or 0.0) if is_gst else 0.0
        tax_inclusive = bool(item.get("tax_inclusive", False)) and is_gst

        gross_line = qty * unit_price
        disc_amt = r2(gross_line * (discount_pct / 100.0))
        net_after_disc = max(0.0, gross_line - disc_amt)

        if is_gst and gst_rate > 0:
            if tax_inclusive:
                taxable_value = r2(net_after_disc / (1.0 + gst_rate / 100.0))
                tax_amount = r2(net_after_disc - taxable_value)
            else:
                taxable_value = r2(net_after_disc)
                tax_amount = r2(taxable_value * (gst_rate / 100.0))
        else:
            taxable_value = r2(net_after_disc)
            tax_amount = 0.0

        if not is_gst:
            cgst_amt = 0.0
            sgst_amt = 0.0
            igst_amt = 0.0
        elif is_interstate:
            cgst_amt = 0.0
            sgst_amt = 0.0
            igst_amt = tax_amount
        else:
            cgst_amt = r2(tax_amount / 2.0)
            sgst_amt = r2(tax_amount - cgst_amt)
            igst_amt = 0.0

        line_total = r2(taxable_value + cgst_amt + sgst_amt + igst_amt)

        subtotal = r2(subtotal + taxable_value)
        total_discount = r2(total_discount + disc_amt)
        cgst_total = r2(cgst_total + cgst_amt)
        sgst_total = r2(sgst_total + sgst_amt)
        igst_total = r2(igst_total + igst_amt)

        computed_lines.append(
            {
                **item,
                "qty": qty,
                "unit_price": r2(unit_price),
                "discount_percent": r2(discount_pct),
                "discount_amount": disc_amt,
                "gst_rate": r2(gst_rate),
                "tax_inclusive": tax_inclusive,
                "taxable_value": taxable_value,
                "cgst_amount": cgst_amt,
                "sgst_amount": sgst_amt,
                "igst_amount": igst_amt,
                "line_total": line_total,
            }
        )

    charges = r2(additional_charges)
    pre_round_total = r2(subtotal + cgst_total + sgst_total + igst_total + charges)
    if apply_round_off:
        rounded_total = float(round(pre_round_total))
        round_off = r2(rounded_total - pre_round_total)
        grand_total = r2(pre_round_total + round_off)
    else:
        round_off = 0.0
        grand_total = pre_round_total

    return {
        "line_items": computed_lines,
        "is_interstate": is_interstate,
        "subtotal": subtotal,
        "discount_total": total_discount,
        "cgst_total": cgst_total,
        "sgst_total": sgst_total,
        "igst_total": igst_total,
        "tax_total": r2(cgst_total + sgst_total + igst_total),
        "additional_charges": charges,
        "round_off": round_off,
        "grand_total": grand_total,
    }

# Filename: schemas.py
# Project: Invoice Application
# Author: Mahipal Singh
# Website: https://www.mahipal.tech/
# Purpose: Pydantic v2 validation schemas including conditional transaction_id enforcement for non-cash payments.

from datetime import date
from typing import Literal
from pydantic import BaseModel, Field, model_validator

PaymentMode = Literal["cash", "upi", "card", "online"]
UserRole = Literal["admin", "viewer"]
PartyType = Literal["customer", "supplier", "both"]
BillDirection = Literal["bill_out", "bill_in"]
PaymentDirection = Literal["in", "out"]

ALLOWED_GST_RATES = {0.0, 5.0, 12.0, 18.0, 28.0}


def validate_transaction_id_rule(
    amount: float,
    payment_mode: PaymentMode | None,
    transaction_id: str | None,
) -> tuple[PaymentMode | None, str | None]:
    """Enforce mandatory transaction_id whenever paid amount > 0 and mode != 'cash'."""
    if amount <= 0:
        return None, None
    mode: PaymentMode = payment_mode or "cash"
    tx = (transaction_id or "").strip() or None
    if mode != "cash" and not tx:
        raise ValueError("transaction_id is required when payment_mode is not 'cash'")
    if mode == "cash":
        tx = None
    return mode, tx


class LoginRequest(BaseModel):
    username: str = Field(min_length=3, max_length=50)
    password: str = Field(min_length=4, max_length=128)


class SetupShopRequest(BaseModel):
    username: str = Field(min_length=3, max_length=50)
    password: str = Field(min_length=6, max_length=128)
    full_name: str = Field(default="Pankaj Saini", min_length=2, max_length=80)
    shop_name: str = Field(default="M/S Pankaj electrical & electronics", min_length=2, max_length=120)
    gstin: str = Field(default="05EWTPS7116E1Z4", max_length=15)
    state_code: str = Field(default="05", min_length=2, max_length=2)
    phone: str = Field(default="9012522548", max_length=20)
    email: str = Field(default="pankajsaini9012@gmail.com", max_length=120)
    address: str = Field(
        default="m/s pankaj electrical & electronics, viadhansabha road, dehradun 248001",
        max_length=300,
    )


class ViewerCreateRequest(BaseModel):
    username: str = Field(min_length=3, max_length=50)
    password: str = Field(min_length=6, max_length=128)
    full_name: str = Field(default="Report Viewer", min_length=2, max_length=80)


class ViewerUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=80)
    password: str | None = Field(default=None, min_length=6, max_length=128)
    is_active: bool | None = None


class BusinessUpdateRequest(BaseModel):
    shop_name: str = Field(min_length=2, max_length=120)
    gstin: str = Field(default="", max_length=15)
    state_code: str = Field(min_length=2, max_length=2)
    phone: str = Field(default="", max_length=20)
    email: str = Field(default="", max_length=120)
    address: str = Field(default="", max_length=300)
    gst_out_prefix: str = Field(default="INV", min_length=1, max_length=12)
    non_gst_out_prefix: str = Field(default="BILL", min_length=1, max_length=12)
    bill_in_prefix: str = Field(default="PUR", min_length=1, max_length=12)
    bank_details: str = Field(default="", max_length=300)
    upi_id: str = Field(default="", max_length=100)
    terms_and_conditions: str = Field(default="", max_length=500)


class PartyCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    type: PartyType = "customer"
    phone: str = Field(default="", max_length=20)
    email: str = Field(default="", max_length=120)
    address: str = Field(default="", max_length=300)
    gstin: str = Field(default="", max_length=15)
    state_code: str = Field(default="27", min_length=2, max_length=2)
    opening_balance: float = 0.0


class PartyUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    type: PartyType | None = None
    phone: str | None = Field(default=None, max_length=20)
    email: str | None = Field(default=None, max_length=120)
    address: str | None = Field(default=None, max_length=300)
    gstin: str | None = Field(default=None, max_length=15)
    state_code: str | None = Field(default=None, min_length=2, max_length=2)


class ItemCreate(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    sku: str = Field(default="", max_length=50)
    hsn_sac: str = Field(default="", max_length=20)
    unit: str = Field(default="pcs", min_length=1, max_length=20)
    purchase_price: float = Field(default=0.0, ge=0.0)
    sale_price: float = Field(default=0.0, ge=0.0)
    gst_rate: float = Field(default=18.0, ge=0.0, le=28.0)
    tax_inclusive: bool = False
    stock_qty: float = Field(default=0.0, ge=0.0)
    low_stock_threshold: float = Field(default=5.0, ge=0.0)

    @model_validator(mode="after")
    def validate_gst_slab(self) -> "ItemCreate":
        if float(self.gst_rate) not in ALLOWED_GST_RATES:
            raise ValueError(f"gst_rate must be one of {sorted(ALLOWED_GST_RATES)}")
        return self


class ItemUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=150)
    sku: str | None = Field(default=None, max_length=50)
    hsn_sac: str | None = Field(default=None, max_length=20)
    unit: str | None = Field(default=None, min_length=1, max_length=20)
    purchase_price: float | None = Field(default=None, ge=0.0)
    sale_price: float | None = Field(default=None, ge=0.0)
    gst_rate: float | None = Field(default=None, ge=0.0, le=28.0)
    tax_inclusive: bool | None = None
    low_stock_threshold: float | None = Field(default=None, ge=0.0)

    @model_validator(mode="after")
    def validate_gst_slab(self) -> "ItemUpdate":
        if self.gst_rate is not None and float(self.gst_rate) not in ALLOWED_GST_RATES:
            raise ValueError(f"gst_rate must be one of {sorted(ALLOWED_GST_RATES)}")
        return self


class StockAdjustRequest(BaseModel):
    qty_delta: float
    reason: str = Field(default="Manual adjustment", min_length=1, max_length=200)

    @model_validator(mode="after")
    def validate_non_zero(self) -> "StockAdjustRequest":
        if self.qty_delta == 0:
            raise ValueError("qty_delta cannot be zero")
        return self


class BillLineItemInput(BaseModel):
    item_id: str | None = None
    name: str = Field(min_length=1, max_length=150)
    hsn_sac: str = Field(default="", max_length=20)
    unit: str = Field(default="pcs", max_length=20)
    qty: float = Field(gt=0.0)
    unit_price: float = Field(ge=0.0)
    discount_percent: float = Field(default=0.0, ge=0.0, le=100.0)
    gst_rate: float = Field(default=0.0, ge=0.0, le=28.0)
    tax_inclusive: bool = False

    @model_validator(mode="after")
    def validate_gst_slab(self) -> "BillLineItemInput":
        if float(self.gst_rate) not in ALLOWED_GST_RATES:
            raise ValueError(f"gst_rate must be one of {sorted(ALLOWED_GST_RATES)}")
        return self


class BillCreate(BaseModel):
    direction: BillDirection
    is_gst: bool = True
    bill_date: date
    party_id: str | None = None
    party_name: str | None = Field(default=None, max_length=120)
    place_of_supply: str | None = Field(default=None, min_length=2, max_length=2)
    line_items: list[BillLineItemInput] = Field(min_length=1)
    additional_charges: float = Field(default=0.0, ge=0.0)
    apply_round_off: bool = True
    paid_amount: float = Field(default=0.0, ge=0.0)
    payment_mode: PaymentMode | None = "cash"
    transaction_id: str | None = Field(default=None, max_length=100)
    notes: str | None = Field(default=None, max_length=400)

    @model_validator(mode="after")
    def validate_payment(self) -> "BillCreate":
        mode, tx = validate_transaction_id_rule(
            self.paid_amount, self.payment_mode, self.transaction_id
        )
        self.payment_mode = mode
        self.transaction_id = tx
        return self


class ExpenseCreate(BaseModel):
    category: str = Field(min_length=1, max_length=60)
    amount: float = Field(gt=0.0)
    expense_date: date
    payment_mode: PaymentMode = "cash"
    transaction_id: str | None = Field(default=None, max_length=100)
    payee: str = Field(default="", max_length=120)
    is_gst_input: bool = False
    gst_amount: float = Field(default=0.0, ge=0.0)
    notes: str = Field(default="", max_length=300)

    @model_validator(mode="after")
    def validate_payment(self) -> "ExpenseCreate":
        mode, tx = validate_transaction_id_rule(
            self.amount, self.payment_mode, self.transaction_id
        )
        assert mode is not None
        self.payment_mode = mode
        self.transaction_id = tx
        return self


class ExpenseUpdate(BaseModel):
    category: str | None = Field(default=None, min_length=1, max_length=60)
    amount: float | None = Field(default=None, gt=0.0)
    expense_date: date | None = None
    payment_mode: PaymentMode | None = None
    transaction_id: str | None = Field(default=None, max_length=100)
    payee: str | None = Field(default=None, max_length=120)
    is_gst_input: bool | None = None
    gst_amount: float | None = Field(default=None, ge=0.0)
    notes: str | None = Field(default=None, max_length=300)


class PaymentCreate(BaseModel):
    direction: PaymentDirection
    party_id: str
    bill_id: str | None = None
    amount: float = Field(gt=0.0)
    payment_date: date
    payment_mode: PaymentMode = "cash"
    transaction_id: str | None = Field(default=None, max_length=100)
    notes: str = Field(default="", max_length=300)

    @model_validator(mode="after")
    def validate_payment(self) -> "PaymentCreate":
        mode, tx = validate_transaction_id_rule(
            self.amount, self.payment_mode, self.transaction_id
        )
        assert mode is not None
        self.payment_mode = mode
        self.transaction_id = tx
        return self

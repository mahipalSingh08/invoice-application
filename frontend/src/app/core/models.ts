/*
 * Filename: models.ts
 * Project: Invoice Application
 * Author: Mahipal Singh
 * Website: https://www.mahipal.tech/
 * Purpose: TypeScript interfaces for users, shop settings, parties, inventory items, bills, expenses, payments, and reports.
 */

export type UserRole = 'admin' | 'viewer';
export type PaymentMode = 'cash' | 'upi' | 'card' | 'online';
export type PartyType = 'customer' | 'supplier' | 'both';
export type BillDirection = 'bill_out' | 'bill_in';
export type PaymentDirection = 'in' | 'out';

export interface User {
  id: string;
  username: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface BusinessSettings {
  id: string;
  shop_name: string;
  gstin: string;
  state_code: string;
  phone: string;
  email: string;
  address: string;
  gst_out_prefix: string;
  non_gst_out_prefix: string;
  bill_in_prefix: string;
  bank_details: string;
  upi_id: string;
  terms_and_conditions: string;
  states: Record<string, string>;
}

export interface Party {
  id: string;
  name: string;
  type: PartyType;
  phone: string;
  email: string;
  address: string;
  gstin: string;
  state_code: string;
  opening_balance: number;
  net_balance: number;
  to_receive: number;
  to_pay: number;
}

export interface LedgerEntry {
  date: string;
  entry_type: string;
  reference: string;
  description: string;
  bill_total: number;
  paid_at_bill: number;
  payment_mode: PaymentMode | null;
  transaction_id: string | null;
  delta: number;
  running_balance: number;
  ref_id: string;
}

export interface Item {
  id: string;
  name: string;
  sku: string;
  hsn_sac: string;
  unit: string;
  purchase_price: number;
  sale_price: number;
  gst_rate: number;
  tax_inclusive: boolean;
  stock_qty: number;
  low_stock_threshold: number;
  is_low_stock: boolean;
  stock_value_purchase: number;
  stock_value_sale: number;
}

export interface StockMovement {
  id: string;
  item_id: string;
  item_name: string;
  movement_type: string;
  qty_delta: number;
  balance_after: number;
  reason: string;
  date: string;
}

export interface BillLineItem {
  item_id?: string | null;
  name: string;
  hsn_sac: string;
  unit: string;
  qty: number;
  unit_price: number;
  discount_percent: number;
  discount_amount?: number;
  gst_rate: number;
  tax_inclusive: boolean;
  taxable_value?: number;
  cgst_amount?: number;
  sgst_amount?: number;
  igst_amount?: number;
  line_total?: number;
}

export interface Bill {
  id: string;
  direction: BillDirection;
  is_gst: boolean;
  bill_no: string;
  financial_year: string;
  quarter: string;
  bill_date: string;
  party_id: string | null;
  party_snapshot: {
    id: string | null;
    name: string;
    phone: string;
    address: string;
    gstin: string;
    state_code: string;
  };
  shop_snapshot: {
    shop_name: string;
    gstin: string;
    state_code: string;
    phone: string;
    email: string;
    address: string;
    bank_details: string;
    upi_id: string;
    terms_and_conditions: string;
  };
  place_of_supply: string;
  is_interstate: boolean;
  line_items: BillLineItem[];
  subtotal: number;
  discount_total: number;
  cgst_total: number;
  sgst_total: number;
  igst_total: number;
  tax_total: number;
  additional_charges: number;
  round_off: number;
  grand_total: number;
  initial_paid_amount: number;
  paid_amount: number;
  payment_mode: PaymentMode | null;
  transaction_id: string | null;
  status: 'paid' | 'partial' | 'unpaid' | 'cancelled';
  notes: string;
  created_at: string;
}

export interface Expense {
  id: string;
  category: string;
  amount: number;
  expense_date: string;
  financial_year: string;
  quarter: string;
  payment_mode: PaymentMode;
  transaction_id: string | null;
  payee: string;
  is_gst_input: boolean;
  gst_amount: number;
  notes: string;
}

export interface Payment {
  id: string;
  direction: PaymentDirection;
  party_id: string;
  party_name: string;
  bill_id: string | null;
  bill_no: string | null;
  amount: number;
  payment_date: string;
  payment_mode: PaymentMode;
  transaction_id: string | null;
  notes: string;
}

export interface PeriodMetrics {
  bill_out_count: number;
  bill_out_gst_count: number;
  bill_out_non_gst_count: number;
  sales_gross: number;
  sales_taxable: number;
  output_gst: { cgst: number; sgst: number; igst: number; total: number };
  bill_in_count: number;
  purchases_gross: number;
  purchases_taxable: number;
  input_gst: { cgst: number; sgst: number; igst: number; expense_gst: number; total: number };
  net_gst_payable: number;
  operating_expenses: number;
  expense_count: number;
  gross_profit: number;
  net_profit: number;
  total_collections: number;
  total_payouts: number;
}

export interface DashboardReport {
  period: 'monthly' | 'quarterly' | 'yearly';
  period_label: string;
  financial_year: string;
  metrics: PeriodMetrics;
  receivables_total: number;
  payables_total: number;
  inventory_count: number;
  inventory_value: number;
  low_stock_count: number;
  low_stock_items: Item[];
  recent_bills: Bill[];
  monthly_series: Array<{
    year: number;
    month: number;
    label: string;
    sales_gross: number;
    sales_taxable: number;
    purchases_taxable: number;
    expenses: number;
    net_profit: number;
  }>;
}

export interface CustomerReportRow {
  party_id: string | null;
  customer_name: string;
  phone: string;
  gstin: string;
  bill_count: number;
  gst_bill_count: number;
  non_gst_bill_count: number;
  total_taxable: number;
  total_gst: number;
  total_billed: number;
  paid_on_bills: number;
  payments_in: number;
  total_collected: number;
  current_to_receive: number;
  last_bill_date: string | null;
}

export interface CustomerReport {
  period: string;
  period_label: string;
  financial_year: string;
  totals: {
    customer_count: number;
    bill_count: number;
    total_billed: number;
    total_gst: number;
    total_collected: number;
    total_to_receive: number;
  };
  customers: CustomerReportRow[];
}

export interface PnlReport {
  period: string;
  period_label: string;
  financial_year: string;
  summary: PeriodMetrics;
  quarterly_breakdown: Array<PeriodMetrics & { quarter: string; label: string }>;
  monthly_breakdown: Array<PeriodMetrics & { year: number; month: number; label: string }>;
}

export interface GstSegmentSummary {
  count: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

export interface GstReport {
  period: string;
  period_label: string;
  financial_year: string;
  output_gst: { cgst: number; sgst: number; igst: number; total: number };
  input_gst: { cgst: number; sgst: number; igst: number; expense_gst: number; total: number };
  net_gst_payable: number;
  b2b: GstSegmentSummary;
  b2c: GstSegmentSummary;
  hsn_summary: Array<{
    hsn_sac: string;
    gst_rate: number;
    qty: number;
    taxable_value: number;
    cgst: number;
    sgst: number;
    igst: number;
    total_value: number;
  }>;
}

export interface ExpenseReport {
  period: string;
  period_label: string;
  financial_year: string;
  total_expenses: number;
  count: number;
  by_category: Array<{ category: string; count: number; amount: number }>;
  by_payment_mode: { cash: number; upi: number; card: number; online: number };
}

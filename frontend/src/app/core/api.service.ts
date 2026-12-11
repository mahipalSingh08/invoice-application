/*
 * Filename: api.service.ts
 * Project: Invoice Application
 * Author: Mahipal Singh
 * Website: https://www.mahipal.tech/
 * Purpose: Typed Angular HTTP client service wrapping all backend REST endpoints.
 */

import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  Bill,
  BusinessSettings,
  CustomerReport,
  DashboardReport,
  Expense,
  ExpenseReport,
  GstReport,
  Item,
  LedgerEntry,
  Party,
  Payment,
  PnlReport,
  StockMovement,
  User,
} from './models';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly base = environment.apiUrl;

  constructor(private http: HttpClient) {}

  private buildParams(filters: Record<string, string | number | boolean | null | undefined>): HttpParams {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(filters)) {
      if (v !== null && v !== undefined && v !== '') {
        params = params.set(k, String(v));
      }
    }
    return params;
  }

  health(): Observable<{ status: string; database: string }> {
    return this.http.get<{ status: string; database: string }>(`${this.base}/api/health`);
  }

  // Business & Users
  getBusiness(): Observable<BusinessSettings> {
    return this.http.get<BusinessSettings>(`${this.base}/api/business`);
  }

  updateBusiness(payload: Partial<BusinessSettings>): Observable<BusinessSettings> {
    return this.http.put<BusinessSettings>(`${this.base}/api/business`, payload);
  }

  exportBackup(): Observable<Record<string, unknown>> {
    return this.http.get<Record<string, unknown>>(`${this.base}/api/business/backup`);
  }

  listUsers(): Observable<User[]> {
    return this.http.get<User[]>(`${this.base}/api/auth/users`);
  }

  createViewer(payload: { username: string; password: string; full_name: string }): Observable<User> {
    return this.http.post<User>(`${this.base}/api/auth/viewer`, payload);
  }

  updateViewer(payload: { full_name?: string; password?: string; is_active?: boolean }): Observable<User> {
    return this.http.patch<User>(`${this.base}/api/auth/viewer`, payload);
  }

  // Parties
  listParties(filters: { type?: string; q?: string } = {}): Observable<Party[]> {
    return this.http.get<Party[]>(`${this.base}/api/parties`, { params: this.buildParams(filters) });
  }

  createParty(payload: Record<string, unknown>): Observable<Party> {
    return this.http.post<Party>(`${this.base}/api/parties`, payload);
  }

  updateParty(id: string, payload: Record<string, unknown>): Observable<Party> {
    return this.http.put<Party>(`${this.base}/api/parties/${id}`, payload);
  }

  deleteParty(id: string): Observable<{ deleted: boolean }> {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/api/parties/${id}`);
  }

  getPartyLedger(id: string): Observable<{ party: Party; opening_net_balance: number; entries: LedgerEntry[] }> {
    return this.http.get<{ party: Party; opening_net_balance: number; entries: LedgerEntry[] }>(
      `${this.base}/api/parties/${id}/ledger`
    );
  }

  // Items
  listItems(filters: { q?: string; low_stock_only?: boolean } = {}): Observable<Item[]> {
    return this.http.get<Item[]>(`${this.base}/api/items`, { params: this.buildParams(filters) });
  }

  createItem(payload: Record<string, unknown>): Observable<Item> {
    return this.http.post<Item>(`${this.base}/api/items`, payload);
  }

  updateItem(id: string, payload: Record<string, unknown>): Observable<Item> {
    return this.http.put<Item>(`${this.base}/api/items/${id}`, payload);
  }

  deleteItem(id: string): Observable<{ deleted: boolean }> {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/api/items/${id}`);
  }

  adjustStock(id: string, qty_delta: number, reason: string): Observable<Item> {
    return this.http.post<Item>(`${this.base}/api/items/${id}/adjust`, { qty_delta, reason });
  }

  listItemMovements(id: string): Observable<StockMovement[]> {
    return this.http.get<StockMovement[]>(`${this.base}/api/items/${id}/movements`);
  }

  // Bills (Bill Out & Bill In)
  listBills(filters: Record<string, string | number | boolean | null | undefined> = {}): Observable<Bill[]> {
    return this.http.get<Bill[]>(`${this.base}/api/bills`, { params: this.buildParams(filters) });
  }

  getBill(id: string): Observable<Bill> {
    return this.http.get<Bill>(`${this.base}/api/bills/${id}`);
  }

  createBill(payload: Record<string, unknown>): Observable<Bill> {
    return this.http.post<Bill>(`${this.base}/api/bills`, payload);
  }

  cancelBill(id: string): Observable<Bill> {
    return this.http.patch<Bill>(`${this.base}/api/bills/${id}/cancel`, {});
  }

  // Expenses
  listExpenses(filters: Record<string, string | number | boolean | null | undefined> = {}): Observable<Expense[]> {
    return this.http.get<Expense[]>(`${this.base}/api/expenses`, { params: this.buildParams(filters) });
  }

  createExpense(payload: Record<string, unknown>): Observable<Expense> {
    return this.http.post<Expense>(`${this.base}/api/expenses`, payload);
  }

  updateExpense(id: string, payload: Record<string, unknown>): Observable<Expense> {
    return this.http.put<Expense>(`${this.base}/api/expenses/${id}`, payload);
  }

  deleteExpense(id: string): Observable<{ deleted: boolean }> {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/api/expenses/${id}`);
  }

  // Payments
  listPayments(filters: Record<string, string | number | boolean | null | undefined> = {}): Observable<Payment[]> {
    return this.http.get<Payment[]>(`${this.base}/api/payments`, { params: this.buildParams(filters) });
  }

  createPayment(payload: Record<string, unknown>): Observable<Payment> {
    return this.http.post<Payment>(`${this.base}/api/payments`, payload);
  }

  deletePayment(id: string): Observable<{ deleted: boolean }> {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/api/payments/${id}`);
  }

  // Reports
  getDashboardReport(filters: Record<string, string | number | undefined> = {}): Observable<DashboardReport> {
    return this.http.get<DashboardReport>(`${this.base}/api/reports/dashboard`, {
      params: this.buildParams(filters),
    });
  }

  getPnlReport(filters: Record<string, string | number | undefined> = {}): Observable<PnlReport> {
    return this.http.get<PnlReport>(`${this.base}/api/reports/pnl`, {
      params: this.buildParams(filters),
    });
  }

  getCustomerReport(filters: Record<string, string | number | undefined> = {}): Observable<CustomerReport> {
    return this.http.get<CustomerReport>(`${this.base}/api/reports/customers`, {
      params: this.buildParams(filters),
    });
  }

  getGstReport(filters: Record<string, string | number | undefined> = {}): Observable<GstReport> {
    return this.http.get<GstReport>(`${this.base}/api/reports/gst`, {
      params: this.buildParams(filters),
    });
  }

  getExpenseReport(filters: Record<string, string | number | undefined> = {}): Observable<ExpenseReport> {
    return this.http.get<ExpenseReport>(`${this.base}/api/reports/expenses`, {
      params: this.buildParams(filters),
    });
  }
}

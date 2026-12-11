/*
 * Filename: expenses.component.ts
 * Project: Invoice Application
 * Author: Mahipal Singh
 * Website: https://www.mahipal.tech/
 * Purpose: Monthly and FY expense tracker with category filtering and mandatory transaction ID for non-cash modes.
 */

import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { Expense, PaymentMode } from '../../core/models';
import { MONTHS_LIST, getCurrentFinancialYear, getFinancialYearOptions } from '../../shared/fy.util';
import { InrPipe } from '../../shared/inr.pipe';

@Component({
  selector: 'app-expenses',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatCheckboxModule,
    InrPipe,
  ],
  template: `
    <div class="page-header">
      <div>
        <h1>Monthly Expenses</h1>
        <p>Track shop rent, electricity, salaries, transport, and other overheads</p>
      </div>
      @if (auth.isAdmin()) {
        <button mat-flat-button color="primary" (click)="openNewExpense()">
          <mat-icon>add</mat-icon> Add Expense
        </button>
      }
    </div>

    @if (errorMsg()) {
      <div class="alert-err">{{ errorMsg() }}</div>
    }

    @if (showForm() && auth.isAdmin()) {
      <div class="card-panel">
        <h3>{{ editingId() ? 'Edit Expense' : 'Record Expense' }}</h3>
        <form [formGroup]="expenseForm" (ngSubmit)="saveExpense()" class="form-grid">
          <mat-form-field appearance="outline">
            <mat-label>Category</mat-label>
            <mat-select formControlName="category">
              @for (c of categories; track c) {
                <mat-option [value]="c">{{ c }}</mat-option>
              }
            </mat-select>
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Amount (₹)</mat-label>
            <input matInput type="number" formControlName="amount" />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Expense Date</mat-label>
            <input matInput type="date" formControlName="expense_date" />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Payment Mode</mat-label>
            <mat-select formControlName="payment_mode" (selectionChange)="onModeChange($event.value)">
              <mat-option value="cash">Cash</mat-option>
              <mat-option value="upi">UPI</mat-option>
              <mat-option value="card">Card</mat-option>
              <mat-option value="online">Online (Bank/NEFT)</mat-option>
            </mat-select>
          </mat-form-field>

          @if (expenseForm.controls.payment_mode.value !== 'cash') {
            <mat-form-field appearance="outline">
              <mat-label>Transaction ID *</mat-label>
              <input matInput formControlName="transaction_id" placeholder="Required for non-cash" />
            </mat-form-field>
          }

          <mat-form-field appearance="outline">
            <mat-label>Payee / Vendor</mat-label>
            <input matInput formControlName="payee" />
          </mat-form-field>

          <div class="checkbox-cell">
            <mat-checkbox formControlName="is_gst_input">Claim GST Input Credit</mat-checkbox>
          </div>

          @if (expenseForm.controls.is_gst_input.value) {
            <mat-form-field appearance="outline">
              <mat-label>GST Amount (₹)</mat-label>
              <input matInput type="number" formControlName="gst_amount" />
            </mat-form-field>
          }

          <mat-form-field appearance="outline" class="full-span">
            <mat-label>Notes</mat-label>
            <input matInput formControlName="notes" />
          </mat-form-field>

          <div class="action-row full-span">
            <button mat-flat-button color="primary" type="submit" [disabled]="expenseForm.invalid">
              {{ editingId() ? 'Update Expense' : 'Save Expense' }}
            </button>
            <button mat-button type="button" (click)="showForm.set(false)">Cancel</button>
          </div>
        </form>
      </div>
    }

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Filtered Expenses Total</div>
        <div class="kpi-value">{{ totalAmount() | inr }}</div>
        <div class="kpi-sub">{{ expenses().length }} entries</div>
      </div>
    </div>

    <div class="card-panel">
      <div class="filter-bar">
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Scope</mat-label>
          <mat-select [(ngModel)]="scope" (selectionChange)="loadExpenses()">
            <mat-option value="monthly">Month</mat-option>
            <mat-option value="fy">Full Financial Year</mat-option>
          </mat-select>
        </mat-form-field>

        @if (scope === 'monthly') {
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Month</mat-label>
            <mat-select [(ngModel)]="month" (selectionChange)="loadExpenses()">
              @for (m of months; track m.value) {
                <mat-option [value]="m.value">{{ m.label }}</mat-option>
              }
            </mat-select>
          </mat-form-field>

          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Year</mat-label>
            <mat-select [(ngModel)]="year" (selectionChange)="loadExpenses()">
              @for (y of yearOptions; track y) {
                <mat-option [value]="y">{{ y }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        } @else {
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Financial Year</mat-label>
            <mat-select [(ngModel)]="fy" (selectionChange)="loadExpenses()">
              @for (f of fyOptions; track f) {
                <mat-option [value]="f">FY {{ f }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        }

        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Category</mat-label>
          <mat-select [(ngModel)]="categoryFilter" (selectionChange)="loadExpenses()">
            <mat-option value="">All Categories</mat-option>
            @for (c of categories; track c) {
              <mat-option [value]="c">{{ c }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
      </div>

      @if (expenses().length === 0) {
        <div class="empty-state">No expenses recorded for this period.</div>
      } @else {
        <div class="table-scroll desktop-only">
          <table class="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Category</th>
                <th>Payee</th>
                <th>Mode / Txn ID</th>
                <th class="num">Amount</th>
                @if (auth.isAdmin()) {
                  <th>Actions</th>
                }
              </tr>
            </thead>
            <tbody>
              @for (e of expenses(); track e.id) {
                <tr>
                  <td>{{ e.expense_date.slice(0, 10) }}</td>
                  <td><strong>{{ e.category }}</strong></td>
                  <td>{{ e.payee || '-' }}</td>
                  <td>
                    <span class="badge badge-muted">{{ e.payment_mode.toUpperCase() }}</span>
                    @if (e.transaction_id) {
                      <span class="text-muted" style="margin-left: 6px; font-size: 0.82rem">{{ e.transaction_id }}</span>
                    }
                  </td>
                  <td class="num"><strong>{{ e.amount | inr }}</strong></td>
                  @if (auth.isAdmin()) {
                    <td>
                      <div class="action-row">
                        <button mat-icon-button (click)="editExpense(e)"><mat-icon>edit</mat-icon></button>
                        <button mat-icon-button color="warn" (click)="deleteExpense(e)"><mat-icon>delete</mat-icon></button>
                      </div>
                    </td>
                  }
                </tr>
              }
            </tbody>
          </table>
        </div>

        <div class="mobile-only mobile-card-list">
          @for (e of expenses(); track e.id) {
            <div class="m-card">
              <div class="m-card-top">
                <div>
                  <div class="m-card-title">{{ e.category }}</div>
                  <div class="m-card-sub">{{ e.expense_date.slice(0, 10) }} • {{ e.payee || 'General' }}</div>
                </div>
                <strong>{{ e.amount | inr }}</strong>
              </div>
              <div class="m-card-grid">
                <div style="grid-column: 1 / -1">
                  <div class="m-card-label">Payment Mode</div>
                  <span>
                    {{ e.payment_mode.toUpperCase() }}
                    @if (e.transaction_id) {
                      ({{ e.transaction_id }})
                    }
                  </span>
                </div>
              </div>
              @if (auth.isAdmin()) {
                <div class="m-card-actions">
                  <button mat-stroked-button (click)="editExpense(e)">Edit</button>
                  <button mat-button color="warn" (click)="deleteExpense(e)">Delete</button>
                </div>
              }
            </div>
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      .checkbox-cell {
        display: flex;
        align-items: center;
      }
      .full-span {
        grid-column: 1 / -1;
      }
      .alert-err {
        background: #fee2e2;
        color: #991b1b;
        padding: 10px 14px;
        border-radius: 8px;
        margin-bottom: 14px;
      }
    `,
  ],
})
export class ExpensesComponent implements OnInit {
  readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);

  readonly expenses = signal<Expense[]>([]);
  readonly totalAmount = signal(0);
  readonly showForm = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly errorMsg = signal('');

  readonly categories = [
    'Rent',
    'Electricity & Water',
    'Staff Salaries',
    'Transport & Freight',
    'Packaging',
    'Internet & Phone',
    'Marketing',
    'Repairs & Maintenance',
    'Miscellaneous',
  ];

  scope: 'monthly' | 'fy' = 'monthly';
  month = new Date().getMonth() + 1;
  year = new Date().getFullYear();
  fy = getCurrentFinancialYear();
  categoryFilter = '';

  readonly months = MONTHS_LIST;
  readonly fyOptions = getFinancialYearOptions(4);
  readonly yearOptions = [this.year - 2, this.year - 1, this.year, this.year + 1];

  readonly expenseForm = this.fb.nonNullable.group({
    category: ['Rent', Validators.required],
    amount: [0, [Validators.required, Validators.min(1)]],
    expense_date: [new Date().toISOString().slice(0, 10), Validators.required],
    payment_mode: ['cash' as PaymentMode, Validators.required],
    transaction_id: [''],
    payee: [''],
    is_gst_input: [false],
    gst_amount: [0, Validators.min(0)],
    notes: [''],
  });

  ngOnInit(): void {
    this.loadExpenses();
  }

  loadExpenses(): void {
    const params: Record<string, string | number> = {};
    if (this.scope === 'monthly') {
      params['year'] = this.year;
      params['month'] = this.month;
    } else {
      params['fy'] = this.fy;
    }
    if (this.categoryFilter) {
      params['category'] = this.categoryFilter;
    }
    this.api.listExpenses(params).subscribe({
      next: (res) => {
        this.expenses.set(res);
        this.totalAmount.set(res.reduce((acc, item) => acc + item.amount, 0));
      },
    });
  }

  openNewExpense(): void {
    this.editingId.set(null);
    this.expenseForm.reset({
      category: 'Rent',
      amount: 0,
      expense_date: new Date().toISOString().slice(0, 10),
      payment_mode: 'cash',
      transaction_id: '',
      payee: '',
      is_gst_input: false,
      gst_amount: 0,
      notes: '',
    });
    this.onModeChange('cash');
    this.showForm.set(true);
  }

  editExpense(e: Expense): void {
    this.editingId.set(e.id);
    this.expenseForm.patchValue({
      ...e,
      expense_date: e.expense_date.slice(0, 10),
      transaction_id: e.transaction_id || '',
    });
    this.onModeChange(e.payment_mode);
    this.showForm.set(true);
  }

  onModeChange(mode: PaymentMode): void {
    const txCtrl = this.expenseForm.controls.transaction_id;
    if (mode !== 'cash') {
      txCtrl.setValidators([Validators.required]);
    } else {
      txCtrl.clearValidators();
      txCtrl.setValue('');
    }
    txCtrl.updateValueAndValidity();
  }

  saveExpense(): void {
    if (this.expenseForm.invalid) return;
    this.errorMsg.set('');
    const id = this.editingId();
    const val = this.expenseForm.getRawValue();
    const req$ = id ? this.api.updateExpense(id, val) : this.api.createExpense(val);
    req$.subscribe({
      next: () => {
        this.showForm.set(false);
        this.loadExpenses();
      },
      error: (err) => this.errorMsg.set(err?.error?.detail || 'Failed to save expense.'),
    });
  }

  deleteExpense(e: Expense): void {
    if (!confirm(`Delete expense "${e.category}" (${e.amount})?`)) return;
    this.api.deleteExpense(e.id).subscribe({
      next: () => this.loadExpenses(),
      error: (err) => this.errorMsg.set(err?.error?.detail || 'Delete failed.'),
    });
  }
}

/*
 * Filename: reports-overview.component.ts
 * Project: Invoice Application
 * Author: Mahipal Singh
 * Website: https://www.mahipal.tech/
 * Purpose: Tabbed financial reports for Monthly/Quarterly/Yearly P&L, GST Output vs Input summary, and expense breakdown.
 */

import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatTabsModule } from '@angular/material/tabs';
import { ApiService } from '../../core/api.service';
import { ExpenseReport, GstReport, PnlReport } from '../../core/models';
import {
  MONTHS_LIST,
  QUARTERS_LIST,
  downloadCsv,
  getCurrentFinancialYear,
  getCurrentQuarter,
  getFinancialYearOptions,
} from '../../shared/fy.util';
import { InrPipe } from '../../shared/inr.pipe';

@Component({
  selector: 'app-reports-overview',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatSelectModule,
    MatTabsModule,
    InrPipe,
  ],
  template: `
    <div class="page-header">
      <div>
        <h1>Financial, P&L & GST Reports</h1>
        <p>Monthly, Quarterly (Q1–Q4), and Yearly (Apr–Mar FY) earnings, GST & expenses</p>
      </div>
      <button mat-stroked-button (click)="exportPnlCsv()" [disabled]="!pnl()">
        <mat-icon>download</mat-icon> Export FY P&L CSV
      </button>
    </div>

    <div class="card-panel filter-bar">
      <mat-form-field appearance="outline" subscriptSizing="dynamic">
        <mat-label>Financial Year</mat-label>
        <mat-select [(ngModel)]="fy" (selectionChange)="loadAll()">
          @for (f of fyOptions; track f) {
            <mat-option [value]="f">FY {{ f }}</mat-option>
          }
        </mat-select>
      </mat-form-field>

      <mat-form-field appearance="outline" subscriptSizing="dynamic">
        <mat-label>GST / Expense Period</mat-label>
        <mat-select [(ngModel)]="period" (selectionChange)="loadGstAndExpenses()">
          <mat-option value="monthly">Monthly</mat-option>
          <mat-option value="quarterly">Quarterly</mat-option>
          <mat-option value="yearly">Yearly</mat-option>
        </mat-select>
      </mat-form-field>

      @if (period === 'quarterly') {
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Quarter</mat-label>
          <mat-select [(ngModel)]="quarter" (selectionChange)="loadGstAndExpenses()">
            @for (q of quarters; track q.value) {
              <mat-option [value]="q.value">{{ q.label }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
      }

      @if (period === 'monthly') {
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Month</mat-label>
          <mat-select [(ngModel)]="month" (selectionChange)="loadGstAndExpenses()">
            @for (m of months; track m.value) {
              <mat-option [value]="m.value">{{ m.label }}</mat-option>
            }
          </mat-select>
        </mat-form-field>

        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Year</mat-label>
          <mat-select [(ngModel)]="year" (selectionChange)="loadGstAndExpenses()">
            @for (y of yearOptions; track y) {
              <mat-option [value]="y">{{ y }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
      }
    </div>

    <mat-tab-group>
      <mat-tab label="Profit & Loss (Quarterly & Monthly)">
        @if (pnl(); as p) {
          <div class="kpi-grid" style="margin-top: 16px">
            <div class="kpi-card">
              <div class="kpi-label">FY Sales (Excl. GST)</div>
              <div class="kpi-value">{{ p.summary.sales_taxable | inr }}</div>
              <div class="kpi-sub">Gross (incl. GST): {{ p.summary.sales_gross | inr }}</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">FY Purchases (Bill In)</div>
              <div class="kpi-value">{{ p.summary.purchases_taxable | inr }}</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">FY Operating Expenses</div>
              <div class="kpi-value">{{ p.summary.operating_expenses | inr }}</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">FY Net Profit</div>
              <div class="kpi-value" [class.text-success]="p.summary.net_profit >= 0" [class.text-danger]="p.summary.net_profit < 0">
                {{ p.summary.net_profit | inr }}
              </div>
              <div class="kpi-sub">Gross Profit: {{ p.summary.gross_profit | inr }}</div>
            </div>
          </div>

          <div class="card-panel">
            <h3>Quarterly Breakdown (FY {{ fy }})</h3>
            <div class="table-scroll">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Quarter</th>
                    <th class="num">Bills Out</th>
                    <th class="num">Sales (Taxable)</th>
                    <th class="num">Purchases</th>
                    <th class="num">Expenses</th>
                    <th class="num">Net Profit</th>
                    <th class="num">Net GST</th>
                  </tr>
                </thead>
                <tbody>
                  @for (q of p.quarterly_breakdown; track q.quarter) {
                    <tr>
                      <td><strong>{{ q.quarter }}</strong></td>
                      <td class="num">{{ q.bill_out_count }}</td>
                      <td class="num">{{ q.sales_taxable | inr }}</td>
                      <td class="num">{{ q.purchases_taxable | inr }}</td>
                      <td class="num">{{ q.operating_expenses | inr }}</td>
                      <td class="num" [class.text-success]="q.net_profit >= 0" [class.text-danger]="q.net_profit < 0">
                        <strong>{{ q.net_profit | inr }}</strong>
                      </td>
                      <td class="num">{{ q.net_gst_payable | inr }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>

          <div class="card-panel">
            <h3>Monthly Breakdown (FY {{ fy }})</h3>
            <div class="table-scroll">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Month</th>
                    <th class="num">Bills Out</th>
                    <th class="num">Gross Sales</th>
                    <th class="num">Purchases</th>
                    <th class="num">Expenses</th>
                    <th class="num">Collections</th>
                    <th class="num">Net Profit</th>
                  </tr>
                </thead>
                <tbody>
                  @for (m of p.monthly_breakdown; track m.label) {
                    <tr>
                      <td><strong>{{ m.label }}</strong></td>
                      <td class="num">{{ m.bill_out_count }}</td>
                      <td class="num">{{ m.sales_gross | inr }}</td>
                      <td class="num">{{ m.purchases_taxable | inr }}</td>
                      <td class="num">{{ m.operating_expenses | inr }}</td>
                      <td class="num">{{ m.total_collections | inr }}</td>
                      <td class="num" [class.text-success]="m.net_profit >= 0" [class.text-danger]="m.net_profit < 0">
                        <strong>{{ m.net_profit | inr }}</strong>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        }
      </mat-tab>

      <mat-tab label="GST Summary (Output vs Input)">
        @if (gst(); as g) {
          <div class="kpi-grid" style="margin-top: 16px">
            <div class="kpi-card">
              <div class="kpi-label">Output GST (Bill Out)</div>
              <div class="kpi-value">{{ g.output_gst.total | inr }}</div>
              <div class="kpi-sub">
                CGST {{ g.output_gst.cgst | inr }} • SGST {{ g.output_gst.sgst | inr }} • IGST {{ g.output_gst.igst | inr }}
              </div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">Input GST Credit (Bill In + Exp)</div>
              <div class="kpi-value">{{ g.input_gst.total | inr }}</div>
              <div class="kpi-sub">{{ g.period_label }}</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">Net GST Payable</div>
              <div class="kpi-value" [class.text-danger]="g.net_gst_payable > 0" [class.text-success]="g.net_gst_payable <= 0">
                {{ g.net_gst_payable | inr }}
              </div>
            </div>
          </div>

          <div class="card-panel">
            <h3>B2B vs B2C GST Sales ({{ g.period_label }})</h3>
            <table class="data-table">
              <thead>
                <tr>
                  <th>Segment</th>
                  <th class="num">Invoices</th>
                  <th class="num">Taxable</th>
                  <th class="num">CGST</th>
                  <th class="num">SGST</th>
                  <th class="num">IGST</th>
                  <th class="num">Total</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><strong>B2B (With GSTIN)</strong></td>
                  <td class="num">{{ g.b2b.count }}</td>
                  <td class="num">{{ g.b2b.taxable | inr }}</td>
                  <td class="num">{{ g.b2b.cgst | inr }}</td>
                  <td class="num">{{ g.b2b.sgst | inr }}</td>
                  <td class="num">{{ g.b2b.igst | inr }}</td>
                  <td class="num">{{ g.b2b.total | inr }}</td>
                </tr>
                <tr>
                  <td><strong>B2C (Unregistered)</strong></td>
                  <td class="num">{{ g.b2c.count }}</td>
                  <td class="num">{{ g.b2c.taxable | inr }}</td>
                  <td class="num">{{ g.b2c.cgst | inr }}</td>
                  <td class="num">{{ g.b2c.sgst | inr }}</td>
                  <td class="num">{{ g.b2c.igst | inr }}</td>
                  <td class="num">{{ g.b2c.total | inr }}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="card-panel">
            <h3>HSN-wise Outward GST Summary</h3>
            @if (g.hsn_summary.length === 0) {
              <div class="empty-state">No GST outward supplies in this period.</div>
            } @else {
              <table class="data-table">
                <thead>
                  <tr>
                    <th>HSN/SAC</th>
                    <th class="num">GST%</th>
                    <th class="num">Qty</th>
                    <th class="num">Taxable</th>
                    <th class="num">CGST</th>
                    <th class="num">SGST</th>
                    <th class="num">IGST</th>
                    <th class="num">Total</th>
                  </tr>
                </thead>
                <tbody>
                  @for (h of g.hsn_summary; track h.hsn_sac + h.gst_rate) {
                    <tr>
                      <td><strong>{{ h.hsn_sac }}</strong></td>
                      <td class="num">{{ h.gst_rate }}%</td>
                      <td class="num">{{ h.qty }}</td>
                      <td class="num">{{ h.taxable_value | inr }}</td>
                      <td class="num">{{ h.cgst | inr }}</td>
                      <td class="num">{{ h.sgst | inr }}</td>
                      <td class="num">{{ h.igst | inr }}</td>
                      <td class="num">{{ h.total_value | inr }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            }
          </div>
        }
      </mat-tab>

      <mat-tab label="Expense Breakdown">
        @if (expReport(); as er) {
          <div class="kpi-grid" style="margin-top: 16px">
            <div class="kpi-card">
              <div class="kpi-label">Total Expenses ({{ er.period_label }})</div>
              <div class="kpi-value">{{ er.total_expenses | inr }}</div>
              <div class="kpi-sub">{{ er.count }} entries</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">Cash</div>
              <div class="kpi-value">{{ er.by_payment_mode.cash | inr }}</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">UPI / Card / Online</div>
              <div class="kpi-value">
                {{ er.by_payment_mode.upi + er.by_payment_mode.card + er.by_payment_mode.online | inr }}
              </div>
              <div class="kpi-sub">
                UPI: {{ er.by_payment_mode.upi | inr }} • Card: {{ er.by_payment_mode.card | inr }} • Online: {{ er.by_payment_mode.online | inr }}
              </div>
            </div>
          </div>

          <div class="card-panel">
            <h3>Expenses by Category</h3>
            @if (er.by_category.length === 0) {
              <div class="empty-state">No expenses in this period.</div>
            } @else {
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Category</th>
                    <th class="num">Count</th>
                    <th class="num">Total Amount</th>
                  </tr>
                </thead>
                <tbody>
                  @for (c of er.by_category; track c.category) {
                    <tr>
                      <td><strong>{{ c.category }}</strong></td>
                      <td class="num">{{ c.count }}</td>
                      <td class="num">{{ c.amount | inr }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            }
          </div>
        }
      </mat-tab>
    </mat-tab-group>
  `,
})
export class ReportsOverviewComponent implements OnInit {
  private readonly api = inject(ApiService);

  readonly pnl = signal<PnlReport | null>(null);
  readonly gst = signal<GstReport | null>(null);
  readonly expReport = signal<ExpenseReport | null>(null);

  fy = getCurrentFinancialYear();
  period: 'monthly' | 'quarterly' | 'yearly' = 'monthly';
  quarter = getCurrentQuarter();
  month = new Date().getMonth() + 1;
  year = new Date().getFullYear();

  readonly fyOptions = getFinancialYearOptions(5);
  readonly quarters = QUARTERS_LIST;
  readonly months = MONTHS_LIST;
  readonly yearOptions = [this.year - 2, this.year - 1, this.year, this.year + 1];

  ngOnInit(): void {
    this.loadAll();
  }

  loadAll(): void {
    this.api.getPnlReport({ period: 'yearly', fy: this.fy }).subscribe({
      next: (res) => this.pnl.set(res),
    });
    this.loadGstAndExpenses();
  }

  loadGstAndExpenses(): void {
    const params = {
      period: this.period,
      fy: this.fy,
      quarter: this.quarter,
      year: this.year,
      month: this.month,
    };
    this.api.getGstReport(params).subscribe({ next: (res) => this.gst.set(res) });
    this.api.getExpenseReport(params).subscribe({ next: (res) => this.expReport.set(res) });
  }

  exportPnlCsv(): void {
    const p = this.pnl();
    if (!p) return;
    downloadCsv(
      `pnl-fy-${this.fy}.csv`,
      ['Month', 'Bills Out', 'Gross Sales', 'Sales Taxable', 'Purchases', 'Expenses', 'Net Profit'],
      p.monthly_breakdown.map((m) => [
        m.label,
        m.bill_out_count,
        m.sales_gross,
        m.sales_taxable,
        m.purchases_taxable,
        m.operating_expenses,
        m.net_profit,
      ])
    );
  }
}

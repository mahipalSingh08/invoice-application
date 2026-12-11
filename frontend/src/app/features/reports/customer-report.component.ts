/*
 * Filename: customer-report.component.ts
 * Project: Invoice Application
 * Author: Mahipal Singh
 * Website: https://www.mahipal.tech/
 * Purpose: Customer-wise sales, GST vs Non-GST counts, collections, pending dues, and CSV export screen.
 */

import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { ApiService } from '../../core/api.service';
import { CustomerReport } from '../../core/models';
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
  selector: 'app-customer-report',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    InrPipe,
  ],
  template: `
    <div class="page-header">
      <div>
        <h1>Customer Report</h1>
        <p>Customer-wise Bill Out sales, GST vs Non-GST split, collections, and pending dues</p>
      </div>
      <button mat-stroked-button (click)="exportCsv()" [disabled]="!report()?.customers?.length">
        <mat-icon>download</mat-icon> Export CSV
      </button>
    </div>

    <div class="card-panel filter-bar">
      <mat-form-field appearance="outline" subscriptSizing="dynamic">
        <mat-label>Period</mat-label>
        <mat-select [(ngModel)]="period" (selectionChange)="loadReport()">
          <mat-option value="monthly">Monthly</mat-option>
          <mat-option value="quarterly">Quarterly (FY)</mat-option>
          <mat-option value="yearly">Yearly (FY)</mat-option>
          <mat-option value="all">All Time</mat-option>
        </mat-select>
      </mat-form-field>

      @if (period === 'quarterly' || period === 'yearly') {
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Financial Year</mat-label>
          <mat-select [(ngModel)]="fy" (selectionChange)="loadReport()">
            @for (f of fyOptions; track f) {
              <mat-option [value]="f">FY {{ f }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
      }

      @if (period === 'quarterly') {
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Quarter</mat-label>
          <mat-select [(ngModel)]="quarter" (selectionChange)="loadReport()">
            @for (q of quarters; track q.value) {
              <mat-option [value]="q.value">{{ q.label }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
      }

      @if (period === 'monthly') {
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Month</mat-label>
          <mat-select [(ngModel)]="month" (selectionChange)="loadReport()">
            @for (m of months; track m.value) {
              <mat-option [value]="m.value">{{ m.label }}</mat-option>
            }
          </mat-select>
        </mat-form-field>

        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Year</mat-label>
          <mat-select [(ngModel)]="year" (selectionChange)="loadReport()">
            @for (y of yearOptions; track y) {
              <mat-option [value]="y">{{ y }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
      }

      <mat-form-field appearance="outline" subscriptSizing="dynamic" class="filter-grow">
        <mat-label>Search Customer</mat-label>
        <input matInput [(ngModel)]="search" (ngModelChange)="loadReport()" />
      </mat-form-field>
    </div>

    @if (report(); as data) {
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Customers / Bills</div>
          <div class="kpi-value">{{ data.totals.customer_count }} / {{ data.totals.bill_count }}</div>
          <div class="kpi-sub">{{ data.period_label }}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Billed</div>
          <div class="kpi-value">{{ data.totals.total_billed | inr }}</div>
          <div class="kpi-sub">Output GST: {{ data.totals.total_gst | inr }}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Collected</div>
          <div class="kpi-value text-success">{{ data.totals.total_collected | inr }}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Current Pending (To Receive)</div>
          <div class="kpi-value text-danger">{{ data.totals.total_to_receive | inr }}</div>
        </div>
      </div>

      <div class="card-panel">
        @if (data.customers.length === 0) {
          <div class="empty-state">No customer billing data found for this period.</div>
        } @else {
          <div class="table-scroll desktop-only">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Phone / GSTIN</th>
                  <th class="num">Bills (GST / Non-GST)</th>
                  <th class="num">Taxable</th>
                  <th class="num">GST</th>
                  <th class="num">Total Billed</th>
                  <th class="num">Collected</th>
                  <th class="num">Pending Due</th>
                  <th>Last Bill</th>
                </tr>
              </thead>
              <tbody>
                @for (c of data.customers; track c.customer_name + (c.party_id || '')) {
                  <tr>
                    <td><strong>{{ c.customer_name }}</strong></td>
                    <td>
                      <div>{{ c.phone || '-' }}</div>
                      @if (c.gstin) {
                        <div class="text-muted" style="font-size: 0.76rem">{{ c.gstin }}</div>
                      }
                    </td>
                    <td class="num">{{ c.bill_count }} ({{ c.gst_bill_count }} / {{ c.non_gst_bill_count }})</td>
                    <td class="num">{{ c.total_taxable | inr }}</td>
                    <td class="num">{{ c.total_gst | inr }}</td>
                    <td class="num"><strong>{{ c.total_billed | inr }}</strong></td>
                    <td class="num text-success">{{ c.total_collected | inr }}</td>
                    <td class="num" [class.text-danger]="c.current_to_receive > 0">{{ c.current_to_receive | inr }}</td>
                    <td>{{ c.last_bill_date || '-' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>

          <div class="mobile-only mobile-card-list">
            @for (c of data.customers; track c.customer_name + (c.party_id || '')) {
              <div class="m-card">
                <div class="m-card-top">
                  <div>
                    <div class="m-card-title">{{ c.customer_name }}</div>
                    <div class="m-card-sub">
                      {{ c.phone || 'No phone' }} • {{ c.bill_count }} bills (GST: {{ c.gst_bill_count }}, Non-GST: {{ c.non_gst_bill_count }})
                    </div>
                  </div>
                </div>
                <div class="m-card-grid">
                  <div>
                    <div class="m-card-label">Total Billed</div>
                    <strong>{{ c.total_billed | inr }}</strong>
                  </div>
                  <div>
                    <div class="m-card-label">Collected</div>
                    <strong class="text-success">{{ c.total_collected | inr }}</strong>
                  </div>
                  <div>
                    <div class="m-card-label">Pending Due</div>
                    <strong [class.text-danger]="c.current_to_receive > 0">{{ c.current_to_receive | inr }}</strong>
                  </div>
                  <div>
                    <div class="m-card-label">Last Bill</div>
                    <span>{{ c.last_bill_date || '-' }}</span>
                  </div>
                </div>
              </div>
            }
          </div>
        }
      </div>
    }
  `,
})
export class CustomerReportComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly report = signal<CustomerReport | null>(null);

  period: 'monthly' | 'quarterly' | 'yearly' | 'all' = 'yearly';
  fy = getCurrentFinancialYear();
  quarter = getCurrentQuarter();
  month = new Date().getMonth() + 1;
  year = new Date().getFullYear();
  search = '';

  readonly fyOptions = getFinancialYearOptions(5);
  readonly quarters = QUARTERS_LIST;
  readonly months = MONTHS_LIST;
  readonly yearOptions = [this.year - 2, this.year - 1, this.year, this.year + 1];

  ngOnInit(): void {
    this.loadReport();
  }

  loadReport(): void {
    this.api
      .getCustomerReport({
        period: this.period,
        fy: this.fy,
        quarter: this.quarter,
        year: this.year,
        month: this.month,
        q: this.search,
      })
      .subscribe({ next: (res) => this.report.set(res) });
  }

  exportCsv(): void {
    const data = this.report();
    if (!data) return;
    downloadCsv(
      `customer-report-${data.period}-${data.financial_year}.csv`,
      [
        'Customer',
        'Phone',
        'GSTIN',
        'Total Bills',
        'GST Bills',
        'Non-GST Bills',
        'Taxable (INR)',
        'GST (INR)',
        'Total Billed (INR)',
        'Total Collected (INR)',
        'Pending To Receive (INR)',
        'Last Bill Date',
      ],
      data.customers.map((c) => [
        c.customer_name,
        c.phone,
        c.gstin,
        c.bill_count,
        c.gst_bill_count,
        c.non_gst_bill_count,
        c.total_taxable,
        c.total_gst,
        c.total_billed,
        c.total_collected,
        c.current_to_receive,
        c.last_bill_date || '',
      ])
    );
  }
}

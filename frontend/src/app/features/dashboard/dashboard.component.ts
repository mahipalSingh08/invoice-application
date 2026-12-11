/*
 * Filename: dashboard.component.ts
 * Project: Invoice Application
 * Author: Mahipal Singh
 * Website: https://www.mahipal.tech/
 * Purpose: Business dashboard displaying monthly/quarterly/yearly KPIs, Chart.js trend chart, low-stock alerts, and recent bills.
 */

import { CommonModule } from '@angular/common';
import { AfterViewInit, Component, ElementRef, OnDestroy, OnInit, ViewChild, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { Chart, registerables } from 'chart.js';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { Bill, DashboardReport } from '../../core/models';
import {
  MONTHS_LIST,
  QUARTERS_LIST,
  getCurrentFinancialYear,
  getCurrentQuarter,
  getFinancialYearOptions,
} from '../../shared/fy.util';
import { InrPipe } from '../../shared/inr.pipe';
import { PdfService } from '../../shared/pdf.service';

Chart.register(...registerables);

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatSelectModule,
    InrPipe,
  ],
  template: `
    <div class="page-header">
      <div>
        <h1>Business Dashboard</h1>
        <p>{{ report()?.period_label || 'Loading summary...' }} • Financial Year {{ fy }}</p>
      </div>
      @if (auth.isAdmin()) {
        <div class="action-row">
          <a mat-flat-button color="primary" routerLink="/bills/out">
            <mat-icon>add</mat-icon> New Bill Out (Sale)
          </a>
          <a mat-stroked-button routerLink="/bills/in">
            <mat-icon>add_shopping_cart</mat-icon> New Bill In (Purchase)
          </a>
        </div>
      }
    </div>

    <div class="card-panel filter-bar">
      <mat-form-field appearance="outline" subscriptSizing="dynamic">
        <mat-label>Period View</mat-label>
        <mat-select [(ngModel)]="period" (selectionChange)="loadDashboard()">
          <mat-option value="monthly">Monthly</mat-option>
          <mat-option value="quarterly">Quarterly (FY)</mat-option>
          <mat-option value="yearly">Yearly (Apr–Mar FY)</mat-option>
        </mat-select>
      </mat-form-field>

      @if (period !== 'monthly') {
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Financial Year</mat-label>
          <mat-select [(ngModel)]="fy" (selectionChange)="loadDashboard()">
            @for (item of fyOptions; track item) {
              <mat-option [value]="item">FY {{ item }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
      }

      @if (period === 'quarterly') {
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Quarter</mat-label>
          <mat-select [(ngModel)]="quarter" (selectionChange)="loadDashboard()">
            @for (q of quarters; track q.value) {
              <mat-option [value]="q.value">{{ q.label }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
      }

      @if (period === 'monthly') {
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Month</mat-label>
          <mat-select [(ngModel)]="month" (selectionChange)="loadDashboard()">
            @for (m of months; track m.value) {
              <mat-option [value]="m.value">{{ m.label }}</mat-option>
            }
          </mat-select>
        </mat-form-field>

        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Year</mat-label>
          <mat-select [(ngModel)]="year" (selectionChange)="loadDashboard()">
            @for (y of yearOptions; track y) {
              <mat-option [value]="y">{{ y }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
      }
    </div>

    @if (report(); as data) {
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Bill Out (Sales)</div>
          <div class="kpi-value">{{ data.metrics.sales_gross | inr }}</div>
          <div class="kpi-sub">
            {{ data.metrics.bill_out_count }} bills (GST: {{ data.metrics.bill_out_gst_count }}, Non-GST: {{ data.metrics.bill_out_non_gst_count }})
          </div>
        </div>

        <div class="kpi-card">
          <div class="kpi-label">Bill In (Purchases)</div>
          <div class="kpi-value">{{ data.metrics.purchases_gross | inr }}</div>
          <div class="kpi-sub">{{ data.metrics.bill_in_count }} purchase bills</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-label">Operating Expenses</div>
          <div class="kpi-value">{{ data.metrics.operating_expenses | inr }}</div>
          <div class="kpi-sub">{{ data.metrics.expense_count }} entries</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-label">Net Profit / Earnings</div>
          <div class="kpi-value" [class.text-success]="data.metrics.net_profit >= 0" [class.text-danger]="data.metrics.net_profit < 0">
            {{ data.metrics.net_profit | inr }}
          </div>
          <div class="kpi-sub">Gross Profit: {{ data.metrics.gross_profit | inr }}</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-label">To Receive (Customers)</div>
          <div class="kpi-value text-success">{{ data.receivables_total | inr }}</div>
          <div class="kpi-sub">Collections in period: {{ data.metrics.total_collections | inr }}</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-label">To Pay (Suppliers)</div>
          <div class="kpi-value text-danger">{{ data.payables_total | inr }}</div>
          <div class="kpi-sub">Inventory Value: {{ data.inventory_value | inr }}</div>
        </div>
      </div>

      <div class="dashboard-split">
        <div class="card-panel">
          <h3 class="section-title">FY {{ data.financial_year }} Monthly Trend (Sales vs Purchases & Expenses)</h3>
          <div class="chart-wrap">
            <canvas #trendCanvas></canvas>
          </div>
        </div>

        <div class="card-panel">
          <div class="section-header">
            <h3 class="section-title">Low Stock Alerts ({{ data.low_stock_count }})</h3>
            <a mat-button routerLink="/inventory">View All</a>
          </div>
          @if (data.low_stock_items.length === 0) {
            <div class="empty-state">All items are well stocked.</div>
          } @else {
            <table class="data-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th class="num">Stock</th>
                  <th class="num">Min</th>
                </tr>
              </thead>
              <tbody>
                @for (item of data.low_stock_items; track item.id) {
                  <tr>
                    <td>{{ item.name }}</td>
                    <td class="num text-danger">{{ item.stock_qty }} {{ item.unit }}</td>
                    <td class="num">{{ item.low_stock_threshold }}</td>
                  </tr>
                }
              </tbody>
            </table>
          }
        </div>
      </div>

      <div class="card-panel">
        <div class="section-header">
          <h3 class="section-title">Recent Bills (Bill Out & Bill In)</h3>
          <div class="action-row">
            <a mat-button routerLink="/bills/out">Bill Out List</a>
            <a mat-button routerLink="/bills/in">Bill In List</a>
          </div>
        </div>
        @if (data.recent_bills.length === 0) {
          <div class="empty-state">No bills recorded yet.</div>
        } @else {
          <div class="table-scroll desktop-only">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Bill No</th>
                  <th>Flow</th>
                  <th>Date</th>
                  <th>Party</th>
                  <th>Type</th>
                  <th class="num">Total</th>
                  <th>Status</th>
                  <th>PDF</th>
                </tr>
              </thead>
              <tbody>
                @for (b of data.recent_bills; track b.id) {
                  <tr>
                    <td><strong>{{ b.bill_no }}</strong></td>
                    <td>
                      <span class="badge" [class.badge-info]="b.direction === 'bill_out'" [class.badge-muted]="b.direction === 'bill_in'">
                        {{ b.direction === 'bill_out' ? 'Bill Out' : 'Bill In' }}
                      </span>
                    </td>
                    <td>{{ b.bill_date.slice(0, 10) }}</td>
                    <td>{{ b.party_snapshot.name }}</td>
                    <td>{{ b.is_gst ? 'GST' : 'Non-GST' }}</td>
                    <td class="num">{{ b.grand_total | inr }}</td>
                    <td>
                      <span class="badge" [ngClass]="'badge-' + b.status">{{ b.status }}</span>
                    </td>
                    <td>
                      <button mat-icon-button (click)="downloadPdf(b)" title="Download A4 PDF">
                        <mat-icon>picture_as_pdf</mat-icon>
                      </button>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>

          <div class="mobile-only mobile-card-list">
            @for (b of data.recent_bills; track b.id) {
              <div class="m-card">
                <div class="m-card-top">
                  <div>
                    <div class="m-card-title">{{ b.bill_no }} • {{ b.party_snapshot.name }}</div>
                    <div class="m-card-sub">
                      {{ b.direction === 'bill_out' ? 'Bill Out' : 'Bill In' }} • {{ b.bill_date.slice(0, 10) }}
                    </div>
                  </div>
                  <span class="badge" [ngClass]="'badge-' + b.status">{{ b.status }}</span>
                </div>
                <div class="m-card-actions" style="justify-content: space-between; align-items: center">
                  <strong>{{ b.grand_total | inr }}</strong>
                  <button mat-stroked-button (click)="downloadPdf(b)">
                    <mat-icon>picture_as_pdf</mat-icon> A4 PDF
                  </button>
                </div>
              </div>
            }
          </div>
        }
      </div>
    }
  `,
  styles: [
    `
      .dashboard-split {
        display: grid;
        grid-template-columns: 2fr 1fr;
        gap: 16px;
      }
      @media (max-width: 960px) {
        .dashboard-split {
          grid-template-columns: 1fr;
        }
      }
      .section-title {
        margin: 0 0 12px;
        font-size: 1rem;
        font-weight: 600;
        color: #1e293b;
      }
      .section-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
      }
      .chart-wrap {
        position: relative;
        height: 280px;
      }
      @media (max-width: 768px) {
        .chart-wrap {
          height: 210px;
        }
      }
    `,
  ],
})
export class DashboardComponent implements OnInit, AfterViewInit, OnDestroy {
  readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly pdf = inject(PdfService);

  @ViewChild('trendCanvas') trendCanvas?: ElementRef<HTMLCanvasElement>;
  private chartInstance?: Chart;

  readonly report = signal<DashboardReport | null>(null);
  period: 'monthly' | 'quarterly' | 'yearly' = 'monthly';
  fy = getCurrentFinancialYear();
  quarter = getCurrentQuarter();
  month = new Date().getMonth() + 1;
  year = new Date().getFullYear();

  readonly fyOptions = getFinancialYearOptions(5);
  readonly quarters = QUARTERS_LIST;
  readonly months = MONTHS_LIST;
  readonly yearOptions = [this.year - 2, this.year - 1, this.year, this.year + 1];

  ngOnInit(): void {
    this.loadDashboard();
  }

  ngAfterViewInit(): void {
    if (this.report()) {
      this.renderChart(this.report()!);
    }
  }

  ngOnDestroy(): void {
    this.chartInstance?.destroy();
  }

  loadDashboard(): void {
    this.api
      .getDashboardReport({
        period: this.period,
        fy: this.fy,
        quarter: this.quarter,
        year: this.year,
        month: this.month,
      })
      .subscribe({
        next: (res) => {
          this.report.set(res);
          setTimeout(() => this.renderChart(res), 0);
        },
      });
  }

  downloadPdf(bill: Bill): void {
    this.pdf.generateBillA4(bill, 'download');
  }

  private renderChart(data: DashboardReport): void {
    if (!this.trendCanvas) return;
    this.chartInstance?.destroy();
    const labels = data.monthly_series.map((m) => m.label);
    this.chartInstance = new Chart(this.trendCanvas.nativeElement, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Sales (Excl. GST)',
            data: data.monthly_series.map((m) => m.sales_taxable),
            backgroundColor: '#1d4ed8',
            borderRadius: 4,
          },
          {
            label: 'Purchases',
            data: data.monthly_series.map((m) => m.purchases_taxable),
            backgroundColor: '#f59e0b',
            borderRadius: 4,
          },
          {
            label: 'Expenses',
            data: data.monthly_series.map((m) => m.expenses),
            backgroundColor: '#ef4444',
            borderRadius: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom' },
        },
      },
    });
  }
}

/*
 * Filename: billing.component.ts
 * Project: Invoice Application
 * Author: Mahipal Singh
 * Website: https://www.mahipal.tech/
 * Purpose: Mobile-responsive Bill Out (sales) and Bill In (purchases) builder, list, cancellation, and A4 PDF trigger.
 */

import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { Bill, BillDirection, BusinessSettings, Item, Party, PaymentMode } from '../../core/models';
import { INDIAN_STATES } from '../../shared/fy.util';
import { InrPipe } from '../../shared/inr.pipe';
import { PdfService } from '../../shared/pdf.service';

interface DraftLine {
  item_id: string | null;
  name: string;
  hsn_sac: string;
  unit: string;
  qty: number;
  unit_price: number;
  discount_percent: number;
  gst_rate: number;
  tax_inclusive: boolean;
}

@Component({
  selector: 'app-billing',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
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
        <h1>{{ direction === 'bill_out' ? 'Bill Out (Sales Invoices)' : 'Bill In (Purchase Bills)' }}</h1>
        <p>
          {{
            direction === 'bill_out'
              ? 'Create GST Tax Invoices & Non-GST Bills, download A4 PDFs, and track collections'
              : 'Record supplier GST & Non-GST purchase bills to restock inventory'
          }}
        </p>
      </div>
      @if (auth.isAdmin()) {
        <button mat-flat-button color="primary" (click)="toggleCreate()">
          <mat-icon>{{ showBuilder() ? 'close' : 'add' }}</mat-icon>
          {{ showBuilder() ? 'Close Builder' : direction === 'bill_out' ? 'New Bill Out' : 'New Bill In' }}
        </button>
      }
    </div>

    @if (errorMsg()) {
      <div class="alert-err">{{ errorMsg() }}</div>
    }

    @if (showBuilder() && auth.isAdmin()) {
      <div class="card-panel">
        <h3>
          {{ direction === 'bill_out' ? 'Create Bill Out' : 'Create Bill In' }}
          <span class="badge" [class.badge-info]="isGst" [class.badge-muted]="!isGst" style="margin-left: 8px">
            {{ isGst ? 'GST Mode' : 'Non-GST Mode' }}
          </span>
        </h3>

        <div class="form-grid" style="margin-top: 12px">
          <div class="checkbox-cell">
            <mat-checkbox [(ngModel)]="isGst">GST Bill (CGST/SGST/IGST)</mat-checkbox>
          </div>

          <mat-form-field appearance="outline">
            <mat-label>Bill Date</mat-label>
            <input matInput type="date" [(ngModel)]="billDate" />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>{{ direction === 'bill_out' ? 'Customer' : 'Supplier *' }}</mat-label>
            <mat-select [(ngModel)]="selectedPartyId" (selectionChange)="onPartyChange($event.value)">
              @if (direction === 'bill_out') {
                <mat-option value="">Walk-in Customer (Cash)</mat-option>
              }
              @for (p of filteredParties(); track p.id) {
                <mat-option [value]="p.id">{{ p.name }} {{ p.phone ? '(' + p.phone + ')' : '' }}</mat-option>
              }
            </mat-select>
          </mat-form-field>

          @if (!selectedPartyId && direction === 'bill_out') {
            <mat-form-field appearance="outline">
              <mat-label>Walk-in Customer Name</mat-label>
              <input matInput [(ngModel)]="walkinName" />
            </mat-form-field>
          }

          <mat-form-field appearance="outline">
            <mat-label>Place of Supply</mat-label>
            <mat-select [(ngModel)]="placeOfSupply">
              @for (s of states; track s.code) {
                <mat-option [value]="s.code">{{ s.name }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        </div>

        <h4 style="margin: 14px 0 8px">Line Items</h4>

        <!-- Desktop Line Items Table -->
        <div class="table-scroll desktop-only">
          <table class="data-table">
            <thead>
              <tr>
                <th style="min-width: 190px">Catalog Item</th>
                <th style="min-width: 150px">Description</th>
                <th style="width: 90px">HSN</th>
                <th style="width: 80px">Qty</th>
                <th style="width: 105px">Rate (₹)</th>
                <th style="width: 80px">Disc%</th>
                @if (isGst) {
                  <th style="width: 95px">GST%</th>
                }
                <th class="num" style="width: 110px">Line Total</th>
                <th style="width: 50px"></th>
              </tr>
            </thead>
            <tbody>
              @for (line of lines; track $index; let i = $index) {
                <tr>
                  <td>
                    <select class="native-select" [ngModel]="line.item_id || ''" (ngModelChange)="onItemPick(i, $event)">
                      <option value="">-- Custom / Service --</option>
                      @for (it of items(); track it.id) {
                        <option [value]="it.id">{{ it.name }} (Stock: {{ it.stock_qty }})</option>
                      }
                    </select>
                  </td>
                  <td><input class="native-input" [(ngModel)]="line.name" placeholder="Item name" /></td>
                  <td><input class="native-input" [(ngModel)]="line.hsn_sac" placeholder="HSN" /></td>
                  <td><input class="native-input" type="number" min="0.01" [(ngModel)]="line.qty" /></td>
                  <td><input class="native-input" type="number" min="0" [(ngModel)]="line.unit_price" /></td>
                  <td><input class="native-input" type="number" min="0" max="100" [(ngModel)]="line.discount_percent" /></td>
                  @if (isGst) {
                    <td>
                      <select class="native-select" [(ngModel)]="line.gst_rate">
                        @for (r of gstRates; track r) {
                          <option [ngValue]="r">{{ r }}%</option>
                        }
                      </select>
                    </td>
                  }
                  <td class="num"><strong>{{ previewLineTotal(line) | inr }}</strong></td>
                  <td>
                    @if (lines.length > 1) {
                      <button mat-icon-button color="warn" (click)="removeLine(i)">
                        <mat-icon>delete</mat-icon>
                      </button>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        <!-- Mobile Line Items Cards -->
        <div class="mobile-only mobile-card-list">
          @for (line of lines; track $index; let i = $index) {
            <div class="m-card line-card">
              <div class="m-card-top">
                <span class="m-card-label">Item #{{ i + 1 }}</span>
                @if (lines.length > 1) {
                  <button mat-icon-button color="warn" (click)="removeLine(i)" aria-label="Remove line">
                    <mat-icon>delete</mat-icon>
                  </button>
                }
              </div>

              <div class="m-line-fields">
                <label class="m-field">
                  <span>Pick from Inventory</span>
                  <select class="native-select" [ngModel]="line.item_id || ''" (ngModelChange)="onItemPick(i, $event)">
                    <option value="">-- Custom / Service --</option>
                    @for (it of items(); track it.id) {
                      <option [value]="it.id">{{ it.name }} (Stock: {{ it.stock_qty }})</option>
                    }
                  </select>
                </label>

                <label class="m-field">
                  <span>Item Description *</span>
                  <input class="native-input" [(ngModel)]="line.name" placeholder="Item name" />
                </label>

                <div class="m-line-row-2">
                  <label class="m-field">
                    <span>Qty</span>
                    <input class="native-input" type="number" min="0.01" [(ngModel)]="line.qty" />
                  </label>
                  <label class="m-field">
                    <span>Unit</span>
                    <input class="native-input" [(ngModel)]="line.unit" placeholder="pcs" />
                  </label>
                </div>

                <div class="m-line-row-2">
                  <label class="m-field">
                    <span>Rate (₹)</span>
                    <input class="native-input" type="number" min="0" [(ngModel)]="line.unit_price" />
                  </label>
                  <label class="m-field">
                    <span>Disc %</span>
                    <input class="native-input" type="number" min="0" max="100" [(ngModel)]="line.discount_percent" />
                  </label>
                </div>

                @if (isGst) {
                  <div class="m-line-row-2">
                    <label class="m-field">
                      <span>HSN/SAC</span>
                      <input class="native-input" [(ngModel)]="line.hsn_sac" placeholder="HSN" />
                    </label>
                    <label class="m-field">
                      <span>GST %</span>
                      <select class="native-select" [(ngModel)]="line.gst_rate">
                        @for (r of gstRates; track r) {
                          <option [ngValue]="r">{{ r }}%</option>
                        }
                      </select>
                    </label>
                  </div>
                }
              </div>

              <div class="m-line-total">
                <span>Line Total</span>
                <strong>{{ previewLineTotal(line) | inr }}</strong>
              </div>
            </div>
          }
        </div>

        <div style="margin-top: 10px">
          <button mat-stroked-button (click)="addLine()" class="full-width-mobile">
            <mat-icon>add</mat-icon> Add Line Item
          </button>
        </div>

        <div class="builder-footer">
          <div class="form-grid" style="flex: 1; width: 100%">
            <mat-form-field appearance="outline">
              <mat-label>Additional Charges (₹)</mat-label>
              <input matInput type="number" min="0" [(ngModel)]="additionalCharges" />
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>Paid Amount (₹)</mat-label>
              <input matInput type="number" min="0" [(ngModel)]="paidAmount" />
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>Payment Mode</mat-label>
              <mat-select [(ngModel)]="paymentMode">
                <mat-option value="cash">Cash</mat-option>
                <mat-option value="upi">UPI</mat-option>
                <mat-option value="card">Card</mat-option>
                <mat-option value="online">Online (NEFT/IMPS/Bank)</mat-option>
              </mat-select>
            </mat-form-field>

            @if (paidAmount > 0 && paymentMode !== 'cash') {
              <mat-form-field appearance="outline">
                <mat-label>Transaction ID *</mat-label>
                <input matInput [(ngModel)]="transactionId" placeholder="Required for non-cash payment" />
              </mat-form-field>
            }

            <mat-form-field appearance="outline" class="full-span">
              <mat-label>Notes</mat-label>
              <input matInput [(ngModel)]="notes" />
            </mat-form-field>
          </div>

          <div class="totals-box">
            <div class="tot-row">
              <span>Taxable Subtotal</span>
              <span>{{ previewSummary().subtotal | inr }}</span>
            </div>
            @if (isGst) {
              @if (isInterstate()) {
                <div class="tot-row">
                  <span>IGST</span>
                  <span>{{ previewSummary().tax | inr }}</span>
                </div>
              } @else {
                <div class="tot-row">
                  <span>CGST + SGST</span>
                  <span>{{ previewSummary().tax | inr }}</span>
                </div>
              }
            }
            <div class="tot-row">
              <span>Round Off</span>
              <span>{{ previewSummary().roundOff | inr }}</span>
            </div>
            <div class="tot-row tot-grand">
              <span>Grand Total</span>
              <span>{{ previewSummary().grandTotal | inr }}</span>
            </div>
            <div class="action-row totals-actions">
              <button mat-button type="button" (click)="fillFullPaid()">Mark Fully Paid</button>
              <button mat-flat-button color="primary" [disabled]="submitting()" (click)="submitBill()">
                {{ submitting() ? 'Saving...' : 'Save & Generate Bill' }}
              </button>
            </div>
          </div>
        </div>
      </div>
    }

    <div class="card-panel">
      <div class="filter-bar">
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Tax Type</mat-label>
          <mat-select [(ngModel)]="gstFilter" (selectionChange)="loadBills()">
            <mat-option value="">All (GST & Non-GST)</mat-option>
            <mat-option value="true">GST Only</mat-option>
            <mat-option value="false">Non-GST Only</mat-option>
          </mat-select>
        </mat-form-field>

        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Status</mat-label>
          <mat-select [(ngModel)]="statusFilter" (selectionChange)="loadBills()">
            <mat-option value="">All Statuses</mat-option>
            <mat-option value="paid">Paid</mat-option>
            <mat-option value="partial">Partial</mat-option>
            <mat-option value="unpaid">Unpaid</mat-option>
            <mat-option value="cancelled">Cancelled</mat-option>
          </mat-select>
        </mat-form-field>

        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="filter-grow">
          <mat-label>Search Bill No or Party</mat-label>
          <input matInput [(ngModel)]="search" (ngModelChange)="loadBills()" />
        </mat-form-field>
      </div>

      @if (bills().length === 0) {
        <div class="empty-state">No bills found.</div>
      } @else {
        <!-- Desktop Bills Table -->
        <div class="table-scroll desktop-only">
          <table class="data-table">
            <thead>
              <tr>
                <th>Bill No</th>
                <th>Date</th>
                <th>Party</th>
                <th>Type</th>
                <th>Payment</th>
                <th class="num">Total</th>
                <th class="num">Paid</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              @for (b of bills(); track b.id) {
                <tr>
                  <td><strong>{{ b.bill_no }}</strong></td>
                  <td>{{ b.bill_date.slice(0, 10) }}</td>
                  <td>{{ b.party_snapshot.name }}</td>
                  <td>
                    <span class="badge" [class.badge-info]="b.is_gst" [class.badge-muted]="!b.is_gst">
                      {{ b.is_gst ? 'GST' : 'Non-GST' }}
                    </span>
                  </td>
                  <td>
                    @if (b.paid_amount > 0 && b.payment_mode) {
                      <span>{{ b.payment_mode.toUpperCase() }}</span>
                      @if (b.transaction_id) {
                        <div class="text-muted" style="font-size: 0.76rem">{{ b.transaction_id }}</div>
                      }
                    } @else {
                      <span class="text-muted">-</span>
                    }
                  </td>
                  <td class="num"><strong>{{ b.grand_total | inr }}</strong></td>
                  <td class="num">{{ b.paid_amount | inr }}</td>
                  <td><span class="badge" [ngClass]="'badge-' + b.status">{{ b.status }}</span></td>
                  <td>
                    <div class="action-row">
                      <button mat-icon-button title="Download A4 PDF" (click)="pdf.generateBillA4(b, 'download')">
                        <mat-icon>picture_as_pdf</mat-icon>
                      </button>
                      <button mat-icon-button title="Print A4" (click)="pdf.generateBillA4(b, 'print')">
                        <mat-icon>print</mat-icon>
                      </button>
                      @if (auth.isAdmin() && b.status !== 'cancelled') {
                        <button mat-icon-button color="warn" title="Cancel Bill" (click)="cancelBill(b)">
                          <mat-icon>cancel</mat-icon>
                        </button>
                      }
                    </div>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        <!-- Mobile Bills Card List -->
        <div class="mobile-only mobile-card-list">
          @for (b of bills(); track b.id) {
            <div class="m-card">
              <div class="m-card-top">
                <div>
                  <div class="m-card-title">{{ b.bill_no }} • {{ b.party_snapshot.name }}</div>
                  <div class="m-card-sub">
                    {{ b.bill_date.slice(0, 10) }} • {{ b.is_gst ? 'GST' : 'Non-GST' }}
                  </div>
                </div>
                <span class="badge" [ngClass]="'badge-' + b.status">{{ b.status }}</span>
              </div>

              <div class="m-card-grid">
                <div>
                  <div class="m-card-label">Grand Total</div>
                  <strong>{{ b.grand_total | inr }}</strong>
                </div>
                <div>
                  <div class="m-card-label">Paid</div>
                  <span>{{ b.paid_amount | inr }}</span>
                </div>
                @if (b.paid_amount > 0 && b.payment_mode) {
                  <div style="grid-column: 1 / -1">
                    <div class="m-card-label">Payment Mode</div>
                    <span>
                      {{ b.payment_mode.toUpperCase() }}
                      @if (b.transaction_id) {
                        ({{ b.transaction_id }})
                      }
                    </span>
                  </div>
                }
              </div>

              <div class="m-card-actions">
                <button mat-stroked-button (click)="pdf.generateBillA4(b, 'download')">
                  <mat-icon>picture_as_pdf</mat-icon> PDF
                </button>
                <button mat-stroked-button (click)="pdf.generateBillA4(b, 'print')">
                  <mat-icon>print</mat-icon> Print
                </button>
                @if (auth.isAdmin() && b.status !== 'cancelled') {
                  <button mat-button color="warn" (click)="cancelBill(b)">Cancel</button>
                }
              </div>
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
      .native-input,
      .native-select {
        width: 100%;
        padding: 8px 10px;
        border: 1px solid #cbd5e1;
        border-radius: 6px;
        font-size: 0.9rem;
        background: #fff;
      }
      .line-card {
        background: #f8fafc;
      }
      .m-line-fields {
        display: flex;
        flex-direction: column;
        gap: 8px;
        margin-top: 4px;
      }
      .m-line-row-2 {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 8px;
      }
      .m-field {
        display: flex;
        flex-direction: column;
        gap: 3px;
      }
      .m-field span {
        font-size: 0.74rem;
        font-weight: 600;
        color: #475569;
      }
      .m-line-total {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-top: 10px;
        padding-top: 8px;
        border-top: 1px dashed #cbd5e1;
        color: #1a365d;
      }
      .builder-footer {
        display: flex;
        flex-wrap: wrap;
        gap: 16px;
        margin-top: 18px;
        align-items: flex-start;
      }
      .totals-box {
        min-width: 280px;
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        border-radius: 10px;
        padding: 14px;
      }
      .totals-actions {
        margin-top: 12px;
        justify-content: flex-end;
      }
      .tot-row {
        display: flex;
        justify-content: space-between;
        padding: 4px 0;
        font-size: 0.92rem;
      }
      .tot-grand {
        margin-top: 6px;
        padding-top: 8px;
        border-top: 1px solid #cbd5e1;
        font-weight: 700;
        font-size: 1.05rem;
        color: #1a365d;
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
      @media (max-width: 768px) {
        .totals-box {
          min-width: 0;
          width: 100%;
        }
        .totals-actions {
          flex-direction: column;
          align-items: stretch;
        }
        .full-width-mobile {
          width: 100%;
        }
      }
    `,
  ],
})
export class BillingComponent implements OnInit {
  readonly auth = inject(AuthService);
  readonly pdf = inject(PdfService);
  private readonly api = inject(ApiService);
  private readonly route = inject(ActivatedRoute);

  direction: BillDirection = 'bill_out';
  readonly states = INDIAN_STATES;
  readonly gstRates = [0, 5, 12, 18, 28];

  readonly bills = signal<Bill[]>([]);
  readonly parties = signal<Party[]>([]);
  readonly items = signal<Item[]>([]);
  readonly business = signal<BusinessSettings | null>(null);
  readonly showBuilder = signal(false);
  readonly submitting = signal(false);
  readonly errorMsg = signal('');

  // Filters
  gstFilter = '';
  statusFilter = '';
  search = '';

  // Builder state
  isGst = true;
  billDate = new Date().toISOString().slice(0, 10);
  selectedPartyId = '';
  walkinName = 'Walk-in Customer';
  placeOfSupply = '05';
  additionalCharges = 0;
  paidAmount = 0;
  paymentMode: PaymentMode = 'cash';
  transactionId = '';
  notes = '';
  lines: DraftLine[] = [this.blankLine()];

  ngOnInit(): void {
    this.route.data.subscribe((d) => {
      this.direction = (d['direction'] as BillDirection) || 'bill_out';
      this.showBuilder.set(false);
      this.loadMasterData();
      this.loadBills();
    });
  }

  private blankLine(): DraftLine {
    return {
      item_id: null,
      name: '',
      hsn_sac: '',
      unit: 'pcs',
      qty: 1,
      unit_price: 0,
      discount_percent: 0,
      gst_rate: 18,
      tax_inclusive: false,
    };
  }

  loadMasterData(): void {
    this.api.getBusiness().subscribe({
      next: (biz) => {
        this.business.set(biz);
        this.placeOfSupply = biz.state_code;
      },
    });
    this.api.listParties().subscribe({ next: (res) => this.parties.set(res) });
    this.api.listItems().subscribe({ next: (res) => this.items.set(res) });
  }

  filteredParties(): Party[] {
    const needed = this.direction === 'bill_out' ? 'customer' : 'supplier';
    return this.parties().filter((p) => p.type === needed || p.type === 'both');
  }

  loadBills(): void {
    this.api
      .listBills({
        direction: this.direction,
        is_gst: this.gstFilter,
        status: this.statusFilter,
        q: this.search,
      })
      .subscribe({ next: (res) => this.bills.set(res) });
  }

  toggleCreate(): void {
    this.errorMsg.set('');
    if (!this.showBuilder()) {
      this.lines = [this.blankLine()];
      this.selectedPartyId = '';
      this.paidAmount = 0;
      this.paymentMode = 'cash';
      this.transactionId = '';
      this.additionalCharges = 0;
      this.notes = '';
      this.placeOfSupply = this.business()?.state_code || '05';
    }
    this.showBuilder.set(!this.showBuilder());
  }

  onPartyChange(partyId: string): void {
    const found = this.parties().find((p) => p.id === partyId);
    if (found) {
      this.placeOfSupply = found.state_code;
    } else if (this.business()) {
      this.placeOfSupply = this.business()!.state_code;
    }
  }

  onItemPick(index: number, itemId: string): void {
    const line = this.lines[index];
    if (!itemId) {
      line.item_id = null;
      return;
    }
    const found = this.items().find((it) => it.id === itemId);
    if (found) {
      line.item_id = found.id;
      line.name = found.name;
      line.hsn_sac = found.hsn_sac;
      line.unit = found.unit;
      line.unit_price = this.direction === 'bill_out' ? found.sale_price : found.purchase_price;
      line.gst_rate = found.gst_rate;
      line.tax_inclusive = found.tax_inclusive;
    }
  }

  addLine(): void {
    this.lines.push(this.blankLine());
  }

  removeLine(index: number): void {
    this.lines.splice(index, 1);
  }

  isInterstate(): boolean {
    const shopState = this.business()?.state_code || '05';
    return this.isGst && shopState !== this.placeOfSupply;
  }

  previewLineCalc(line: DraftLine): { taxable: number; tax: number; total: number } {
    const gross = (Number(line.qty) || 0) * (Number(line.unit_price) || 0);
    const disc = gross * ((Number(line.discount_percent) || 0) / 100);
    const net = Math.max(0, gross - disc);
    const rate = this.isGst ? Number(line.gst_rate) || 0 : 0;
    let taxable = net;
    let tax = 0;
    if (this.isGst && rate > 0) {
      if (line.tax_inclusive) {
        taxable = net / (1 + rate / 100);
        tax = net - taxable;
      } else {
        tax = taxable * (rate / 100);
      }
    }
    return { taxable, tax, total: taxable + tax };
  }

  previewLineTotal(line: DraftLine): number {
    return this.previewLineCalc(line).total;
  }

  previewSummary(): { subtotal: number; tax: number; roundOff: number; grandTotal: number } {
    let subtotal = 0;
    let tax = 0;
    for (const l of this.lines) {
      const c = this.previewLineCalc(l);
      subtotal += c.taxable;
      tax += c.tax;
    }
    const exact = subtotal + tax + (Number(this.additionalCharges) || 0);
    const grandTotal = Math.round(exact);
    const roundOff = Number((grandTotal - exact).toFixed(2));
    return {
      subtotal: Number(subtotal.toFixed(2)),
      tax: Number(tax.toFixed(2)),
      roundOff,
      grandTotal,
    };
  }

  fillFullPaid(): void {
    this.paidAmount = this.previewSummary().grandTotal;
  }

  submitBill(): void {
    this.errorMsg.set('');
    if (this.direction === 'bill_in' && !this.selectedPartyId) {
      this.errorMsg.set('Please select a Supplier for Bill In.');
      return;
    }
    if (this.lines.some((l) => !l.name.trim() || l.qty <= 0)) {
      this.errorMsg.set('Every line item requires a name and positive quantity.');
      return;
    }
    if (this.paidAmount > 0 && this.paymentMode !== 'cash' && !this.transactionId.trim()) {
      this.errorMsg.set('Transaction ID is required when payment mode is not cash.');
      return;
    }

    this.submitting.set(true);
    const payload = {
      direction: this.direction,
      is_gst: this.isGst,
      bill_date: this.billDate,
      party_id: this.selectedPartyId || null,
      party_name: !this.selectedPartyId ? this.walkinName : null,
      place_of_supply: this.placeOfSupply,
      line_items: this.lines,
      additional_charges: Number(this.additionalCharges) || 0,
      apply_round_off: true,
      paid_amount: Number(this.paidAmount) || 0,
      payment_mode: this.paidAmount > 0 ? this.paymentMode : 'cash',
      transaction_id: this.paidAmount > 0 && this.paymentMode !== 'cash' ? this.transactionId.trim() : null,
      notes: this.notes,
    };

    this.api.createBill(payload).subscribe({
      next: (created) => {
        this.submitting.set(false);
        this.showBuilder.set(false);
        this.loadBills();
        this.loadMasterData();
        this.pdf.generateBillA4(created, 'download');
      },
      error: (err) => {
        this.submitting.set(false);
        this.errorMsg.set(err?.error?.detail || 'Failed to save bill.');
      },
    });
  }

  cancelBill(bill: Bill): void {
    if (!confirm(`Cancel ${bill.bill_no}? This will reverse stock and party balance.`)) return;
    this.errorMsg.set('');
    this.api.cancelBill(bill.id).subscribe({
      next: () => {
        this.loadBills();
        this.loadMasterData();
      },
      error: (err) => this.errorMsg.set(err?.error?.detail || 'Unable to cancel bill.'),
    });
  }
}

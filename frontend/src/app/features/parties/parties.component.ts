/*
 * Filename: parties.component.ts
 * Project: Invoice Application
 * Author: Mahipal Singh
 * Website: https://www.mahipal.tech/
 * Purpose: Customer and supplier directory, payment recording (cash/upi/card/online + Txn ID), and Khata ledger viewer.
 */

import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { LedgerEntry, Party, PaymentMode } from '../../core/models';
import { INDIAN_STATES } from '../../shared/fy.util';
import { InrPipe } from '../../shared/inr.pipe';

@Component({
  selector: 'app-parties',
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
    InrPipe,
  ],
  template: `
    <div class="page-header">
      <div>
        <h1>Parties & Udhar / Khata</h1>
        <p>Manage customers, suppliers, balances, and payment settlements</p>
      </div>
      @if (auth.isAdmin()) {
        <button mat-flat-button color="primary" (click)="openNewParty()">
          <mat-icon>person_add</mat-icon> Add Party
        </button>
      }
    </div>

    @if (errorMsg()) {
      <div class="alert-err">{{ errorMsg() }}</div>
    }

    @if (showPartyForm() && auth.isAdmin()) {
      <div class="card-panel">
        <h3>{{ editingId() ? 'Edit Party' : 'New Customer / Supplier' }}</h3>
        <form [formGroup]="partyForm" (ngSubmit)="saveParty()" class="form-grid">
          <mat-form-field appearance="outline">
            <mat-label>Party Name</mat-label>
            <input matInput formControlName="name" />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Party Type</mat-label>
            <mat-select formControlName="type">
              <mat-option value="customer">Customer</mat-option>
              <mat-option value="supplier">Supplier</mat-option>
              <mat-option value="both">Both</mat-option>
            </mat-select>
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Phone</mat-label>
            <input matInput formControlName="phone" />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>GSTIN (Optional)</mat-label>
            <input matInput formControlName="gstin" />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>State</mat-label>
            <mat-select formControlName="state_code">
              @for (s of states; track s.code) {
                <mat-option [value]="s.code">{{ s.name }}</mat-option>
              }
            </mat-select>
          </mat-form-field>

          @if (!editingId()) {
            <mat-form-field appearance="outline">
              <mat-label>Opening Balance (₹)</mat-label>
              <input matInput type="number" formControlName="opening_balance" />
            </mat-form-field>
          }

          <mat-form-field appearance="outline" class="full-span">
            <mat-label>Address</mat-label>
            <input matInput formControlName="address" />
          </mat-form-field>

          <div class="action-row full-span">
            <button mat-flat-button color="primary" type="submit" [disabled]="partyForm.invalid">
              {{ editingId() ? 'Update Party' : 'Save Party' }}
            </button>
            <button mat-button type="button" (click)="showPartyForm.set(false)">Cancel</button>
          </div>
        </form>
      </div>
    }

    @if (payingParty(); as targetParty) {
      <div class="card-panel">
        <h3>Record Payment — {{ targetParty.name }}</h3>
        <form [formGroup]="paymentForm" (ngSubmit)="submitPayment()" class="form-grid">
          <mat-form-field appearance="outline">
            <mat-label>Direction</mat-label>
            <mat-select formControlName="direction">
              <mat-option value="in">Payment In (Received from Customer)</mat-option>
              <mat-option value="out">Payment Out (Paid to Supplier)</mat-option>
            </mat-select>
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Amount (₹)</mat-label>
            <input matInput type="number" formControlName="amount" />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Payment Date</mat-label>
            <input matInput type="date" formControlName="payment_date" />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Payment Mode</mat-label>
            <mat-select formControlName="payment_mode" (selectionChange)="onModeChange($event.value)">
              <mat-option value="cash">Cash</mat-option>
              <mat-option value="upi">UPI</mat-option>
              <mat-option value="card">Card</mat-option>
              <mat-option value="online">Online (NEFT/IMPS/Bank)</mat-option>
            </mat-select>
          </mat-form-field>

          @if (paymentForm.controls.payment_mode.value !== 'cash') {
            <mat-form-field appearance="outline">
              <mat-label>Transaction ID *</mat-label>
              <input matInput formControlName="transaction_id" placeholder="Required for non-cash" />
            </mat-form-field>
          }

          <mat-form-field appearance="outline">
            <mat-label>Notes</mat-label>
            <input matInput formControlName="notes" />
          </mat-form-field>

          <div class="action-row full-span">
            <button mat-flat-button color="primary" type="submit" [disabled]="paymentForm.invalid">
              Save Payment
            </button>
            <button mat-button type="button" (click)="payingParty.set(null)">Cancel</button>
          </div>
        </form>
      </div>
    }

    @if (ledgerParty(); as lParty) {
      <div class="card-panel">
        <div class="section-header">
          <div>
            <h3>Party Ledger: {{ lParty.name }}</h3>
            <p class="text-muted" style="margin: 0">
              To Receive: {{ lParty.to_receive | inr }} • To Pay: {{ lParty.to_pay | inr }}
            </p>
          </div>
          <button mat-button (click)="ledgerParty.set(null)">Close</button>
        </div>

        <div class="table-scroll" style="margin-top: 12px">
          <table class="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Description</th>
                <th>Ref / Mode</th>
                <th class="num">Bill Total</th>
                <th class="num">Paid</th>
                <th class="num">Running Balance</th>
              </tr>
            </thead>
            <tbody>
              @for (e of ledgerEntries(); track e.ref_id + e.entry_type) {
                <tr>
                  <td>{{ e.date.slice(0, 10) }}</td>
                  <td>{{ e.description }}</td>
                  <td>
                    {{ e.payment_mode ? e.payment_mode.toUpperCase() : '-' }}
                    @if (e.transaction_id) {
                      <span class="text-muted">({{ e.transaction_id }})</span>
                    }
                  </td>
                  <td class="num">{{ e.bill_total | inr }}</td>
                  <td class="num">{{ e.paid_at_bill | inr }}</td>
                  <td class="num">
                    <strong [class.text-success]="e.running_balance > 0" [class.text-danger]="e.running_balance < 0">
                      {{ e.running_balance | inr }}
                    </strong>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    }

    <div class="card-panel">
      <div class="filter-bar">
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Type</mat-label>
          <mat-select [(ngModel)]="typeFilter" (selectionChange)="loadParties()">
            <mat-option value="">All Parties</mat-option>
            <mat-option value="customer">Customers</mat-option>
            <mat-option value="supplier">Suppliers</mat-option>
          </mat-select>
        </mat-form-field>

        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="filter-grow">
          <mat-label>Search name, phone, GSTIN</mat-label>
          <input matInput [(ngModel)]="search" (ngModelChange)="loadParties()" />
        </mat-form-field>
      </div>

      @if (parties().length === 0) {
        <div class="empty-state">No parties found.</div>
      } @else {
        <div class="table-scroll desktop-only">
          <table class="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Type</th>
                <th>Phone</th>
                <th>GSTIN</th>
                <th class="num">To Receive</th>
                <th class="num">To Pay</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              @for (p of parties(); track p.id) {
                <tr>
                  <td><strong>{{ p.name }}</strong></td>
                  <td><span class="badge badge-info">{{ p.type }}</span></td>
                  <td>{{ p.phone || '-' }}</td>
                  <td>{{ p.gstin || '-' }}</td>
                  <td class="num text-success">{{ p.to_receive | inr }}</td>
                  <td class="num text-danger">{{ p.to_pay | inr }}</td>
                  <td>
                    <div class="action-row">
                      <button mat-icon-button title="View Ledger" (click)="openLedger(p)">
                        <mat-icon>receipt</mat-icon>
                      </button>
                      @if (auth.isAdmin()) {
                        <button mat-icon-button title="Record Payment" (click)="openPayment(p)">
                          <mat-icon>payments</mat-icon>
                        </button>
                        <button mat-icon-button title="Edit" (click)="editParty(p)">
                          <mat-icon>edit</mat-icon>
                        </button>
                        <button mat-icon-button color="warn" title="Delete" (click)="deleteParty(p)">
                          <mat-icon>delete</mat-icon>
                        </button>
                      }
                    </div>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        <div class="mobile-only mobile-card-list">
          @for (p of parties(); track p.id) {
            <div class="m-card">
              <div class="m-card-top">
                <div>
                  <div class="m-card-title">{{ p.name }}</div>
                  <div class="m-card-sub">
                    {{ p.phone || 'No phone' }}
                    @if (p.gstin) {
                      • {{ p.gstin }}
                    }
                  </div>
                </div>
                <span class="badge badge-info">{{ p.type }}</span>
              </div>
              <div class="m-card-grid">
                <div>
                  <div class="m-card-label">To Receive</div>
                  <strong class="text-success">{{ p.to_receive | inr }}</strong>
                </div>
                <div>
                  <div class="m-card-label">To Pay</div>
                  <strong class="text-danger">{{ p.to_pay | inr }}</strong>
                </div>
              </div>
              <div class="m-card-actions">
                <button mat-stroked-button (click)="openLedger(p)">Ledger</button>
                @if (auth.isAdmin()) {
                  <button mat-stroked-button (click)="openPayment(p)">Pay</button>
                  <button mat-stroked-button (click)="editParty(p)">Edit</button>
                  <button mat-button color="warn" (click)="deleteParty(p)">Delete</button>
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
      .full-span {
        grid-column: 1 / -1;
      }
      .section-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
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
export class PartiesComponent implements OnInit {
  readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);

  readonly states = INDIAN_STATES;
  readonly parties = signal<Party[]>([]);
  readonly showPartyForm = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly payingParty = signal<Party | null>(null);
  readonly ledgerParty = signal<Party | null>(null);
  readonly ledgerEntries = signal<LedgerEntry[]>([]);
  readonly errorMsg = signal('');

  typeFilter = '';
  search = '';

  readonly partyForm = this.fb.nonNullable.group({
    name: ['', Validators.required],
    type: ['customer', Validators.required],
    phone: [''],
    gstin: [''],
    state_code: ['05', Validators.required],
    opening_balance: [0],
    address: [''],
  });

  readonly paymentForm = this.fb.nonNullable.group({
    direction: ['in', Validators.required],
    amount: [0, [Validators.required, Validators.min(0.01)]],
    payment_date: [new Date().toISOString().slice(0, 10), Validators.required],
    payment_mode: ['cash' as PaymentMode, Validators.required],
    transaction_id: [''],
    notes: [''],
  });

  ngOnInit(): void {
    this.loadParties();
  }

  loadParties(): void {
    this.api.listParties({ type: this.typeFilter, q: this.search }).subscribe({
      next: (res) => this.parties.set(res),
    });
  }

  openNewParty(): void {
    this.editingId.set(null);
    this.partyForm.reset({
      name: '',
      type: 'customer',
      phone: '',
      gstin: '',
      state_code: '05',
      opening_balance: 0,
      address: '',
    });
    this.showPartyForm.set(true);
  }

  editParty(party: Party): void {
    this.editingId.set(party.id);
    this.partyForm.patchValue(party);
    this.showPartyForm.set(true);
  }

  saveParty(): void {
    if (this.partyForm.invalid) return;
    this.errorMsg.set('');
    const id = this.editingId();
    const val = this.partyForm.getRawValue();
    const req$ = id ? this.api.updateParty(id, val) : this.api.createParty(val);
    req$.subscribe({
      next: () => {
        this.showPartyForm.set(false);
        this.loadParties();
      },
      error: (err) => this.errorMsg.set(err?.error?.detail || 'Failed to save party.'),
    });
  }

  deleteParty(party: Party): void {
    if (!confirm(`Delete "${party.name}"?`)) return;
    this.api.deleteParty(party.id).subscribe({
      next: () => this.loadParties(),
      error: (err) => this.errorMsg.set(err?.error?.detail || 'Failed to delete party.'),
    });
  }

  openPayment(party: Party): void {
    this.payingParty.set(party);
    const defaultDir = party.type === 'supplier' || party.to_pay > 0 ? 'out' : 'in';
    this.paymentForm.reset({
      direction: defaultDir,
      amount: defaultDir === 'in' ? party.to_receive || 0 : party.to_pay || 0,
      payment_date: new Date().toISOString().slice(0, 10),
      payment_mode: 'cash',
      transaction_id: '',
      notes: '',
    });
    this.onModeChange('cash');
  }

  onModeChange(mode: PaymentMode): void {
    const txCtrl = this.paymentForm.controls.transaction_id;
    if (mode !== 'cash') {
      txCtrl.setValidators([Validators.required]);
    } else {
      txCtrl.clearValidators();
      txCtrl.setValue('');
    }
    txCtrl.updateValueAndValidity();
  }

  submitPayment(): void {
    const party = this.payingParty();
    if (!party || this.paymentForm.invalid) return;
    this.errorMsg.set('');
    const val = this.paymentForm.getRawValue();
    this.api.createPayment({ ...val, party_id: party.id }).subscribe({
      next: () => {
        this.payingParty.set(null);
        this.loadParties();
      },
      error: (err) => this.errorMsg.set(err?.error?.detail || 'Payment failed.'),
    });
  }

  openLedger(party: Party): void {
    this.api.getPartyLedger(party.id).subscribe({
      next: (res) => {
        this.ledgerParty.set(res.party);
        this.ledgerEntries.set(res.entries);
      },
    });
  }
}

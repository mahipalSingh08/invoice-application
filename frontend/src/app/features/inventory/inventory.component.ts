/*
 * Filename: inventory.component.ts
 * Project: Invoice Application
 * Author: Mahipal Singh
 * Website: https://www.mahipal.tech/
 * Purpose: Inventory catalog CRUD, low-stock filtering, manual stock adjustments, and movement history viewer.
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
import { Item, StockMovement } from '../../core/models';
import { InrPipe } from '../../shared/inr.pipe';

@Component({
  selector: 'app-inventory',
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
        <h1>Inventory Management</h1>
        <p>Track stock levels, HSN/SAC codes, GST slabs, and stock movement history</p>
      </div>
      @if (auth.isAdmin()) {
        <button mat-flat-button color="primary" (click)="openNewItem()">
          <mat-icon>add</mat-icon> Add Item
        </button>
      }
    </div>

    @if (errorMsg()) {
      <div class="alert-err">{{ errorMsg() }}</div>
    }

    @if (showForm() && auth.isAdmin()) {
      <div class="card-panel">
        <h3>{{ editingId() ? 'Edit Item' : 'New Inventory Item' }}</h3>
        <form [formGroup]="itemForm" (ngSubmit)="saveItem()" class="form-grid">
          <mat-form-field appearance="outline">
            <mat-label>Item Name</mat-label>
            <input matInput formControlName="name" />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>SKU / Code</mat-label>
            <input matInput formControlName="sku" />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>HSN / SAC</mat-label>
            <input matInput formControlName="hsn_sac" />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Unit</mat-label>
            <input matInput formControlName="unit" placeholder="pcs / kg / box" />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Purchase Price (₹)</mat-label>
            <input matInput type="number" formControlName="purchase_price" />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Sale Price (₹)</mat-label>
            <input matInput type="number" formControlName="sale_price" />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>GST Rate (%)</mat-label>
            <mat-select formControlName="gst_rate">
              @for (rate of gstRates; track rate) {
                <mat-option [value]="rate">{{ rate }}%</mat-option>
              }
            </mat-select>
          </mat-form-field>

          @if (!editingId()) {
            <mat-form-field appearance="outline">
              <mat-label>Opening Stock Qty</mat-label>
              <input matInput type="number" formControlName="stock_qty" />
            </mat-form-field>
          }

          <mat-form-field appearance="outline">
            <mat-label>Low Stock Alert Threshold</mat-label>
            <input matInput type="number" formControlName="low_stock_threshold" />
          </mat-form-field>

          <div class="checkbox-cell">
            <mat-checkbox formControlName="tax_inclusive">Prices are GST Inclusive</mat-checkbox>
          </div>

          <div class="action-row full-span">
            <button mat-flat-button color="primary" type="submit" [disabled]="itemForm.invalid">
              {{ editingId() ? 'Update Item' : 'Save Item' }}
            </button>
            <button mat-button type="button" (click)="showForm.set(false)">Cancel</button>
          </div>
        </form>
      </div>
    }

    @if (adjustingItem(); as adj) {
      <div class="card-panel">
        <h3>Adjust Stock: {{ adj.name }} (Current: {{ adj.stock_qty }} {{ adj.unit }})</h3>
        <div class="filter-bar">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Qty Delta (+/-)</mat-label>
            <input matInput type="number" [(ngModel)]="adjustDelta" placeholder="e.g. 5 or -2" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="filter-grow">
            <mat-label>Reason</mat-label>
            <input matInput [(ngModel)]="adjustReason" placeholder="Audit / Damage / Restock" />
          </mat-form-field>
          <button mat-flat-button color="primary" (click)="submitAdjust()">Apply Adjustment</button>
          <button mat-button (click)="adjustingItem.set(null)">Cancel</button>
        </div>
      </div>
    }

    @if (movementsItem(); as mvItem) {
      <div class="card-panel">
        <div class="section-header">
          <h3>Stock Movements: {{ mvItem.name }}</h3>
          <button mat-button (click)="movementsItem.set(null)">Close</button>
        </div>
        <div class="table-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Reason</th>
                <th class="num">Qty Delta</th>
                <th class="num">Balance After</th>
              </tr>
            </thead>
            <tbody>
              @for (m of movements(); track m.id) {
                <tr>
                  <td>{{ m.date.slice(0, 10) }}</td>
                  <td>{{ m.movement_type }}</td>
                  <td>{{ m.reason }}</td>
                  <td class="num" [class.text-success]="m.qty_delta > 0" [class.text-danger]="m.qty_delta < 0">
                    {{ m.qty_delta > 0 ? '+' + m.qty_delta : m.qty_delta }}
                  </td>
                  <td class="num">{{ m.balance_after }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    }

    <div class="card-panel">
      <div class="filter-bar">
        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="filter-grow">
          <mat-label>Search items (name, SKU, HSN)</mat-label>
          <input matInput [(ngModel)]="search" (ngModelChange)="loadItems()" />
        </mat-form-field>

        <mat-checkbox [(ngModel)]="lowStockOnly" (change)="loadItems()">Low Stock Only</mat-checkbox>
      </div>

      @if (items().length === 0) {
        <div class="empty-state">No inventory items found.</div>
      } @else {
        <div class="table-scroll desktop-only">
          <table class="data-table">
            <thead>
              <tr>
                <th>Item Name</th>
                <th>HSN</th>
                <th class="num">Purchase</th>
                <th class="num">Sale Price</th>
                <th class="num">GST%</th>
                <th class="num">Stock</th>
                <th class="num">Stock Value</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              @for (item of items(); track item.id) {
                <tr>
                  <td>
                    <strong>{{ item.name }}</strong>
                    @if (item.sku) {
                      <div class="text-muted" style="font-size: 0.78rem">SKU: {{ item.sku }}</div>
                    }
                  </td>
                  <td>{{ item.hsn_sac || '-' }}</td>
                  <td class="num">{{ item.purchase_price | inr }}</td>
                  <td class="num">{{ item.sale_price | inr }}</td>
                  <td class="num">{{ item.gst_rate }}%</td>
                  <td class="num">
                    <span class="badge" [class.badge-danger]="item.is_low_stock" [class.badge-success]="!item.is_low_stock">
                      {{ item.stock_qty }} {{ item.unit }}
                    </span>
                  </td>
                  <td class="num">{{ item.stock_value_purchase | inr }}</td>
                  <td>
                    <div class="action-row">
                      <button mat-icon-button title="Movement History" (click)="viewMovements(item)">
                        <mat-icon>history</mat-icon>
                      </button>
                      @if (auth.isAdmin()) {
                        <button mat-icon-button title="Adjust Stock" (click)="openAdjust(item)">
                          <mat-icon>tune</mat-icon>
                        </button>
                        <button mat-icon-button title="Edit Item" (click)="editItem(item)">
                          <mat-icon>edit</mat-icon>
                        </button>
                        <button mat-icon-button color="warn" title="Delete Item" (click)="deleteItem(item)">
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
          @for (item of items(); track item.id) {
            <div class="m-card">
              <div class="m-card-top">
                <div>
                  <div class="m-card-title">{{ item.name }}</div>
                  <div class="m-card-sub">
                    HSN: {{ item.hsn_sac || '-' }} • GST: {{ item.gst_rate }}%
                    @if (item.sku) {
                      • SKU: {{ item.sku }}
                    }
                  </div>
                </div>
                <span class="badge" [class.badge-danger]="item.is_low_stock" [class.badge-success]="!item.is_low_stock">
                  {{ item.stock_qty }} {{ item.unit }}
                </span>
              </div>
              <div class="m-card-grid">
                <div>
                  <div class="m-card-label">Sale Price</div>
                  <strong>{{ item.sale_price | inr }}</strong>
                </div>
                <div>
                  <div class="m-card-label">Purchase Price</div>
                  <span>{{ item.purchase_price | inr }}</span>
                </div>
              </div>
              <div class="m-card-actions">
                <button mat-stroked-button (click)="viewMovements(item)">History</button>
                @if (auth.isAdmin()) {
                  <button mat-stroked-button (click)="openAdjust(item)">Adjust</button>
                  <button mat-stroked-button (click)="editItem(item)">Edit</button>
                  <button mat-button color="warn" (click)="deleteItem(item)">Delete</button>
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
export class InventoryComponent implements OnInit {
  readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);

  readonly items = signal<Item[]>([]);
  readonly showForm = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly adjustingItem = signal<Item | null>(null);
  readonly movementsItem = signal<Item | null>(null);
  readonly movements = signal<StockMovement[]>([]);
  readonly errorMsg = signal('');

  readonly gstRates = [0, 5, 12, 18, 28];
  search = '';
  lowStockOnly = false;
  adjustDelta = 0;
  adjustReason = 'Stock audit adjustment';

  readonly itemForm = this.fb.nonNullable.group({
    name: ['', Validators.required],
    sku: [''],
    hsn_sac: [''],
    unit: ['pcs', Validators.required],
    purchase_price: [0, [Validators.required, Validators.min(0)]],
    sale_price: [0, [Validators.required, Validators.min(0)]],
    gst_rate: [18, Validators.required],
    tax_inclusive: [false],
    stock_qty: [0, [Validators.required, Validators.min(0)]],
    low_stock_threshold: [5, [Validators.required, Validators.min(0)]],
  });

  ngOnInit(): void {
    this.loadItems();
  }

  loadItems(): void {
    this.api.listItems({ q: this.search, low_stock_only: this.lowStockOnly }).subscribe({
      next: (res) => this.items.set(res),
    });
  }

  openNewItem(): void {
    this.editingId.set(null);
    this.itemForm.reset({
      name: '',
      sku: '',
      hsn_sac: '',
      unit: 'pcs',
      purchase_price: 0,
      sale_price: 0,
      gst_rate: 18,
      tax_inclusive: false,
      stock_qty: 0,
      low_stock_threshold: 5,
    });
    this.showForm.set(true);
  }

  editItem(item: Item): void {
    this.editingId.set(item.id);
    this.itemForm.patchValue(item);
    this.showForm.set(true);
  }

  saveItem(): void {
    if (this.itemForm.invalid) return;
    this.errorMsg.set('');
    const val = this.itemForm.getRawValue();
    const id = this.editingId();
    const req$ = id ? this.api.updateItem(id, val) : this.api.createItem(val);
    req$.subscribe({
      next: () => {
        this.showForm.set(false);
        this.loadItems();
      },
      error: (err) => this.errorMsg.set(err?.error?.detail || 'Failed to save item.'),
    });
  }

  openAdjust(item: Item): void {
    this.adjustingItem.set(item);
    this.adjustDelta = 0;
    this.adjustReason = 'Stock audit adjustment';
  }

  submitAdjust(): void {
    const item = this.adjustingItem();
    if (!item || !this.adjustDelta) return;
    this.errorMsg.set('');
    this.api.adjustStock(item.id, Number(this.adjustDelta), this.adjustReason).subscribe({
      next: () => {
        this.adjustingItem.set(null);
        this.loadItems();
      },
      error: (err) => this.errorMsg.set(err?.error?.detail || 'Adjustment failed.'),
    });
  }

  viewMovements(item: Item): void {
    this.movementsItem.set(item);
    this.api.listItemMovements(item.id).subscribe({
      next: (res) => this.movements.set(res),
    });
  }

  deleteItem(item: Item): void {
    if (!confirm(`Delete item "${item.name}"?`)) return;
    this.api.deleteItem(item.id).subscribe({
      next: () => this.loadItems(),
      error: (err) => this.errorMsg.set(err?.error?.detail || 'Delete failed.'),
    });
  }
}

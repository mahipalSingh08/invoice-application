/*
 * Filename: settings.component.ts
 * Project: Invoice Application
 * Author: Mahipal Singh
 * Website: https://www.mahipal.tech/
 * Purpose: Admin-only shop profile, GSTIN, bill prefixes, report-viewer user management, and JSON backup export.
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
import { User } from '../../core/models';
import { INDIAN_STATES } from '../../shared/fy.util';

@Component({
  selector: 'app-settings',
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
  ],
  template: `
    <div class="page-header">
      <div>
        <h1>Shop Settings, Users & Backup</h1>
        <p>Configure GSTIN, invoice prefixes, report-viewer user account, and JSON backup</p>
      </div>
      <button mat-stroked-button (click)="downloadBackup()">
        <mat-icon>cloud_download</mat-icon> Export Full JSON Backup
      </button>
    </div>

    @if (statusMsg()) {
      <div class="alert-ok">{{ statusMsg() }}</div>
    }
    @if (errorMsg()) {
      <div class="alert-err">{{ errorMsg() }}</div>
    }

    <div class="card-panel">
      <h3>Shop Profile & GST Details</h3>
      <form [formGroup]="bizForm" (ngSubmit)="saveBusiness()" class="form-grid">
        <mat-form-field appearance="outline">
          <mat-label>Shop Name</mat-label>
          <input matInput formControlName="shop_name" />
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>GSTIN</mat-label>
          <input matInput formControlName="gstin" />
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>Shop State</mat-label>
          <mat-select formControlName="state_code">
            @for (s of states; track s.code) {
              <mat-option [value]="s.code">{{ s.name }}</mat-option>
            }
          </mat-select>
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>Phone</mat-label>
          <input matInput formControlName="phone" />
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>Email</mat-label>
          <input matInput formControlName="email" />
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>UPI ID (shown on A4 PDF)</mat-label>
          <input matInput formControlName="upi_id" />
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>GST Bill Out Prefix</mat-label>
          <input matInput formControlName="gst_out_prefix" />
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>Non-GST Bill Out Prefix</mat-label>
          <input matInput formControlName="non_gst_out_prefix" />
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>Bill In (Purchase) Prefix</mat-label>
          <input matInput formControlName="bill_in_prefix" />
        </mat-form-field>

        <mat-form-field appearance="outline" class="full-span">
          <mat-label>Shop Address</mat-label>
          <input matInput formControlName="address" />
        </mat-form-field>

        <mat-form-field appearance="outline" class="full-span">
          <mat-label>Bank Details (for A4 PDF)</mat-label>
          <input matInput formControlName="bank_details" />
        </mat-form-field>

        <mat-form-field appearance="outline" class="full-span">
          <mat-label>Terms & Conditions (for A4 PDF)</mat-label>
          <input matInput formControlName="terms_and_conditions" />
        </mat-form-field>

        <div class="action-row full-span">
          <button mat-flat-button color="primary" type="submit" [disabled]="bizForm.invalid">
            Save Shop Settings
          </button>
        </div>
      </form>
    </div>

    <div class="card-panel">
      <h3>Report Viewer Account (2nd User — Read-Only Reports)</h3>
      <p class="text-muted">
        This user can sign in to view Dashboard, Customer Report, P&amp;L, GST &amp; Expense Reports, but cannot create, edit, or delete data.
      </p>

      @if (!viewerUser()) {
        <form [formGroup]="createViewerForm" (ngSubmit)="createViewer()" class="form-grid">
          <mat-form-field appearance="outline">
            <mat-label>Viewer Username</mat-label>
            <input matInput formControlName="username" />
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Full Name</mat-label>
            <input matInput formControlName="full_name" />
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Password (min 6 chars)</mat-label>
            <input matInput type="password" formControlName="password" />
          </mat-form-field>
          <div class="action-row full-span">
            <button mat-flat-button color="primary" type="submit" [disabled]="createViewerForm.invalid">
              Create Report Viewer User
            </button>
          </div>
        </form>
      } @else {
        @if (viewerUser(); as v) {
          <div class="viewer-box">
            <div>
              <strong>{{ v.full_name }}</strong> ({{ v.username }})
              <span class="badge" [class.badge-success]="v.is_active" [class.badge-danger]="!v.is_active" style="margin-left: 8px">
                {{ v.is_active ? 'Active' : 'Disabled' }}
              </span>
            </div>
            <div class="form-grid" style="margin-top: 12px">
              <mat-form-field appearance="outline">
                <mat-label>Update Display Name</mat-label>
                <input matInput [(ngModel)]="viewerEditName" />
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>Reset Password (optional)</mat-label>
                <input matInput type="password" [(ngModel)]="viewerEditPass" placeholder="Leave blank to keep current" />
              </mat-form-field>
              <div class="checkbox-cell">
                <mat-checkbox [(ngModel)]="viewerEditActive">Account Enabled</mat-checkbox>
              </div>
            </div>
            <button mat-flat-button color="primary" (click)="updateViewer()">Update Viewer Account</button>
          </div>
        }
      }
    </div>
  `,
  styles: [
    `
      .full-span {
        grid-column: 1 / -1;
      }
      .checkbox-cell {
        display: flex;
        align-items: center;
      }
      .alert-ok {
        background: #dcfce7;
        color: #166534;
        padding: 10px 14px;
        border-radius: 8px;
        margin-bottom: 14px;
      }
      .alert-err {
        background: #fee2e2;
        color: #991b1b;
        padding: 10px 14px;
        border-radius: 8px;
        margin-bottom: 14px;
      }
      .viewer-box {
        padding-top: 8px;
      }
    `,
  ],
})
export class SettingsComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);

  readonly states = INDIAN_STATES;
  readonly viewerUser = signal<User | null>(null);
  readonly statusMsg = signal('');
  readonly errorMsg = signal('');

  viewerEditName = '';
  viewerEditPass = '';
  viewerEditActive = true;

  readonly bizForm = this.fb.nonNullable.group({
    shop_name: ['', Validators.required],
    gstin: [''],
    state_code: ['05', Validators.required],
    phone: [''],
    email: [''],
    address: [''],
    gst_out_prefix: ['INV', Validators.required],
    non_gst_out_prefix: ['BILL', Validators.required],
    bill_in_prefix: ['PUR', Validators.required],
    bank_details: [''],
    upi_id: [''],
    terms_and_conditions: [''],
  });

  readonly createViewerForm = this.fb.nonNullable.group({
    username: ['viewer', [Validators.required, Validators.minLength(3)]],
    full_name: ['Report Viewer', [Validators.required, Validators.minLength(2)]],
    password: ['', [Validators.required, Validators.minLength(6)]],
  });

  ngOnInit(): void {
    this.api.getBusiness().subscribe({
      next: (biz) => this.bizForm.patchValue(biz),
    });
    this.loadUsers();
  }

  loadUsers(): void {
    this.api.listUsers().subscribe({
      next: (users) => {
        const viewer = users.find((u) => u.role === 'viewer') || null;
        this.viewerUser.set(viewer);
        if (viewer) {
          this.viewerEditName = viewer.full_name;
          this.viewerEditActive = viewer.is_active;
          this.viewerEditPass = '';
        }
      },
    });
  }

  saveBusiness(): void {
    if (this.bizForm.invalid) return;
    this.statusMsg.set('');
    this.errorMsg.set('');
    this.api.updateBusiness(this.bizForm.getRawValue()).subscribe({
      next: () => this.statusMsg.set('Shop settings saved.'),
      error: (err) => this.errorMsg.set(err?.error?.detail || 'Failed to update settings.'),
    });
  }

  createViewer(): void {
    if (this.createViewerForm.invalid) return;
    this.statusMsg.set('');
    this.errorMsg.set('');
    this.api.createViewer(this.createViewerForm.getRawValue()).subscribe({
      next: () => {
        this.statusMsg.set('Report Viewer user created.');
        this.loadUsers();
      },
      error: (err) => this.errorMsg.set(err?.error?.detail || 'Failed to create viewer.'),
    });
  }

  updateViewer(): void {
    this.statusMsg.set('');
    this.errorMsg.set('');
    const payload: { full_name?: string; password?: string; is_active?: boolean } = {
      full_name: this.viewerEditName,
      is_active: this.viewerEditActive,
    };
    if (this.viewerEditPass.trim().length >= 6) {
      payload.password = this.viewerEditPass.trim();
    }
    this.api.updateViewer(payload).subscribe({
      next: () => {
        this.statusMsg.set('Report Viewer user updated.');
        this.loadUsers();
      },
      error: (err) => this.errorMsg.set(err?.error?.detail || 'Failed to update viewer.'),
    });
  }

  downloadBackup(): void {
    this.api.exportBackup().subscribe({
      next: (data) => {
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `vyaparbill-backup-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
      },
      error: (err) => this.errorMsg.set(err?.error?.detail || 'Backup export failed.'),
    });
  }
}

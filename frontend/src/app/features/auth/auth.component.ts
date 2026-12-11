/*
 * Filename: auth.component.ts
 * Project: Invoice Application
 * Author: Mahipal Singh
 * Website: https://www.mahipal.tech/
 * Purpose: First-time single-shop admin setup and sign-in screen for admin and report-viewer users.
 */

import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { INDIAN_STATES } from '../../shared/fy.util';

@Component({
  selector: 'app-auth',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatSelectModule,
    MatIconModule,
    MatProgressSpinnerModule,
  ],
  template: `
    <div class="auth-wrapper">
      <mat-card class="auth-card">
        <div class="auth-header">
          <mat-icon class="logo-icon">receipt_long</mat-icon>
          <h1>Pankaj Invoice Application</h1>
          <p>
            {{
              checking()
                ? 'Connecting to server...'
                : initialized()
                  ? 'Sign in as Shop Admin or Report Viewer'
                  : 'First-Time Single-Shop Setup (Admin Account)'
            }}
          </p>
        </div>

        @if (errorMsg()) {
          <div class="error-box">{{ errorMsg() }}</div>
        }

        @if (checking()) {
          <div class="center-pad">
            <mat-spinner diameter="36"></mat-spinner>
          </div>
        } @else if (initialized()) {
          <form [formGroup]="loginForm" (ngSubmit)="onLogin()" class="auth-form">
            <mat-form-field appearance="outline">
              <mat-label>Username</mat-label>
              <input matInput formControlName="username" autocomplete="username" />
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>Password</mat-label>
              <input matInput type="password" formControlName="password" autocomplete="current-password" />
            </mat-form-field>

            <button mat-flat-button color="primary" type="submit" [disabled]="submitting() || loginForm.invalid">
              {{ submitting() ? 'Signing in...' : 'Sign In' }}
            </button>
          </form>
        } @else {
          <form [formGroup]="setupForm" (ngSubmit)="onSetup()" class="auth-form">
            <div class="form-grid">
              <mat-form-field appearance="outline">
                <mat-label>Shop Name</mat-label>
                <input matInput formControlName="shop_name" placeholder="e.g. Sharma Electronics" />
              </mat-form-field>

              <mat-form-field appearance="outline">
                <mat-label>Shop State (for CGST/SGST vs IGST)</mat-label>
                <mat-select formControlName="state_code">
                  @for (s of states; track s.code) {
                    <mat-option [value]="s.code">{{ s.name }}</mat-option>
                  }
                </mat-select>
              </mat-form-field>

              <mat-form-field appearance="outline">
                <mat-label>GSTIN (Optional)</mat-label>
                <input matInput formControlName="gstin" placeholder="27ABCDE1234F1Z5" />
              </mat-form-field>

              <mat-form-field appearance="outline">
                <mat-label>Phone</mat-label>
                <input matInput formControlName="phone" />
              </mat-form-field>

              <mat-form-field appearance="outline">
                <mat-label>Email</mat-label>
                <input matInput formControlName="email" />
              </mat-form-field>
            </div>

            <mat-form-field appearance="outline">
              <mat-label>Shop Address</mat-label>
              <input matInput formControlName="address" />
            </mat-form-field>

            <div class="form-grid">
              <mat-form-field appearance="outline">
                <mat-label>Admin Full Name</mat-label>
                <input matInput formControlName="full_name" />
              </mat-form-field>

              <mat-form-field appearance="outline">
                <mat-label>Admin Username</mat-label>
                <input matInput formControlName="username" />
              </mat-form-field>
            </div>

            <mat-form-field appearance="outline">
              <mat-label>Admin Password (min 6 chars)</mat-label>
              <input matInput type="password" formControlName="password" />
            </mat-form-field>

            <button mat-flat-button color="primary" type="submit" [disabled]="submitting() || setupForm.invalid">
              {{ submitting() ? 'Creating Shop...' : 'Complete Setup & Enter App' }}
            </button>
          </form>
        }
      </mat-card>
    </div>
  `,
  styles: [
    `
      .auth-wrapper {
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
        background: linear-gradient(135deg, #0f2544 0%, #1e40af 100%);
      }
      .auth-card {
        width: 100%;
        max-width: 560px;
        padding: 28px;
        border-radius: 16px;
      }
      .auth-header {
        text-align: center;
        margin-bottom: 18px;
      }
      .logo-icon {
        font-size: 40px;
        width: 40px;
        height: 40px;
        color: #1a365d;
      }
      .auth-header h1 {
        margin: 8px 0 4px;
        font-size: 1.6rem;
        color: #0f172a;
      }
      .auth-header p {
        margin: 0;
        color: #475569;
        font-size: 0.92rem;
      }
      .auth-form {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .error-box {
        background: #fee2e2;
        color: #991b1b;
        padding: 10px 12px;
        border-radius: 8px;
        font-size: 0.88rem;
        margin-bottom: 12px;
      }
      .center-pad {
        display: flex;
        justify-content: center;
        padding: 28px;
      }
      @media (max-width: 600px) {
        .auth-wrapper {
          padding: 12px;
        }
        .auth-card {
          padding: 18px 14px;
        }
        .auth-header h1 {
          font-size: 1.32rem;
        }
      }
    `,
  ],
})
export class AuthComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly states = INDIAN_STATES;
  readonly checking = signal(true);
  readonly initialized = signal(true);
  readonly submitting = signal(false);
  readonly errorMsg = signal('');

  readonly loginForm = this.fb.nonNullable.group({
    username: ['', [Validators.required, Validators.minLength(3)]],
    password: ['', [Validators.required, Validators.minLength(4)]],
  });

  readonly setupForm = this.fb.nonNullable.group({
    shop_name: ['M/S Pankaj electrical & electronics', [Validators.required, Validators.minLength(2)]],
    state_code: ['05', Validators.required],
    gstin: ['05EWTPS7116E1Z4'],
    phone: ['9012522548'],
    email: ['pankajsaini9012@gmail.com'],
    address: ['m/s pankaj electrical & electronics, viadhansabha road, dehradun 248001'],
    full_name: ['Pankaj Saini', [Validators.required, Validators.minLength(2)]],
    username: ['admin', [Validators.required, Validators.minLength(3)]],
    password: ['', [Validators.required, Validators.minLength(6)]],
  });

  ngOnInit(): void {
    if (this.auth.isLoggedIn()) {
      this.router.navigate(['/dashboard']);
      return;
    }
    this.auth.getAuthStatus().subscribe({
      next: (res) => {
        this.initialized.set(res.initialized);
        this.checking.set(false);
      },
      error: () => {
        this.checking.set(false);
        this.errorMsg.set('Unable to reach backend API. Check that Python server is running.');
      },
    });
  }

  onLogin(): void {
    if (this.loginForm.invalid) return;
    this.submitting.set(true);
    this.errorMsg.set('');
    const { username, password } = this.loginForm.getRawValue();
    this.auth.login(username, password).subscribe({
      next: () => {
        this.submitting.set(false);
        this.router.navigate(['/dashboard']);
      },
      error: (err) => {
        this.submitting.set(false);
        this.errorMsg.set(err?.error?.detail || 'Login failed.');
      },
    });
  }

  onSetup(): void {
    if (this.setupForm.invalid) return;
    this.submitting.set(true);
    this.errorMsg.set('');
    this.auth.setupShop(this.setupForm.getRawValue()).subscribe({
      next: () => {
        this.submitting.set(false);
        this.router.navigate(['/dashboard']);
      },
      error: (err) => {
        this.submitting.set(false);
        this.errorMsg.set(err?.error?.detail || 'Shop setup failed.');
      },
    });
  }
}

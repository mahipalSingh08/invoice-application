/*
 * Filename: shell.component.ts
 * Project: Invoice Application
 * Author: Mahipal Singh
 * Website: https://www.mahipal.tech/
 * Purpose: Mobile-responsive Material sidenav, top toolbar, cold-start banner, and bottom navigation bar.
 */

import { BreakpointObserver } from '@angular/cdk/layout';
import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Subscription } from 'rxjs';
import { ApiService } from '../core/api.service';
import { AuthService } from '../core/auth.service';
import { getCurrentFinancialYear } from '../shared/fy.util';

interface NavItem {
  label: string;
  icon: string;
  route: string;
  adminOnly?: boolean;
}

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [
    CommonModule,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatSidenavModule,
    MatToolbarModule,
    MatListModule,
    MatIconModule,
    MatButtonModule,
    MatProgressBarModule,
  ],
  template: `
    <mat-sidenav-container class="app-container">
      <mat-sidenav
        #drawer
        [mode]="isMobile() ? 'over' : 'side'"
        [opened]="sidenavOpen()"
        (closedStart)="sidenavOpen.set(false)"
        class="app-sidenav"
      >
        <div class="brand-box">
          <div class="brand-title">{{ shopName() }}</div>
          <div class="brand-sub">FY {{ currentFy }} • INR ₹</div>
          @if (auth.user(); as user) {
            <div class="drawer-user">
              {{ user.full_name }} ({{ auth.isAdmin() ? 'Admin' : 'Report Viewer' }})
            </div>
          }
        </div>

        <mat-nav-list>
          @for (item of visibleNav(); track item.route) {
            <a
              mat-list-item
              [routerLink]="item.route"
              routerLinkActive="active-link"
              class="nav-item"
              (click)="onNavClick()"
            >
              <mat-icon matListItemIcon class="nav-icon">{{ item.icon }}</mat-icon>
              <span matListItemTitle class="nav-label">{{ item.label }}</span>
            </a>
          }
        </mat-nav-list>
      </mat-sidenav>

      <mat-sidenav-content class="app-content">
        <mat-toolbar class="top-toolbar">
          <button mat-icon-button (click)="sidenavOpen.set(!sidenavOpen())" aria-label="Toggle Menu">
            <mat-icon>menu</mat-icon>
          </button>
          <span class="toolbar-title">Pankaj Invoice</span>
          <span class="spacer"></span>

          @if (auth.user(); as user) {
            <span class="role-pill" [class.role-admin]="auth.isAdmin()" [class.role-viewer]="auth.isViewer()">
              <span class="desktop-only-inline">
                {{ auth.isAdmin() ? 'Admin' : 'Report Viewer (Read-Only)' }} • {{ user.full_name }}
              </span>
              <span class="mobile-only-inline">
                {{ auth.isAdmin() ? 'Admin' : 'Viewer' }}
              </span>
            </span>
          }

          <button mat-icon-button class="mobile-only-btn" (click)="auth.logout()" aria-label="Sign Out" title="Sign Out">
            <mat-icon>logout</mat-icon>
          </button>
          <button mat-stroked-button class="desktop-only-btn" (click)="auth.logout()">
            <mat-icon>logout</mat-icon>
            Sign Out
          </button>
        </mat-toolbar>

        @if (auth.serverWaking()) {
          <div class="wake-banner">
            <mat-progress-bar mode="indeterminate"></mat-progress-bar>
            <span>Waking up server (cold start)... please wait.</span>
          </div>
        }

        <main class="main-inner" [class.with-bottom-nav]="isMobile()">
          <router-outlet></router-outlet>
        </main>

        @if (isMobile()) {
          <nav class="mobile-bottom-nav" aria-label="Quick Mobile Navigation">
            <a routerLink="/dashboard" routerLinkActive="bottom-active">
              <mat-icon>dashboard</mat-icon>
              <span>Home</span>
            </a>
            <a routerLink="/bills/out" routerLinkActive="bottom-active">
              <mat-icon>receipt_long</mat-icon>
              <span>Bill Out</span>
            </a>
            <a routerLink="/bills/in" routerLinkActive="bottom-active">
              <mat-icon>inventory_2</mat-icon>
              <span>Bill In</span>
            </a>
            <a routerLink="/reports/customers" routerLinkActive="bottom-active">
              <mat-icon>person_search</mat-icon>
              <span>Customers</span>
            </a>
            <button type="button" (click)="sidenavOpen.set(true)">
              <mat-icon>apps</mat-icon>
              <span>More</span>
            </button>
          </nav>
        }
      </mat-sidenav-content>
    </mat-sidenav-container>
  `,
  styles: [
    `
      .app-container {
        height: 100vh;
        height: 100dvh;
      }
      .app-sidenav {
        width: 252px;
        background: #0f2544;
        color: #f8fafc;
        border-right: none;
        border-radius: 0;
        --mdc-list-list-item-label-text-color: #e2e8f0;
        --mdc-list-list-item-hover-label-text-color: #ffffff;
        --mdc-list-list-item-focus-label-text-color: #ffffff;
        --mdc-list-list-item-leading-icon-color: #93c5fd;
        --mdc-list-list-item-hover-leading-icon-color: #ffffff;
        --mat-list-list-item-label-text-color: #e2e8f0;
        --mat-list-list-item-hover-label-text-color: #ffffff;
        --mat-list-list-item-focus-label-text-color: #ffffff;
        --mat-list-list-item-leading-icon-color: #93c5fd;
        --mat-list-list-item-hover-leading-icon-color: #ffffff;
        --mat-list-active-indicator-color: rgba(56, 189, 248, 0.22);
      }
      .brand-box {
        padding: 18px 16px 14px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.12);
      }
      .brand-title {
        font-size: 1.02rem;
        font-weight: 700;
        color: #ffffff;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .brand-sub {
        margin-top: 4px;
        font-size: 0.78rem;
        color: #93c5fd;
      }
      .drawer-user {
        margin-top: 6px;
        font-size: 0.76rem;
        color: #cbd5e1;
      }
      .nav-item {
        margin: 4px 10px;
        border-radius: 8px;
        transition: background-color 0.15s ease;
      }
      .nav-item:hover {
        background: rgba(255, 255, 255, 0.08);
      }
      .nav-icon {
        color: #93c5fd !important;
      }
      .nav-label {
        color: #e2e8f0 !important;
        font-weight: 500;
      }
      .active-link {
        background: rgba(56, 189, 248, 0.22) !important;
        box-shadow: inset 3px 0 0 #38bdf8;
      }
      .active-link .nav-icon,
      .active-link .nav-label,
      .nav-item:hover .nav-label {
        color: #ffffff !important;
        font-weight: 600;
      }
      .top-toolbar {
        background: #ffffff;
        border-bottom: 1px solid #e2e8f0;
        position: sticky;
        top: 0;
        z-index: 10;
        padding: 0 10px;
      }
      .toolbar-title {
        font-weight: 700;
        color: #1a365d;
        margin-left: 4px;
        font-size: 1.02rem;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .spacer {
        flex: 1 1 auto;
      }
      .role-pill {
        font-size: 0.76rem;
        font-weight: 600;
        padding: 4px 10px;
        border-radius: 999px;
        margin-right: 8px;
        white-space: nowrap;
      }
      .role-admin {
        background: #dcfce7;
        color: #166534;
      }
      .role-viewer {
        background: #fef3c7;
        color: #92400e;
      }
      .mobile-only-inline,
      .mobile-only-btn {
        display: none;
      }
      .wake-banner {
        background: #eff6ff;
        color: #1e40af;
        font-size: 0.84rem;
        text-align: center;
      }
      .wake-banner span {
        display: block;
        padding: 6px 12px;
      }
      .main-inner {
        padding: 18px;
        max-width: 1380px;
        margin: 0 auto;
      }
      .main-inner.with-bottom-nav {
        padding: 12px 12px 76px;
      }
      .mobile-bottom-nav {
        position: fixed;
        bottom: 0;
        left: 0;
        right: 0;
        height: 60px;
        background: #ffffff;
        border-top: 1px solid #e2e8f0;
        display: grid;
        grid-template-columns: repeat(5, 1fr);
        z-index: 20;
        box-shadow: 0 -2px 10px rgba(15, 23, 42, 0.06);
      }
      .mobile-bottom-nav a,
      .mobile-bottom-nav button {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 2px;
        text-decoration: none;
        color: #475569;
        font-size: 0.7rem;
        font-weight: 600;
        background: transparent;
        border: none;
        padding: 4px 2px;
        cursor: pointer;
      }
      .mobile-bottom-nav mat-icon {
        font-size: 20px;
        width: 20px;
        height: 20px;
      }
      .mobile-bottom-nav .bottom-active {
        color: #1a365d;
      }
      @media (max-width: 768px) {
        .desktop-only-inline,
        .desktop-only-btn {
          display: none !important;
        }
        .mobile-only-inline,
        .mobile-only-btn {
          display: inline-flex !important;
        }
      }
    `,
  ],
})
export class ShellComponent implements OnInit, OnDestroy {
  readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly breakpoint = inject(BreakpointObserver);

  readonly isMobile = signal(false);
  readonly sidenavOpen = signal(true);
  readonly shopName = signal('M/S Pankaj electrical & electronics');
  readonly currentFy = getCurrentFinancialYear();
  private bpSub?: Subscription;

  private readonly navItems: NavItem[] = [
    { label: 'Dashboard', icon: 'dashboard', route: '/dashboard' },
    { label: 'Bill Out (Sales)', icon: 'receipt_long', route: '/bills/out' },
    { label: 'Bill In (Purchases)', icon: 'inventory_2', route: '/bills/in' },
    { label: 'Inventory', icon: 'warehouse', route: '/inventory' },
    { label: 'Parties & Khata', icon: 'groups', route: '/parties' },
    { label: 'Expenses', icon: 'account_balance_wallet', route: '/expenses' },
    { label: 'Customer Report', icon: 'person_search', route: '/reports/customers' },
    { label: 'P&L & GST Reports', icon: 'analytics', route: '/reports/overview' },
    { label: 'Shop & Users', icon: 'settings', route: '/settings', adminOnly: true },
  ];

  visibleNav(): NavItem[] {
    return this.navItems.filter((item) => !item.adminOnly || this.auth.isAdmin());
  }

  onNavClick(): void {
    if (this.isMobile()) {
      this.sidenavOpen.set(false);
    }
  }

  ngOnInit(): void {
    this.bpSub = this.breakpoint.observe(['(max-width: 900px)']).subscribe((state) => {
      const mobile = state.matches;
      this.isMobile.set(mobile);
      this.sidenavOpen.set(!mobile);
    });
    this.api.getBusiness().subscribe({
      next: (biz) => this.shopName.set(biz.shop_name),
      error: () => {},
    });
  }

  ngOnDestroy(): void {
    this.bpSub?.unsubscribe();
  }
}

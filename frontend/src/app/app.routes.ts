/*
 * Filename: app.routes.ts
 * Project: Invoice Application
 * Author: Mahipal Singh
 * Website: https://www.mahipal.tech/
 * Purpose: Client-side route definitions with authentication and admin-only route guards.
 */

import { Routes } from '@angular/router';
import { adminGuard, authGuard } from './core/auth.guard';
import { AuthComponent } from './features/auth/auth.component';
import { BillingComponent } from './features/billing/billing.component';
import { DashboardComponent } from './features/dashboard/dashboard.component';
import { ExpensesComponent } from './features/expenses/expenses.component';
import { InventoryComponent } from './features/inventory/inventory.component';
import { PartiesComponent } from './features/parties/parties.component';
import { CustomerReportComponent } from './features/reports/customer-report.component';
import { ReportsOverviewComponent } from './features/reports/reports-overview.component';
import { SettingsComponent } from './features/settings/settings.component';
import { ShellComponent } from './layout/shell.component';

export const routes: Routes = [
  { path: 'login', component: AuthComponent },
  {
    path: '',
    component: ShellComponent,
    canActivate: [authGuard],
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      { path: 'dashboard', component: DashboardComponent },
      { path: 'bills/out', component: BillingComponent, data: { direction: 'bill_out' } },
      { path: 'bills/in', component: BillingComponent, data: { direction: 'bill_in' } },
      { path: 'inventory', component: InventoryComponent },
      { path: 'parties', component: PartiesComponent },
      { path: 'expenses', component: ExpensesComponent },
      { path: 'reports/customers', component: CustomerReportComponent },
      { path: 'reports/overview', component: ReportsOverviewComponent },
      { path: 'settings', component: SettingsComponent, canActivate: [adminGuard] },
    ],
  },
  { path: '**', redirectTo: 'dashboard' },
];

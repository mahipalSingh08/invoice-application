<!--
  Filename: README.md
  Project: Invoice Application
  Author: Mahipal Singh
  Website: https://www.mahipal.tech/
  Purpose: Project documentation, local setup steps, and free-tier deployment guide for Vercel, Render, and MongoDB Atlas.
-->

# VyaparBill — Single-Shop GST & Non-GST Billing App

A Vyapar-style single-shop billing, inventory, expense, and financial reporting web app built with **Angular + Angular Material + CSS** (Vercel), **Python FastAPI** (Render), and **MongoDB Atlas**.

---

## Implemented Features

- **2-User Access Control (`admin` & `viewer`):**
  - **Admin:** Full access to create/edit/delete/cancel Bill Out, Bill In, Inventory, Parties, Expenses, Payments, Shop Settings, Viewer Account, and JSON Backup.
  - **Report Viewer (`viewer`):** Read-only access to Dashboard, Customer Report, P&L, GST & Expense Reports, and bill/party/inventory summaries. Write operations are blocked at both UI and API (`403 Forbidden`).
- **Bill Out (Sales) & Bill In (Purchases):**
  - Dual **GST** (auto CGST + SGST for intra-state, IGST for inter-state) and **Non-GST** modes.
  - Auto Indian FY sequential numbering (`INV-2627-0001`, `BILL-2627-0001`, `PUR-2627-0001`).
  - Automatic inventory stock deduction/restocking, stock movement ledger, and customer/supplier balance updates.
  - **A4 PDF Invoice Generation** in-browser (`jsPDF` + `jspdf-autotable`) with download & print.
- **Payment Modes & Transaction ID Enforcement:**
  - Supports `cash`, `upi`, `card`, and `online`.
  - Requires a non-empty `transaction_id` whenever payment is not `cash`.
- **Reports (Indian Apr–Mar FY, Q1–Q4, Monthly, Yearly):**
  - **Dashboard:** KPIs, 12-month FY chart, low-stock alerts, recent bills.
  - **Customer Report:** Customer-wise bills (GST/Non-GST), taxable, GST, total billed, collections, pending dues, and CSV export.
  - **P&L, GST & Expense Reports:** Quarterly & monthly breakdowns, Output vs Input GST, B2B/B2C split, HSN summary, expense category totals, and CSV export.

---

## Local Development

### 1. Backend (`backend/`)
```powershell
cd backend
.\.venv\Scripts\Activate.ps1
copy .env.example .env
# Edit .env with your MongoDB URI (local or Atlas) and JWT_SECRET
uvicorn app.main:app --reload --port 8000
```

Run backend automated tests (`pytest` + `mongomock`):
```powershell
.\.venv\Scripts\pytest.exe -c pytest.ini tests -v
```

### 2. Frontend (`frontend/`)
```powershell
cd frontend
npm install
npm start
```
Open `http://localhost:4200`. On first visit, complete **First-Time Single-Shop Setup** to create the Admin account and shop GSTIN/state profile. Then create the optional **Report Viewer** user under **Shop & Users**.

---

## Free-Tier Deployment Guide

### 1. MongoDB Atlas (Free M0)
1. Create a free **M0** cluster at MongoDB Atlas.
2. Create a database user and allow network access (`0.0.0.0/0` for Render free dynamic IPs).
3. Copy the `mongodb+srv://...` connection string.

### 2. Backend on Render (Free Web Service)
1. Create a **New Web Service** connected to this repo, with Root Directory set to `backend`.
2. Build Command: `pip install -r requirements.txt`
3. Start Command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
4. Health Check Path: `/api/health`
5. Set Environment Variables:
   - `MONGODB_URI` = your Atlas connection string
   - `MONGODB_DB_NAME` = `vyapar_billing`
   - `JWT_SECRET` = long random secret
   - `CORS_ORIGINS` = `https://your-app.vercel.app`

### 3. Frontend on Vercel (Free Hobby)
1. Update `frontend/src/environments/environment.prod.ts` with your Render backend URL.
2. Import the repo in Vercel with Root Directory set to `frontend`.
3. Framework Preset: **Angular**, Build Command: `npm run build`, Output Directory: `dist/frontend/browser` (`frontend/vercel.json` handles SPA route rewrites).

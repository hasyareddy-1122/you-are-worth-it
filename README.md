# You Are Worth It

A local-first personal finance and net-worth tracking dashboard built with **Next.js**, **Express**, **Prisma**, and **PostgreSQL**, featuring live INR market valuations and automated daily snapshots.

## Features

- **Real-Time Net Worth & Balance Sheet:** Tracks active assets, investment holdings, and liabilities with INR formatting and historical trend charts (Net Worth vs. Assets vs Liabilities).
- **Live Market Valuation Engine (apps/api):**
  - **NSE / BSE Equities & ETFs:** Fetches live quotes via yahoo-finance2 (automatically resolving .NS / .BO suffixes).
  - **Indian Mutual Funds:** Fetches daily AMFI NAVs by scheme code via https://api.mfapi.in/mf/{schemeCode}.
  - **Gold & Real Estate:** Computes live INR/gram gold rates (GC=F x USDINR=X) and applies configurable annual property appreciation (REAL_ESTATE_ANNUAL_RATE, default 7%).
  - **Scheduled Snapshots:** Background worker refreshes valuations and records ValuationHistory entries automatically.
- **Cashflow, Budgets & Goals (apps/web):**
  - 7D, 30D, and ALL cashflow summaries and category expense breakdowns.
  - Per-category spending budgets, net-worth target progress bar, and optional snapshot notes persisted in localStorage.
  - Total monthly EMI and weighted-average APR readout across active liabilities.
  - Rule-based + optional Groq LLM (llama-3.3-70b-versatile) financial insights, SMS transaction ingestion, and CSV exports.

## Project Structure

- apps/api - Express + Prisma + PostgreSQL backend (port 4000)
- apps/web - Next.js + Tailwind + Recharts frontend (port 3000)
- README.md - Project overview and local setup instructions

## Local Setup & Run

### 1. Prerequisites
- Node.js 20+
- Local PostgreSQL instance with DATABASE_URL configured in apps/api/.env

### 2. Start the Backend (apps/api)
    Set-Location C:\Hasya\you-are-worth-it\apps\api
    npm install
    npx prisma migrate deploy
    npm run dev

Optional environment variables in apps/api/.env:
- DATABASE_URL: PostgreSQL connection string
- GROQ_API_KEY: Optional API key for AI financial summary narratives
- REAL_ESTATE_ANNUAL_RATE: Annual property appreciation rate (default 0.07)

### 3. Start the Frontend (apps/web)
    Set-Location C:\Hasya\you-are-worth-it\apps\web
    npm install
    npm run dev

Open http://localhost:3000 in your browser.
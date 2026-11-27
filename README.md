# You Are Worth It

Full-stack personal net worth management monorepo built with **Next.js**, **Express**, **PostgreSQL**, and **Prisma**.

## Monorepo Structure

- `apps/api`: Express REST API, Prisma schema & seed script, Decimal net-worth engine, hybrid transaction categorizer, SMS parser/ingestion endpoint, data-grounded insights service, and background snapshot scheduler.
- `apps/web`: Next.js dashboard with Indian Rupee (`en-IN`) formatting, Recharts historical net-worth area chart, quick-entry forms for transactions/assets/liabilities, and financial insights panel.
- `apps/android-companion`: SMS transaction parser and duplicate fingerprinting logic.

## Local Development

1. **API & Database (`apps/api`):** Run `npm install`, `npx prisma generate`, `npx prisma migrate dev --name init`, `npx tsx prisma/seed.ts`, and `npm run dev`.
2. **Web Frontend (`apps/web`):** Run `npm install` and `npm run dev` (set `NEXT_PUBLIC_API_URL=http://localhost:4000` in `apps/web/.env.local`).

## Production Deployment

- **Backend (Render):** Uses `render.yaml` (`rootDir: apps/api`) with `DATABASE_URL` and optional `GROQ_API_KEY`.
- **Frontend (Vercel):** Deploy `apps/web` with `NEXT_PUBLIC_API_URL` pointing to your Render API URL.

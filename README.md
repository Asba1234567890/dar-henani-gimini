# Dar Henani — Property Management System

A boutique guest-house PMS for Dar Henani: reservations (stays & events), visual calendar, rooms, event spaces, finance, analytics, and notifications in one fast operational dashboard.

## Stack

- **Next.js** (App Router, TypeScript) + **Tailwind CSS v4** with Dar Henani design tokens (`src/app/globals.css`)
- **Prisma** + **PostgreSQL** (Supabase) for persistence
- **Recharts** for analytics, **Radix UI** primitives for dialogs/tabs/popovers, **Web Push** + PWA support

## Environment Variables

Copy `.env.example` to `.env` and configure:

- `DATABASE_URL` — PostgreSQL connection string
- `AUTH_SECRET` — strong random secret for signing session cookies
- `CRON_SECRET` — shared bearer token for `/api/cron/reminders`
- `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` — optional Web Push keys

## Getting Started

```bash
npm install
npx prisma migrate deploy   # applies database migrations safely
ADMIN_USERNAME=admin ADMIN_PASSWORD='...' npm run seed  # bootstraps initial admin if no users exist
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) — it redirects to `/dashboard` (or `/login` when signed out).

## Verification Commands

```bash
npm run test     # automated regression tests
npm run lint     # ESLint checks
npx tsc --noEmit # TypeScript type check
npm run build    # Prisma generate + Next.js production build
```

## Key Operational Safeguards

- **No double-booking:** Room and event-space availability checks run inside PostgreSQL transaction-scoped advisory locks (`pg_advisory_xact_lock`).
- **Consistent timezone:** All property date boundaries and operational reporting use `Africa/Tunis`.
- **Paid future events protected:** Paid upcoming events continue blocking their event space, appearing on the dashboard/calendar, and triggering reminders until their event date passes.
- **Role-based security:** All pages, Server Actions, and API routes validate the live database user record, active status, and `tokenVersion` revocation counter.
- **Audit trail & history:** Cancelled reservations are preserved in history; remaining balances are always derived from recorded payments.

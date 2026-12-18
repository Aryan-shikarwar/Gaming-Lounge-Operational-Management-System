# ArenaOS — Gaming Lounge Operational Management System

**Live demo:** [ArenaOS demo](https://arenaos-lounge.vercel.app/)

[![React](https://img.shields.io/badge/React-19-2563EB.svg?logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.x-3178C6.svg?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-8.x-646CFF.svg?logo=vite&logoColor=white)](https://vitejs.dev)
[![TailwindCSS](https://img.shields.io/badge/Tailwind_CSS-4.x-06B6D4.svg?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL_16-3ECF8E.svg?logo=supabase&logoColor=white)](https://supabase.com)
[![Three.js](https://img.shields.io/badge/Three.js-WebGL-black.svg?logo=threedotjs)](https://threejs.org)

**ArenaOS** is a full-stack **Gaming Lounge Operational Management System** engineered for modern esports arenas, console gaming cafes, cue sports lounges, and integrated snack bars. Built with **React 19**, **TypeScript**, **Vite 8**, **Tailwind CSS 4**, **Three.js WebGL**, and a hardened **Supabase / PostgreSQL** backend with Row-Level Security (RLS) and Edge Functions.

It unifies customer-facing reservations, QR check-in, in-lounge food ordering, a live Kitchen Display System (KDS), counter Point-of-Sale (POS), end-of-day cash reconciliation, tournament bracket management, and a server-authoritative XP loyalty engine into one configurable platform.

---

## Key Capabilities

### 1. Customer Booking & Concurrency-Safe Station Allocation
- **Hardware Category Scheduling:** Real-time booking wizard (`/book`) across PS5 bays, PS4 setups, tournament pool tables, and peripherals (extra controllers, steering wheel rigs).
- **Database-Level Double-Booking Prevention:** PostgreSQL GiST temporal exclusion constraints (`EXCLUDE USING gist`) and atomic reservation holds (10-minute expiration window) eliminate race conditions.
- **Zero-Trust Pricing:** Displayed totals are estimates only; authoritative pricing, add-ons, and promo eligibility are recalculated and enforced server-side.

### 2. Cryptographic Digital Passes & Staff QR Check-In
- **PII-Free QR Payloads:** Passes encode high-entropy 256-bit CSPRNG verification tokens hashed server-side with SHA-256—never exposing phone numbers or internal UUIDs.
- **Reception Scanner Terminal (`/staff/checkin`):** Supports live camera QR scanning (`jsQR`) and manual code lookup with one-time atomic check-in and physical bay assignment.

### 3. Kitchen Display System (KDS) & Counter POS
- **Dedicated Kitchen Pipeline (`/kitchen` & `/admin/kitchen`):** Touch-friendly order ticket board (`RECEIVED -> PREPARING -> READY -> SERVED`) with strict data isolation (hides customer PII and financials from kitchen staff).
- **Counter POS & Daily Closing (`/admin/pos`, `/admin/closing`):** Walk-in ticket/food billing, printable 80mm thermal receipts, CSV analytics exports, and shift-end cash drawer reconciliation.

### 4. Tournament Brackets & Gamified XP Loyalty
- **Tournament Engine (`/tournaments`):** Solo & team registrations, automated single-elimination bracket seeding, match result submission, and live standings.
- **Loyalty & Rewards (`/rewards`, `/account`):** 4-tier progression (Bronze, Silver, Gold, Platinum) backed by an immutable XP ledger, server-side reward voucher redemptions, memberships, and referral tracking.

### 5. Role-Based Admin Control Center (`/admin`)
- **17 Operational Modules** gated by 6-role RBAC (`customer`, `kitchen`, `staff`, `manager`, `admin`, `owner`): Dashboard Overview, Bookings & Overrides, Counter POS, Daily Closing, Business Analytics, Station Inventory, Pricing, Menu, KDS, Games Catalog, Rewards, Offers, Memberships, Referrals, Tournaments, Venue Settings, and Audit Logs.

### 6. Accessible 3D Immersive Canvas
- **Three.js WebGL Layer:** Procedural 3D background shader with `pointer-events: none`, WebGL capability detection, and automatic `@media (prefers-reduced-motion: reduce)` fallback to static atmospheric gradients.

---

## Architecture & Tech Stack

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                    React 19 + TypeScript + Vite 8 SPA                   │
│  Customer Portal (/book, /food, /tournaments, /account)                 │
│  Staff & Ops (/staff/checkin, /kitchen, /admin/* [17 RBAC modules])     │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ Typed Service Layer (Zero Secrets)
                                ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                 Supabase Platform (PostgreSQL + Auth + RLS)             │
│  • 20 Sequential SQL Migrations & Hardened SECURITY DEFINER RPCs        │
│  • GiST Temporal Exclusion Locks (Zero Overlapping Station Bookings)    │
│  • Immutable Audit Logs, XP Ledger & Idempotent Notification Outbox     │
│  • Edge Functions: create-payment-order, verify-payment, webhooks       │
└─────────────────────────────────────────────────────────────────────────┘
```

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, React Router 7, Tailwind CSS 4, Lucide Icons |
| **3D & Media** | Three.js WebGL, `qrcode`, `jsQR` camera scanner |
| **Backend & DB** | Supabase, PostgreSQL, Row-Level Security (RLS), PL/pgSQL RPCs, Deno Edge Functions |
| **Security** | Constant-time HMAC webhook verification, SHA-256 + CSPRNG QR tokens, strict RBAC |
| **Testing & Lint** | Node.js Test Runner (`node:test`), `oxlint`, `tsc -b` |

Detailed engineering documentation is available in [`docs/`](./docs):
- [System Architecture](./docs/ARCHITECTURE.md)
- [Database Schema & Migrations](./docs/DATABASE.md)
- [Security Boundaries & Policies](./docs/SECURITY.md)
- [Design System Tokens](./docs/DESIGN_SYSTEM.md)
- [QA Strategy & Test Plan](./docs/QA_STRATEGY.md)

---

## Repository Structure

```text
├── src/
│   ├── components/         # UI primitives, auth/admin guards, modals, POS receipts, KDS
│   ├── config/             # Configurable venue identity, pricing catalog, menu & nav links
│   ├── context/            # Cart state management
│   ├── features/           # Domain modules (booking, checkin, home)
│   ├── hooks/              # Auth & Preview Sandbox role hook
│   ├── layouts/            # Customer RootLayout & RBAC AdminLayout
│   ├── lib/                # Supabase client guard, ticket security, formatting utils
│   ├── pages/              # Customer pages, KDS, Staff Terminal & 17 Admin modules
│   ├── services/           # Domain service layer & RPC wrappers
│   └── shaders/            # Three.js WebGL scene integration
├── public/                 # Static assets, fonts, icons, 3D scene bundles
├── supabase/
│   ├── functions/          # Deno Edge Functions (payments, webhooks, outbox)
│   └── migrations/         # 20 sequential PostgreSQL schema, RLS & RPC migrations
├── tests/                  # Automated unit, contract, security & integration test suites
└── docs/                   # Architecture, DB, Security & QA specifications
```

---

## Getting Started

### Prerequisites
- **Node.js** v20+ and **npm** v10+

### 1. Install & Run in Interactive Preview Mode (No Credentials Required)
You can run and explore the full application immediately without setting up a database:

```bash
git clone https://github.com/Aryan-shikarwar/Gaming-Lounge-Operational-Management-System.git
cd Gaming-Lounge-Operational-Management-System
npm ci
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). When no `.env` is present, the app enters **Preview Mode**:
- **Interactive Booking Flow (`/book`):** Select PS5/PS4/Pool, pick time slots, add snacks, and generate a QR booking pass.
- **Interactive Tournament Brackets (`/tournaments`):** Inspect showcase cups and live single-elimination bracket trees.
- **Portfolio Role Sandbox (`/admin`, `/staff/checkin`, `/account`):** Use the one-click **Preview Sandbox** buttons on gated portals (only active when Supabase is unconfigured) and switch between `admin`, `staff`, and `kitchen` roles in the sidebar to inspect RBAC module filtering.

### 2. Connect a Live Supabase Backend (Optional)
1. Copy the example environment file:
   ```bash
   cp .env.example .env
   ```
2. Add the public Supabase project URL and publishable/anon key. Keep service-role keys and payment-provider secrets out of browser variables.
3. Review the SQL migration files before applying them. **Do not blindly run every file in sequence:** the payment-verification migration `20261007000005_payment_verification_and_ticket_issuance.sql` and station-allocation migration `20261007000006_station_allocation_concurrency.sql` are explicitly marked as proposed / not applied. They require review, compatibility checks, and an approved deployment plan before use.
4. Configure Razorpay secrets and deploy the Edge Functions only after the corresponding database RPCs and RLS policies have been reviewed and applied.

The app's no-credential Preview Mode is for demonstration only. It is not a substitute for a configured database, verified payment gateway, or production booking inventory.

---

## Testing & Verification

```bash
# Run automated unit, contract, security and architecture checks
npm test

# Type-check and build the production bundle
npm run build

# Run the linter
npm run lint
```

The CI workflow currently runs lint, tests, and a production build on pull requests. The booking-concurrency test includes an in-memory PostgreSQL-constraint simulation; it is **not** a live concurrent transaction test against a PostgreSQL instance. Live database verification must be run against a disposable Supabase/PostgreSQL environment before claiming production concurrency guarantees.

---

## License
This project is licensed under the MIT License.

## License
This project is licensed under the MIT License.

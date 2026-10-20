# ESPL — Esports Lounge & Operational Management System

[![Live Demo](https://img.shields.io/badge/demo-online-brightgreen.svg)](https://webd-pi.vercel.app)
[![React](https://img.shields.io/badge/React-19-blue.svg)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue.svg)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-8.x-646CFF.svg)](https://vitejs.dev)
[![TailwindCSS](https://img.shields.io/badge/Tailwind-4.x-38B2AC.svg)](https://tailwindcss.com)
[![Three.js](https://img.shields.io/badge/Three.js-WebGL-black.svg)](https://threejs.org)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL%2016-3ECF8E.svg)](https://supabase.com)
[![Tests](https://img.shields.io/badge/Tests-480%20passed-success.svg)](https://nodejs.org/api/test.html)

A modern full-stack web application and venue operations platform engineered for a premier esports gaming lounge, tournament cue sports facility, and artisan snack bar. Built with React 19, TypeScript, Vite, Tailwind CSS, Three.js WebGL shaders, and a hardened Supabase/PostgreSQL backend.

🔗 **Live Production Site:** [https://webd-pi.vercel.app](https://webd-pi.vercel.app)

---

## 🎮 Key Features

### 1. Dynamic Booking & Station Allocation Engine
* **Hardware Category Scheduling:** Real-time booking flows for PlayStation 5 4K HDR stations, PlayStation 4 setups, and tournament 8-ball pool tables.
* **Concurrency Protection:** PostgreSQL slot overlap checks and server-side reservation locks preventing double-booking race conditions.
* **Add-On Customization:** Instant calculation for extra controllers, steering wheels, and session extensions.

### 2. Cinematic 3D Immersive Canvas
* **Three.js & WebGL Integration:** Custom procedural background shaders with realistic physics simulation.
* **Accessibility & Fallback Safety:** Full `@media (prefers-reduced-motion)` detection and WebGL capability checks gracefully falling back to atmospheric CSS gradients.
* **Zero Input Blocking:** Sandboxed canvas layering using non-interfering pointer events and `IntersectionObserver` pause hooks to conserve mobile GPU cycles.

### 3. Gamified XP Loyalty Dashboard
* **Progression Tiers:** Tiered ranking system (Bronze, Silver, Gold, Platinum) with dynamic progress rings.
* **Multi-Channel XP Accrual:** Server-authoritative XP calculation across station gameplay hours, food orders, and friend referrals.
* **Accessible Visualizations:** Screen-reader compatible earnings breakdown charts and milestone rewards.

### 4. Digital Passes & QR Check-In
* **Cryptographic Verification:** CSPRNG high-entropy validation tokens without exposing PII in QR payloads.
* **Staff Verification Terminal:** Fast counter check-in interface with camera QR scanner, station auto-assignment, and idempotency safeguards.

### 5. Kitchen Display & Point of Sale (POS)
* **Food & Beverage Catalog:** Filterable Gamer Chow snack bar menu with live cart previews.
* **Staff Operations Suite:** Live station occupancy timers, counter order creation, receipt printing, and end-of-day financial reconciliation audits.

---

## 🛠️ Architecture & Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 8 (Rolldown), Tailwind CSS 4, Lucide Icons |
| **Graphics & 3D** | Three.js, WebGL Shaders, Cannon.js Physics |
| **Backend & DB** | Supabase, PostgreSQL 16, Row-Level Security (RLS), Edge Functions |
| **Security** | Constant-time HMAC cryptographic verification, CSPRNG tokens, strict least-privilege RPCs |
| **Testing** | Node.js Test Runner (`node:test`, `node:assert/strict`), Oxlint |

Detailed documentation can be found in the [`docs/`](./docs) folder:
* [System Architecture](./docs/ARCHITECTURE.md)
* [Database Schema & Migrations](./docs/DATABASE.md)
* [Security Boundaries & Policies](./docs/SECURITY.md)
* [Design System Tokens](./docs/DESIGN_SYSTEM.md)
* [QA Strategy & Test Plan](./docs/QA_STRATEGY.md)

---

## 📁 Repository Structure

```text
├── src/
│   ├── components/         # Reusable UI primitives (Buttons, Cards, Modals, Forms)
│   │   ├── layout/         # Header, Footer, Navigation, App Shell
│   │   ├── shared/         # 3D Immersive Background, QR Scanner, Toast Provider
│   │   └── ui/             # Core atomic design components
│   ├── config/             # Business configuration, pricing tables, venue info
│   ├── features/           # Domain feature modules (booking, home, rewards)
│   ├── lib/                # Utility helpers, date formatters, supabase client
│   ├── pages/              # Routed page views (Home, Booking, Menu, Account, Admin)
│   ├── services/           # Domain business logic & Supabase RPC service layer
│   └── shaders/            # Three.js scene bundles & canvas styles
├── public/                 # Static assets, fonts, icons, 3D binary assets
├── supabase/
│   └── migrations/         # PostgreSQL schema migrations, RLS policies, RPCs
├── tests/                  # Automated test suite (480 unit & integration tests)
└── docs/                   # Engineering specifications and architecture guides
```

---

## 🚀 Getting Started

### Prerequisites
* **Node.js**: v20 or higher
* **npm**: v10 or higher

### Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/Aryan1235773663727262882/Gaming-Lounge-Operational-Management-System.git
   cd Gaming-Lounge-Operational-Management-System
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Configure environment variables:**
   ```bash
   cp .env.example .env
   ```
   Add your public Supabase URL and anonymous key:
   ```env
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-key
   ```

4. **Start the local development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:5173](http://localhost:5173) in your browser.

---

## 🧪 Testing & Code Quality

Run the test suite across all 40 domain test files:
```bash
npm test
```
*Current Status: 480/480 tests passing (100% pass rate).*

Check type safety with TypeScript:
```bash
npx tsc -b
```

Run linter:
```bash
npm run lint
```

Build production bundle:
```bash
npm run build
```

---

## 📄 License
This project is licensed under the MIT License.

# PROJECT ARCHITECTURE & SYSTEM DESIGN
## ESPL — Esports | Pool Lounge | Snack Bar
**Document Version:** 1.0.0  
**Status:** Approved Architectural Blueprint  
**Location:** 2nd Floor, Shivam Complex, Dhobi Mor, B.Ed. Road, near Vidya Bharati Chinmaya Vidyalaya, Sadhudera, Birsanagar, Jamshedpur, Jharkhand 831004

---

## 1. Executive System Overview

ESPL is a premier digital hospitality and entertainment platform. It bridges physical gaming lounge operations (PlayStation 5 consoles, PlayStation 4 consoles, Tournament Pool tables, and a full-service thematic Snack Bar) with an immersive digital web platform.

The digital platform is architected around two core personas:
1. **The Gaming Enthusiast / Customer:** Discovers services, views real-time pricing and food menus, reserves gaming stations and pool slots with zero double-booking friction, tracks XP loyalty points, joins esports tournaments, and receives digital passes.
2. **The Lounge Owner & Operational Staff:** Manages station fleet allocations, tracks table occupancy, updates live menu items and pricing, operates kitchen orders, orchestrates tournaments, and reviews real-time revenue analytics.

```
                              +---------------------------------------+
                              |         ESPL Client Application        |
                              |   React 19 + TypeScript + Vite + CSS   |
                              +---------------------------------------+
                                  /                |               \
                                 /                 |                \
              +--------------------+     +-------------------+    +--------------------+
              |   Public Portal    |     |  Customer Portal  |    |   Admin Console    |
              | Landing, Catalogue,|     | Bookings, XP,     |    | Fleet, Live Board, |
              | Menu, Tournaments  |     | Passes, Referrals |    | Menu CMS, Analytics|
              +--------------------+     +-------------------+    +--------------------+
                                 \                 |                /
                                  \                |               /
                               +---------------------------------------+
                               |     Supabase API & Data Layer (TLS)   |
                               +---------------------------------------+
                               /       |               |               \
                              /        |               |                \
               +---------------+ +---------------+ +---------------+ +---------------+
               | Supabase Auth | | PostgreSQL 16 | | Supabase RLS  | | Edge Functions|
               | JWT, OAuth,   | | Atomic Locks, | | Multi-tenant  | | Razorpay Webh,|
               | Role Claims   | | Views, Funcs  | | Role Security | | WhatsApp Notif|
               +---------------+ +---------------+ +---------------+ +---------------+
```

---

## 2. Technology Stack & Architectural Decisions

### 2.1 Frontend Architecture
* **Core Framework:** React 19 / 18 with TypeScript.
* **Build Tool:** Vite (ESBuild-powered ultra-fast HMR and tree-shaken production bundles).
* **Styling Framework:** Tailwind CSS v3/v4 utility engine augmented with custom CSS Design Tokens for dark-mode cyberpunk/hospitality palette (HSL tailored variables for seamless glow, glassmorphism, and contrast control).
* **Routing:** `react-router-dom` v6/v7 with split route definitions:
  * Public Routes (Lazy-loaded Marketing, Showcase, Menu, Tournaments)
  * Protected Customer Routes (Auth guards, Profile, Booking Pass, XP Wallet)
  * Protected Staff/Admin Routes (Role-verified guards, Operational Station Board, KDS, CMS, Reports)
* **State Management:**
  * **Server State:** TanStack Query (React Query) for cached, optimistic, and deduplicated network requests.
  * **Client/UI State:** Zustand for lightweight, reactive state (Cart/Booking drawer state, active filters, UI modals).
* **Form Validation & Schemas:** React Hook Form paired with Zod schemas for end-to-end type-safe validation matching database constraints.
* **Icons & Assets:** Lucide React (feather-style clean SVG icon set) with PlayStation/Gaming custom SVG glyphs.

### 2.2 Backend & Data Layer
* **Platform:** Supabase (Managed Open-Source Firebase Alternative).
* **Database Engine:** PostgreSQL 16 with relational integrity, JSONB support for dynamic tournament brackets, and PostgreSQL extensions (`uuid-ossp`, `pgcrypto`).
* **Security Model:** PostgreSQL Row Level Security (RLS) on 100% of public schema tables.
* **Authentication:** Supabase Auth (Email/Password, Magic Link, Phone OTP ready, OAuth) with custom claims injected into JWT for RBAC (`role: customer | staff | admin`).
* **File Storage:** Supabase Storage buckets (`menu-images`, `station-photos`, `tournament-banners`, `receipts`) with signed URL access and strict MIME-type guards.
* **Serverless Compute:** Supabase Edge Functions (Deno/TypeScript) for privileged actions:
  * Atomic booking reservation locks
  * Razorpay payment order generation and webhook signature verification
  * WhatsApp Cloud API / Twilio notification dispatch
  * Customer referral settlement and anti-abuse validation

---

## 3. High-Level System Architecture & Boundaries

### 3.1 Network & Trust Boundaries

```
[Browser Client]
       |  HTTPS / WSS (WebSocket for Real-time Station Updates)
       v
[Cloudflare Edge / Vercel Edge / CDN]
       |  Static Assets Cache (Brotli / Gzip)
       v
[Supabase PostgREST Gateway]
       |
       +--> [JWT Role Verification Engine]
       |         |
       |         v
       +--> [PostgreSQL RLS Enforcement]
       |         |
       |         +--> SELECT/INSERT/UPDATE/DELETE based on auth.uid() & user_roles
       |
       +--> [Supabase Edge Functions] (Service Role Key isolated server-side)
                 |
                 +--> Razorpay API / Webhook Verification
                 +--> WhatsApp Business API Engine
```

### 3.2 Component Layering
The application frontend is structured strictly into four distinct operational layers:
1. **Presentation Layer (`components/ui`, `components/shared`):** Pure, accessible, theme-aware UI primitives (Buttons, Dialogs, Dropdowns, Cards, Badges, Tabs, Time Pickers). Zero direct data-fetching.
2. **Domain/Feature Layer (`features/booking`, `features/menu`, `features/tournaments`, `features/admin`):** Business logic, hooks, state machines, and localized views for each functional domain.
3. **Data/Integration Layer (`lib/supabase`, `services/`, `hooks/`):** Supabase client singleton, API abstraction wrappers, React Query query/mutation definitions, and schema validators.
4. **Layout & Routing Layer (`routes/`, `layouts/`):** Route guards, error boundaries, skeleton fallbacks, responsive navigation bars, and footer views.

---

## 4. Directory & Module Architecture

```
espl-platform/
├── .agents/                        # AI agent customization & local configurations
├── public/                         # Static assets (favicons, manifest, og-images)
├── src/
│   ├── assets/                     # SVGs, brand logos, curated visuals
│   ├── components/                 # Reusable UI component library
│   │   ├── ui/                     # Primitives (button, card, badge, dialog, input)
│   │   ├── layout/                 # Navbar, MobileNav, Footer, AdminSidebar
│   │   └── shared/                 # StatusBadge, PriceTag, StationCard, Breadcrumbs
│   ├── config/                     # Environment configuration & constants
│   ├── context/                    # React Contexts (AuthContext, ThemeContext)
│   ├── features/                   # Domain-driven modular features
│   │   ├── admin/                  # Admin dashboard, fleet manager, KDS, analytics
│   │   ├── auth/                   # Login, register, forgot-password, profile
│   │   ├── booking/                # Station selector, time slots, add-ons, checkout
│   │   ├── food/                   # Thematic menu, dietary filters, cart, loadout builder
│   │   ├── loyalty/                # XP counters, tiers, reward catalog, redeem flows
│   │   ├── referrals/              # Referral code generator, share dialog, stats
│   │   ├── tournaments/            # Bracket viewer, registration, live leaderboards
│   │   └── events/                 # Group booking inquiry forms, package builder
│   ├── hooks/                      # Global custom hooks (useAuth, useDebounce, useMediaQuery)
│   ├── layouts/                    # RootLayout, CustomerLayout, AdminLayout
│   ├── lib/                        # Core utilities & library initializers
│   │   ├── supabase/               # Supabase client, queries, RLS helpers
│   │   └── utils/                  # Formatters (currency, dates), cn utility
│   ├── routes/                     # Router tree, route declarations, guards
│   ├── types/                      # TypeScript definitions & Supabase DB types
│   ├── App.tsx                     # Top-level application shell & providers
│   ├── index.css                   # Tailwind directives & CSS Design Tokens
│   └── main.tsx                    # React DOM root entry
├── supabase/
│   ├── functions/                  # Edge functions (payment, whatsapp, webhooks)
│   └── migrations/                 # PostgreSQL version-controlled DDL migrations
├── tests/                          # Automated test suites
├── AGENTS.md                       # Permanent engineering rules
├── DATABASE_ARCHITECTURE.md        # Database schema & policy blueprint
├── DESIGN_SYSTEM.md                # UI/UX design tokens & visual guidelines
├── IMPLEMENTATION_ROADMAP.md       # Phased technical implementation plan
├── PRODUCT_REQUIREMENTS.md         # Full feature specifications & PRD
├── PROJECT_ARCHITECTURE.md         # This document
├── QA_STRATEGY.md                  # Testing, QA & verification strategy
├── SECURITY_ARCHITECTURE.md        # Security, auth & RLS enforcement blueprint
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## 5. Real-Time Availability & Booking Engine Architecture

Double-booking prevention is a mission-critical operational requirement for ESPL:

```
Customer A selects PS5-01 (18:00 - 19:00) -----\
                                                +---> [Database Advisory Lock / Edge Lock]
Customer B selects PS5-01 (18:30 - 19:30) -----/         |
                                                         v
                                              Check overlapping reservations:
                                              WHERE station_id = :id
                                              AND status NOT IN ('cancelled', 'expired')
                                              AND (start_time, end_time) OVERLAPS (:start, :end)
                                                         |
                                        +----------------+----------------+
                                        |                                 |
                                        v                                 v
                                   Lock Acquired                   Slot Conflict
                             Create Pending Hold (10 min)        Return 409 Conflict
                                        |                        Prompt alternate slot
                                        v
                               Initiate Checkout / OTP
```

### 5.1 Reservation Lifecycle State Machine
```
[DRAFT] --> [HELD / PENDING_PAYMENT] --> [CONFIRMED] --> [ACTIVE / CHECKED_IN] --> [COMPLETED]
                     |                       |                     |
                     +--> [EXPIRED]          +--> [CANCELLED]      +--> [OVERTIME]
```
1. **DRAFT:** User is selecting stations, add-ons (extra controller, steering wheel), and food items in the browser.
2. **HELD:** Atomic hold placed for 10 minutes while customer completes confirmation/payment.
3. **CONFIRMED:** Booking verified; digital QR pass issued to customer; slot locked.
4. **ACTIVE:** Customer arrives at ESPL lounge, scans QR pass at front desk, session starts.
5. **COMPLETED:** Gaming time finishes, station returned to available pool for sanitation/reset.

---

## 6. Integration Architecture (Future Stubs & Abstraction Layers)

To prevent vendor lock-in and allow seamless transitions between test and live credentials:
* **Payment Gateway Driver Pattern (`services/payment/`):**
  * Generic `PaymentProvider` interface: `createOrder()`, `verifyWebhook()`, `refund()`.
  * Concrete `RazorpayProvider` implementation with mock fallback driver for development.
* **Notification Driver Pattern (`services/notifications/`):**
  * Generic `NotificationProvider` interface: `sendBookingConfirmation()`, `sendOtp()`.
  * Concrete `WhatsAppCloudApiProvider` and `MockConsoleNotificationProvider`.
* **Maps & Directions:**
  * Clean deep-link integration to Google Maps navigation (`geo:22.784...,86.234...` and standard Web URL) using exact client-provided physical location.

---

## 7. Performance & Production Readiness Standards
1. **Bundle Size Target:** Initial route JavaScript < 180 kB compressed (gzip/brotli).
2. **Lighthouse Targets:** Performance >= 95, Accessibility = 100, Best Practices = 100, SEO = 100.
3. **Optimized Asset Pipeline:** WebP/AVIF formats, responsive picture elements, responsive lazy loading for non-critical food imagery.
4. **PWA Capability:** Offline service worker caching shell assets, allowing members to access their offline QR passes without cellular reception inside the lounge.

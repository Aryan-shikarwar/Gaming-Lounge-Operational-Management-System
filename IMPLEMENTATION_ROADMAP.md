# IMPLEMENTATION ROADMAP & ENGINEERING PHASES
## ESPL — Esports | Pool Lounge | Snack Bar
**Document Version:** 1.0.0  
**Status:** Approved Master Engineering Plan  
**Target Platform:** Web (Mobile-First Responsive PWA)  
**Location:** 2nd Floor, Shivam Complex, Dhobi Mor, B.Ed. Road, near Vidya Bharati Chinmaya Vidyalaya, Sadhudera, Birsanagar, Jamshedpur, Jharkhand 831004

---

## 1. Roadmap Overview & Strategic Phasing

The implementation follows a disciplined, production-grade 8-phase rollout. Each phase delivers a verifiable, tested milestone before the next phase commences.

```
+-----------------------------------------------------------------------------------+
| PHASE 1: System Architecture, PRD, Data Modeling & Engineering Standards [DONE]   |
+-----------------------------------------------------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
| PHASE 2: Premium Design System & Frontend Foundation Shell [DONE]                 |
|  - Vite + React + TypeScript + Semantic CSS Tokens & Tailwind Engine              |
|  - Brand Identity (Dark Obsidian + Electric Blue + Cyber Cyan + Neon Accents)     |
|  - Core Layout Primitives (SiteHeader, MobileNav, Footer, Container, Modals)      |
|  - Public Showcase Pages (Home, Experiences, Pricing, Food Menu, Tournaments, etc)|
|  - Structured Config Data Layer (Separation of concerns, Client content seeded)   |
|  - Responsive QA (320px -> 1920px), Accessibility audit, Zero-error build check  |
+-----------------------------------------------------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
| PHASE 3: Supabase Backend Initialization, Schema Migrations & RLS [DONE]          |
|  - PostgreSQL Migration DDL in supabase/migrations/20261007000001_initial_schema  |
|  - 100% Table RLS policies (Profiles, Stations, Bookings, Menu, Rewards, etc.)    |
|  - Atomic double-booking prevention stored procedure (check_booking_overlap)      |
|  - Authoritative client-verified seed data in 20261007000002_seed_data.sql        |
|  - Typed Supabase client singleton & data access service layer (src/services/)   |
|  - Secure .env.example template & .gitignore configuration                        |
+-----------------------------------------------------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
| PHASE 4: Authentication, Customer Accounts & Role-Based Access Control            |
|  - Supabase Auth (Email, Magic Link, Phone OTP ready)                             |
|  - Customer Profile, Avatar, Gamer Tag generation & claim injection               |
|  - Role resolution (`customer`, `staff`, `admin`) & route guards                  |
+-----------------------------------------------------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
| PHASE 5: Interactive Booking Engine & Slot Allocation System                      |
|  - 4-Step station booking wizard with live slot availability matrix               |
|  - Addon selector (extra controllers, steering wheels, snack combos)              |
|  - 10-minute atomic reservation hold state machine                                |
|  - Digital booking pass generator with dynamic QR code & receipt summary          |
+-----------------------------------------------------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
| PHASE 6: Gamification Suite: XP Loyalty, Rewards, Referrals & Tournaments         |
|  - ESPL XP balance engine, tier progression (Bronze -> Platinum)                  |
|  - Single-use reward voucher redemption at front counter                          |
|  - Referral link & code generator with anti-fraud qualification                   |
|  - Interactive visual tournament bracket tree & live lounge leaderboards          |
+-----------------------------------------------------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
| PHASE 7: Operations Hub & Admin Management Console                                |
|  - Real-time station occupancy grid with session countdowns & walk-in puncher     |
|  - Kitchen Display System (KDS) for snack bar orders                              |
|  - Menu CMS, pricing configurator, tournament manager                             |
|  - Revenue analytics, peak-hour heatmaps, and audit logs                          |
+-----------------------------------------------------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
| PHASE 8: Integrations, Production Hardening & PWA Deployment Readiness            |
|  - Edge functions for Razorpay webhook verification & WhatsApp dispatch stubs     |
|  - Lighthouse 95+ performance optimization, offline PWA pass caching              |
|  - End-to-end security audit & production deployment guide                        |
+-----------------------------------------------------------------------------------+
```

---

## 2. Detailed Milestone Deliverables

### Phase 2: Premium Design System & Frontend Foundation Shell (Completed & Verified)
* **Status:** Complete. Zero build warnings, 100% responsive, dark luxury gaming aesthetic.

### Phase 3 & 4: Supabase Production Database Foundation (Completed & Verified)
* **Status:** Complete. Connected to live Mumbai project, RLS 100% active, double-booking exclusion constraints verified, seed data aligned.

### Phase 5: Booking, Payment & Digital Ticket Architecture (Completed & Verified)
* **Status:** Architecture, Database Design & Security Specification Completed.
* **Key Architecture Deliverables:** Authoritative 13-step flow, 9-state booking lifecycle, cryptographic token hashing, atomic ticket redemption, payment idempotency, dynamic station assignment.

### Phase 6: Booking Engine & Availability Foundation Implementation (Completed & Verified)
* **Status:** Complete. Zero TypeScript errors, zero lint warnings, 48/48 tests passing.
* **Key Implementation Deliverables:**
  1. **Authoritative Booking Service (`bookingDomainService.ts`):** Complete server-authoritative pricing recalculation, slot availability verification, pending booking hold creation, booking retrieval, and customer cancellation rules.
  2. **Category-Level Availability Engine (`availabilityService.ts`):** Dynamic slot generation based on `business_settings.operating_schedule` with unconfigured schedule fallback; physical station capacity queries; active booking overlap calculation; zero fabricated station inventory.
  3. **10-Minute Reservation Hold State Machine:** Atomic reservation holds with `hold_expires_at = now() + interval '10 minutes'`. Expired holds release capacity back to inventory automatically.
  4. **Migration 04 Applied to Live Mumbai Project:** Verified tables (`booking_tickets`, `check_ins`, `payment_events`) with 100% RLS and atomic RPC functions (`get_category_slot_availability`, `create_pending_booking`, `get_booking_by_code`, `cancel_pending_booking`, `redeem_digital_ticket`).

### Phase 7: Production Customer Booking, Payment Boundary & Digital Ticket Experience (Completed & Verified)
* **Status:** Complete. Zero TypeScript errors, zero lint warnings, 65/65 tests passing across repository.
* **Key Implementation Deliverables:**
  1. **Complete Customer Booking Journey (`BookPage.tsx`):**
     - **Step 1 (Experience):** Authoritative pricing dynamically bound from database `pricing_tiers` (PS5 ₹70/₹120, PS4 ₹60/₹100, Pool ₹100/₹180). Zero hardcoded pricing. Clear unconfigured inventory notices when physical stations are unseeded.
     - **Step 2 (Date & Slot Selector):** Live availability slots computed via authoritative `computeDayAvailability`. Clear handling of available slots, past times, capacity-full states, network errors with retry actions, and unconfigured inventory messages.
     - **Step 3 (Player Identification):** Strictly validated customer details (name $\ge$ 2 chars, 10-digit Indian mobile format, optional email). Mobile-friendly keyboard attributes (`inputMode="tel"`, `autoComplete="tel"`). Zero logging of customer PII in console.
     - **Step 4 (Add-ons & Gamer Chow):** Add-on hardware loadout (extra controller ₹30, steering wheel rig ₹50 restricted strictly to PS5). Live Gamer Chow menu items from Supabase (`menu_items`) with itemized subtotal calculation. Accurately reflects current backend food ID association without inventing unmigrated schemas.
     - **Step 5 (Review & Hold Creation):** Authoritative breakdown summary, loyalty XP preview badge, 10-minute hold guarantee notice, and server atomic reservation lock CTA.
  2. **Authoritative Payment Boundary Architecture (`PaymentBoundaryService.ts`, `PaymentBoundaryModal.tsx`):**
     - Clean architectural gateway boundary with `createPaymentOrder` and `checkPaymentStatus`.
     - In the absence of live production credentials, returns safe `gateway_pending` state without faking payment success.
     - Invariant enforcement: Frontend NEVER marks payment as paid or self-confirms bookings.
     - Verification queries authoritative backend state (`getBookingByCode`) to detect server webhook or counter payment confirmations.
  3. **Digital Ticket UI & Accessible QR Presentation (`BookingConfirmedPass.tsx`, `QrCodeView.tsx`):**
     - **Pending State:** Live 10-minute hold countdown timer (`BookingHoldTimer.tsx`), "Proceed to Payment (Gateway Boundary)" CTA, and "Release Slot (Cancel)" action. Disallows payment continuation if hold expires.
     - **Confirmed State:** Only rendered when authoritative backend confirms `status === 'confirmed'`. Displays digital pass with `ticket_reference`, station bay assignment info, opaque QR code (`espl:ticket:<reference>`), and physical lounge arrival guidelines.
     - **Security Invariant:** `QrCodeView` enforces strict PII protection; rejects encoding customer email, phone numbers, card details, or private API secrets into QR codes.
  4. **Direct Reference Lookup Bar:**
     - Header search input allowing guests and authenticated players to look up existing reservation codes (`ESPL-BKG-XXXX`) with phone verification prompt for guest bookings per Migration 04 security rule.
  5. **Comprehensive 17-Scenario Phase 7 Test Suite (`tests/phase7-customer-booking.test.js`):**
     - 65/65 automated tests passing across the repository.
### Phase 8: Production Payment Architecture, Secure Payment Verification & Digital Ticket Issuance (Completed & Verified)
* **Status:** Complete. Zero TypeScript errors, zero lint warnings, 85/85 tests passing across repository.
* **Key Implementation Deliverables:**
  1. **Server-Authoritative Payment Architecture:**
     - Invariant: The client NEVER decides that a payment succeeded.
     - State machine: `pending` -> `payment_pending` -> `confirmed` -> `checked_in` -> `in_progress` -> `completed` (with alternative terminal paths `expired`, `cancelled`, `no_show`).
     - Frontend callbacks are treated strictly as inputs to cryptographic verification.
  2. **Razorpay Integration Boundary & Edge Functions:**
     - `create-payment-order`: Authoritative amount fetched directly from database; client cannot dictate price. Returns safe pending descriptor if credentials are not yet configured.
     - `verify-payment`: Server-side cryptographic HMAC-SHA256 signature verification with constant-time equality check (`constantTimeEquals`).
     - `razorpay-webhook`: Asynchronous server-to-server webhook receiver validating signatures, enforcing idempotency via `payment_events.provider_event_id`, updating booking status, and issuing digital tickets independent of customer browser state.
  3. **High-Entropy Ticket Credential Security (`ticketSecurity.ts`, `QrCodeView.tsx`):**
     - Digital tickets do not encode sequential IDs (`ESPL-BKG-XXXX`), customer phone numbers, emails, or raw database UUIDs.
     - Tickets are issued with 256-bit CSPRNG hex tokens (`verification_token`, 64 characters). Database stores only the SHA-256 `token_hash`.
     - `assertSafeQrPayload` strictly rejects emails, phone numbers, credit card numbers, secrets, JWTs, raw database UUIDs, and predictable sequential booking codes.
  4. **Idempotency & Double-Spending Protection:**
     - Both webhook and verification endpoints check `payment_events.provider_event_id` and existing `payments.status = 'paid'`.
     - Repeated callbacks return existing authoritative ticket reference without creating duplicate tickets or duplicate loyalty XP awards.
  5. **Transactional Consistency & Recovery:**
     - Recovery strategy ensures that if ticket creation encounters a transient error after payment is marked paid, webhook retries idempotently complete the issuance without charging the customer again.
  6. **Customer Payment UX (`PaymentBoundaryModal.tsx`, `BookingConfirmedPass.tsx`):**
     - Displays hold expiration, authoritative amount, loading states during payment, bounded status polling (2.5s intervals, up to 15 attempts / ~37.5s, stopping on terminal state).
     - Safe retry on failure without duplicating bookings; returns safely to held pass upon dismissal.
  7. **Comprehensive 20-Scenario Phase 8 Test Suite (`tests/phase8-payment-architecture.test.js`):**
     - 85/85 automated tests passing across the repository (A through T).
### Phase 8.2: Payment Gate Blockers Remediation & Verification (Completed & Verified)
* **Status:** Complete. Zero TypeScript errors, zero lint warnings, 111/111 tests passing across repository.
* **Remediation Milestones:**
  1. **Blocker 1 (Locked down `verify_payment_and_issue_ticket`):** Revoked execute permissions from `PUBLIC`, `anon`, and `authenticated`. Granted exclusively to `service_role`. Added internal defensive runtime guard checking `current_user` and `auth.role()`.
  2. **Blocker 2 (Secured `initiate_payment_order`):** Enforced 3-branch authorization (authenticated owner, staff/admin, or verified normalized 10-digit matching guest phone). Blocked random anonymous calls.
  3. **Blocker 3 (Payment Event Idempotency):** Added `ON CONFLICT (provider_event_id) DO NOTHING` in Migration 05 payment events logging.
  4. **Blockers 4 & 5 (Atomic RPC Mutation Architecture):** Refactored Edge Functions (`verify-payment` and `razorpay-webhook`) to eliminate independent PostgREST mutations and delegate 100% of payment verification, booking confirmation, ticket issuance, event logging, and loyalty XP to a single authoritative `verify_payment_and_issue_ticket` RPC via `service_role`.
  5. **Blocker 6 (Transactional Rollback & Recovery):** Verified that simulated ticket insertion failure triggers complete PostgreSQL rollback; subsequent retries succeed cleanly without charging again.
  6. **Blocker 7 (Station Allocation Concurrency):** Created Proposed Migration 06 (`supabase/migrations/20261007000006_station_allocation_concurrency.sql`) introducing row-level `FOR UPDATE` lock on gaming stations, checking active check-ins (`STATION_OCCUPIED`), and handling GiST overlaps (`STATION_SLOT_CONFLICT`). Prepared locally and **NOT applied to live DB**.
  7. **Blocker 8 (Ticket Expiration Dynamic Lookup — Phase 8.4 Remediated):** Replaced hardcoded grace with dynamic lookup against authoritative `business_settings.checkin_rules->>'qr_expiration_grace_minutes'` with safe fallback, preserving `[TO BE CONFIRMED BY CLIENT]`.
  8. **Blockers 9-11 (Payment Security, 256-bit Credentials & XP Idempotency):** Authoritative amounts/currencies, constant-time HMAC check, opaque 256-bit CSPRNG token model, and idempotent XP award verified.
  9. **Blockers 12-13 (Refunds, ESPL Credit & Counter Payments):** Architectural boundaries documented for future policy decisions; no premature wallet created; counter payments documented.
  10. **Comprehensive 26-Scenario Remediation Test Suite (`tests/phase8-remediation.test.js`):** 111/111 passing tests across repository.

### Phase 8.4: Migration 05/06 Blocker Remediation (Completed & Verified)
* **Status:** Complete. Zero TypeScript errors, zero lint warnings, all test suites passing.
* **Remediation Milestones:**
  1. **Blocker 1 (Loyalty XP Schema Mismatch Remediated):** Replaced `UPDATE public.profiles SET loyalty_points = ...` in Migration 05 with atomic upsert to `public.loyalty_accounts` (`current_xp`, `lifetime_xp`, preserving `tier`) and insertion of an immutable ledger transaction in `public.loyalty_transactions` (`action_type = 'booking_spend'`). Idempotency guaranteed via Step 2 early return and ledger existence check.
  2. **Blocker 2 (Check-in Rules Key Mismatch Remediated):** Updated Migration 05 to query authoritative live configuration `key = 'checkin_rules'` and read `qr_expiration_grace_minutes`, with safe defensive fallback to 30 minutes.
  3. **Migration 06 Verified:** Verified concurrency protection in station allocation (`FOR UPDATE`, active check-in check, GiST exclusion exception handling) remains 100% intact and compatible with Migration 04.

### Phase 8.5 & 8.6: Live Deployment of Migrations 05 & 06 (Completed & Verified)
* **Status:** Complete & Live-Verified on Supabase Mumbai (`ap-south-1`).
* **Deliverables:** `verify_payment_and_issue_ticket` atomic payment & ticket issuance procedure; GiST concurrency-safe station allocation locks.

### Phase 8.7: Razorpay Payment Gateway Edge Functions (Completed & Verified)
* **Status:** Complete. Zero TypeScript errors, zero secrets exposed, all edge function test contracts passing.
* **Deliverables:** `create-payment-order`, `verify-payment`, `razorpay-webhook`. Razorpay remains strictly parked for merchant KYC.

### Phase 8.9: QR Code Digital Ticket Check-In & Station Operations (Completed & Verified)
* **Status:** Complete. Zero build warnings, 100% accessible scanner view (`StaffCheckInView.tsx`, `StaffCameraScanner.tsx`).
* **Deliverables:** Authoritative station allocation, QR token hash verification, PII protection invariants.

### Phase 8.10: Admin Operations Management Console (Completed & Verified)
* **Status:** Complete. 14 operational admin routes established with role-based guardrail access control.

### Phase 8.11 & 8.12A: Customer Account Portal & Migration 07 Live Deployment (Completed & Verified)
* **Status:** Complete & Live-Verified on Mumbai project.
* **Deliverables:** Migration 07 (`20261007000007_customer_accounts_loyalty_extension.sql`), `profiles` role expansion (`owner`, `kitchen`), `games` catalog table, atomic session extension RPC (`extend_active_gaming_session`).

### Phase 8.12 & 8.12B: Rewards Store, Offers, Memberships & Migration 08 Live Deployment (Completed & Verified)
* **Status:** Complete & Live-Verified on Mumbai project.
* **Deliverables:** Migration 08 (`20261008000008_rewards_offers_memberships_referrals.sql`), `rewards`, `reward_redemptions`, `offers`, `memberships`, `referrals`.

### Phase 8.13 & 8.13B: Tournaments, Leaderboards & Migration 09 Live Deployment (Completed & Verified)
* **Status:** Complete & Live-Verified on Mumbai project.
* **Deliverables:** Migration 09 (`20261009000009_tournaments_leaderboards.sql`), `tournaments`, `tournament_registrations`, `tournament_teams`, `tournament_matches`, deterministic bracket generator, derived leaderboards.

### Phase 8.14 & 8.14B: Food Ordering, Cart, Kitchen KDS & Migration 10 Live Deployment (Completed & Verified)
* **Status:** Complete & Live-Verified on Mumbai project.
* **Deliverables:** Migration 10 (`20261010000010_food_ordering_kitchen.sql`), `create_customer_order` RPC, `transition_order_status` RPC, KDS queue indexing, 13 verified ESPL menu items intact.

### Phase 8.15: WhatsApp & Multi-Channel Notification System Audit & Implementation Plan (Completed)
* **Status:** Complete Architectural Audit & Blueprint Phase. Zero production mutations executed.
* **Deliverables:**
  - `ESPL_PHASE_8_15_AUDIT_REPORT.md` (and docs mirror): Comprehensive audit across workflows, schema gaps, Edge Functions, regulatory WhatsApp policies, and PII protection.
  - `ESPL_PHASE_8_15_IMPLEMENTATION_PLAN.md` (and docs mirror): Transactional outbox architecture, provider abstraction layer, candidate Migration 11 specification, 3 Edge Function contracts, 26-scenario test plan, owner setup checklist, and phased execution roadmap (Phases 8.16–8.19).
* **Current Operational Baseline:**
  - Migrations 01 through 10 are active on the live Mumbai Supabase database.
  - 292/292 tests pass. TypeScript and oxlint clean. Production build clean.
  - Razorpay payment gateway remains parked.
  - WhatsApp integration candidate Migration 11 prepared for Phase 8.16.

---

## 3. Risk Mitigation & Quality Gates

| Milestone | Potential Risk | Mitigation Architecture |
| :--- | :--- | :--- |
| **Phase 2 (Frontend Shell)** | Bloated dependencies, slow initial load. | Strict dependency control, standard Lucide icons, native CSS tokens over heavy utility packages. |
| **Phase 3 (Database)** | Migration drift, inconsistent schemas. | Single version-controlled SQL migration files in `supabase/migrations/`. |
| **Phase 5 (Booking)** | Race conditions / overlapping bookings. | Database `check_booking_overlap` trigger + PostgreSQL transaction serialization. |
| **Phase 7 (Admin)** | Unauthorized access to revenue metrics. | Supabase RLS + JWT claims + protected layout checks. |
| **Phase 8.2 (Payment Security)** | Webhook double-spend, race conditions. | Atomic PostgreSQL RPCs (`verify_payment_and_issue_ticket`), `ON CONFLICT DO NOTHING`, `FOR UPDATE` row locks, HMAC-SHA256 constant-time verification. |


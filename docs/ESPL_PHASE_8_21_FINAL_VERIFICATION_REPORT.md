# ESPL Phase 8.21 — Final Pre-Demo Verification & Risk Audit Report

**Date:** October 2026  
**Auditor Roles:** Senior Full-Stack Engineer, Application Security Reviewer, QA Lead, Production-Readiness Consultant  
**Target Environment:** Local Staging / Pre-Demo Presentation (React 19 + TypeScript + Vite + Tailwind CSS + Supabase PostgreSQL 16)  
**Executive Verdict:** **PASS WITH LIMITATIONS**

---

## 1. Executive Verdict & Assessment

The ESPL Digital Platform has achieved architectural completion for a **controlled, high-fidelity owner demonstration**. The code compiles cleanly with zero TypeScript errors, passes all 434 automated regression tests, satisfies zero-error linter checks, and builds a production client bundle in under 300ms.

However, a strict pre-production audit must distinguish **local staging readiness** from **live commercial production readiness**:

```
┌────────────────────────────────────────────────────────────────────────┐
│                        EXECUTIVE VERDICT                               │
│                                                                        │
│   PASS WITH LIMITATIONS — READY FOR CONTROLLED OWNER DEMONSTRATION     │
│                                                                        │
│   • Controlled Demo: APPROVED (Safe, truthful, fully interactive)      │
│   • Live Commercial Launch: PENDING (Gated on owner credentials,       │
│     production database migration execution, and physical console audit│
└────────────────────────────────────────────────────────────────────────┘
```

### 1.1 Baseline Reproduction Evidence
The four baseline commands were independently executed in the repository environment:
1. `npm test`: **434 passing / 0 failing** across 38 test suites (execution time: ~5.9s).
2. `npx oxlint .`: **0 errors, 0 warnings** across 173 repository files.
3. `npx tsc -b`: **0 errors** (strict mode enabled, clean exit code 0).
4. `npm run build`: **0 errors** (built client bundle in 299ms, `dist/index.html`, `dist/assets/`).

---

## 2. Evidence-Backed Findings (Ordered by Severity)

### 2.1 Critical Severity (Blockers for Demo Presentation)
*None.* There are zero structural, authorization, or compilation blockers that impede presenting the platform to the owner in a local or controlled staging setting.

---

### 2.2 High Severity (Must Resolve Before Public Commercial Launch)

#### Finding H-01: Migrations 12–16 are Authored Locally but Not Executed on Production Cloud
- **Evidence:** Inspection of repository history reveals deployment reports exist only up through Migration 11 (`ESPL_PHASE_8_16B_MIGRATION_11_DEPLOYMENT_REPORT.md`). Phases 8.18B through 8.19 explicitly state: *"Local implementation only; zero migrations applied to production"*.
- **Impact:** If the frontend is connected to the hosted production Supabase project without running these migrations, calls to RPCs `checkout_station_session`, `create_manual_booking`, `record_counter_pos_transaction`, `get_daily_sales_summary`, `finalize_daily_closing`, `get_owner_dashboard_metrics`, `get_business_analytics_report`, and `admin_upsert_game` will return PostgreSQL error `42883 (function does not exist)`.
- **Pre-Demo Mitigation:** For the owner demo, run the platform either against a local Supabase CLI instance where all 16 migrations are applied, or in preview simulation mode (where `isSupabaseConfigured()` gracefully provides verified fallbacks).
- **Production Requirement:** Apply Migrations 12, 13, 14, 15, and 16 sequentially via Supabase CLI/Dashboard upon owner authorization.

#### Finding H-02: Filename & Sequence Collision for Candidate Notification Queue Migration
- **Evidence:** `docs/candidate_migration_12_notification_queue_rpc.sql` was drafted during Phase 8.17B with the candidate title "Migration 12". Subsequently, Phase 8.18B authored `supabase/migrations/20261012000012_station_session_checkout.sql` as the official Migration 12.
- **Impact:** If the candidate script were moved into `supabase/migrations/` with its original name or sequence prefix, it would collide with `station_session_checkout.sql`, breaking migration ordering.
- **Remediation:** The candidate notification queue script must be sequentially scheduled as **Migration 17**:  
  `supabase/migrations/20261017000017_notification_queue_rpc.sql`.  
  *(Note: Per audit boundaries, this file has NOT been renamed in the repository; this remains an action item for the deployment phase).*

---

### 2.3 Medium Severity (Operational Boundaries to Disclose)

#### Finding M-01: External Third-Party Gateways Operate in Simulated/Fallback Mode
- **Evidence:** Edge Functions `create-payment-order`, `verify-payment`, `process-notification-outbox`, and `whatsapp-webhook` inspect server environment variables for `RAZORPAY_KEY_SECRET` and `WHATSAPP_ACCESS_TOKEN`. These variables are unconfigured pending owner merchant registration.
- **Impact:** Real payment debits over Indian banking rails (UPI apps / credit cards) and live cellular WhatsApp message delivery cannot execute during the demo.
- **Disclosure for Demo:** Inform the owner that payment order creation and WhatsApp notifications run in deterministic sandbox simulation until business KYC is finalized.

#### Finding M-02: Physical Console SSD Game Installations Decoupled from Digital Catalogue
- **Evidence:** In `public.games`, titles are categorized by platform (`category_id`), but no physical hardware junction table (`station_games`) maps games to individual console serial numbers or SSD partitions.
- **Impact:** A title marked "Available" in the digital catalogue indicates that ESPL supports and licenses the title, but does not guarantee it is pre-installed on all 4 PlayStation consoles simultaneously.
- **Disclosure for Demo:** Explain to the owner that the digital library reflects venue software assets; physical console SSD assignment will be inventoried during on-premise bay setup.

#### Finding M-03: Staff Check-In Camera Scanner Relies on Client Web API
- **Evidence:** `src/pages/StaffCheckInPage.tsx` accesses device camera via `navigator.mediaDevices.getUserMedia()`.
- **Impact:** Dependent on laptop webcam resolution and ambient room lighting. If mobile phone screen glare impedes camera recognition, staff must use the 6-character booking code input.
- **Disclosure for Demo:** Demonstrate both the camera scanner and the fast-path manual booking code search.

---

### 2.4 Low Severity (Optimization & Content Hygiene)

#### Finding L-01: Production Bundle Size Optimization
- **Evidence:** `npm run build` outputs `dist/assets/index-Dioa9eU3.js (875.10 kB)` and `dist/assets/vendor-CQ6bAgOr.js (284.61 kB)`, triggering Vite's 500 kB chunk warning.
- **Impact:** Minor initial page-load latency on slow mobile 3G networks. Zero functional impact on modern broadband or Wi-Fi.
- **Remediation:** Introduce `React.lazy()` route splitting for admin modules prior to public commercial launch.

---

## 3. Migration Dependency & Lifecycle State Matrix

| Sequence | Migration Filename | Primary Domain | Remote DB Status | Key Dependencies | Dependent Frontend / Edge Functions | Out-of-Order Risk |
| :---: | :--- | :--- | :---: | :--- | :--- | :--- |
| **01** | `20261007000001_initial_schema.sql` | Core schema (`stations`, `bookings`, `profiles`) | Confirmed (Phase 8.1) | Base PostgreSQL 16 | All pages, `useAuth`, `bookingDomainService` | **FATAL:** Root schema missing. |
| **02** | `20261007000002_seed_data.sql` | Baseline categories & pricing rules | Confirmed (Phase 8.1) | `01` | `PricingPage`, `BookPage` | **HIGH:** Missing initial station bays. |
| **03** | `20261007000003_storage_buckets.sql` | Supabase Storage buckets | Confirmed (Phase 8.1) | `01` | `GalleryPage`, `FoodPage` | **HIGH:** Image storage URLs fail. |
| **04** | `20261007000004_tickets_and_checkins.sql` | Digital tickets & slot booking RPCs | Confirmed (Phase 8.4) | `01`, `02` | `bookingDomainService.ts`, `BookPage` | **FATAL:** Booking engine fails. |
| **05** | `20261007000005_payment_verification_and_ticket_issuance.sql` | Authoritative payment verification | Confirmed (Phase 8.4) | `04` | `verify-payment` Edge Function | **FATAL:** Payment verification fails. |
| **06** | `20261007000006_station_allocation_concurrency.sql` | GiST reservation exclusion locks | Confirmed (Phase 8.4) | `04`, `05` | `checkInService.ts`, `StaffCheckInPage` | **HIGH:** Concurrency double-booking. |
| **07** | `20261007000007_customer_accounts_loyalty_extension.sql` | Customer profiles, XP ledger, base `games` | Confirmed (Phase 8.12A) | `01`, `04` | `customerAccountService.ts`, `GamesPage` | **HIGH:** Account portal fails. |
| **08** | `20261008000008_rewards_offers_memberships_referrals.sql` | Rewards, coupons, memberships | Confirmed (Phase 8.12B) | `07` | `rewardsService.ts`, `referralService.ts` | **MEDIUM:** Loyalty stores fail. |
| **09** | `20261009000009_tournaments_leaderboards.sql` | Tournaments, brackets, leaderboards | Confirmed (Phase 8.13B) | `07` | `tournamentsService.ts`, `TournamentsPage` | **MEDIUM:** Esports brackets fail. |
| **10** | `20261010000010_food_ordering_kitchen.sql` | Food menu, customer orders, KDS | Confirmed (Phase 8.14B) | `01`, `04` | `orderService.ts`, `menuService.ts`, `KitchenPage` | **HIGH:** Snack ordering fails. |
| **11** | `20261011000011_notification_outbox_preferences.sql` | Outbox, recipient consent, templates | Confirmed (Phase 8.16B) | `01`, `07` | `process-notification-outbox` | **HIGH:** Notification outbox fails. |
| **12** | `20261012000012_station_session_checkout.sql` | Session checkout & station release | **LOCAL ONLY** | `04`, `06` | `adminService.ts`, `AdminStationsPage` | **HIGH:** Stations stay occupied indefinitely. |
| **13** | `20261013000013_counter_pos_manual_booking.sql` | Walk-in POS billing & booking cancel | **LOCAL ONLY** | `04`, `10`, `12` | `adminService.ts`, `AdminPosPage`, `AdminBookingsPage` | **HIGH:** Counter POS billing fails. |
| **14** | `20261014000014_daily_closing_shift_reconciliation.sql` | Daily sales, shift handover, float | **LOCAL ONLY** | `13` | `adminService.ts`, `AdminClosingPage` | **HIGH:** Daily cash balancing fails. |
| **15** | `20261015000015_business_analytics_reporting.sql` | Owner dashboard & revenue analytics | **LOCAL ONLY** | `14` | `adminService.ts`, `AdminDashboardPage`, `AdminAnalyticsPage` | **HIGH:** Owner dashboard charts fail. |
| **16** | `20261016000016_dynamic_game_library_management.sql` | Dynamic games schema & storage bucket | **LOCAL ONLY** | `07` | `adminService.ts`, `GamesPage`, `AdminGamesPage` | **HIGH:** Game artwork upload fails. |
| **[17]** | `candidate_migration_12_notification_queue_rpc.sql` *(To be renumbered 17)* | Atomic FOR UPDATE SKIP LOCKED queue | **CANDIDATE ONLY** | `11` | `process-notification-outbox` worker | **LOW:** Falls back to optimistic lock query. |

---

## 4. Security & Financial Integrity Audit

### 4.1 Route Guarding & RBAC Architecture
- **Customer Gate (`CustomerRouteGuard`):** Intercepts `/account`. If unauthenticated, displays the Member Portal authentication modal; authenticated users without special roles cannot access `/admin/*`.
- **Administrative Gate (`AdminRouteGuard`):** Enforces `requiredRoles = ['staff', 'manager', 'admin']`. Customer accounts attempting direct URL access are stopped by a explicit 403 Access Forbidden view. Specific administrative sub-routes (Pricing, Offers, Settings, Audit Logs) require `role === 'admin' || role === 'owner'`.
- **Defense in Depth:** All sensitive operations (`checkout_station_session`, `create_manual_booking`, `record_counter_pos_transaction`, `finalize_daily_closing`, `admin_upsert_game`) execute in PostgreSQL with `SECURITY DEFINER` and verify `v_caller_role IN ('staff', 'manager', 'admin', 'owner')` or `service_role`. Direct API requests bypassing the UI are blocked at the database boundary.

### 4.2 Financial Integrity & Cash Drawer Math
- **Double-Counting Prevention:**
  - `get_daily_sales_summary` and `get_business_analytics_report` calculate total revenue exclusively by summing `public.payments WHERE status = 'paid'`, partitioned by tender type (`cash`, `counter_upi`, `card`, `razorpay`).
  - Combo POS bills store `food_amount` on the booking record. In categorical reporting, gaming sales are calculated as `total_amount - COALESCE(food_amount, 0)`, preventing food revenue from being counted in both categories.
- **Timezone Invariants:**
  - Date boundaries in PostgreSQL explicitly run `timezone('Asia/Kolkata', created_at)::DATE`.
  - Frontend queries call `getLoungeBusinessDate()`, which formats local time via `Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' })`. Transactions after midnight UTC are assigned to the correct Indian calendar day.
- **Cash Drawer Reconciliation Formula:**
  $$\text{Expected Cash} = \text{Opening Float} + \text{Cash Sales}$$
  $$\text{Variance} = \text{Counted Cash} - \text{Expected Cash}$$
  If variance is non-zero, `finalize_daily_closing` requires mandatory `variance_notes`. Closed days can only be reopened by an `admin` or `owner` with an explicit reason logged to `public.audit_logs`.

---

## 5. Feature Verification Matrix

| Feature / User Flow | Route | Verification Classification | Supporting Evidence |
| :--- | :--- | :--- | :--- |
| **Public Venue & Pricing** | `/`, `/pricing`, `/about`, `/contact` | **Verified by automated tests & code inspection** | Phase 8.10 tests verify exact pricing constants (PS5 ₹70/₹120, PS4 ₹60/₹100, Pool ₹100/₹180, Addons ₹30/₹50). |
| **Interactive Game Discovery** | `/games` | **Verified by automated tests & manual browser** | Phase 8.19 tests verify title search, platform pills, genre dropdown, detail modal, and station booking CTAs. |
| **Customer Online Booking Wizard** | `/book` | **Requires manual browser testing** | Multi-step booking wizard UI transitions and slot selections operate cleanly; live payment order creation requires Razorpay credentials. |
| **Digital Pass & QR Security** | `/account` | **Verified by automated tests** | Phase 8.9 tests verify 256-bit CSPRNG token hashing and zero PII in QR payload. |
| **Staff Front-Desk Check-In** | `/staff/checkin` | **Requires manual browser testing** | Ticket validation transitions and station allocations verified; camera stream requires physical webcam permission. |
| **Live Bay Checkout & Station Release** | `/admin/stations` | **Verified by automated tests** | Phase 8.18B tests verify `checkout_station_session` RPC, duration computation, and station status release to `'available'`. |
| **Counter Walk-in POS Billing** | `/admin/pos` | **Verified by automated tests & manual browser** | Phase 8.18C tests verify combo gaming + food billing, tender recording (Cash/UPI/Card), and printable receipt modal. |
| **Kitchen Display System (KDS)** | `/kitchen`, `/admin/kitchen` | **Verified by automated tests** | Phase 8.14 tests verify order creation, status progression (`received` -> `preparing` -> `ready` -> `served`), and item availability toggles. |
| **Daily Sales Closing & Balancing** | `/admin/closing` | **Verified by automated tests** | Phase 8.18D tests verify cash variance math, shift handover, and audit logging. |
| **Owner Dashboard & Analytics** | `/admin/dashboard`, `/admin/analytics` | **Verified by automated tests** | Phase 8.18E tests verify real-time KPI metrics, multi-day revenue trends, and hourly bay occupancy heatmaps. |
| **Dynamic Game Management** | `/admin/games` | **Verified by automated tests & manual browser** | Phase 8.19 tests verify CRUD RPCs, soft-archive safety, and 5MB storage policy restrictions. |
| **Live Payment Processing** | `/book` | **Blocked by missing owner credentials** | Awaits live Razorpay Merchant Key ID & Key Secret. |
| **Live WhatsApp Notifications** | Server Background | **Blocked by missing owner credentials** | Awaits Meta WhatsApp Business Cloud API permanent token & approved templates. |

---

## 6. Truthful Demo Content Inspection

The platform was inspected for strict compliance with **Rule 4 ("Zero Fake Business Information")**:

1. **Zero Fabricated Reviews or Testimonials:**
   - Grep search confirmed zero fictional customer reviews, fake star ratings, or imaginary customer quotes exist in the codebase.
2. **Authoritative Pricing:**
   - All displayed prices match verified ESPL rates exactly: PS5 (₹70/30m, ₹120/1h), PS4 (₹60/30m, ₹100/1h), Pool (₹100/30m, ₹180/1h), Extra Controller (₹30), Steering Wheel (₹50), verified snack bar menu items.
3. **Physical Venue Address:**
   - Displays the confirmed location: *2nd Floor, Shivam Complex, Dhobi Mor, B.Ed. Road, near Vidya Bharati Chinmaya Vidyalaya, Sadhudera, Birsanagar, Jamshedpur, Jharkhand 831004*.
4. **Catalogue Software Availability Disclosure:**
   - Both `/games` and `/admin/games` include clear notices clarifying that catalogue listings represent supported titles subject to physical console installation.
5. **Simulated Content Labeling:**
   - In preview mode, all simulated booking numbers and receipt codes are prefixed with `PREVIEW-` or `[Preview Mode]`, ensuring the owner understands what data is simulated versus authoritative.

---

## 7. Manual Testing Checklist for Demo Presenter

Before presenting to the owner, run through this practical 10-step checklist:

- [ ] **1. Display Resolution & Responsiveness:** Open Chrome DevTools, toggle Device Mode, and verify the layout at 375px (iPhone) and 1440px (Desktop).
- [ ] **2. Customer Public Navigation:** Navigate from Home (`/`) to Games (`/games`), Pricing (`/pricing`), and Food (`/food`) to showcase typography, animations, and color palette.
- [ ] **3. Game Library Search & Detail Modal:** On `/games`, type "Tekken", filter by "PS5", and open the game detail modal to show the direct "Book PS5 Bay" CTA.
- [ ] **4. Booking Engine Walkthrough:** Navigate to `/book`, select PS5, choose a 60-minute duration, select add-ons (extra controller), pick a time slot, and view the price summary.
- [ ] **5. Digital Pass Presentation:** Navigate to `/account` to showcase the digital pass passcard with dynamic QR code and countdown timer.
- [ ] **6. Staff Check-In Fast-Path:** Navigate to `/staff/checkin`, demonstrate the manual 6-character code input, select a physical bay (e.g., PS5 Bay 01), and click Check In.
- [ ] **7. Live Bay Management & Session Checkout:** Navigate to `/admin/stations`, observe the active timer on the bay, click Check Out, enter staff notes, and demonstrate the station releasing back to Available.
- [ ] **8. Counter POS Walk-in Billing:** Navigate to `/admin/pos`, create a quick walk-in combo (PS5 1hr + Respawn Burger & Fries), select "Cash" tender, enter amount, and open the printable receipt view.
- [ ] **9. Kitchen Display System (KDS):** Navigate to `/kitchen`, view the newly created burger ticket, advance its state from "Received" to "Preparing" to "Ready".
- [ ] **10. Daily Closing & Owner Analytics:** Navigate to `/admin/closing`, inspect the automatic sales summary, enter counted cash, observe the variance calculation, and switch to `/admin/analytics` to view revenue trends and hourly occupancy heatmaps.

---

## 8. Owner Decisions & Credentials Required for Public Launch

The following items must be provided or decided by the ESPL business owner before live commercial launch:

| Category | Decision / Credential | Impact on Production |
| :--- | :--- | :--- |
| **Payment Gateway** | Razorpay Live Merchant Key ID & Key Secret | Enables real customer UPI, card, and net-banking transactions. |
| **Messaging API** | Meta WhatsApp Business Cloud API Access Token & Phone ID | Enables automated WhatsApp booking confirmations and digital pass delivery. |
| **WhatsApp Templates** | Meta Template Approval (Booking, Ticket, Reminder, Shift) | Required by Meta before WhatsApp allows sending business-initiated messages. |
| **Physical Hardware** | Station Console SSD Game Inventory | Determines exact games pre-installed on each PS5 and PS4 console. |
| **Venue Operations** | Official Opening Hours & Check-In Grace Period | Configures booking slot availability engine and no-show cancellation thresholds. |
| **Staff Accounts** | Staff & Manager Email Addresses | Sets up user accounts in `public.profiles` with `staff`, `kitchen`, and `manager` roles. |
| **Commercial Terms** | Cancellation, No-Show & Refund Policy | Establishes refund rules for cancelled advance bookings. |

---

## 9. Recommended Next Steps

1. **Conduct Controlled Owner Demonstration:** Present the application using the verified local/staging environment following the 10-step demo checklist.
2. **Collect Owner Decisions:** Obtain owner feedback on operating hours, staff roster, and physical console game assignments.
3. **Initiate Merchant Verification:** Guide the owner through Razorpay merchant onboarding and Meta WhatsApp Cloud API setup.
4. **Renumber & Sequence Migration 17:** Place the candidate notification queue script into `supabase/migrations/20261017000017_notification_queue_rpc.sql`.
5. **Execute Production Database Migrations:** Run Migrations 12 through 17 sequentially on the hosted Supabase production instance.
6. **Perform On-Premise Hardware Validation:** Test physical lounge Wi-Fi, front-desk barcode scanner, receipt printer, and kitchen display screen.
7. **Commercial Launch:** Bind production environment secrets and transition domain DNS to public traffic.

---

## 10. Audit Conclusion

The ESPL Digital Platform is **safe, robust, and visually compelling for an interactive demonstration to the business owner**. All architectural constraints, security invariants, and pricing rules are rigorously maintained. Live deployment remains cleanly separated until owner authorization and external credentials are provided.

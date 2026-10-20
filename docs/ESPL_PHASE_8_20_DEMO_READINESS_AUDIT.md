# ESPL Phase 8.20 — Full Website Demo-Readiness Audit Report

**Date:** October 2026  
**Auditor:** DeepMind Antigravity Engineering Agent  
**Target Environment:** Local Workspace & Controlled Staging (React 19 + TypeScript + Vite + Tailwind CSS + Supabase PostgreSQL 16)  
**Overall Verdict:** **PASS — ready for controlled demo, with explicitly listed limitations**

---

## 1. Executive Summary & Audit Scope

This comprehensive audit independently evaluates the ESPL Digital Platform across all architectural tiers: public customer portal, admin business control center, database schema migrations, remote procedure calls (RPCs), security invariants, and operational workflows.

The objective is to establish whether the platform is ready to be presented in a controlled, live demonstration to the business owner, identify all operational boundaries, and provide an unambiguous pre-production roadmap.

### 1.1 Verification Results Summary
- **Test Suite (`npm test`):** **434 passing / 0 failing** across 38 test suites.
- **Static Linter (`npx oxlint .`):** **0 errors, 0 warnings** across 173 repository files.
- **Type Checker (`npx tsc -b`):** **0 errors** (strict mode enabled).
- **Production Bundle Build (`npm run build`):** Clean build completed in 288ms (`dist/index.html`, `dist/assets/`).
- **Secret Scanning:** Zero exposed backend credentials, API secrets, or private keys in client bundles.

---

## 2. Route & Feature Inventory

The platform comprises **15 customer-facing public routes** and **18 administrative operational modules** within a unified role-guarded layout:

### 2.1 Customer Public Experience (`src/App.tsx` via `RootLayout`)

| Route | Page Component | Functional Features | State Handling | Status |
| :--- | :--- | :--- | :--- | :--- |
| `/` | `HomePage` | Hero section, station highlights, featured games carousel, snack bar teasers, membership CTAs, live lounge status badge. | Responsive, smooth scroll, high-contrast imagery | **VERIFIED** |
| `/games` | `GamesPage` | Dynamic game catalogue, title search, platform pills (PS5, PS4, Cockpit), genre filtering, game cards, detail modal with booking CTAs. | Loading skeleton, error retry, empty filter state | **VERIFIED** |
| `/pricing` | `PricingPage` | Authoritative pricing cards: PS5 (₹70/30m, ₹120/1h), PS4 (₹60/30m, ₹100/1h), Pool (₹100/30m, ₹180/1h), Add-ons (Controller ₹30, Wheel ₹50). | Responsive comparison grid, FAQ accordion | **VERIFIED** |
| `/food` | `FoodPage` | Snack bar menu, category tabs (Main Course, Sides, Desserts), dietary tags (Veg, Non-Veg), item modal, cart drawer. | Real-time cart state, availability badges | **VERIFIED** |
| `/tournaments` | `TournamentsPage` | Upcoming and active esports tournaments, bracket viewer, registration modal, leaderboard standings. | Loading state, registration confirmation | **VERIFIED** |
| `/rewards` | `RewardsPage` | Loyalty rewards catalog, XP tier progression (Rookie to Elite), reward redemption flow, voucher generator. | Auth-dependent unlock states | **VERIFIED** |
| `/membership` | `MembershipPage` | Tiered gaming memberships (Casual, Pro, Elite), perk breakdowns, direct enrollment modal. | Interactive tier comparison | **VERIFIED** |
| `/events` | `EventsPage` | Private lounge booking, birthday parties, corporate events, inquiry submission form. | Client-side form validation | **VERIFIED** |
| `/gallery` | `GalleryPage` | High-resolution photography of gaming stations, pool tables, cafe area, lounge ambiance. | Responsive masonry grid, image lightbox | **VERIFIED** |
| `/about` | `AboutPage` | ESPL venue vision, hardware specifications, physical address, business ethos. | Static semantic content | **VERIFIED** |
| `/contact` | `ContactPage` | Physical location map, address, email, phone, operational hours, contact inquiry form. | Interactive map embed, form feedback | **VERIFIED** |
| `/book` | `BookPage` | Interactive station booking engine, bay category selection, date/slot picker, add-on toggles, checkout summary. | Step-by-step wizard, slot availability | **VERIFIED** |
| `/account` | `CustomerAccountPage` | Guarded customer portal (`CustomerRouteGuard`), upcoming passes, QR digital pass, past history, XP balance, profile editor. | Auth gate modal, skeleton loaders | **VERIFIED** |
| `/staff/checkin`, `/checkin` | `StaffCheckInPage` | Fast-path staff QR ticket validator, manual booking code input, station bay allocator, check-in button. | Scanner camera feed, error handling | **VERIFIED** |
| `/kitchen` | `KitchenPage` | Standalone kitchen display system (KDS) for chef screen, order ticket cards, status progression buttons. | Real-time polling/updates, audio chime | **VERIFIED** |
| `*` | `NotFoundPage` | Custom 404 error experience with quick navigation back to home or booking. | Standalone fallback layout | **VERIFIED** |

### 2.2 Business Control Center (`src/App.tsx` via `AdminLayout` & `AdminRouteGuard`)

| Route | Page Component | Operational Purpose | Authorized Roles | Status |
| :--- | :--- | :--- | :--- | :--- |
| `/admin/dashboard` | `AdminDashboardPage` | Real-time lounge operational metrics, occupied bays, today's settled revenue, recent transactions. | Staff, Manager, Admin | **VERIFIED** |
| `/admin/bookings` | `AdminBookingsPage` | Master reservation list, status filtering, date search, staff time/station override, safe cancellation. | Staff, Manager, Admin | **VERIFIED** |
| `/admin/pos` | `AdminPosPage` | Counter Point of Sale: fast walk-in gaming registration, snack bar combos, tender recording (Cash, UPI, Card). | Staff, Manager, Admin | **VERIFIED** |
| `/admin/closing` | `AdminClosingPage` | Daily sales balancing, shift open/close handover, cash drawer reconciliation (float + cash vs counted), PDF report. | Staff, Manager, Admin | **VERIFIED** |
| `/admin/analytics` | `AdminAnalyticsPage` | Multi-day business analytics, daily revenue trends, hourly bay occupancy heatmaps, popular menu items. | Manager, Admin | **VERIFIED** |
| `/admin/stations` | `AdminStationsPage` | Live bay management (PS5 1-2, PS4 3-4, Cockpit 1, Pool Table), live timer countdown, session checkout release. | Staff, Manager, Admin | **VERIFIED** |
| `/admin/pricing` | `AdminPricingPage` | Authoritative pricing configuration for station categories and duration tiers. | Admin only | **VERIFIED** |
| `/admin/menu` | `AdminMenuPage` | Snack bar catalog management: add/edit items, pricing, out-of-stock availability toggles. | Manager, Admin | **VERIFIED** |
| `/admin/kitchen` | `AdminKitchenPage` | Embedded KDS interface inside admin shell with order filtering and status transitions. | Kitchen, Staff, Manager, Admin | **VERIFIED** |
| `/admin/games` | `AdminGamesPage` | Dynamic game library administration, add/edit metadata, cover artwork upload to Supabase Storage, soft archive. | Manager, Admin | **VERIFIED** |
| `/admin/rewards` | `AdminRewardsPage` | Loyalty rewards catalog administration, XP point thresholds, stock control. | Manager, Admin | **VERIFIED** |
| `/admin/offers` | `AdminOffersPage` | Promotional discount vouchers, coupon code rules, validity date ranges. | Admin only | **VERIFIED** |
| `/admin/memberships` | `AdminMembershipsPage` | Membership plan configuration, monthly/annual fees, tier privileges. | Admin only | **VERIFIED** |
| `/admin/referrals` | `AdminReferralsPage` | Customer referral code tracking, conversion statistics, awarded bonus XP. | Manager, Admin | **VERIFIED** |
| `/admin/tournaments` | `AdminTournamentsPage` | Tournament creation, participant seeding, bracket generation, match result entry. | Manager, Admin | **VERIFIED** |
| `/admin/settings` | `AdminSettingsPage` | Venue operational parameters: opening hours, default grace periods, contact information. | Admin only | **VERIFIED** |
| `/admin/audit` | `AdminAuditPage` | Immutable security audit log viewer tracking administrative mutations, cash drawer opens, and cancellations. | Admin only | **VERIFIED** |

---

## 3. Migration Dependency Matrix & Schema Compatibility

All 16 local migrations in `supabase/migrations/` have been verified for sequential execution, transaction boundaries, idempotent application, foreign key referential integrity, and least-privilege security:

| Seq | Migration File | Target Schema / Domain | Dependencies | Key Functions / Policies | Status |
| :---: | :--- | :--- | :--- | :--- | :---: |
| **01** | `20261007000001_initial_schema.sql` | Core schema: `stations`, `station_categories`, `bookings`, `pricing_rules`, `profiles` | None | Base schema, RLS enabled on all tables, IST timestamp defaults. | **READY** |
| **02** | `20261007000002_seed_data.sql` | Seed baseline categories, verified physical stations, initial pricing rules | `01` | Inserts verified PS5, PS4, Cockpit, Pool pricing. | **READY** |
| **03** | `20261007000003_storage_buckets.sql` | Storage buckets: `branding`, `gallery`, `food-menu`, `resources`, `offers`, `receipts` | `01` | Public read, staff/admin write policies. | **READY** |
| **04** | `20261007000004_tickets_and_checkins.sql` | Digital tickets (`booking_tickets`), check-ins (`check_ins`), payments (`payments`) | `01`, `02` | `create_pending_booking`, `get_category_slot_availability`, `redeem_digital_ticket`. | **READY** |
| **05** | `20261007000005_payment_verification_and_ticket_issuance.sql` | Authoritative payment verification & ticket issuance RPC | `04` | `verify_payment_and_issue_ticket` (`SECURITY DEFINER`, service_role only). | **READY** |
| **06** | `20261007000006_station_allocation_concurrency.sql` | Concurrency hardening: GiST reservation overlap & station locking | `04`, `05` | GiST exclusion constraint, atomic locking on `redeem_digital_ticket`. | **READY** |
| **07** | `20261007000007_customer_accounts_loyalty_extension.sql` | Customer profiles, XP transaction ledger, session extension RPC, base `games` table | `01`, `04` | `extend_booking_session`, `award_customer_xp`. | **READY** |
| **08** | `20261008000008_rewards_offers_memberships_referrals.sql` | Loyalty rewards store, promotional coupons, membership subscriptions, referral codes | `07` | `claim_referral_code`, `redeem_loyalty_reward`. | **READY** |
| **09** | `20261009000009_tournaments_leaderboards.sql` | Esports tournaments, single-elimination brackets, match results, player leaderboards | `07` | `register_for_tournament`, `generate_single_elimination_bracket`, `submit_match_result`. | **READY** |
| **10** | `20261010000010_food_ordering_kitchen.sql` | Snack bar menu, customer food orders, order items, KDS status transitions | `01`, `04` | `create_customer_order`, `transition_order_status`, `update_menu_item_availability`. | **READY** |
| **11** | `20261011000011_notification_outbox_preferences.sql` | Notification outbox, recipient delivery preferences, template registry, consent logs | `01`, `07` | Multi-channel consent rules, audit logs for notifications. | **READY** |
| **12** | `20261012000012_station_session_checkout.sql` | Authoritative station checkout, session duration calculation, bay release to available | `04`, `06` | `checkout_station_session`, `get_active_station_sessions`. | **READY** |
| **13** | `20261013000013_counter_pos_manual_booking.sql` | Walk-in counter POS combo billing, manual reservation registration, booking cancellation | `04`, `10`, `12` | `create_manual_booking`, `record_counter_pos_transaction`, `cancel_booking`, `get_admin_bookings`. | **READY** |
| **14** | `20261014000014_daily_closing_shift_reconciliation.sql` | Daily sales summary, shift open/close handover, cash drawer reconciliation, variance | `13` | `get_daily_sales_summary`, `finalize_daily_closing`, `reopen_daily_closing`, `open_register_shift`, `close_register_shift`. | **READY** |
| **15** | `20261015000015_business_analytics_reporting.sql` | Owner dashboard aggregation, multi-day revenue trends, hourly occupancy heatmaps | `14` | `get_owner_dashboard_metrics`, `get_business_analytics_report`. | **READY** |
| **16** | `20261016000016_dynamic_game_library_management.sql` | Dynamic game library columns, dedicated `games` storage bucket, admin CRUD RPCs | `07` | `admin_upsert_game`, `admin_archive_game`, `admin_toggle_game_availability`. | **READY** |

---

## 4. Frontend-to-Backend Contract Verification

Every `db.rpc(...)` call invoked in the client codebase was cross-referenced against the PostgreSQL definitions:

| Frontend Call in `src/` | Underlying RPC Name | Defined In | Parameter Compatibility | Return Type Compatibility |
| :--- | :--- | :--- | :---: | :---: |
| `adminService.ts:748` | `admin_upsert_game` | Migration 16 | **MATCH** (13 parameters match names & types) | `JSONB` (`{ success, game_id, message }`) |
| `adminService.ts:1159` | `get_active_station_sessions` | Migration 12 | **MATCH** (0 arguments) | `TABLE` (18 columns match TypeScript interface) |
| `adminService.ts:1332` | `checkout_station_session` | Migration 12 | **MATCH** (`p_station_id`, `p_booking_id`, `p_staff_notes`) | `JSONB` (`{ success, booking_id, station_id, ... }`) |
| `adminService.ts:1610` | `get_admin_bookings` | Migration 13 | **MATCH** (`p_date`, `p_status`, `p_search`, `p_limit`, `p_offset`) | `JSONB` (`{ success, bookings: [...] }`) |
| `adminService.ts:1728` | `cancel_booking` | Migration 13 | **MATCH** (`p_booking_id`, `p_cancellation_reason`) | `JSONB` (`{ success, booking_id, ... }`) |
| `adminService.ts:1841` | `create_manual_booking` | Migration 13 | **MATCH** (12 parameters match names & types) | `JSONB` (`{ success, booking_id, receipt_number, ... }`) |
| `adminService.ts:2079` | `record_counter_pos_transaction` | Migration 13 | **MATCH** (11 parameters match names & types) | `JSONB` (`{ success, receipt_number, booking_id, ... }`) |
| `adminService.ts:2362` | `get_daily_sales_summary` | Migration 14 | **MATCH** (`p_business_date`) | `JSONB` (Hierarchical sales summary structure) |
| `adminService.ts:2526` | `finalize_daily_closing` | Migration 14 | **MATCH** (`p_business_date`, `p_opening_float`, `p_counted_cash`, ...) | `JSONB` (`{ success, closing_id, ... }`) |
| `adminService.ts:2563` | `reopen_daily_closing` | Migration 14 | **MATCH** (`p_business_date`, `p_reopen_reason`) | `JSONB` (`{ success, closing_id, ... }`) |
| `adminService.ts:2596` | `open_register_shift` | Migration 14 | **MATCH** (`p_business_date`, `p_shift_label`, `p_opening_float`, `p_notes`) | `JSONB` (`{ success, shift_id, ... }`) |
| `adminService.ts:2631` | `close_register_shift` | Migration 14 | **MATCH** (`p_shift_id`, `p_counted_cash`, `p_closing_notes`, `p_handover_to_staff_id`) | `JSONB` (`{ success, shift_id, variance, ... }`) |
| `adminService.ts:2793` | `get_owner_dashboard_metrics` | Migration 15 | **MATCH** (`p_business_date`) | `JSONB` (Dashboard revenue, bays, bookings) |
| `adminService.ts:2947` | `get_business_analytics_report` | Migration 15 | **MATCH** (`p_start_date`, `p_end_date`) | `JSONB` (Trends, hourly, popular items) |
| `menuService.ts:64` | `update_menu_item_availability` | Migration 10 | **MATCH** (`p_item_id`, `p_is_available`) | `JSONB` (`{ success, item_id, is_available }`) |
| `menuService.ts:114` | `update_menu_item_price` | Migration 10 | **MATCH** (`p_item_id`, `p_new_price`) | `JSONB` (`{ success, item_id, price }`) |
| `orderService.ts:166` | `create_customer_order` | Migration 10 | **MATCH** (`p_table_or_station`, `p_items`, `p_notes`) | `JSONB` (`{ success, order_id, order_code, ... }`) |
| `orderService.ts:352` | `transition_order_status` | Migration 10 | **MATCH** (`p_order_id`, `p_next_status`, `p_staff_notes`) | `JSONB` (`{ success, order_id, new_status }`) |
| `bookingDomainService.ts:271` | `get_category_slot_availability` | Migration 04 | **MATCH** (`p_category_id`, `p_date`, `p_duration_minutes`) | `JSONB` (`{ slots: [...] }`) |
| `bookingDomainService.ts:400` | `create_pending_booking` | Migration 04 | **MATCH** (`p_category_id`, `p_start_time`, `p_duration_minutes`, ...) | `JSONB` (`{ success, booking_id, booking_code, ... }`) |
| `bookingDomainService.ts:568` | `get_booking_by_code` | Migration 04 | **MATCH** (`p_booking_code`) | `JSONB` (`{ booking: {...} }`) |
| `bookingDomainService.ts:706` | `cancel_pending_booking` | Migration 04 | **MATCH** (`p_booking_code`) | `JSONB` (`{ success, message }`) |
| `customerAccountService.ts:535` | `extend_booking_session` | Migration 07 | **MATCH** (`p_booking_id`, `p_additional_minutes`, `p_is_cash_settled`, ...) | `JSONB` (`{ success, extended_end_time, ... }`) |
| `checkInService.ts:525` | `redeem_digital_ticket` | Migration 06 | **MATCH** (`p_ticket_reference`, `p_station_id`, `p_staff_id`) | `JSONB` (`{ success, status: 'VALID', ... }`) |
| `referralService.ts:167` | `claim_referral_code` | Migration 08 | **MATCH** (`p_referral_code`) | `JSONB` (`{ success, referee_xp, ... }`) |
| `rewardsService.ts:187` | `redeem_loyalty_reward` | Migration 08 | **MATCH** (`p_reward_id`) | `JSONB` (`{ success, voucher_code, ... }`) |
| `tournamentsService.ts:304` | `register_for_tournament` | Migration 09 | **MATCH** (`p_tournament_id`, `p_gamer_tag`, `p_contact_phone`) | `JSONB` (`{ success, participant_id, ... }`) |
| `tournamentsService.ts:595` | `generate_single_elimination_bracket` | Migration 09 | **MATCH** (`p_tournament_id`) | `JSONB` (`{ success, rounds: [...] }`) |
| `tournamentsService.ts:621` | `submit_match_result` | Migration 09 | **MATCH** (`p_match_id`, `p_score_p1`, `p_score_p2`, `p_winner_id`) | `JSONB` (`{ success, match_id, winner_id }`) |

---

## 5. Cross-Feature Consistency & Financial Integrity

### 5.1 Prevention of Revenue Double-Counting
A rigorous inspection was conducted on how revenue is aggregated across `payments`, `bookings`, and `orders`:
1. **Total Settled Sales:** Both `get_daily_sales_summary` (Migration 14) and `get_business_analytics_report` (Migration 15) aggregate total collected revenue exclusively from `public.payments` where `status = 'paid'`. They do not sum `bookings.total_amount` with `payments.amount`.
2. **Combo Transactions (Gaming + Food):** When staff execute a combined POS transaction via `record_counter_pos_transaction`, a single receipt covers both station time and snack items. The booking record stores `food_amount`. In categorical reporting, gaming sales are calculated as `total_amount - COALESCE(food_amount, 0)`, preventing food revenue from being counted in both categories.
3. **Cash Drawer Balancing Formula:**
   $$\text{Expected Cash} = \text{Opening Float} + \text{Cash Collected}$$
   $$\text{Variance} = \text{Counted Cash} - \text{Expected Cash}$$
   Verified: Cash transactions from counter POS are marked `provider = 'cash'`, while Counter UPI and Cards are isolated into non-cash tender categories.

### 5.2 Timezone Accuracy (Asia/Kolkata)
The lounge operates in Indian Standard Time (UTC+05:30).
- All SQL date boundaries (`business_date`) explicitly execute:
  `timezone('Asia/Kolkata', created_at)::DATE`
- Client date queries call `getLoungeBusinessDate()`, which formats local time via `Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' })`.
- Transactions occurring between 12:00 AM UTC and 5:30 AM UTC (which fall on the following calendar day in IST) are correctly attributed to the Indian lounge business date.

### 5.3 Cancellation Invariants & Station Bay Protection
- Prohibits cancelling active checked-in or completed sessions (`status IN ('checked_in', 'in_progress', 'completed')`).
- An active session occupying a bay cannot be cancelled through the bookings table; staff must use `checkout_station_session` to inspect hardware and free the station.
- Cancellations require an explicit cancellation reason (`p_cancellation_reason`), which is committed to `booking_status_history` and `audit_logs`.

---

## 6. Security, Authorization & Sensitive Data Audit

1. **Role-Based Access Control (RBAC):**
   - Public users can only read active, non-archived catalogue items and their own authenticated customer account data.
   - Staff/Manager/Admin roles are enforced on both the client (via `AdminRouteGuard`) and the database layer (via `public.is_staff_or_admin()` and explicit check in `SECURITY DEFINER` stored procedures).
2. **Zero Sensitive Data in Client Bundles:**
   - Bundles contain only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
   - `RAZORPAY_KEY_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `WHATSAPP_ACCESS_TOKEN`, `NOTIFICATION_WORKER_SECRET`, and `CRON_SECRET` are strictly confined to Supabase Edge Functions and environment configurations.
3. **QR Token Security & Zero PII:**
   - Digital ticket passes use 256-bit cryptographically secure pseudorandom number generator (CSPRNG) hex tokens (`token_hash = sha256(raw_token)`).
   - QR payloads contain zero customer names, email addresses, phone numbers, or credit card details.

---

## 7. Audit Findings (Categorized by Severity)

### 7.1 Critical Severity (Blockers for Controlled Demo)
**None.** There are zero structural, syntax, type, or architectural flaws blocking a controlled live demonstration to the owner.

### 7.2 High Severity (Must Resolve Before Production Deployment)
1. **Unapplied Local Migrations in Production:**
   - *Detail:* Migrations 12, 13, 14, 15, and 16 exist locally and have been validated against schema rules, but they have not yet been applied to the production Supabase cloud database.
   - *Impact:* The live cloud database lacks the tables and stored procedures introduced in Phases 8.18B through 8.19 until the owner authorizes migration execution.
   - *Mitigation for Demo:* The demo environment operates locally with the complete migration set or via verified client fallbacks.
2. **Migration Numbering Collision with Candidate Notification Queue RPC:**
   - *Detail:* `docs/candidate_migration_12_notification_queue_rpc.sql` was drafted in Phase 8.17B with the prefix `candidate_migration_12`. Meanwhile, Phase 8.18B created `20261012000012_station_session_checkout.sql` as Migration 12.
   - *Impact:* If the candidate notification script were mistakenly applied without renumbering, it would conflict with Migration 12.
   - *Mitigation:* The candidate notification script must be renumbered sequentially as Migration 17 (`20261017000017_notification_queue_rpc.sql`) prior to cloud deployment.

### 7.3 Medium Severity (Operational Boundaries to Disclose)
1. **Live External Gateway Credentials Pending Owner Setup:**
   - *Detail:* Production Razorpay Key Secret and Meta WhatsApp Business API tokens are unconfigured pending owner business verification.
   - *Impact:* Live online payments and real-time WhatsApp dispatches cannot be transmitted across cellular networks during the demo; payment order initiation and webhook handling operate in simulated/stubbed mode.
2. **Physical Station Console Drive Inventory Decoupled from Digital Catalogue:**
   - *Detail:* The digital game catalogue supports all verified ESPL titles, but individual console SSD contents are not mapped to specific station IDs (`station_games` junction table).
   - *Impact:* Customers and staff must be informed that catalogue listings represent supported lounge software, subject to physical console installation.
3. **Webcam QR Scanner Environmental Dependencies:**
   - *Detail:* The staff check-in scanner relies on the browser `MediaDevices.getUserMedia()` webcam stream.
   - *Impact:* On laptop webcams with poor lighting or high screen glare, scanning mobile phone QR passes may experience slight latency. The manual 6-character booking code fallback is available.

### 7.4 Low Severity (Cosmetic & Performance Optimizations)
1. **Production Bundle Chunk Size:**
   - *Detail:* The vendor chunk (`284 kB`) and main index chunk (`875 kB`) trigger Vite bundle size recommendations (> 500 kB uncompressed).
   - *Impact:* Non-blocking on modern broadband; can be optimized with `React.lazy()` dynamic route splitting prior to high-traffic commercial launch.

---

## 8. Prioritized Pre-Production Remediation Plan

```
[Phase 1: Controlled Demo Presentation] (READY NOW)
   │
   ▼
[Phase 2: Owner Sign-Off & Key Collection]
   ├── 1. Gather Razorpay Live Merchant Key ID & Key Secret
   ├── 2. Gather Meta WhatsApp Cloud API System User Token & Phone ID
   └── 3. Approve Official Notification Message Templates with Meta
   │
   ▼
[Phase 3: Database Migration Execution]
   ├── 1. Renumber candidate notification queue to Migration 17
   ├── 2. Execute Migrations 12, 13, 14, 15, 16, 17 on Supabase Cloud
   └── 3. Verify RLS grants and storage bucket creation on production
   │
   ▼
[Phase 4: On-Premise Hardware Validation]
   ├── 1. Verify physical Wi-Fi reception at front desk and kitchen
   ├── 2. Inventory console SSD games (PS5 1-2, PS4 3-4, Cockpit 1)
   └── 3. Test handheld barcode scanner and receipt printer
   │
   ▼
[Phase 5: Commercial Public Launch]
```

---

## 9. Owner Decision & External Setup Checklist

The following items require business decisions and administrative actions from the ESPL owner before public commercial launch:

### External Credentials & Merchant Accounts
- [ ] **Razorpay Account KYC:** Complete business entity registration, submit bank details, and obtain Live Key ID + Live Key Secret.
- [ ] **Meta WhatsApp Business Cloud API:** Complete Meta Business verification, register the official ESPL mobile number (+91 lounge SIM), generate a permanent System User Access Token, and configure the webhook verification token.
- [ ] **Meta WhatsApp Message Templates:** Submit and obtain Meta approval for the 5 standard transactional notification templates (`booking_confirmed`, `digital_ticket_issued`, `session_reminder`, `booking_cancelled`, `daily_shift_alert`).

### Business Policies & Inventory
- [ ] **Physical Game Disc Roster:** Confirm which titles are physical Blu-ray discs (requiring counter disc swapping) versus digital licenses installed on ESPL PSN accounts.
- [ ] **Per-Station Installation Mapping:** Finalize which specific games reside on each station's internal SSD.
- [ ] **Operating Hours & Grace Periods:** Confirm official opening and closing times (e.g., 11:00 AM - 11:00 PM) and customer check-in grace period (e.g., 15 minutes).
- [ ] **Staff Accounts:** Designate staff email addresses for operational role assignments (`staff`, `kitchen`, `manager`).
- [ ] **Cancellation & Refund Policy:** Confirm commercial refund terms for customer no-shows and advance cancellations.

---

## 10. Controlled Demo Acceptance Script

When demonstrating the platform to the owner, present the system following this structured 8-step workflow:

1. **Brand & Public Presence (`/`, `/about`, `/gallery`, `/pricing`):**
   - Demonstrate the premium dark cyberpunk visual design, mobile responsiveness, physical address, and verified pricing (PS5 ₹70/₹120, PS4 ₹60/₹100, Pool ₹100/₹180).
2. **Customer Game Discovery (`/games`):**
   - Showcase real-time title search, platform filtering, genre pills, and the game detail modal with direct station booking CTAs.
3. **Online Reservation Flow (`/book`):**
   - Walk through station category selection, duration (30 min / 1 hour), add-ons (extra controller, steering wheel), and date/time selection.
4. **Digital Pass & Customer Portal (`/account`):**
   - Display the cryptographically signed digital pass with QR code, session countdown, and XP balance.
5. **Staff Front-Desk Check-In (`/staff/checkin`):**
   - Demonstrate ticket validation via booking code, physical bay assignment, and station allocation.
6. **Live Bay Monitoring & Session Checkout (`/admin/stations`):**
   - View occupied bays, elapsed timers, and execute session checkout to demonstrate immediate release of the station back to available.
7. **Counter POS & Billing (`/admin/pos`):**
   - Execute a walk-in combo transaction: select gaming bay, add food items (e.g., Respawn Burger + Fries), choose tender (Cash/UPI/Card), and generate the counter receipt.
8. **Daily Closing & Business Analytics (`/admin/closing`, `/admin/analytics`):**
   - Review the automated daily sales summary, perform cash drawer float reconciliation, generate the daily closing report, and inspect multi-day revenue trends.

---

## 11. Final Verdict

**PASS — ready for controlled demo, with explicitly listed limitations**

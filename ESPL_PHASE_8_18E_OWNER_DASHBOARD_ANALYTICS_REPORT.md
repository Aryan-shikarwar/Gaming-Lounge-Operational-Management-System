# ESPL DIGITAL PLATFORM — PHASE 8.18E VERIFICATION REPORT

**Phase:** Phase 8.18E — Owner Dashboard & Business Analytics  
**Date:** October 10, 2026  
**Venue Physical Address:** 2nd Floor, Shivam Complex, Dhobi Mor, B.Ed. Road, near Vidya Bharati Chinmaya Vidyalaya, Sadhudera, Birsanagar, Jamshedpur, Jharkhand 831004  
**Engine Target:** PostgreSQL 16 (Supabase) + React 19 / TypeScript / Vite / Tailwind CSS  
**Execution Environment:** Local Implementation & Automated Test Suite (Zero Production Deployment)  
**Final Status:** **PASS — local implementation and available tests passed; production deployment remains separate**

---

## 1. Executive Summary

Phase 8.18E completes the executive control center for the ESPL business owner and operations management. It establishes an authoritative, real-time Owner Dashboard (`/admin/dashboard`) and a multi-date Business & Revenue Analytics module (`/admin/analytics`).

Both modules reuse the existing database models and operational contracts established across earlier phases (Bookings, Check-in, Session Lifecycles, Counter POS, Snack Bar Orders, and Daily Closing Ledger), while introducing server-side aggregation procedures to eliminate browser over-fetching and prevent double-counting across combined transactions.

### Key Architectural Achievements:
1. **Zero Double-Counting Partition:** In combo counter transactions, gaming revenue is authoritatively calculated as `b.total_amount - COALESCE(b.food_amount, 0)` from `public.bookings`, while food sales are derived exclusively from `public.orders`. This preserves exact financial separation without double-counting bundled snack items.
2. **Strict IST Midnight Boundaries:** All operational days and multi-day trend buckets resolve using `timezone('Asia/Kolkata', created_at)::DATE`, ensuring late-night gaming sessions (e.g. 23:30 IST) do not fragment across UTC calendar boundaries.
3. **Honest Data State Presentation:** Hardcoded or fabricated zero values are never presented when queries fail. Both `OwnerDashboardMetrics` and `BusinessAnalyticsReport` interfaces report explicit `isAvailable: boolean` flags and error diagnostics, triggering clear warning/retry states rather than deceptive numbers.
4. **RFC 4180-Compliant CSV Export:** Implemented pure client-side CSV report generation formatted with Microsoft Excel UTF-8 Byte Order Mark (`\uFEFF`), cell quote escaping (`""`), and structured ledger tables covering Executive Summaries, Daily Trends, Popular Food, and Closings History.
5. **Game Library Readiness Audit:** Inspected existing game catalogue models and documented clear architectural boundaries separating the digital title catalog from physical station inventory and session allocations.

---

## 2. Changed & Created Files Manifest

| File Path | Status | Lines | Primary Purpose |
| :--- | :--- | :--- | :--- |
| `supabase/migrations/20261015000015_business_analytics_reporting.sql` | Created | 500 | Migration 15 containing `get_owner_dashboard_metrics` and `get_business_analytics_report` stored procedures. |
| `src/services/adminService.ts` | Modified | +210 | Added `OwnerDashboardMetrics`, `BusinessAnalyticsReport`, `fetchOwnerDashboardMetrics`, `fetchBusinessAnalyticsReport`, and `exportAnalyticsToCSV`. |
| `src/pages/admin/AdminDashboardPage.tsx` | Modified | 589 | Enhanced operational dashboard with live status breakdown, category revenue split, bay occupancy, floor alerts, and honest error states. |
| `src/pages/admin/AdminAnalyticsPage.tsx` | Created | 633 | Routable business analytics page with date presets (`Today`, `7d`, `30d`, `Custom`), CSS bar visualizer, payment tender split, food ranking, and CSV export. |
| `src/App.tsx` | Modified | +3 | Registered `/admin/analytics` route pointing to `AdminAnalyticsPage`. |
| `src/layouts/AdminLayout.tsx` | Modified | +8 | Promoted `Business Analytics` with `BarChart3` icon to `primaryNav` for `manager` and `admin` roles; pruned from `futureModules`. |
| `tests/phase8-18e-owner-dashboard-analytics.test.js` | Created | 371 | 10 comprehensive unit and static integrity tests validating aggregation logic, CSV formatting, authorization, and privacy. |
| `ESPL_PHASE_8_18E_OWNER_DASHBOARD_ANALYTICS_REPORT.md` | Created | ~400 | Root deliverable report. |
| `docs/ESPL_PHASE_8_18E_OWNER_DASHBOARD_ANALYTICS_REPORT.md` | Created | ~400 | Synchronized documentation deliverable report. |

---

## 3. Candidate Migration 15 Inspection

- **Filename:** `supabase/migrations/20261015000015_business_analytics_reporting.sql`
- **Target Database:** PostgreSQL 16
- **Status:** **PREPARED LOCALLY — NOT APPLIED TO PRODUCTION**
- **SHA-256 Fingerprint:**
  ```
  30d010efb2edc9f2025c37be90c29898ab1e6dcc56437ff33ef031beb0b7c745
  ```

### Stored Procedures Summary:

#### A. `public.get_owner_dashboard_metrics(p_business_date DATE DEFAULT NULL) RETURNS JSONB`
- **Execution Mode:** `SECURITY DEFINER` with `SET search_path = public, pg_temp`.
- **Role Requirement:** Restricted to `staff`, `manager`, `admin`, `owner` via `public.profiles`.
- **Return Payload:** Single roundtrip JSONB object:
  - `business_date`: Target operational business date (defaults to current date in `Asia/Kolkata`).
  - `revenue`: Settled gross total (`status = 'paid'`), gaming sales (minus combo food), food sales, settled transaction count.
  - `bookings`: Total bookings, confirmed count, checked-in / active count, completed count, cancelled count.
  - `stations`: Total registered bays, available bays, occupied bays, maintenance/offline bays, occupancy rate `%`.
  - `unresolved`: Active bay count, unpaid orders count, unpaid booking balance.
  - `closing`: Status (`in_progress` vs `closed`), cash variance, variance explanation notes.
  - `recent_bookings`: 5 most recent reservations with masked customer names, station codes, and amounts.
  - `recent_orders`: 5 most recent snack bar orders with prep status and payment status.

#### B. `public.get_business_analytics_report(p_start_date DATE, p_end_date DATE) RETURNS JSONB`
- **Execution Mode:** `SECURITY DEFINER` with `SET search_path = public, pg_temp`.
- **Role Requirement:** Restricted to `manager`, `admin`, `owner` via `public.profiles`.
- **Validation:** Enforces `p_start_date <= p_end_date`, returning error code `INVALID_DATE_RANGE` on violation.
- **Return Payload:** Aggregated multi-day report JSONB:
  - `summary`: Total settled revenue, gaming revenue, food revenue, tender breakdown (Cash, UPI QR, Card Terminal, Online Gateway), total transaction count.
  - `bookings`: Total bookings in period, completed count, cancelled count, cancellation rate `%`, average session duration (minutes).
  - `retention`: Unique patron count, repeat patron count (patrons with >1 completed booking), repeat retention rate `%`.
  - `revenue_trends`: Daily chronological series with total sales, gaming sales, food sales, tender breakdown, and transaction count.
  - `popular_food`: Item-level ranking grouped from `order_items` (Item Name, Units Sold, Gross Revenue).
  - `closings_history`: Shift closing audit ledger records (Date, Status, Total Sales, Float, Counted Cash, Variance, Notes).

#### C. Privilege Hardening:
```sql
REVOKE ALL ON FUNCTION public.get_owner_dashboard_metrics(DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_owner_dashboard_metrics(DATE) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_business_analytics_report(DATE, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_business_analytics_report(DATE, DATE) TO authenticated, service_role;
```

---

## 4. Owner Dashboard Architecture (`AdminDashboardPage.tsx`)

The dashboard at `/admin/dashboard` provides real-time situational awareness for venue management:

1. **Header & Timezone Badge:** Explicitly displays the current operational business date and IST (`Asia/Kolkata`) sync timestamp.
2. **Honest Data & Offline State:** When database RPCs are unreachable or unconfigured, an alert banner informs staff and displays a "Retry Connection" button without presenting misleading zeroes as verified records.
3. **Operational Discrepancy Alert Bar:** Highlights outstanding unpaid tabs, unfulfilled counter orders, or unreconciled cash variances in the shift closing register with one-click navigation to `/admin/pos` and `/admin/closing`.
4. **Top 4 Authoritative KPI Cards:**
   - **Settled Revenue:** Real-time revenue from `status = 'paid'` transactions, showing transaction count and paid-only badge.
   - **Today's Bookings:** Total bookings breakdown (Active, Done, Cancelled).
   - **Station Occupancy:** Real-time percentage of bays occupied with available vs maintenance count.
   - **Register Status:** Visual indication of whether the daily shift register is Open / In Progress or Reconciled & Closed.
5. **Categorical Revenue Split:** Visual dual-tone progress bar contrasting Console Gaming Revenue vs Snack Bar Revenue with percentage shares.
6. **Station Fleet Health:** Status cards for Available, Occupied, and Maintenance/Offline bays.
7. **Live Feeds:**
   - Today's recent bookings (booking code, guest name, station code, status, amount, time).
   - Recent snack bar orders (order code, preparation status, payment status, amount).
   - Clean, honest empty states when no activity has occurred yet on the business date.
8. **Operational Launcher Bar:** Quick navigation buttons to Counter POS, Daily Closing, Analytics, and Pricing Controls.

---

## 5. Business Analytics Module (`AdminAnalyticsPage.tsx`)

Accessible at `/admin/analytics`, this page allows owners to evaluate multi-day performance:

1. **Date Filtering:**
   - Quick preset buttons: `Today`, `Last 7 Days`, `Last 30 Days`.
   - `Custom Range` picker with native HTML `<input type="date" />` start and end dates.
2. **Executive Summary Cards:**
   - Gross Settled Revenue & Transaction Volume.
   - Console Gaming Revenue & % share of gross sales.
   - Snack Bar Food Revenue & % share of gross sales.
   - Patron Retention Rate (%) & Booking Cancellation Rate (%).
3. **Multi-Tab Visual Summaries:**
   - **Daily Revenue Trends:** Chronological table accompanied by relative daily peak intensity bars.
   - **Payment Tender Split:** Visual progress gauges dividing sales across Cash, Counter UPI QR, Card Terminal, and Online Gateway.
   - **Popular Food Items:** Descending ranking table showing top snack bar items by volume and revenue.
   - **Daily Closing Ledger:** Historical audit trail of cash floats, counted cash, and recorded discrepancies.
4. **RFC 4180-Compliant CSV Export:**
   - Triggers download of `espl_business_analytics_<start>_to_<end>.csv`.
   - Encodes with `\uFEFF` UTF-8 BOM for seamless display in Microsoft Excel.
   - Quotes all fields and escapes internal quotation marks (`""`).
5. **Metric Definitions & Data Integrity Documentation:**
   - Transparent accordion explaining calculation rules, combo booking partitions, IST boundaries, and retention caveats.

---

## 6. Game Library Readiness Audit

Per Section 5 of the prompt directives:

### Current Implementation Status:
1. **Schema Exists in Migration 07:** Table `public.games` was defined in `supabase/migrations/20261007000007_customer_accounts_loyalty_extension.sql`.
   - Fields: `id UUID`, `name TEXT`, `slug TEXT UNIQUE`, `description TEXT`, `cover_image_url TEXT`, `platform TEXT`, `category_id UUID`, `active BOOLEAN`, `featured BOOLEAN`, `display_order INT`, `created_at`, `updated_at`.
   - RLS: Active games viewable by everyone; modifications restricted to staff/admins via `public.is_staff_or_admin()`.
2. **Static Configuration Baseline:** Authoritative baseline list of titles (`ESPL_GAMES`) exists in `src/config/esplData.ts`, covering FIFA 24, Tekken 8, Mortal Kombat 1, Spider-Man 2, GTA V, It Takes Two, Rocket League, Call of Duty: Warzone, Gran Turismo 7, etc.
3. **Current Admin Page:** `src/pages/admin/AdminGamesPage.tsx` provides search and platform filtering (`All`, `PS5`, `PS4`) over the catalog.

### Architectural Boundary:
- The game catalogue represents **digital titles and software library records**, completely decoupled from **physical station bays** (PS5 console hardware, PS4 units, and Pool tables).
- Game titles do not hold session state, hardware maintenance status, or physical occupancy locks.

### Requirements for Dedicated Game Library Feature Phase:
To turn the read-only catalog into a complete lounge game management system in a future phase, the following would be needed:
1. Full administrative CRUD interface in `AdminGamesPage.tsx` (Add Game, Edit Metadata, Toggle Active/Featured, Upload Box Art).
2. Many-to-many bay assignment schema (`station_games` junction table) mapping which specific physical consoles currently have which games installed / digital licenses installed.
3. Customer-facing filter on `/book` and `/games` showing which station bays are capable of running a selected title.
4. Digital license tracking (e.g. PlayStation Network account / disc inventory tracking).

*Note: Per strict prompt instructions, no separate Game Library implementation was started in this phase.*

---

## 7. Security, RLS & PII Protection

1. **Role-Based Procedure Execution:**
   - `get_owner_dashboard_metrics` requires `staff`, `manager`, `admin`, or `owner`.
   - `get_business_analytics_report` requires `manager`, `admin`, or `owner`.
   - Anonymous access is completely revoked in PostgreSQL.
2. **Search-Path Injection Defense:**
   - Both RPCs enforce `SET search_path = public, pg_temp` to prevent malicious object substitution.
3. **Customer PII Preservation:**
   - In `AdminDashboardPage.tsx`, recent reservations feed displays guest name and station bay code; customer telephone numbers and payment tokens are not rendered or sent to client feeds.
   - Patron retention rate calculations count verified phone numbers internally inside the database without streaming phone lists to the frontend.
4. **Zero Frontend Secrets:**
   - Automated secret scanning verified zero leaks of `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_SECRET`, `WHATSAPP_ACCESS_TOKEN`, `sk_live`, or `sk_test`.

---

## 8. Verification Pipeline & Test Evidence

All automated verification commands were executed and passed cleanly:

### 1. Dedicated Phase 8.18E Test Suite
Command: `node --test tests/phase8-18e-owner-dashboard-analytics.test.js`
```
✔ Phase 8.18E - Test 1: Migration 15 defines stored procedures with SECURITY DEFINER and sanitized search_path (0.368ms)
✔ Phase 8.18E - Test 2: Role authorization and least privilege access controls in Migration 15 (0.064ms)
✔ Phase 8.18E - Test 3: Revenue partition prevents double-counting and adheres to IST boundaries (0.048ms)
✔ Phase 8.18E - Test 4: adminService exports OwnerDashboardMetrics and BusinessAnalyticsReport with availability status (0.106ms)
✔ Phase 8.18E - Test 5: Station occupancy and booking cancellation mathematical formulas (0.082ms)
✔ Phase 8.18E - Test 6: RFC 4180 CSV export generates Excel BOM, quote escaping, and correct sections (0.182ms)
✔ Phase 8.18E - Test 7: AdminDashboardPage renders status breakdowns, alerts, and honest data states (0.089ms)
✔ Phase 8.18E - Test 8: AdminAnalyticsPage renders date presets, trends, tender split, food ranking, and CSV export (0.069ms)
✔ Phase 8.18E - Test 9: App.tsx and AdminLayout register and expose /admin/analytics route (0.066ms)
✔ Phase 8.18E - Test 10: Security and privacy audit — Zero secrets and protected patron PII (0.315ms)
ℹ tests 10 | pass 10 | fail 0 | cancelled 0 | duration_ms 38.99ms
```

### 2. Comprehensive Test Suite Regression Run
Command: `npm test`
```
ℹ tests 424 | pass 424 | fail 0 | cancelled 0 | duration_ms 5551.37ms
```
*Note: All 424 tests across 37 test files passed with 0 failures, preserving backward compatibility across all earlier phases.*

### 3. Linter Verification
Command: `npx oxlint .`
```
Found 0 warnings and 0 errors.
Finished in 47ms on 172 files with 116 rules using 10 threads.
```

### 4. TypeScript Strict Compilation
Command: `npx tsc -b`
```
Exit Code: 0 (Zero errors, zero warnings)
```

### 5. Production Bundle Build
Command: `npm run build`
```
vite v8.3.3 building client environment for production...
✓ 2087 modules transformed.
dist/index.html                             2.23 kB │ gzip:   1.00 kB
dist/assets/index-CJxxjXF_.css             97.79 kB │ gzip:  14.53 kB
dist/assets/rolldown-runtime-CbXtAM7H.js    0.58 kB │ gzip:   0.36 kB
dist/assets/supabase-Bl13M3oS.js          214.17 kB │ gzip:  55.01 kB
dist/assets/vendor-DKkv4Y5k.js            283.39 kB │ gzip:  90.46 kB
dist/assets/index-2A6hZMzW.js             841.38 kB │ gzip: 196.41 kB
✓ built in 270ms
```

---

## 9. Data Limitations & Deferred Owner Decisions

1. **Production Database Migration:** Migration 15 (`20261015000015_business_analytics_reporting.sql`) has been prepared and statically verified locally. It has **not** been applied to the live Supabase project `ecjxhqwncgdayuyxjafh`.
2. **Patron Lifetime Value (LTV):** LTV was deliberately omitted because customer accounts currently consist of early test records without multi-month continuous transaction histories. Documenting synthetic LTV would violate Rule 4.
3. **Walk-in Phone Capture:** Walk-in patrons who do not provide a phone number at the counter POS are counted in daily gross revenue, but are excluded from the patron retention percentage to prevent skewing loyalty metrics.
4. **Production Deployment Authorization:** Production deployment remains separate per Section 8 boundaries.

---

## 10. Conclusion & Final Status

Local implementation, responsive UI assembly, server aggregation stored procedures, CSV report generation, and all 424 automated tests have completed with complete integrity.

**FINAL STATUS:**
`PASS — local implementation and available tests passed; production deployment remains separate`

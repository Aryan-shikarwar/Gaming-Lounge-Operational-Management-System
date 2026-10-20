# ESPL DIGITAL PLATFORM — BUSINESS OPERATIONS GAP AUDIT REPORT
**Phase 8.18A — Comprehensive Operational Readiness & Pre-Demo Architecture Audit**  
**Date of Audit:** October 9, 2026  
**Audited Platform:** ESPL (Esports | Pool Lounge | Snack Bar) Digital Platform  
**Target Architecture:** React 19 / TypeScript / Vite / Tailwind CSS / Supabase (PostgreSQL 16, Auth, Storage, RLS, Edge Functions)  
**Production Cluster Reference:** `ecjxhqwncgdayuyxjafh`  
**Physical Address:** 2nd Floor, Shivam Complex, Dhobi Mor, B.Ed. Road, near Vidya Bharati Chinmaya Vidyalaya, Sadhudera, Birsanagar, Jamshedpur, Jharkhand 831004  
**Audit Scope:** Full codebase audit covering frontend, schema, RPCs, Edge Functions, security, tests, and operational readiness across all 8 business domains. Strictly non-destructive audit (zero production mutations, zero code alterations, zero fake data insertion).

---

## 1. Executive Summary & Overall Readiness Assessment

### 1.1 Executive Summary
The ESPL Digital Platform has achieved an advanced, enterprise-grade foundation across customer-facing experiences, cryptographic booking tickets, payment state validation, tournament bracket management, kitchen display operations, and loyalty tier calculations. The codebase demonstrates disciplined adherence to core architectural invariants:
- **Zero Secrets in Frontend Bundles:** Razorpay secrets, Meta WhatsApp credentials, and Supabase service-role keys are strictly quarantined in backend/Edge Function environments.
- **Zero Fake Business Information:** The live database currently contains 0 physical stations and 0 fake bookings. All displayed menu items (13 items across Mains, Sides, and Desserts) and gaming rates (PS5: ₹70/₹120, PS4: ₹60/₹100, Pool: ₹100/₹180) strictly match authoritative client numbers.
- **Robust Automated Verification:** 363 automated test suites pass cleanly (`npm test`), TypeScript compilation passes without errors (`tsc -b && vite build`), and static analysis reports 0 errors and 0 warnings across 161 source files (`oxlint`).

### 1.2 Overall Readiness Assessment
Despite the technical strength of the customer-facing platform, **the system is not yet ready for a comprehensive owner demonstration of daily business operations.** 

While the customer booking and kitchen flows function end-to-end, the lounge operations core has several critical operational blind spots:
1. **Station Occupancy Deadlock (Area C):** While `redeem_digital_ticket` successfully transitions a station bay to `occupied` and creates an `active` check-in, **there is currently no database function or UI button to check out or release an occupied station.** Once a player checks in, that bay remains permanently occupied in the database unless an administrator manually runs raw SQL.
2. **Missing Walk-in Point of Sale (POS) (Area B):** Staff currently have a "Manual Override" modal, but it records bookings with ₹0 totals. There is no unified counter POS where staff can select an experience, add controllers/steering wheels, add snack bar items, select a payment method (Cash/UPI/Card), and compute an authoritative total bill.
3. **Absence of Daily Closing & Cash Settlement (Area D):** There is no End-of-Day (EOD) closing report, no cash drawer balance tracker, and no online vs. counter payment reconciliation.
4. **Hardcoded Dashboard Metrics (Area A):** The Admin Dashboard hardcodes "Today's Bookings: 0" and "Today's Settled Revenue: ₹0" instead of dynamically aggregating database records.
5. **WhatsApp Worker Unapplied Database Contract (Area G):** While local Edge Functions and fallback logic are complete (Phases 8.17A/B), Candidate Migration 12 (the four atomic queue/webhook RPCs) has not been applied to the live database, and all seed notification templates remain in `draft` status pending Meta approval.

---

## 2. Feature-by-Feature Audit Matrix Across the Eight Business Areas

### Status Classification Taxonomy
Every feature is assigned exactly one status:
- **Implemented and verified:** Code exists, functions end-to-end, and is backed by repository evidence and automated tests.
- **Implemented but not sufficiently verified:** Code exists in repository, but live verification is limited or requires runtime physical hardware/service deployment.
- **Partially implemented:** Substantial foundation exists, but critical flows, calculations, or UI actions are incomplete.
- **Not implemented:** No functional code, schema, or UI exists in the repository.
- **Blocked by an external dependency:** Implementation cannot proceed without third-party accounts, KYC approvals, or credentials.
- **Cannot verify from repository evidence:** Documentation claims capability, but source code is absent or ambiguous.

---

### Area A: Owner / Admin Dashboard

| Feature / Capability | Status | Relevant Files & Database Objects | Current Implementation | Missing / Risky Elements | Gap Classification | Demo-Readiness Requirements |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **A.1 Configured Station Bays KPI** | **Implemented and verified** | `src/pages/admin/AdminDashboardPage.tsx` (lines 111–126), `src/services/adminService.ts` (`fetchAdminStations`), `stations` table | Queries `stations` table, calculates total count, active vs offline/maintenance counts. | Currently shows 0 because 0 stations are seeded in live DB. | Operational setup | Pre-demo: Seed or register representative physical bays via Admin Stations page. |
| **A.2 Kitchen Queue KPI** | **Implemented and verified** | `src/pages/admin/AdminDashboardPage.tsx` (lines 143–155), `src/services/adminService.ts` (`fetchKitchenOrders`), `orders` table | Queries `orders` table filtering for `status IN ('received', 'preparing', 'ready')`. | None; accurate real-time queue count. | Code verified | Ready for demo. |
| **A.3 Today's Bookings Count** | **Partially implemented** | `src/pages/admin/AdminDashboardPage.tsx` (lines 128–141) | Renders hardcoded `0` with text "Authoritative Production Count". | No dynamic query against `bookings` table for `created_at` or `start_time` within today's UTC/IST date bounds. | Code issue | Replace hardcoded 0 with dynamic `fetchTodayBookingsCount()` query in `adminService.ts`. |
| **A.4 Today's Settled Revenue** | **Partially implemented** | `src/pages/admin/AdminDashboardPage.tsx` (lines 157–169) | Renders hardcoded `formatINR(0)`. | Does not aggregate settled revenue from `payment_events`, `bookings`, or `orders`. | Code issue | Implement `fetchTodaySettledRevenue()` aggregating paid transactions. |
| **A.5 Real-Time Active Sessions Tracker** | **Partially implemented** | `src/pages/admin/AdminDashboardPage.tsx` (lines 173–212) | Displays first 3 registered stations and static status badges. | Does not show ongoing player names, session start/end times, elapsed minutes, or station occupancy timers. | Code issue | Create active session card listing currently checked-in players with countdown clocks. |
| **A.6 Revenue Category Breakdown** | **Not implemented** | None | Absent from dashboard and admin services. | No split between Gaming console revenue, Pool table revenue, Add-ons, and Snack bar chow. | Code & Schema query issue | Create SQL view or RPC aggregating revenue by category and render visual progress bars. |
| **A.7 Customer Metrics & Registrations** | **Not implemented** | `src/pages/admin/AdminDashboardPage.tsx` | Absent. | No counts for total registered players, loyalty tier distribution, or active today. | Code issue | Query `profiles` table to display player counts and loyalty tier stats. |
| **A.8 Popular Menu Items & Console Utilization** | **Not implemented** | `src/pages/admin/AdminDashboardPage.tsx` (lines 214–248) | Shows static pricing cards for PS5, PS4, Pool. | Does not calculate top-selling snacks or most utilized gaming bays. | Code issue | Query `order_items` and `bookings` to highlight top 3 popular dishes and busiest consoles. |
| **A.9 Date-Range Filtering (Today / Week / Month)** | **Not implemented** | `src/pages/admin/AdminDashboardPage.tsx` | Only provides a static "Refresh Metrics" button. | No date picker, date range dropdown, or parameterized API calls. | Code issue | Add date filter selector (Today, Yesterday, Last 7 Days, Month, Custom). |
| **A.10 Real-Time Operational Alerts** | **Partially implemented** | `src/pages/admin/AdminDashboardPage.tsx` (lines 94–107) | Shows warning alert when `stations.length === 0`. | No alerts for overdue sessions, kitchen bottlenecks (>20m prep), or payment sync anomalies. | Code issue | Add dynamic alerts banner for overdue sessions and pending kitchen tickets. |

---

### Area B: Walk-in Billing / Point of Sale (POS)

| Feature / Capability | Status | Relevant Files & Database Objects | Current Implementation | Missing / Risky Elements | Gap Classification | Demo-Readiness Requirements |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **B.1 Manual Slot Reservation Override** | **Partially implemented** | `src/pages/admin/AdminBookingsPage.tsx` (lines 304–453), `src/services/adminService.ts` (`createAdminOverrideBooking`), `bookings` table | Form creates booking with code `ESPL-MANUAL-*`, `ESPL-TECH-*`, `ESPL-MAINT-*`. Validates GiST schedule exclusion. | Records `total_amount = 0`, `payment_status = 'paid'`. Does not compute pricing, charge the player, or generate an itemized bill. | Code & Business flow gap | Build dedicated Walk-in POS modal that applies authoritative pricing rates. |
| **B.2 Combined Walk-in Bill (Station + Add-ons + Chow)** | **Not implemented** | None (separate customer-only booking and cart drawers exist) | Staff cannot create a unified walk-in cart containing gaming time, extra controllers/wheels, and food items in one bill. | Staff must ask customer to use website, or manually navigate two separate customer interfaces. | Code issue | Implement unified Walk-in POS terminal in Admin control center. |
| **B.3 Authorized Staff Discounts & Promo Codes** | **Partially implemented** | `src/services/offersService.ts`, `promotions` table | Customer can apply promo code during online booking. | Staff has no mechanism at counter to apply authorized owner discounts (e.g. ₹20 off, 10% student discount) with audit reason. | Code & Schema issue | Add `discount_amount` and `discount_reason` fields to walk-in creation flow. |
| **B.4 Counter Payment Method Tracking** | **Not implemented** | `public.orders`, `public.bookings` | Orders record `payment_status: 'unpaid' \| 'paid'`, but do not record method (`cash`, `counter_upi`, `card_swipe`). | Cannot distinguish counter cash from digital UPI payments for cash drawer reconciliation. | Schema & Code gap | Add `payment_method` enum (`cash`, `upi_counter`, `card`, `razorpay_online`) to orders & bookings. |
| **B.5 Counter Receipt Issuance** | **Partially implemented** | `src/features/booking/BookingConfirmedPass.tsx`, `src/features/checkin/StaffCheckInView.tsx` | Displays on-screen confirmation card with booking/order code. | No thermal receipt print format (80mm/58mm), printable invoice view, or digital pass SMS dispatch. | Code issue | Add `@media print` thermal receipt component and "Print Slip" button. |
| **B.6 Counter Refunds & Void Transactions** | **Not implemented** | `supabase/migrations/20261007000004_tickets_and_checkins.sql` (`cancel_pending_booking`) | Only customer pending bookings can be cancelled before payment. | No staff refund or void mechanism for completed counter walk-in bills. | Business policy & Code gap | Define refund policy; create `void_transaction` RPC with manager role check. |

---

### Area C: Live Station and Session Management

| Feature / Capability | Status | Relevant Files & Database Objects | Current Implementation | Missing / Risky Elements | Gap Classification | Demo-Readiness Requirements |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **C.1 Station Inventory & Bay Configuration** | **Implemented and verified** | `src/pages/admin/AdminStationsPage.tsx`, `src/services/adminService.ts`, `src/services/stationsService.ts`, `stations` table | Full CRUD: view bays by category, add bay, update display order, hardware notes, toggle active, set status (`available`, `maintenance`). | None. Clean, verified implementation. | Verified | Ready for demo once initial bays are registered. |
| **C.2 QR Pass Validation & Station Allocation** | **Implemented and verified** | `src/pages/StaffCheckInPage.tsx`, `src/features/checkin/StaffCheckInView.tsx`, `src/services/checkInService.ts`, `redeem_digital_ticket` RPC | Scans QR or reference, validates CSPRNG token hash, locks station `FOR UPDATE`, checks GiST overlap, updates station to `occupied`, records check-in. | Fully verified against double-redemption, replay attacks, and unauthenticated callers. | Verified | Ready for demo. |
| **C.3 Session Extension Availability Check** | **Implemented and verified** | `src/pages/admin/AdminBookingsPage.tsx` (lines 218–301), `src/services/adminService.ts` (`checkExtensionAvailability`), `SessionExtensionModal.tsx` | Verifies whether +30m or +60m extension conflicts with upcoming bookings on the target bay. | None; returns conflict status and time boundary. | Verified | Ready for demo. |
| **C.4 Active Session Checkout & Station Release** | **Not implemented** | `supabase/migrations/20261007000001_initial_schema.sql` (column `bookings.check_out_time` exists) | **CRITICAL GAP:** No RPC or UI action exists to complete a session, record `check_out_time`, mark `check_ins.status = 'completed'`, and reset `stations.status = 'available'`. | Once a station is occupied, it remains occupied permanently in the database. Staff must manually toggle it in Station settings. | **Critical Code & Schema RPC Gap** | **MUST IMPLEMENT:** `checkout_session` RPC and "End Session / Check-Out" button on Live Station screen. |
| **C.5 Overdue Session Detection & Timers** | **Not implemented** | None | Absent across all services and pages. | Staff has no alert when a player's scheduled booking window expires. | Code issue | Add real-time timer calculating `now() - end_time` and visual overdue warning badge. |
| **C.6 Mid-Session Station Swap / Relocation** | **Not implemented** | `business_settings.checkin_rules.allow_station_swap_at_checkin` (flagged `[TO BE CONFIRMED BY CLIENT]`) | Flag exists in business settings, but no procedure or UI exists to reassign an active session from Bay 1 to Bay 2. | Cannot handle real lounge scenarios (e.g., TV display malfunction requiring moving players to adjacent pod). | Code issue | Implement `transfer_station_session` RPC with GiST overlap check on target bay. |

---

### Area D: Daily Closing and Reconciliation

| Feature / Capability | Status | Relevant Files & Database Objects | Current Implementation | Missing / Risky Elements | Gap Classification | Demo-Readiness Requirements |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **D.1 Daily Sales Summary Ledger** | **Not implemented** | None | Absent. | No automated summary of total daily revenue, breakdown by product, or guest counts. | Code & Schema gap | Create daily closing summary view/RPC grouping payments by day. |
| **D.2 Cash Drawer & Float Settlement** | **Not implemented** | None | Absent. | No recording of opening cash float, cash collected, cash paid out, or closing drawer count. | Code & Schema gap | Build simple End-of-Day cash reconciliation form for manager closing. |
| **D.3 Online Payment Reconciliation** | **Partially implemented** | `supabase/functions/verify-payment/index.ts`, `supabase/functions/razorpay-webhook/index.ts`, `payment_events` table | Razorpay payment events are logged cryptographically with HMAC verification and idempotency keys. | No administrative reconciliation UI comparing platform recorded payments against gateway payouts or bank settlements. | External & Code gap | Build Admin Payments Ledger view reading from `payment_events`. |
| **D.4 Order & Booking Aggregate Reports** | **Partially implemented** | `public.orders`, `public.bookings` | Individual orders and bookings record financial totals and timestamps accurately. | No reporting query or screen aggregates these into daily or shift totals. | Code issue | Add shift/daily filter queries in admin service. |
| **D.5 Day-End Shift Handover & Closing Report** | **Not implemented** | None | Absent. | Staff cannot generate or print a signed closing report at midnight. | Code issue | Create "Daily Closing Report" page with printable summary. |
| **D.6 Administrative Security Audit Trail** | **Implemented and verified** | `src/pages/admin/AdminAuditPage.tsx`, `src/services/adminService.ts` (`fetchAuditLogs`), `public.audit_logs` | Immutable audit log captures station modifications, price updates, manual slot overrides, and kitchen status transitions. | Fully verified with actor identity and JSON details. | Verified | Ready for demo. |

---

### Area E: Inventory and Stock Management

| Feature / Capability | Status | Relevant Files & Database Objects | Current Implementation | Missing / Risky Elements | Gap Classification | Demo-Readiness Requirements |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **E.1 Menu Availability Toggling (Sold Out / In Stock)** | **Implemented and verified** | `src/pages/admin/AdminMenuPage.tsx` (lines 52–69), `src/services/menuService.ts` (`updateMenuItemAvailability`), `menu_items.is_available` | Toggling updates database immediately. Sold out items are visually flagged in Food catalog and rejected in `createCustomerOrder`. | None. Fully functional. | Verified | Ready for demo. |
| **E.2 Menu Catalog Pricing Control** | **Implemented and verified** | `src/pages/admin/AdminMenuPage.tsx` (lines 71–98), `src/services/menuService.ts` (`updateMenuItemPrice`), `menu_items.price` | Staff can update catalog item price. Existing orders retain historical snapshotted prices. | None. Fully functional. | Verified | Ready for demo. |
| **E.3 Raw Ingredient & Product Stock Tracking** | **Not implemented** | None | Absent. In strict compliance with Rule 4 & 5, ingredient quantities and costs have not been fabricated. | No raw ingredient tables (e.g. burger buns, paneer, chicken, syrups, soda cans). | Business data dependency | Owner decision: Confirm whether ESPL requires raw ingredient tracking or simply dish-level availability. |
| **E.4 Recipe Depletion & Consumption** | **Not implemented** | None | Absent. | Orders do not decrement ingredient quantities. | Business data dependency | Requires recipe BOM (Bill of Materials) from client. |
| **E.5 Low-Stock Warnings & Reorder Thresholds** | **Not implemented** | None | Absent. | No stock count to warn against. | Code & Schema gap | Implement if client opts for ingredient tracking. |
| **E.6 Wastage & Spoilage Logging** | **Not implemented** | None | Absent. | No kitchen shrinkage or expired product logging. | Business flow gap | Create simple kitchen shrinkage log table if required by owner. |

---

### Area F: Staff Roles, Permissions and Audit Logs

| Feature / Capability | Status | Relevant Files & Database Objects | Current Implementation | Missing / Risky Elements | Gap Classification | Demo-Readiness Requirements |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **F.1 Multi-Tier Role Hierarchy in Schema** | **Implemented and verified** | `supabase/migrations/20261007000001_initial_schema.sql` (lines 35–42), `types/database.types.ts` | Schema defines strict role enum: `'customer'`, `'staff'`, `'kitchen'`, `'manager'`, `'admin'`, `'owner'`. | Clean, typed role definitions. | Verified | Ready for demo. |
| **F.2 Database RLS Security Enforcement** | **Implemented and verified** | Migrations 01, 04, 07, 08, 09, 10, 11, `public.is_staff_or_admin()` | Row Level Security enforced at database engine layer. Anonymous and customer tokens strictly rejected from administrative tables and procedures. | Verified across 363 automated tests. | Verified | Ready for demo. |
| **F.3 Client-Side Route & Navigation Gating** | **Implemented and verified** | `src/components/admin/AdminRouteGuard.tsx`, `src/layouts/AdminLayout.tsx` | Unauthenticated users prompted to log in; customer role triggers 403 Forbidden alert; sidebar navigation dynamically filters modules based on role. | Verified. | Verified | Ready for demo. |
| **F.4 Kitchen Display System (KDS) PII Isolation** | **Implemented and verified** | `src/pages/KitchenPage.tsx`, `src/services/orderService.ts` (`fetchKitchenOperationalQueue`) | Kitchen staff only see order codes, bay/pickup location, dish names, quantities, and preparation notes. Customer financial history, phone numbers, and XP are hidden. | Verified. | Verified | Ready for demo. |
| **F.5 Immutable Operational Audit Logging** | **Implemented and verified** | `src/pages/admin/AdminAuditPage.tsx`, `src/services/adminService.ts` (`logAdminAction`, `fetchAuditLogs`), `public.audit_logs` | Logs admin mutations with actor ID, action name, resource, and JSON payload. | Fully functional. | Verified | Ready for demo. |
| **F.6 Staff User Account Management** | **Not implemented** | None | No admin UI exists to invite staff, assign roles, reset staff passwords, or deactivate former employees. Roles must be edited directly in Supabase table editor. | Operational risk if owner cannot manage staff accounts from the UI. | Code issue | Build Staff Management tab under Admin Settings to list and assign staff roles. |

---

### Area G: WhatsApp and Notification Automation

| Feature / Capability | Status | Relevant Files & Database Objects | Current Implementation | Missing / Risky Elements | Gap Classification | Demo-Readiness Requirements |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **G.1 Notification Architecture & Outbox Schema** | **Implemented and verified** | `supabase/migrations/20261011000011_notification_outbox_preferences.sql` (Migration 11) | Tables `notification_preferences`, `notification_templates`, `notification_outbox`, `notification_logs` deployed to live Supabase cluster `ecjxhqwncgdayuyxjafh`. Includes `enqueue_notification`, consent, and opt-out RPCs. | Verified on live database during Phase 8.16B. | Verified | Ready for demo (in preview mode). |
| **G.2 Outbox Dispatch Worker Edge Function** | **Implemented but not sufficiently verified** | `supabase/functions/process-notification-outbox/index.ts`, `_shared/provider.ts`, `_shared/config.ts` | Deno Edge Function with worker secret authentication, exponential retry backoff, mock provider, and delivery logging. Includes fallback queries if queue RPCs are absent. | Verified locally across 363 tests; live deployment withheld until authorized. | Deployment pending | Can demo locally using Mock Notification Provider. |
| **G.3 WhatsApp Webhook Edge Function** | **Implemented but not sufficiently verified** | `supabase/functions/whatsapp-webhook/index.ts`, `_shared/crypto.ts` | Handles Meta GET verification (`hub.challenge`), validates HMAC-SHA256 signatures, resolves monotonic status updates (`sent` < `delivered` < `read`), processes customer opt-out keywords ('STOP'). | Verified locally across automated tests. | Deployment pending | Verified locally. Live webhook requires Meta public URL. |
| **G.4 Candidate Migration 12 (Queue & Webhook RPCs)** | **Partially implemented** | `docs/candidate_migration_12_notification_queue_rpc.sql` | Contains atomic `dequeue_notifications_batch` (`FOR UPDATE SKIP LOCKED`), `update_notification_outbox_status`, `record_notification_delivery_event`, and `purge_old_notification_outbox`. | Prepared as candidate script, but **NOT deployed to live database**. Edge Functions currently fall back to direct queries. | Database deployment gap | Deploy Candidate Migration 12 when owner authorizes Edge Function release. |
| **G.5 Notification Templates Production Approval** | **Blocked by an external dependency** | Migration 11 seed records (`booking_confirmed`, `session_reminder_30m`, `session_extension_confirmed`, `payment_reminder`) | Seeded in database with `status = 'draft'`. | WhatsApp Business API prohibits sending unapproved HSM templates to customers outside the 24-hour service window. | External Meta approval | Requires owner Meta Business Manager submission. Demo uses mock provider. |
| **G.6 WhatsApp Business Account (WABA) Credentials** | **Blocked by an external dependency** | `.env.example` | Code is configured to read `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`. | Real credentials do not exist in project environment (respecting Rule 3). | External business dependency | Parked until owner completes Meta Business Verification. |

---

### Area H: Business Analytics

| Feature / Capability | Status | Relevant Files & Database Objects | Current Implementation | Missing / Risky Elements | Gap Classification | Demo-Readiness Requirements |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **H.1 Real-Data Operational KPI Cards** | **Partially implemented** | `src/pages/admin/AdminDashboardPage.tsx` | Bays configured (0) and Kitchen queue (0) query real database. Bookings and Revenue are hardcoded to 0. | Misleading zero-values rather than dynamic calculation. | Code issue | Wire remaining cards to dynamic queries. |
| **H.2 Dedicated Revenue Analytics Module** | **Not implemented** | `src/layouts/AdminLayout.tsx` (line 124) | Marked as "Prepared Module — Soon" in admin navigation sidebar; non-clickable placeholder. | No routable page, charts, or revenue aggregation services. | Code issue | Build `/admin/analytics` page with daily/weekly revenue graphs. |
| **H.3 Station Bay Utilization Metrics** | **Not implemented** | None | Absent. | Cannot see console utilization rate (% of operating hours booked). | Code & Data issue | Compute utilization formula: `(Total Booked Minutes) / (Total Bay Operational Minutes) * 100`. |
| **H.4 Snack Bar Sales Velocity & Margin Trends** | **Not implemented** | None | Absent. | No breakdown of best-selling food items or peak order times. | Code issue | Query `order_items` grouped by hour and dish. |
| **H.5 Customer Retention & Lifetime Value (LTV)** | **Not implemented** | None | Absent. | No cohort analysis, return rate tracking, or average player spend. | Code issue | Aggregate `bookings` and `orders` grouped by `customer_id`. |
| **H.6 Export to CSV / Excel / PDF Reports** | **Not implemented** | None | Absent. | No export buttons anywhere in admin interface. | Code issue | Add "Export CSV" utility for bookings, orders, and daily ledger. |

---

## 3. Evidence and Relevant Repository Paths

### 3.1 Frontend Routing & Pages
- **Router Configuration:** [src/App.tsx](file:///Users/aryan/Desktop/webd/src/App.tsx)
- **Admin Layout Shell:** [src/layouts/AdminLayout.tsx](file:///Users/aryan/Desktop/webd/src/layouts/AdminLayout.tsx)
- **Admin Dashboard:** [src/pages/admin/AdminDashboardPage.tsx](file:///Users/aryan/Desktop/webd/src/pages/admin/AdminDashboardPage.tsx)
- **Bookings & Manual Overrides:** [src/pages/admin/AdminBookingsPage.tsx](file:///Users/aryan/Desktop/webd/src/pages/admin/AdminBookingsPage.tsx)
- **Physical Station Inventory:** [src/pages/admin/AdminStationsPage.tsx](file:///Users/aryan/Desktop/webd/src/pages/admin/AdminStationsPage.tsx)
- **Pricing Configuration:** [src/pages/admin/AdminPricingPage.tsx](file:///Users/aryan/Desktop/webd/src/pages/admin/AdminPricingPage.tsx)
- **Menu Catalog Management:** [src/pages/admin/AdminMenuPage.tsx](file:///Users/aryan/Desktop/webd/src/pages/admin/AdminMenuPage.tsx)
- **Kitchen Display System (KDS):** [src/pages/KitchenPage.tsx](file:///Users/aryan/Desktop/webd/src/pages/KitchenPage.tsx), [src/pages/admin/AdminKitchenPage.tsx](file:///Users/aryan/Desktop/webd/src/pages/admin/AdminKitchenPage.tsx)
- **Staff Counter Check-In Terminal:** [src/pages/StaffCheckInPage.tsx](file:///Users/aryan/Desktop/webd/src/pages/StaffCheckInPage.tsx), [src/features/checkin/StaffCheckInView.tsx](file:///Users/aryan/Desktop/webd/src/features/checkin/StaffCheckInView.tsx)
- **Customer Account & Loyalty Portal:** [src/pages/account/CustomerAccountPage.tsx](file:///Users/aryan/Desktop/webd/src/pages/account/CustomerAccountPage.tsx)
- **Security & Audit Log Screen:** [src/pages/admin/AdminAuditPage.tsx](file:///Users/aryan/Desktop/webd/src/pages/admin/AdminAuditPage.tsx)
- **Venue & System Settings:** [src/pages/admin/AdminSettingsPage.tsx](file:///Users/aryan/Desktop/webd/src/pages/admin/AdminSettingsPage.tsx)

### 3.2 Services & Business Logic
- **Admin Operations Service:** [src/services/adminService.ts](file:///Users/aryan/Desktop/webd/src/services/adminService.ts)
- **Staff Check-In & Ticket Redemption:** [src/services/checkInService.ts](file:///Users/aryan/Desktop/webd/src/services/checkInService.ts)
- **Food Orders & Kitchen Operations:** [src/services/orderService.ts](file:///Users/aryan/Desktop/webd/src/services/orderService.ts)
- **Menu Catalog Service:** [src/services/menuService.ts](file:///Users/aryan/Desktop/webd/src/services/menuService.ts)
- **Customer Account & Loyalty Service:** [src/services/customerAccountService.ts](file:///Users/aryan/Desktop/webd/src/services/customerAccountService.ts)
- **Tournament Engine & Brackets:** [src/services/tournamentsService.ts](file:///Users/aryan/Desktop/webd/src/services/tournamentsService.ts), [src/services/bracketEngine.ts](file:///Users/aryan/Desktop/webd/src/services/bracketEngine.ts)
- **Station Availability & GiST Engine:** [src/services/availabilityService.ts](file:///Users/aryan/Desktop/webd/src/services/availabilityService.ts), [src/services/bookingDomainService.ts](file:///Users/aryan/Desktop/webd/src/services/bookingDomainService.ts)
- **Authentication & Role Hook:** [src/hooks/useAuth.ts](file:///Users/aryan/Desktop/webd/src/hooks/useAuth.ts), [src/components/admin/AdminRouteGuard.tsx](file:///Users/aryan/Desktop/webd/src/components/admin/AdminRouteGuard.tsx)

### 3.3 Database Migrations & Edge Functions
- **Migration 01 (Foundation Schema):** [supabase/migrations/20261007000001_initial_schema.sql](file:///Users/aryan/Desktop/webd/supabase/migrations/20261007000001_initial_schema.sql)
- **Migration 04 (Tickets & Check-ins):** [supabase/migrations/20261007000004_tickets_and_checkins.sql](file:///Users/aryan/Desktop/webd/supabase/migrations/20261007000004_tickets_and_checkins.sql)
- **Proposed Migration 06 (Station Allocation Concurrency):** [supabase/migrations/20261007000006_station_allocation_concurrency.sql](file:///Users/aryan/Desktop/webd/supabase/migrations/20261007000006_station_allocation_concurrency.sql)
- **Migration 10 (Food Ordering & Kitchen KDS):** [supabase/migrations/20261010000010_food_ordering_kitchen.sql](file:///Users/aryan/Desktop/webd/supabase/migrations/20261010000010_food_ordering_kitchen.sql)
- **Migration 11 (Notification Outbox & Preferences — Deployed):** [supabase/migrations/20261011000011_notification_outbox_preferences.sql](file:///Users/aryan/Desktop/webd/supabase/migrations/20261011000011_notification_outbox_preferences.sql)
- **Candidate Migration 12 (Queue RPCs — Unapplied Proposal):** [docs/candidate_migration_12_notification_queue_rpc.sql](file:///Users/aryan/Desktop/webd/docs/candidate_migration_12_notification_queue_rpc.sql)
- **Edge Functions:**
  - `process-notification-outbox`: [supabase/functions/process-notification-outbox/index.ts](file:///Users/aryan/Desktop/webd/supabase/functions/process-notification-outbox/index.ts)
  - `whatsapp-webhook`: [supabase/functions/whatsapp-webhook/index.ts](file:///Users/aryan/Desktop/webd/supabase/functions/whatsapp-webhook/index.ts)
  - `verify-payment`: [supabase/functions/verify-payment/index.ts](file:///Users/aryan/Desktop/webd/supabase/functions/verify-payment/index.ts)
  - `create-payment-order`: [supabase/functions/create-payment-order/index.ts](file:///Users/aryan/Desktop/webd/supabase/functions/create-payment-order/index.ts)

---

## 4. Security, Data Integrity, and Concurrency Risks

### 4.1 Station Occupancy Deadlock (High Severity)
- **Mechanism:** In `redeem_digital_ticket` (Migration 04 & Proposed Migration 06), checking in a ticket updates `stations.status = 'occupied'` and inserts a record into `check_ins` with `status = 'active'`. Proposed Migration 06 explicitly enforces:
  ```sql
  IF EXISTS (SELECT 1 FROM public.check_ins WHERE station_id = p_station_id AND status = 'active') THEN
      RETURN jsonb_build_object('success', false, 'error_code', 'STATION_OCCUPIED', ...);
  END IF;
  ```
- **Risk:** Because there is **no session checkout procedure or button anywhere in the platform**, once a player checks in, that station remains locked in `occupied` status indefinitely. Any subsequent customer attempting to check in to that station is permanently rejected with `STATION_OCCUPIED`.
- **Mitigation Required:** Implement an atomic `complete_station_session` RPC that sets `check_ins.status = 'completed'`, records `bookings.check_out_time = now()`, and resets `stations.status = 'available'`.

### 4.2 Untracked Cash Revenue & Fraud Risk (Medium Severity)
- **Mechanism:** Staff manual overrides currently insert bookings directly into `bookings` with `payment_status: 'paid'` and `total_amount: 0`. Meanwhile, counter food orders can be marked `served` without recording payment details.
- **Risk:** Without recording counter payment methods (`cash` vs `upi` vs `card`) and linking payments to an authenticated staff actor in a cash drawer ledger, the business has zero defense against cash skimming or unaccounted desk payments.
- **Mitigation Required:** Require staff to record payment method and received amount during walk-in billing.

### 4.3 Notification Worker Queue Concurrency (Medium Severity)
- **Mechanism:** Migration 11 is live, but Candidate Migration 12 (providing `FOR UPDATE SKIP LOCKED` atomic dequeue) has not been applied to production.
- **Risk:** If multiple instances of the `process-notification-outbox` Edge Function run simultaneously under cron/traffic, they rely on application-level row updates (`.update({ status: 'processing' }).in('status', ['pending', 'failed'])`). While Phase 8.17B added `.select('id')` to confirm claimed rows, PostgreSQL-native `FOR UPDATE SKIP LOCKED` in Candidate Migration 12 is necessary for absolute concurrency safety at scale.
- **Mitigation Required:** Apply Candidate Migration 12 when owner authorizes Edge Function deployment.

### 4.4 Discrepancy Between UI Role Gates and Database RLS (Low-to-Medium Severity)
- **Mechanism:** In `AdminLayout.tsx`, navigation items differentiate between `staff`, `manager`, and `admin` (e.g. only `admin` can see Pricing and Venue Settings). However, in database RLS, helper function `public.is_staff_or_admin()` grants broad table access to `staff`, `manager`, `admin`, and `owner` equally.
- **Risk:** A tech-savvy user logged in with a floor `staff` JWT could theoretically send direct Supabase REST API calls to mutate tables where UI buttons are hidden.
- **Mitigation Required:** Align database RLS policies with fine-grained role checks (`public.is_admin_or_owner()`) for sensitive tables such as `pricing_tiers`, `business_settings`, and `promotions`.

---

## 5. Prioritized Implementation Roadmap

To reach complete demo readiness without waiting for owner accounts or KYC credentials, development should proceed in four disciplined phases:

```mermaid
graph TD
    A[Phase 8.18B: Live Station Session Lifecycle & Checkout] --> B[Phase 8.18C: Walk-in POS & Counter Billing Terminal]
    B --> C[Phase 8.18D: Daily Closing, Cash Settlement & Reconciliation]
    C --> D[Phase 8.18E: Owner Dashboard Real Metrics & Analytics]
    D --> E[Phase 8.19: Complete Owner Demonstration & Handover]
    
    style A fill:#00F0FF,stroke:#000,color:#000
    style B fill:#7000FF,stroke:#fff,color:#fff
    style C fill:#00E676,stroke:#000,color:#000
    style D fill:#FFB300,stroke:#000,color:#000
    style E fill:#FF0055,stroke:#fff,color:#fff
```

### Phase 8.18B: Live Station Session Lifecycle & Checkout (Top Priority)
- **Why First:** Solves the critical station deadlock risk. Allows staff to check in players, view active countdown timers, extend ongoing sessions, and check players out cleanly.
- **Scope:**
  1. Create atomic stored procedure `complete_station_session(p_station_id, p_staff_notes)`:
     - Updates `check_ins` row (`status = 'completed'`, `checked_out_at = now()`).
     - Updates `bookings` row (`status = 'completed'`, `check_out_time = now()`).
     - Updates `stations` row (`status = 'available'`).
     - Logs action in `audit_logs`.
  2. Enhance `AdminStationsPage.tsx` and create an "Active Sessions" monitor with live countdown timers and "Check-Out / Free Bay" buttons.
  3. Implement overdue session detection and visual badges.

### Phase 8.18C: Walk-in Billing / Point of Sale (POS) Terminal
- **Why Second:** Enables full end-to-end lounge counter demonstrations without requiring customer mobile phones.
- **Scope:**
  1. Build unified Walk-in POS interface at `/admin/pos` or modal in Bookings.
  2. Select Station Category & Duration (PS5, PS4, Pool — 30m / 1h) with authoritative pricing.
  3. Select peripherals add-ons (Extra Controller ₹30, Steering Wheel ₹50).
  4. Add food & drinks from authoritative menu catalog.
  5. Select Payment Mode: `Cash`, `Counter UPI QR`, `Card Swipe`.
  6. Generate printable counter receipt and instant digital pass.

### Phase 8.18D: Daily Closing, Cash Drawer Settlement & Reconciliation
- **Why Third:** Delivers the exact financial control center an owner expects to see.
- **Scope:**
  1. Build Daily Closing screen at `/admin/closing`.
  2. Aggregate today's sales by category (Gaming, Pool, Add-ons, Food).
  3. Cash Drawer Form: Opening float + Cash collected - Cash payouts = Expected drawer cash.
  4. Compare online payments (`payment_events`) against counter settlements.
  5. One-click "Generate EOD Closing Report" with printable layout.

### Phase 8.18E: Owner Dashboard Real Metrics & Business Analytics
- **Why Fourth:** Transforms the dashboard from static placeholders into a live executive command center.
- **Scope:**
  1. Replace hardcoded 0 in `AdminDashboardPage.tsx` with dynamic queries for Today's Bookings and Settled Revenue.
  2. Add Date Range selector (Today, Yesterday, Last 7 Days, Month).
  3. Build `/admin/analytics` with revenue trends, peak hours chart, and top 5 popular dishes.
  4. Add CSV export button for bookings and daily sales.

---

## 6. Test Suites Needed to Prove Critical Flows

To verify the remaining business operational flows with the same rigor as the existing 363 tests, the following automated test suites should be constructed:

1. **`tests/phase8-18b-station-session-lifecycle.test.js`**:
   - Verify `complete_station_session` releases station to `'available'`.
   - Verify `check_ins.status` transitions from `'active'` to `'completed'`.
   - Verify subsequent ticket check-in succeeds immediately on freed station.
   - Verify unauthorized non-staff callers are rejected.
   - Verify overdue calculation matches `now() > end_time`.

2. **`tests/phase8-18c-walkin-pos-billing.test.js`**:
   - Verify walk-in bill computes authoritative total: Station duration + Add-ons + Food items.
   - Verify client amount tampering is prevented (server recalculates item prices).
   - Verify payment method (`cash`, `upi_counter`, `card`) is recorded.
   - Verify booking and order records link together correctly.
   - Verify GiST schedule conflict prevents double-booking a bay during walk-in creation.

3. **`tests/phase8-18d-daily-closing-reconciliation.test.js`**:
   - Verify daily sales aggregation groups transactions within local IST calendar day.
   - Verify cash drawer math (Opening + Cash Sales - Payouts = Expected).
   - Verify online `payment_events` match settled digital bookings.
   - Verify audit log is generated upon day closing submission.

4. **`tests/phase8-18e-dashboard-metrics-analytics.test.js`**:
   - Verify `fetchTodayBookingsCount` queries database dynamically.
   - Verify `fetchTodaySettledRevenue` aggregates both bookings and food orders.
   - Verify zero-data scenario gracefully displays ₹0 without crashing.
   - Verify date-range parameterization filters historical records correctly.

---

## 7. Deferred Owner Decisions Checklist

The following items are business policy questions that **must NOT be invented by developers or agents**, but presented to the business owner during handover:

- [ ] **Operating Schedule:** Official lounge opening hours, closing hours, last call for gaming bookings, and last kitchen order call (currently marked `[TO BE CONFIRMED BY CLIENT]`).
- [ ] **Counter Discount Policy:** Does staff have authorization to apply counter discounts (e.g., student ID discount, regular player courtesy)? If so, what is the maximum percentage allowed without manager PIN?
- [ ] **Cancellation & Refund Policy:** Under what conditions are walk-in or advance booking refunds permitted (e.g., full refund >2h before, 50% refund >30m before, non-refundable within 30m)?
- [ ] **Raw Ingredient Inventory Requirement:** Does ESPL require granular ingredient tracking (buns, patties, oil, cheese slices) with automated recipe depletion, or is item-level availability toggling (In Stock / Sold Out) sufficient for operations?
- [ ] **Staff Account Roster:** List of official staff names, emails, and initial operational roles (`staff`, `kitchen`, `manager`, `admin`) for venue setup.
- [ ] **Turnover Buffer Window:** Official cleaning/sanitization buffer between gaming sessions (currently defaulted to configurable 10 minutes).
- [ ] **Hardware Bay Naming:** Final names for physical station bays (e.g., "Bay 1 - PS5 OLED Pod", "Bay 2 - PS5 Racing Rig", "Table 1 - Tournament Pool").

---

## 8. External Credentials and Deployment Checklist

The following items are blocked by external business dependencies and must remain parked until owner accounts and live credentials are provided:

- [ ] **Razorpay Production Business Account:**
  - Registered business legal entity KYC submission.
  - Production `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`.
  - Production Webhook secret configuration in Supabase vault.
  - Razorpay route/bank payout configuration.
- [ ] **Meta WhatsApp Business Account (WABA):**
  - Meta Business Manager verification.
  - Phone number registration on WhatsApp Business Cloud API.
  - Production `WHATSAPP_ACCESS_TOKEN` (permanent system user token).
  - Production `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_APP_SECRET`.
  - Meta Template Approval for 4 notification templates (`booking_confirmed`, `session_reminder_30m`, `session_extension_confirmed`, `payment_reminder`).
- [ ] **Custom Domain & SSL Deployment:**
  - Domain DNS records pointed to production hosting.
  - Supabase Edge Functions custom domain / webhook endpoint mapping.
- [ ] **Database Migration 12 Production Execution:**
  - Production review and execution of `docs/candidate_migration_12_notification_queue_rpc.sql` once Edge Functions are ready for live deployment.

---

## 9. Clear Demo-Readiness Criteria for the Completed Website

Before the website is formally demonstrated to the business owner, the following nine operational criteria must be fully satisfied:

1. **Clean Initial Setup (Zero Fabricated Data):**
   - The database contains only verified pricing, verified menu items, and real venue information.
   - At least 4 representative physical station bays are registered via the UI (e.g., PS5 Bay 1, PS5 Bay 2, PS4 Bay 1, Pool Table 1) so booking availability can be demonstrated live.
2. **Customer Booking & Pass Generation:**
   - A tester can book a 1-hour PS5 session with an extra controller add-on on desktop or mobile.
   - Payment modal demonstrates simulated counter or test gateway settlement.
   - High-entropy cryptographic digital pass renders with live QR code.
3. **Counter Check-In & Station Allocation:**
   - Staff navigates to `/staff/checkin`, scans or enters the digital ticket code.
   - System verifies the pass, checks station availability, assigns Bay 1, and marks station `occupied`.
4. **Live Session Monitoring & Checkout:**
   - Station Bay 1 reflects `occupied` on the live dashboard.
   - Staff can view remaining session time.
   - Staff can execute session extension (+30m) or complete checkout, resetting Bay 1 back to `available`.
5. **Walk-in Counter Billing (POS):**
   - Staff can create an instant walk-in session for a customer arriving at the desk.
   - Staff adds an OP Burger & Fries and a steering wheel add-on.
   - System calculates the exact total, records payment as `Cash`, and prints or displays the receipt.
6. **Snack Bar Order & Kitchen Display (KDS):**
   - Food order appears immediately on the Kitchen Display at `/kitchen`.
   - Kitchen staff transitions status from `received` -> `preparing` -> `ready` -> `served`.
   - Zero customer financial PII is exposed on kitchen screens.
7. **End-of-Day Closing & Cash Settlement:**
   - Manager navigates to Daily Closing, reviews total revenue, verifies cash drawer balance against counter receipts, and submits closing summary.
8. **Executive Dashboard Dynamic KPIs:**
   - Admin Dashboard accurately reflects Today's Bookings count, active sessions, kitchen queue, and total revenue.
9. **Zero Runtime Errors & Security Integrity:**
   - Clean browser console (0 unhandled exceptions).
   - Zero exposed private secrets in browser bundles or client network traffic.

---

## 10. List of Claims That Could Not Be Independently Verified

In accordance with strict audit standards, the following repository assertions or third-party states could not be verified from code alone:

1. **Meta WhatsApp Template Approval State:**
   - Migration 11 seeds 4 templates in `draft` status. Whether any templates have been submitted or approved in Meta Business Manager cannot be verified from the codebase.
2. **Physical Floor Plan & Hardware Specifications:**
   - Exact monitor models, audio headsets, and table counts at Shivam Complex, Birsanagar, cannot be verified until the owner registers the physical inventory.
3. **Razorpay Live Merchant Account Status:**
   - Razorpay Edge Functions are written and tested against mocked and test payloads. Live merchant bank account linking and KYC status cannot be verified from repository files.
4. **Official Venue Operating Hours:**
   - Multiple documentation files reference generic hours, but `business_settings` and `AdminSettingsPage` explicitly state hours are unconfirmed by management.
5. **Staff Identity & Personnel Records:**
   - No real staff names, employee IDs, or contact numbers exist in the repository; only test/admin development credentials exist.

---

## 11. Conclusion & Single Best Next Implementation Phase

The ESPL Digital Platform has established a resilient foundation with high security, clean responsive layouts, and zero fake data. The platform is approximately **75% complete toward a full owner demonstration.**

The **single best next implementation phase** is:

### **Phase 8.18B — Live Station Session Lifecycle & Station Checkout Implementation**
- **Objective:** Eliminate the Station Occupancy Deadlock by implementing the atomic `complete_station_session` RPC, active session countdown timers, and the staff checkout interface on `AdminStationsPage` and `AdminDashboardPage`.
- **Why This First:** Resolving station release is an absolute prerequisite before walk-in billing and daily closing can function without data locking.

*Phase 8.18A audit is complete. No application code or database records have been modified.*

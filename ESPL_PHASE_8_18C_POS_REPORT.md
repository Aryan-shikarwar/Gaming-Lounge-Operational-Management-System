# ESPL PHASE 8.18C — WALK-IN POS, MANUAL BOOKING & COUNTER BILLING REPORT

**Project:** ESPL Digital Platform — Esports | Pool Lounge | Snack Bar  
**Physical Address:** 2nd Floor, Shivam Complex, Dhobi Mor, B.Ed. Road, near Vidya Bharati Chinmaya Vidyalaya, Sadhudera, Birsanagar, Jamshedpur, Jharkhand 831004  
**Architectural Baseline:** React 19 + TypeScript + Vite + Tailwind CSS + Supabase (PostgreSQL 16, RLS, Edge Functions)  
**Phase Status:** COMPLETE (Local Implementation & Verification)  
**Execution Date:** October 2026  

---

## 1. Executive Summary & Verdict

### Final Verdict
```
PASS — local implementation and available tests passed; production deployment remains separate
```

In Phase 8.18C, a staff-facing Point of Sale (POS), Manual Booking, and Counter Billing workflow was designed, developed, and verified locally on the ESPL codebase without modifying the live production database or deploying code.

### Core Achievements
1. **Manual Booking Workflow:** Authorized staff can register reservations with server-authoritative rates (PS5: ₹70/₹120, PS4: ₹60/₹100, Pool: ₹100/₹180, Add-ons: Controller ₹30, Steering Wheel ₹50), select stations, choose start times, enter customer details with privacy masking, and enforce slot concurrency safety via database row locks.
2. **Unified Counter POS Interface (`/admin/pos`):** A dual-column counter terminal allowing staff to combine walk-in gaming bay sessions, supported gaming add-ons, and snack bar food items into a single checkout cart with itemized billing and cash change calculation.
3. **Thermal Receipt Generation:** Accessible printable POS receipt modal (`#espl-thermal-receipt`) with formal ESPL branding, receipt numbering (`ESPL-POS-...`), masked phone numbers, itemized breakdown, and browser print action.
4. **Counter Payment Recording:** Authoritative recording of counter payment transactions (`cash`, `counter_upi`, `card`, `unpaid`) with responsible staff tracking (`recorded_by: auth.uid()`), separating counter transactions from gateway webhooks.
5. **Robust Booking Cancellation:** Soft-cancellation workflow requiring staff confirmation and an audit reason, while enforcing strict invariants: active occupied stations (`checked_in`, `in_progress`) cannot be cancelled directly and must undergo session check-out in Station Inventory. Completed sessions cannot be cancelled.
6. **Automated Verification:** 16 new automated tests in `tests/phase8-18c-counter-pos.test.js`. Full regression test suite passing at **398/398 tests**; `npx oxlint .` reports **0 warnings, 0 errors**; `npx tsc -b` succeeds with **zero TypeScript errors**; and `npm run build` generates a clean production bundle.

---

## 2. Strict Scope Boundaries & Compliance

| Scope Rule | Compliance Status | Details |
|---|---|---|
| **Zero Production DB Mutation** | **MET** | Migration 13 authored locally in `supabase/migrations/`; not applied to remote production project `ecjxhqwncgdayuyxjafh`. |
| **Zero Code/Function Deployment** | **MET** | No Edge Functions or frontend code pushed to remote infrastructure. |
| **Zero Fake Business Info** | **MET** | Exact verified pricing and menu items from Rule 5 of `AGENTS.md` used across calculations. Zero fabricated testimonials or inventory. |
| **Zero Client Secret Leakage** | **MET** | No `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_SECRET`, or `WHATSAPP_ACCESS_TOKEN` exposed in client code. |
| **Responsive & Accessible UI** | **MET** | Fully responsive from 320px to 1920px. Modals use semantic `role="dialog"`, `aria-modal="true"`, and `aria-labelledby`. |
| **Daily Closing Phase** | **MET** | Phase 8.18D (Daily Closing & Shift Handover) was not initiated. |

---

## 3. Database Architecture & Proposed Migration 13

### Migration File Details
- **Filename:** `supabase/migrations/20261013000013_counter_pos_manual_booking.sql`
- **SHA-256 Fingerprint:** `0d96ccf116aa55241d94e0b9b35b37581d3f4acf996a1757770ab9ad3629962d`

### Schema Modifications (Non-Destructive)
1. **`public.bookings` Table:**
   - `created_by_staff_id UUID REFERENCES auth.users(id)`: Records staff member who created manual booking.
   - `cancelled_by UUID REFERENCES auth.users(id)`: Audit trail for staff member who cancelled booking.
   - `cancelled_at TIMESTAMPTZ`: Timestamp when cancellation occurred.
2. **`public.payments` Table:**
   - `recorded_by UUID REFERENCES auth.users(id)`: Staff user responsible for counter cash/card/UPI recording.
   - `receipt_number TEXT`: Unique counter receipt number format.
   - `payment_notes TEXT`: Staff notes explaining cash change, UPI reference, or bill adjustment.
3. **`public.orders` Table:**
   - `recorded_by UUID REFERENCES auth.users(id)`: Staff member creating POS food orders.
   - `payment_method TEXT`: Payment method used at counter (`cash`, `counter_upi`, `card`, `unpaid`).

### Stored Procedures Implemented

#### 1. `public.create_manual_booking`
- **Security:** `SECURITY DEFINER`, `SET search_path = public, pg_temp`.
- **Authorization:** Verifies caller has role `'staff'`, `'manager'`, `'admin'`, or `'owner'`.
- **Concurrency Locking:** Locks station row via `SELECT ... FROM public.stations WHERE id = p_station_id FOR UPDATE` to prevent concurrent slot collisions.
- **Overlap Protection:** Checks interval overlap: `(start_time, end_time) OVERLAPS (v_start_time, v_end_time)` for non-cancelled reservations.
- **Authoritative Rates:** Applies verified pricing:
  * PS5: 30m = ₹70, 60m = ₹120
  * PS4: 30m = ₹60, 60m = ₹100
  * Pool: 30m = ₹100, 60m = ₹180
  * Extra Controller: ₹30/unit (max 4)
  * Steering Wheel: ₹50 (PS5 only, rejected on PS4/Pool)
- **Payment Linkage:** If paid at counter, records atomic entry in `public.payments` with `provider = 'counter'`.

#### 2. `public.record_counter_pos_transaction`
- **Atomicity:** Bundles walk-in station session + add-ons + food line items into an atomic transaction.
- **Receipt Sequence:** Generates sequential, unforgeable receipt number `ESPL-POS-YYYYMMDD-XXXX`.
- **Orders & Kitchen Integration:** Inserts food items into `public.orders` and `public.order_items`, automatically feeding into the Kitchen Display System (KDS).
- **Payment Recording:** Creates authoritative ledger row in `public.payments`.

#### 3. `public.cancel_booking`
- **Audit Logging:** Sets `status = 'cancelled'`, `cancellation_reason = p_cancellation_reason`, `cancelled_by = auth.uid()`, and `cancelled_at = now()`.
- **Occupied Bay Protection:** Strictly rejects cancellations if `status IN ('checked_in', 'in_progress')`. Returns error code `ACTIVE_SESSION_CHECKOUT_REQUIRED`, guiding staff to use `checkout_station_session`.
- **Completed Session Protection:** Rejects cancellation if `status = 'completed'` with error code `STATUS_ALREADY_COMPLETED`.
- **Idempotency:** Safely handles repeat cancellation requests without double mutation.

#### 4. `public.get_admin_bookings`
- **Server Ledger:** Returns reservations with station code, category, guest name, masked phone, payment status, and duration for real-time monitoring.

#### 5. Least-Privilege Grants
- Execution revoked from `PUBLIC` and `anon`.
- Granted exclusively to `authenticated` and `service_role`.

---

## 4. Frontend Implementation & Service Layer

### 1. Service Layer Foundation (`src/services/adminService.ts`)
- Added TypeScript interfaces: `AdminBookingItem`, `ManualBookingPayload`, `PosFoodItemPayload`, `PosTransactionPayload`, `PosReceipt`.
- Implemented `calculateAuthoritativeBookingRate`: pure client preview calculation guaranteeing identical math to the backend stored procedure.
- Implemented `fetchAdminBookings`: fetches live reservations ledger via Supabase RPC with graceful fallback.
- Implemented `createManualBooking`: calls `create_manual_booking` RPC.
- Implemented `recordCounterPosTransaction`: calls `record_counter_pos_transaction` RPC.
- Implemented `cancelBooking`: calls `cancel_booking` RPC.

### 2. Unified Counter POS Workbench (`src/pages/admin/AdminPosPage.tsx`)
- **Route:** Registered at `/admin/pos` in `src/App.tsx`.
- **Navigation:** Added to `src/layouts/AdminLayout.tsx` with `ShoppingCart` icon.
- **Left Panel (Workbench):**
  * *Gaming Walk-In Tab:* Experience category selector, bay picker with status indicators, duration toggle (30m / 60m), extra controller stepper (0-4), steering wheel checkbox (enabled only for PS5), and customer details form.
  * *Snack Bar Tab:* Category filters (`All`, `Mains`, `Sides`, `Desserts`), menu item cards with image/badge, price display, and quick `+` / `-` cart controls.
- **Right Panel (Itemized Bill & Settlement):**
  * Real-time itemized order summary separating Gaming Base, Add-ons, and Food items.
  * Subtotals and Grand Total display with currency formatting.
  * Payment method selector: `Cash at Counter`, `Desk UPI QR`, `Card Terminal`, and `Unpaid Tab`.
  * Cash Tendered input with live calculation of change due (`changeDue = cashTendered - grandTotal`).
  * Settlement button triggering atomic backend RPC.

### 3. Thermal Receipt Modal (`src/components/admin/PosReceiptModal.tsx`)
- Accessible modal dialog (`role="dialog"`, `aria-modal="true"`).
- Printable receipt container (`#espl-thermal-receipt`) with 80mm monospace formatting:
  * Physical venue header and contact info.
  * Receipt number and timestamp.
  * Masked customer phone.
  * Itemized line items table.
  * Payment method and settlement status badge.
- Native `window.print()` action for connected thermal receipt printers.
- "New Sale" button resetting workbench state for high-speed counter turnover.

### 4. Admin Bookings & Overrides Page (`src/pages/admin/AdminBookingsPage.tsx`)
- Real Supabase bookings ledger replacing static placeholder.
- Status filter pills (`All Bookings`, `Confirmed`, `Checked In`, `Completed`, `Cancelled`).
- Integrated `CancelBookingModal` on eligible bookings.
- Enhanced "Register Manual Booking / Override" modal with live authoritative rate preview, add-ons, and payment recording.

### 5. Booking Cancellation Dialog (`src/components/admin/CancelBookingModal.tsx`)
- Accessible modal dialog with red warning banner.
- Mandatory cancellation reason input.
- Active session detection: blocks cancelling occupied stations and informs attendant to use Session Check-Out in Station Inventory.
- Completed session detection: blocks cancelling sessions that already completed.

---

## 5. Test Suite & Verification Results

### Test Results Breakdown

```
✔ Phase 8.18C - Test 1: Migration 13 exists with sequential numbering and non-destructive column additions
✔ Phase 8.18C - Test 2: create_manual_booking RPC is hardened with SECURITY DEFINER, search_path, and role validation
✔ Phase 8.18C - Test 3: create_manual_booking validates slot availability with FOR UPDATE row locks
✔ Phase 8.18C - Test 4: record_counter_pos_transaction RPC handles unified gaming + food orders atomically
✔ Phase 8.18C - Test 5: cancel_booking RPC enforces strict state invariants and audit logs
✔ Phase 8.18C - Test 6: Permissions grant execute to authenticated role and revoke from public/anon
✔ Phase 8.18C - Test 7: Authoritative rate calculation matches verified ESPL pricing (AGENTS.md Rule 5)
✔ Phase 8.18C - Test 8: Add-on pricing: Extra Controller ₹30 and Steering Wheel ₹50 (PS5 only)
✔ Phase 8.18C - Test 9: Input boundary sanitization for extra controllers (0 to 4)
✔ Phase 8.18C - Test 10: adminService exports POS and Manual Booking contract methods and types
✔ Phase 8.18C - Test 11: CancelBookingModal implements dialog accessibility semantics and mandatory reason
✔ Phase 8.18C - Test 12: PosReceiptModal implements thermal receipt container and print handler
✔ Phase 8.18C - Test 13: AdminPosPage provides dual workbench, payment methods, and cash change calculation
✔ Phase 8.18C - Test 14: AdminBookingsPage connects real bookings, status filters, and manual override modal
✔ Phase 8.18C - Test 15: App routes and AdminLayout navigation wire up Counter POS page
✔ Phase 8.18C - Test 16: Zero private secrets or service role keys exposed in client code
```

### Full Repository Verification Pipeline
- **Unit & Feature Tests (`npm test`):**
  * Passed: **398 / 398 tests** across all 35 test suites.
  * Failures: **0**.
  * Duration: 6.36 seconds.
- **Linter Check (`npx oxlint .`):**
  * Scanned: 167 files.
  * Result: **0 warnings, 0 errors**.
- **Type Check (`npx tsc -b`):**
  * Result: **0 errors**, strict TypeScript passing.
- **Production Build (`npm run build`):**
  * Built client bundle in 291ms.
  * Artifacts generated cleanly in `dist/`.

---

## 6. Files Created & Modified

| File Path | Action | Description |
|---|---|---|
| `supabase/migrations/20261013000013_counter_pos_manual_booking.sql` | Created | Sequential Migration 13 defining tables, stored procedures, invariants, and grants |
| `src/services/adminService.ts` | Modified | Added POS and manual booking data contracts, pricing logic, and Supabase RPC calls |
| `src/components/admin/PosReceiptModal.tsx` | Created | Thermal receipt dialog with print trigger and itemized details |
| `src/components/admin/CancelBookingModal.tsx` | Created | Cancellation dialog enforcing reason and blocking occupied stations |
| `src/pages/admin/AdminPosPage.tsx` | Created | Counter POS interface supporting walk-in gaming, food cart, and billing |
| `src/pages/admin/AdminBookingsPage.tsx` | Modified | Connected live reservations ledger, cancel modal, and live rate preview |
| `src/App.tsx` | Modified | Registered `/admin/pos` route |
| `src/layouts/AdminLayout.tsx` | Modified | Added "Counter POS & Billing" navigation entry |
| `tests/phase8-18c-counter-pos.test.js` | Created | Comprehensive automated test suite for Phase 8.18C |
| `ESPL_PHASE_8_18C_POS_REPORT.md` | Created | Root phase completion report |
| `docs/ESPL_PHASE_8_18C_POS_REPORT.md` | Created | Synchronized documentation phase report |

---

## 7. Security Controls & RLS Least Privilege

1. **Server-Authoritative Pricing:** Price calculations are validated and enforced by PostgreSQL functions, preventing client-side tampering with rates or totals.
2. **`SECURITY DEFINER` Hardening:** Functions specify `SET search_path = public, pg_temp` to mitigate search path hijacking.
3. **Role-Based Execution Verification:** Functions verify the executing user's role in `public.profiles` (`'staff'`, `'manager'`, `'admin'`, `'owner'`), rejecting unauthorized calls at the database engine level.
4. **Row-Level Concurrency Locks:** Stations are locked using `SELECT ... FOR UPDATE` during manual booking and POS creation, guaranteeing two simultaneous walk-ins cannot claim the same slot.
5. **No Secret Leakage:** No backend service role keys or payment gateway secrets exist in the frontend code or browser bundle.

---

## 8. Unresolved Gaps & Owner Decisions (Non-Blocking)

The following items are business-dependent and should be reviewed with the venue owner during site commissioning:
1. **Physical Thermal Printer Model:** The receipt modal utilizes CSS `@media print` with monospace 80mm layout. If ESPL opts for USB/Bluetooth ESC/POS thermal printers (e.g. Epson TM-T82 or TVS), an ESC/POS printer bridge can be configured.
2. **Physical Cash Drawer Triggers:** Automatic kick-out pulse for cash drawers upon receipt print can be configured via printer drivers.
3. **Desk UPI QR Standee:** Confirm whether the desk uses a static printed UPI QR or dynamic UPI payment terminal. The POS currently records "Desk UPI" and allows staff to capture transaction references.
4. **Production Migration Deployment:** Migration 13 is prepared, idempotent, and fingerprinted, awaiting formal deployment authorization to the production Supabase instance.

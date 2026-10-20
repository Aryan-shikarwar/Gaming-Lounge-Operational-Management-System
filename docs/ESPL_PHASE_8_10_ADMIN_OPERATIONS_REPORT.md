# ESPL — PHASE 8.10 — ADMIN OPERATIONS & BUSINESS CONTROL CENTER REPORT

**Project:** ESPL — Esports | Pool Lounge | Snack Bar  
**Physical Address:** 2nd Floor, Shivam Complex, Dhobi Mor, B.Ed. Road, near Vidya Bharati Chinmaya Vidyalaya, Sadhudera, Birsanagar, Jamshedpur, Jharkhand 831004  
**Date:** October 8, 2026  
**Status:** READY FOR NEXT PHASE  

---

## Executive Summary

Phase 8.10 establishes the foundation of the **ESPL Digital Business Operating System (Admin Operations & Business Control Center)**. ESPL is designed not merely as a customer booking website, but as a comprehensive operating system unifying:
1. Customer Website & Dynamic Booking Engine
2. Counter Staff Operations & QR Check-In Dispatch
3. Kitchen Display System (KDS) & Order Pipeline
4. Owner/Admin Business Configuration & Overrides
5. Concurrency Enforcement & Immutable Security Auditing

In strict adherence to project directives:
- **Zero Production Mutations:** Physical stations count in the live Mumbai Supabase database remains exactly **0**. No fake stations, bookings, orders, or analytics were seeded or fabricated.
- **Zero Unapproved Migrations:** No migrations were automatically applied to production. Identified schema expansions are cleanly documented as recommendations for a future migration.
- **Historical Price Preservation:** The snapshot price architecture guarantees that past reservations and fulfilled orders retain their original booked amounts, even when catalog rates are modified.
- **Authoritative Concurrency Protection:** Manual slot overrides (`MANUAL_BOOKING`, `TECHNICAL_BLOCK`, `MAINTENANCE`) and future session extensions strictly participate in interval conflict detection and cannot overwrite booked sessions.
- **Razorpay Remained Parked:** No payment gateways were activated; Edge Functions remain undeployed.
- **Test Suite Perfection:** **188 / 188 tests passing** (100% success rate: 25 new tests A–Y + 163 regression tests).
- **Tooling Verification:** TypeScript: 0 errors; Oxlint: 0 warnings, 0 errors; Production Build: Clean.

---

## 1. Repository Audit

Before implementing admin controls, an audit of the application structure was executed:
- **Routing Baseline (`src/App.tsx`):** Customer routes (`/`, `/games`, `/pricing`, `/food`, `/tournaments`, `/rewards`, `/membership`, `/about`, `/contact`, `/book`, `/staff/checkin`) are now augmented with the nested `/admin/*` operations tree managed under `AdminLayout` and gated by `AdminRouteGuard`.
- **Authentication & Authorization (`src/hooks/useAuth.ts`):** Real-time session listener bound to Supabase Auth (`getSession()` and `onAuthStateChange()`), fetching profile rows from `public.profiles`. Exposes `role`, `isStaff`, `isAdmin`, `isAuthenticated`.
- **Existing Operations (`src/features/checkin/`):** Staff QR scanning and manual code entry implemented in Phase 8.9 are now interconnected with the admin control shell via quick counter dispatch navigation links.
- **Service Layer (`src/services/`):** Unified `adminService.ts` was introduced alongside existing domain services (`bookingDomainService.ts`, `checkInService.ts`, `menuService.ts`).

---

## 2. Live Database Schema Audit

A live audit of the Supabase Mumbai production database was performed via read-only inspection. The contracts are verified as follows:

| Table | Status in Production | Row Count | Live Check Constraints & Columns |
|---|---|---|---|
| `public.stations` | LIVE (Migration 01) | 0 | `id`, `category_id`, `station_code` (UNIQUE), `name`, `hardware_notes`, `display_order`, `status` (`available`, `occupied`, `reserved`, `maintenance`, `offline`), `is_active` |
| `public.pricing_tiers` | LIVE (Migration 01) | 6 | `id`, `category_id`, `duration_minutes`, `base_price`, `is_peak_rate`, `is_active` |
| `public.station_addons` | LIVE (Migration 01) | 2 | `id`, `name`, `price`, `is_active` (Extra Controller ₹30, Steering Wheel ₹50) |
| `public.bookings` | LIVE (Migration 01 & 06) | 0 | `booking_code`, `station_id`, `start_time`, `end_time`, `base_station_amount`, `total_amount`, `status`, `payment_status`. Protected by GiST exclusion constraint `no_overlapping_active_bookings`. |
| `public.orders` | LIVE (Migration 01) | 0 | `order_code`, `booking_id`, `station_id`, `status` (`received`, `preparing`, `ready`, `served`, `cancelled`), `total_amount` |
| `public.order_items` | LIVE (Migration 01) | 0 | `order_id`, `menu_item_id`, `quantity`, `unit_price` (Snapshot price) |
| `public.audit_logs` | LIVE (Migration 01) | 0 | `actor_id`, `action`, `resource_type`, `resource_id`, `details`, `created_at`. RLS enables admin SELECT and staff INSERT only. |
| `public.profiles` | LIVE (Migration 01) | 0 | `id`, `role` (`CHECK (role IN ('customer', 'staff', 'manager', 'admin'))`) |

### Key Schema Findings:
1. **Games Catalog:** No `public.games` table exists in the database. Games are currently stored in `src/config/esplData.ts` as verified client data (`ESPL_SUPPORTED_TITLES`). In `adminService.ts`, games management is abstracted to provide a database-ready interface while falling back safely to the authoritative config.
2. **Role Enumeration:** The live database check constraint on `profiles.role` accepts `('customer', 'staff', 'manager', 'admin')`. The conceptual role `'owner'` maps directly to `'admin'`, and `'kitchen'` operates within operational boundaries. A proposed migration is documented below.

---

## 3. Admin Application Shell Architecture

The Admin Panel is housed in `src/layouts/AdminLayout.tsx` with routing registered in `src/App.tsx`.

### Route Structure:
- `/admin` &rarr; Redirects to `/admin/dashboard`
- `/admin/dashboard` &rarr; Operational overview, station availability, kitchen metrics, and live booking counts.
- `/admin/bookings` &rarr; Live booking oversight, manual walk-in creation, technical outage blocks, scheduled maintenance, and session extension feasibility checker.
- `/admin/stations` &rarr; Physical station inventory, station bay creation, status changes, and activation toggling.
- `/admin/pricing` &rarr; Console duration pricing, peripheral add-ons, and rate adjustments with historical preservation guarantees.
- `/admin/menu` &rarr; Gamer Chow snack bar catalog, live availability toggles (Available / Sold Out), and snapshot integrity monitors.
- `/admin/kitchen` &rarr; Kitchen Display System (KDS) queue with preparation stage progression (`received` &rarr; `preparing` &rarr; `ready` &rarr; `served`).
- `/admin/games` &rarr; Lounge entertainment catalog, platform filtering (PS5 / PS4), and feature highlights.
- `/admin/settings` &rarr; Venue identity, confirmed physical address, unconfirmed client settings status (`[TO BE CONFIRMED BY CLIENT]`), and operational parameters.
- `/admin/audit` &rarr; Immutable security ledger viewing administrative mutation logs from `public.audit_logs`.

### Prepared Module Slots (Future Expansion):
The sidebar contains reserved navigation slots marked `Soon` for future phases:
- `/admin/customers` (CRM)
- `/admin/tournaments` (Tournament brackets & registrations)
- `/admin/offers` (Promotions & dynamic discount codes)
- `/admin/rewards` (Loyalty XP tiers & redemptions)
- `/admin/memberships` (VIP passes & subscriptions)
- `/admin/analytics` (Revenue analytics & footfall reporting)

---

## 4. Role-Based Access Control (RBAC)

RBAC is enforced both on the client via `AdminRouteGuard.tsx` and authoritatively at the database level via Supabase RLS policies.

### Guard Enforcement Matrix:
```
[User Request]
       │
       ▼
Authenticated? ─── NO ───► [Staff Login Required Screen]
       │
      YES
       │
       ▼
Role === 'customer'? ─── YES ───► [403 — Access Forbidden Screen]
       │
      NO (Staff/Manager/Admin)
       │
       ▼
Sub-Module Authorized? ─── NO ───► [Restricted Module Screen]
       │
      YES
       │
       ▼
[Render Admin Module Workspace]
```

### Role Capabilities:
| Role | Dashboard | Bookings / Overrides | Stations | Games | Menu | Kitchen (KDS) | Pricing | Settings | Audit Log |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **Owner / Admin** | Full | Full | Full | Full | Full | Full | Full | Full | Full |
| **Manager** | Full | Full | Full | Full | Full | Full | Read-Only | Read-Only | Read-Only |
| **Staff** | Full | Full | Status/Toggle | View | View | View | No Access | No Access | No Access |
| **Kitchen** | No Access | No Access | No Access | No Access | No Access | Full (Isolated) | No Access | No Access | No Access |
| **Customer** | 403 Forbidden | 403 Forbidden | 403 Forbidden | 403 Forbidden | 403 Forbidden | 403 Forbidden | 403 Forbidden | 403 Forbidden | 403 Forbidden |

---

## 5. Physical Station Management

Managed via `AdminStationsPage.tsx` and `adminService.ts`:
- **Inventory Display:** Lists physical stations dynamically grouped by category (PlayStation 5, PlayStation 4, Tournament Pool).
- **Zero-Data State:** Correctly displays `"No stations configured yet"` with guidance on provisioning physical bays. Does not seed fictitious stations.
- **Station Creation:** Authorized admins can register bays by specifying `stationCode` (e.g., `PS5-01`), `name` (e.g., `PS5 Pro Bay 1`), `categoryId`, and optional `hardwareNotes`.
- **Status Lifecycle:** Authoritative station statuses (`available`, `occupied`, `reserved`, `maintenance`, `offline`).
- **Non-Destructive Integrity:** Stations cannot be deleted via destructive SQL `DELETE`. Instead, admins toggle `is_active` (`toggleStationActive`), preserving historical booking and audit foreign keys.

---

## 6. Station Availability & Operational Concurrency

Station operational status is never fabricated on the frontend. It is derived directly from database records:
- An active station with no overlapping reservation or check-in is `available`.
- During an ongoing checked-in session, status transitions to `occupied`.
- Stations with an upcoming reservation within the slot window show `reserved`.
- Stations under repair are flagged `maintenance` or `offline`.
- Inactive stations (`is_active: false`) are excluded from customer-facing booking capacity in `get_category_slot_availability`.

---

## 7. Business Configuration Architecture

Configurable lounge properties are displayed in `AdminSettingsPage.tsx`:
- **Authoritative Verified Address:**
  `2nd Floor, Shivam Complex, Dhobi Mor, B.Ed. Road, near Vidya Bharati Chinmaya Vidyalaya, Sadhudera, Birsanagar, Jamshedpur, Jharkhand 831004`
- **Client Unconfirmed Attributes:**
  Opening hours, support telephone, and official contact email are explicitly labeled `[TO BE CONFIRMED BY CLIENT]`. Zero values are invented.
- **Operating Rules:** Check-in arrival window (grace period) and extension pricing are marked as requiring client confirmation before database activation.

---

## 8. Pricing Management & Historical Price Preservation

Managed in `AdminPricingPage.tsx` and `adminService.ts`:
- **Current Authoritative Rates Verified:**
  - PS5 Gaming: 30m ₹70 | 1h ₹120
  - PS4 Gaming: 30m ₹60 | 1h ₹100
  - Tournament Pool: 30m ₹100 | 1h ₹180
  - Extra Controller Add-On: ₹30
  - Steering Wheel Rig Add-On: ₹50
- **Historical Price Invariant:**
  When an admin modifies `base_price` for a tier in `public.pricing_tiers`, the update applies strictly to future reservations. All past reservations maintain their immutable historical snapshot in `public.bookings.base_station_amount` and `public.bookings.total_amount`.
- **Confirmation Requirement:** Modifying any price tier requires explicit administrative confirmation via checkbox (`"I confirm this price update applies to future bookings only."`) before the update is committed.

---

## 9. Games & Experiences Management

Managed in `AdminGamesPage.tsx`:
- Displays the lounge's 8 verified titles across PS5, PS4, and steering wheel rigs (EA FC 24, Tekken 8, Mortal Kombat 1, Gran Turismo 7, Marvel's Spider-Man 2, WWE 2K24, GTA V, God of War Ragnarök).
- Platform filtering (PS5 / PS4 / All).
- Safe CRUD abstractions in `adminService.ts` (`createAdminGame`, `updateAdminGame`, `archiveAdminGame`). Destructive hard-deletes are forbidden in favor of non-destructive archiving.

---

## 10. Menu & Gamer Chow Management

Managed in `AdminMenuPage.tsx`:
- Catalog covers 12 verified menu items (Mains: Respawn Burger & Fries, OP Burger & Fries, Level-Up Momo, MVP Momo, XP Roll, Power-Up Roll, Skewer Strike, Custom Loadouts; Sides: Noob Fries, Rage Quit Fries; Desserts: Game Over Brownie, Final Boss).
- Live stock availability toggles (`AVAILABLE` vs `SOLDOUT`).
- Snapshot price guarantee: Order items snapshot unit price into `public.order_items.unit_price`. Modifying menu prices never retroactively alters fulfilled orders or active kitchen tickets.

---

## 11. Manual Booking & Operational Override Architecture

Real-world operations require handling walk-ins, phone bookings, Instagram inquiries, technical outages, and scheduled table maintenance without compromising the booking engine.

Implemented in `AdminBookingsPage.tsx` and `adminService.ts`:
- **Override Types:**
  1. `MANUAL_BOOKING` &rarr; Walk-in or phone customer reservation.
  2. `TECHNICAL_BLOCK` &rarr; Console firmware update, HDMI cable failure, or network outage.
  3. `MAINTENANCE` &rarr; Pool table re-felting, cue repair, or deep cleaning.
- **Conflict Checking:** Overrides are subject to database overlap checks:
  ```ts
  .from('bookings')
  .select('*', { count: 'exact', head: true })
  .eq('station_id', payload.stationId)
  .not('status', 'in', '("cancelled","no_show","expired")')
  .lt('start_time', end.toISOString())
  .gt('end_time', start.toISOString());
  ```
- **Zero Silent Overwrite:** If a customer has an existing confirmed booking from 19:00 to 20:00 on PS5-01, an admin attempting a manual override or tech block from 19:30 to 20:30 on PS5-01 is rejected with a conflict error.

---

## 12. Session Extension Architecture

A common lounge scenario is customer in-session time extension (e.g., "+30 minutes").

Implemented in `adminService.ts` (`checkExtensionAvailability`):
1. Evaluates `proposedEndTime = currentEndTime + extensionMinutes`.
2. Checks for any conflicting booking on that station where `start_time < proposedEndTime` and `end_time > currentEndTime`.
3. If no conflict exists, returns `{ isAvailable: true, proposedEndTime }`.
4. If a conflict exists (another player has booked the subsequent slot), returns `{ isAvailable: false, message: 'Next booking starts before extension end time.' }`.
5. Payment integration remains parked until Razorpay credentials are finalized.

---

## 13. Kitchen Display System (KDS) Architecture

The kitchen panel is isolated in `AdminKitchenPage.tsx`:
- Dedicated for chefs and kitchen staff.
- Exposes order code, destination (`stationName` or `Counter Pickup`), ordered items with quantities and special notes, order timestamp, and status.
- State pipeline: `received` &rarr; `preparing` &rarr; `ready` &rarr; `served`.
- Auto-refreshes every 30 seconds for live kitchen monitor operation.
- **Role Isolation:** Kitchen staff cannot view revenue metrics, customer phone numbers, booking financial logs, pricing tiers, or venue settings.

---

## 14. Audit Logging Architecture

Every administrative mutation invokes `logAdminAction`:
```ts
await db.from('audit_logs').insert({
  actor_id: actorId,
  action,
  resource_type: resourceType,
  resource_id: resourceId,
  details,
  created_at: new Date().toISOString()
});
```
- Actions logged: station creation, status updates, price changes, manual overrides, kitchen stage transitions, game catalog updates.
- Security: Protected by Supabase RLS. Only `is_admin()` can SELECT; only `is_staff_or_admin()` can INSERT. Ordinary customers cannot read or forge audit records.
- Displayed in `AdminAuditPage.tsx` with actor email, action tag, affected resource, and payload details.

---

## 15. Security Review

| Boundary | Mechanism | Verification Status |
|---|---|---|
| Admin Route Access | `AdminRouteGuard.tsx` + `useAuth` | Verified: Customers receive 403 Forbidden |
| Unauthenticated Access | `AdminRouteGuard.tsx` | Verified: Gated with Staff Login Required |
| Kitchen Role Isolation | `AdminLayout.tsx` | Verified: Chef view isolated to `/admin/kitchen` |
| Secrets Exposure | Static codebase and bundle scan | Clean: 0 secrets (`SERVICE_ROLE_KEY`, `RAZORPAY_KEY_SECRET`) in client code |
| Historical Price Preservation | DB schema snapshot columns + UI confirmation | Verified: Past bookings/orders immutable |
| Station Overlap Protection | GiST exclusion constraint + service layer checks | Verified: Overlapping overrides rejected |
| Production DB Integrity | Read-only verification | Verified: 0 fake rows, 0 fake stations |

---

## 16. Automated Test Results

The test suite was executed via Node.js native test runner: `npm test`.

### Test Summary:
- **Total Tests Executed:** 188
- **Total Tests Passed:** 188 (100%)
- **Total Tests Failed:** 0
- **Duration:** ~1.3 seconds

### Phase 8.10 Test Scenarios Verified (Tests A through Y):
- **Test A:** Admin Route Guard requires authentication
- **Test B:** Owner and Admin have authorized access to business controls
- **Test C:** Customers are strictly forbidden from Admin Panel (403)
- **Test D:** Admin layout filters navigation items based on active role
- **Test E:** Station creation requires strict code format and category
- **Test F:** Station activation toggling preserves historical records without deletion
- **Test G:** Zero physical stations state handled gracefully without fabricated data
- **Test H:** Pricing tiers retrieve authoritative ESPL business rates
- **Test I:** Pricing update requires positive integer and explicit guarantee confirmation
- **Test J:** Historical booking prices and past order item prices are immutable
- **Test K:** Games management foundation supports adding game titles
- **Test L:** Games management foundation supports updating game titles
- **Test M:** Games catalog prefers non-destructive archive over hard deletion
- **Test N:** Snack Bar menu catalog is database-driven and authoritative
- **Test O:** Menu items support live availability toggle without mutating price
- **Test P:** Manual booking creation validates slot conflict against existing bookings
- **Test Q:** TECHNICAL_BLOCK participates in authoritative interval conflict detection
- **Test R:** MAINTENANCE block participates in authoritative interval conflict detection
- **Test S:** No fake physical stations are seeded into production
- **Test T:** Admin dashboard renders honest zero/empty states with no fabricated metrics
- **Test U:** Sensitive admin actions generate immutable audit log records
- **Test V:** Kitchen staff role is isolated to food orders display only
- **Test W:** Session extension architecture performs slot feasibility check without overlap
- **Test X:** Security boundaries intact, zero secrets in client code
- **Test Y:** Admin UI components adhere to accessibility and responsive design standards

---

## 17. Code Quality & Build Verification

- **TypeScript Compilation:**
  ```bash
  npx tsc -b
  # Exited with code 0 (0 errors)
  ```
- **Linter (Oxlint):**
  ```bash
  npx oxlint .
  # Exited with code 0 (0 errors, 0 warnings across 102 files)
  ```
- **Production Build:**
  ```bash
  npm run build
  # Built in 263ms
  # dist/index.html (2.23 kB)
  # dist/assets/index-C5DFuxGB.css (79.40 kB)
  # dist/assets/supabase-Bl13M3oS.js (214.17 kB)
  # dist/assets/vendor-B8Z6geCi.js (276.58 kB)
  # dist/assets/index-B2Sts7UG.js (450.30 kB)
  ```

---

## 18. Live Database Status

A live check against the Mumbai Supabase database confirms zero mutations:
- `public.stations`: count = 0
- `public.bookings`: count = 0
- `public.booking_tickets`: count = 0
- `public.orders`: count = 0
- `public.order_items`: count = 0
- `public.audit_logs`: count = 0
- `public.pricing_tiers`: count = 6 (Authoritative seed)
- `public.station_categories`: count = 3 (PS5, PS4, Pool)

---

## 19. Required Future Database Migrations (Proposed Migration 07)

**CRITICAL:** In accordance with safety rules, no migration was applied to production. The following schema improvements are documented for review when authorized:

1. **Role Expansion (`public.profiles.role`):**
   ```sql
   ALTER TABLE public.profiles 
   DROP CONSTRAINT IF EXISTS profiles_role_check;

   ALTER TABLE public.profiles 
   ADD CONSTRAINT profiles_role_check 
   CHECK (role IN ('customer', 'staff', 'manager', 'admin', 'owner', 'kitchen'));
   ```
2. **Games Table (`public.games`):**
   ```sql
   CREATE TABLE public.games (
       id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
       title TEXT NOT NULL,
       platform TEXT NOT NULL,
       genre TEXT NOT NULL,
       players TEXT NOT NULL,
       tag TEXT,
       description TEXT,
       featured BOOLEAN NOT NULL DEFAULT false,
       is_active BOOLEAN NOT NULL DEFAULT true,
       display_order INT NOT NULL DEFAULT 0,
       created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
   );

   ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;
   CREATE POLICY "Public read active games" ON public.games FOR SELECT USING (is_active = true);
   CREATE POLICY "Admin manage games" ON public.games FOR ALL USING (public.is_admin());
   ```
3. **Session Extension RPC (`public.extend_booking_session`):**
   ```sql
   -- To atomically verify slot availability, adjust booking end_time, and record extension history
   ```

---

## 20. Known Limitations & Parked Systems

1. **Razorpay & Edge Functions:** Parked pending client KYC completion and live merchant credentials.
2. **Client-Unconfirmed Data:**
   - Operating hours (displayed as `[TO BE CONFIRMED BY CLIENT]`).
   - Phone and email contact details (displayed as `[TO BE CONFIRMED BY CLIENT]`).
   - Check-in grace window rules.
   - Specific session extension pricing rates.
3. **Physical Station Count:** Live station count is 0 until business personnel physically provision hardware bays via `/admin/stations`.

---

## 21. Next Recommended Phase

**PHASE 8.11 — PHYSICAL STATION PROVISIONING & END-TO-END OPERATIONAL DRILL**  
(or proceed to client sign-off on operating hours and Razorpay credentials).

---

## Final Status

**READY FOR NEXT PHASE**

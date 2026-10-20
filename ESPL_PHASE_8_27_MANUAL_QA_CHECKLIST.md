# ESPL PHASE 8.27 — MANUAL QA VERIFICATION CHECKLIST

**Date:** October 12, 2026  
**Target Environment:** Local Development Environment (`http://localhost:5174/`)  
**Scope:** Public Website, Customer Authentication, Booking Journey, Food Ordering, Admin Operations, and Security Isolation.

---

## Instructions for QA Tester

Run the local Vite dev server (`npm run dev`) and navigate to `http://localhost:5174/`. Follow each verification section sequentially. Record results as **PASS**, **FAIL**, or **BLOCKED (REMOTE CONFIG)**.

---

## Section 1: Customer Authentication & Redirect Resilience (Issue 1)

- [ ] **1.1 Dynamic Redirect Resolution**
  - Verify that initiating email sign-up or magic link does **NOT** redirect to `http://localhost:3000`.
  - Confirm the redirect target resolves dynamically to `http://localhost:5174/account?confirmed=true` or the active local port.
- [ ] **1.2 Confirmation Banner on Account Page**
  - Navigate directly to `http://localhost:5174/account?confirmed=true`.
  - Verify that a success alert banner displays: *"Email Verified Successfully! Your account is now active and ready for bookings."*
  - Verify that the banner can be dismissed without page reload or state loop.
- [ ] **1.3 Session Timeout Safety**
  - On an unauthenticated session, navigate to `/account`.
  - Confirm that the loading spinner does not hang indefinitely; verify it resolves cleanly within 4 seconds if the remote auth provider is unreachable.

---

## Section 2: Food Ordering & Audit Schema Mismatch (Issue 2)

- [ ] **2.1 Menu Browsing & Pricing Integrity**
  - Navigate to `/food`.
  - Verify that all canonical items display verified prices:
    - *Respawn Burger & Fries*: ₹140
    - *OP Burger & Fries*: ₹160
    - *Level-Up Momo (Paneer)*: ₹85 | *MVP Momo (Chicken)*: ₹99
    - *XP Roll (Veg)*: ₹100 | *Power-Up Roll (Chicken)*: ₹120
    - *Skewer Strike (Chicken)*: ₹130
    - *Noob Fries*: ₹50 | *Rage Quit Fries*: ₹60
    - *Game Over Brownie*: ₹70 | *Final Boss*: ₹85
- [ ] **2.2 Cart Modification**
  - Add items to cart. Increase and decrease quantities. Remove items.
  - Verify that cart total recalculates accurately in real time.
- [ ] **2.3 Order Submission & Column Mismatch Fallback**
  - Proceed to checkout in the cart drawer.
  - Place an order.
  - Confirm that the application does **NOT** crash with `column "entity_type" of relation "audit_logs" does not exist`.
  - Verify that fallback logic catches PostgreSQL code `42703` and persists or reports the order status accurately.

---

## Section 3: Owner Dashboard Metrics RPC Resilience (Issue 3)

- [ ] **3.1 Metrics Offline Distinction**
  - Navigate to `/admin/dashboard`.
  - Verify that when the database RPC `get_owner_dashboard_metrics` is missing (`PGRST202`), the dashboard does **NOT** present false business metrics (such as ₹0 revenue, 0 bookings, 0 stations).
  - Verify that KPI cards display `—` (dash) with honest `Metrics Offline` and `Data Unreachable` status badges.
- [ ] **3.2 Retry and Refresh**
  - Click the "Refresh Data" button.
  - Verify that the dashboard performs a clean re-query without unmounting or crashing the layout.

---

## Section 4: Booking Demo Mode & Slot Availability (Issue 4)

- [ ] **4.1 Demo Mode Notice & Prominence**
  - Navigate to `/book?station=ps5`.
  - Verify that the prominent notice banner is displayed:
    *"DEMO ONLY — NOT REAL AVAILABILITY. Operating hours (11:00 AM – 11:00 PM IST) and physical stations are unconfirmed preview schedules."*
- [ ] **4.2 Multi-Date Selection**
  - Test selecting Today, Tomorrow, and subsequent calendar dates.
  - Verify that slot availability renders deterministic, realistic time slots (11:00 AM through 10:30 PM).
- [ ] **4.3 Experience & Duration Switching**
  - Switch between **PS5** (₹70/30m, ₹120/1h), **PS4** (₹60/30m, ₹100/1h), and **Pool Table** (₹100/30m, ₹180/1h).
  - Switch durations between 30 minutes and 60 minutes.
  - Verify that slots re-generate and prices update authoritatively.
- [ ] **4.4 Add-Ons & Pricing Calculation**
  - Add *Extra Controller* (+₹30) and *Steering Wheel* (+₹50).
  - Verify subtotal and total calculations match verified rate card.
- [ ] **4.5 Multi-Step Wizard Progression**
  - Advance from Step 1 (Experience) to Step 2 (Date & Slot) to Step 3 (Details & Review).
  - Test "Back" navigation; verify that previously selected options are preserved.
  - Test required field validation on Step 3 (Name, Phone number).
- [ ] **4.6 Demo Safety Boundary**
  - Confirm that demo bookings do **NOT** attempt live payment charges or generate fake QR codes claiming to be authoritative production tickets.

---

## Section 5: Admin POS Module Recovery (Issue 5)

- [ ] **5.1 POS Page Rendering**
  - Navigate to `/admin/pos` (with staff/admin session or local bypass).
  - Confirm that the page does **NOT** render a blank black screen.
  - Verify that the POS layout displays customer info inputs, station selector, food menu grid, and itemized billing ledger.
- [ ] **5.2 Itemized Billing Calculation**
  - Add gaming hours and food items to the POS ticket.
  - Test cash change calculation by entering cash tendered higher than total.
- [ ] **5.3 Error Boundary Protection**
  - Simulate a query exception or disconnect; verify that `AdminErrorBoundary` catches the error and provides "Retry Module" instead of a black screen.

---

## Section 6: Admin Kitchen Module Recovery (Issue 6)

- [ ] **6.1 Kitchen Page Rendering**
  - Navigate to `/admin/kitchen`.
  - Confirm that the page does **NOT** render a blank black screen.
  - Confirm that the `kitchen` role is accepted by `useAuth.isStaff` and `AdminLayout` route guards.
- [ ] **6.2 Empty State**
  - When no active orders exist in the database, verify that a clean, branded empty state renders: *"No Active Orders — The kitchen queue is clear."*
- [ ] **6.3 Lifecycle Status Transitions**
  - Test order status buttons (`Preparing`, `Ready`, `Completed`) against mock/local data; verify that buttons disable properly during submission.

---

## Section 7: Operational Modules Audit (Issue 7)

Verify that each of the following administrative routes renders cleanly with proper loading, empty, and error states (zero blank black screens):
- [ ] **7.1 Stations Bay Management:** `/admin/stations`
- [ ] **7.2 Bookings & Overrides:** `/admin/bookings`
- [ ] **7.3 Daily Closing & Balancing:** `/admin/closing`
- [ ] **7.4 Business Analytics:** `/admin/analytics`
- [ ] **7.5 Menu Item Management:** `/admin/menu`
- [ ] **7.6 Games Catalog:** `/admin/games`
- [ ] **7.7 Pricing & Rates:** `/admin/pricing`
- [ ] **7.8 Rewards Store:** `/admin/rewards`
- [ ] **7.9 Promotions & Coupons:** `/admin/offers`
- [ ] **7.10 Membership Plans:** `/admin/memberships`
- [ ] **7.11 Referral Tracking:** `/admin/referrals`
- [ ] **7.12 Tournament Brackets:** `/admin/tournaments`
- [ ] **7.13 Audit Logs:** `/admin/audit`
- [ ] **7.14 Lounge Settings:** `/admin/settings`

---

## Section 8: Responsive Layout & Accessibility Compliance

- [ ] **8.1 Mobile Viewport (320px – 375px)**
  - Test `/`, `/pricing`, `/food`, `/book`, and `/account` on 320px width.
  - Verify zero horizontal scrolling, no clipped price labels, and touch targets ≥ 44x44px.
- [ ] **8.2 Focus Rings & Reduced Motion**
  - Verify focus outline rings (`focus-visible:ring-2`) on all interactive buttons and inputs.
  - Verify graceful degradation when `@media (prefers-reduced-motion: reduce)` is enabled.

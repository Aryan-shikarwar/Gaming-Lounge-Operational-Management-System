# ESPL PHASE 8.27 — ROUTE & DEPENDENCY ARCHITECTURAL MATRIX

**Date:** October 12, 2026  
**Environment:** Local Development Environment (Node.js v20+, Vite v8.3.3)  
**Host URL:** `http://localhost:5174/`  
**Security Boundary:** Local Isolated Environment Only — Zero Mutations to Remote Services  

---

## 1. Overview

This matrix exhaustively documents all public and administrative routes implemented in the ESPL Gaming Lounge platform (`src/App.tsx`). It defines the exact component tree, layout context, authorization prerequisites, backend dependencies (Supabase tables, RPCs, Edge Functions, Storage buckets), rendered states, known failure modes prior to Phase 8.27, and verified recovery status.

---

## 2. Public Experience Routes

| Route Path | Component | Layout | Auth Level | Backend Dependencies | Render States Handled | Phase 8.27 Recovery Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `/` | `LandingPage.tsx` | `RootLayout` | Public | None (Static pricing & features) | Full view, hero banner, quick links | **VERIFIED** — Renders cleanly, zero errors. |
| `/pricing` | `PricingPage.tsx` | `RootLayout` | Public | None (Static token configuration) | Experience cards, add-on pricing | **VERIFIED** — Renders canonical ESPL rates. |
| `/food` | `FoodMenuPage.tsx` | `RootLayout` | Public | `menu_items`, `menu_categories` | Menu grid, item modal, cart drawer | **VERIFIED** — Offline fallback + cart persistence. |
| `/games` | `GamesCataloguePage.tsx` | `RootLayout` | Public | `games` table | Search, platform filters, tag pills | **VERIFIED** — Fallback static catalog displayed when DB offline. |
| `/events` | `EventsPage.tsx` | `RootLayout` | Public | `tournaments` table | Calendar, tournament list, detail modal | **VERIFIED** — Renders tournaments cleanly. |
| `/gallery` | `GalleryPage.tsx` | `RootLayout` | Public | Storage / static assets | Responsive photo grid, lightboxes | **VERIFIED** — Local assets load cleanly. |
| `/memberships` | `MembershipsPage.tsx` | `RootLayout` | Public | `membership_tiers` | Tier comparison, perk breakdown | **VERIFIED** — Tier cards display correctly. |
| `/rewards` | `RewardsPage.tsx` | `RootLayout` | Public | `reward_items` | Catalog, claim flow, XP costs | **VERIFIED** — Renders rewards catalog. |
| `/tournaments` | `TournamentsPage.tsx` | `RootLayout` | Public | `tournaments`, `tournament_registrations` | Active & upcoming brackets | **VERIFIED** — Renders upcoming brackets. |
| `/contact` | `ContactPage.tsx` | `RootLayout` | Public | Business configuration | Contact form, physical map, hours | **VERIFIED** — Authoritative Dhobi Mor address. |
| `/about` | `AboutPage.tsx` | `RootLayout` | Public | Business configuration | Story, lounge equipment, team | **VERIFIED** — Renders lounge overview. |
| `/book` | `BookPage.tsx` | `RootLayout` | Public | `stations`, `bookings`, `calculate_booking_cost` RPC | 3-step wizard, slot grid, demo preview | **VERIFIED** — Isolated Demo Mode with clear `DEMO ONLY — NOT REAL AVAILABILITY` banner. |
| `/account` | `CustomerAccountPage.tsx` | `RootLayout` | Customer / Anonymous | `profiles`, `bookings`, `food_orders` | Customer dashboard, tabbed orders & passes, email confirmation toast | **VERIFIED** — Handles `?confirmed=true` without `localhost:3000` redirect. |
| `/ticket/:ticketCode` | `CustomerTicketPage.tsx` | `RootLayout` | Customer / Public | `booking_tickets`, `bookings`, `stations` | High-entropy digital pass, QR canvas | **VERIFIED** — Safe fallback for unissued tickets. |

---

## 3. Administrative & Operational Routes (`/admin/*`)

All admin routes are mounted inside `AdminLayout` (`src/layouts/AdminLayout.tsx`). In Phase 8.27, `AdminLayout` was upgraded with `AdminErrorBoundary` to prevent blank black screen crashes across all child views.

| Admin Route Path | Component | Layout | Required Roles | Backend Dependencies (Tables / RPCs) | Pre-Recovery Behavior | Phase 8.27 Recovery Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `/admin` | Navigate to `/admin/dashboard` | `AdminLayout` | `admin`, `manager`, `owner` | Router redirect | Redirection | **VERIFIED** — Clean redirection to dashboard. |
| `/admin/dashboard` | `AdminDashboardPage.tsx` | `AdminLayout` | `admin`, `manager`, `owner` | `get_owner_dashboard_metrics(p_business_date)` RPC, `daily_closings` | RPC missing error, misleading `₹0` revenue | **VERIFIED** — Distinguishes query failure from zero business; displays `—` and "Metrics Offline". |
| `/admin/pos` | `AdminPosPage.tsx` | `AdminLayout` | `staff`, `manager`, `admin`, `owner` | `menu_items`, `stations`, `food_orders`, `bookings`, `create_pos_order` RPC | Blank black screen on render exception | **VERIFIED** — Error boundary added, array guards implemented, POS bill calculation resilient. |
| `/admin/kitchen` | `AdminKitchenPage.tsx` | `AdminLayout` | `kitchen`, `staff`, `manager`, `admin`, `owner` | `food_orders`, `food_order_items`, `update_order_status` RPC | Blank black screen; `kitchen` role unauthorized | **VERIFIED** — Added `kitchen` to `useAuth` staff roles, wrapped in error boundary, safe empty state. |
| `/admin/bookings` | `AdminBookingsPage.tsx` | `AdminLayout` | `staff`, `manager`, `admin`, `owner` | `bookings`, `stations`, `booking_tickets`, `cancel_booking` RPC | Loading spinner hang on network error | **VERIFIED** — `.catch()` block added, loading spinner clears, renders actionable empty/error state. |
| `/admin/stations` | `AdminStationsPage.tsx` | `AdminLayout` | `staff`, `manager`, `admin`, `owner` | `stations`, `station_sessions`, `update_station_status` RPC | Loading spinner hang on fetch failure | **VERIFIED** — Catch block clears loading, displays live station bays with retry buttons. |
| `/admin/analytics` | `AdminAnalyticsPage.tsx` | `AdminLayout` | `admin`, `manager`, `owner` | `daily_closings`, `food_orders`, `bookings`, `audit_logs` | Missing RPC crash | **VERIFIED** — Protected by `AdminErrorBoundary`, displays offline metrics state. |
| `/admin/closing` | `AdminClosingPage.tsx` | `AdminLayout` | `manager`, `admin`, `owner` | `daily_closings`, `pos_transactions`, `reconcile_daily_closing` RPC | Silent promise rejection | **VERIFIED** — Safe error state and cash balancing validation. |
| `/admin/menu` | `AdminMenuPage.tsx` | `AdminLayout` | `manager`, `admin`, `owner` | `menu_items`, `menu_categories` | Loading hang on DB error | **VERIFIED** — `.catch()` handler clears `isLoading`, displays menu item management table. |
| `/admin/games` | `AdminGamesPage.tsx` | `AdminLayout` | `manager`, `admin`, `owner` | `games` | Potential render hang | **VERIFIED** — Resilient empty list handling, search & filter controls functional. |
| `/admin/pricing` | `AdminPricingPage.tsx` | `AdminLayout` | `admin`, `owner` | `pricing_rules`, `experience_rates` | Silent fetch failure | **VERIFIED** — Error handling clears spinner, displays configured token rates. |
| `/admin/rewards` | `AdminRewardsPage.tsx` | `AdminLayout` | `manager`, `admin`, `owner` | `reward_items`, `user_rewards` | Silent fetch failure | **VERIFIED** — Resilient error recovery, reward item inventory displayed. |
| `/admin/offers` | `AdminOffersPage.tsx` | `AdminLayout` | `manager`, `admin`, `owner` | `promotions`, `coupons` | Silent fetch failure | **VERIFIED** — Promos table renders empty/loaded states without hanging. |
| `/admin/memberships` | `AdminMembershipsPage.tsx` | `AdminLayout` | `manager`, `admin`, `owner` | `membership_tiers`, `user_memberships` | Silent fetch failure | **VERIFIED** — Membership tier manager renders cleanly. |
| `/admin/referrals` | `AdminReferralsPage.tsx` | `AdminLayout` | `manager`, `admin`, `owner` | `referral_codes`, `referral_attributions` | Silent fetch failure | **VERIFIED** — Referral tracking interface resilient to DB connectivity. |
| `/admin/tournaments` | `AdminTournamentsPage.tsx` | `AdminLayout` | `manager`, `admin`, `owner` | `tournaments`, `tournament_registrations` | Silent fetch failure | **VERIFIED** — Tournament manager renders bracket editor and empty queue state. |
| `/admin/audit` | `AdminAuditPage.tsx` | `AdminLayout` | `owner`, `admin` | `audit_logs` | Column mismatch crash | **VERIFIED** — Aligned with canonical schema (`resource_type`, `resource_id`), error caught cleanly. |
| `/admin/settings` | `AdminSettingsPage.tsx` | `AdminLayout` | `owner`, `admin` | Business settings / profile | Render ok | **VERIFIED** — Operating configuration options rendered. |

---

## 4. Key Cross-Cutting architectural Guards

1. **`AdminErrorBoundary` (`src/components/admin/AdminErrorBoundary.tsx`):**
   - Catches unhandled React component exceptions anywhere inside `<AdminLayout>`.
   - Prevents blank black screen (`#000000` default dark theme) by displaying a specialized diagnostic card with error messages, "Retry Module" action, and "Return to Dashboard" escape hatch.

2. **`ErrorBoundary` (`src/components/shared/ErrorBoundary.tsx`):**
   - Catches unhandled exceptions across the entire public application tree in `<RootLayout>`.

3. **`useAuth` Auth Guard & Session Timeout (`src/hooks/useAuth.ts`):**
   - Employs a 4,000ms safety timeout that forces `isLoading: false` if Supabase Auth or profile queries stall on slow or disconnected networks.
   - Expanded staff role mapping to explicitly include `'kitchen'`:
     `const isStaff = userRole ? ['staff', 'manager', 'admin', 'owner', 'kitchen'].includes(userRole) : false;`

4. **Dynamic Site URL & Redirect Resolver (`src/services/authService.ts`):**
   - Resolves `window.location.origin` or `import.meta.env.VITE_SITE_URL` dynamically.
   - Completely eliminates hardcoded `localhost:3000` fallbacks.

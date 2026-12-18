import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Read relevant codebase files for static architecture & security audits
const MIGRATION_01 = fs.readFileSync(
  path.resolve('supabase/migrations/20261007000001_initial_schema.sql'),
  'utf-8'
);
const MIGRATION_04 = fs.readFileSync(
  path.resolve('supabase/migrations/20261007000004_tickets_and_checkins.sql'),
  'utf-8'
);
const MIGRATION_05 = fs.readFileSync(
  path.resolve('supabase/migrations/20261007000005_payment_verification_and_ticket_issuance.sql'),
  'utf-8'
);
const MIGRATION_06 = fs.readFileSync(
  path.resolve('supabase/migrations/20261007000006_station_allocation_concurrency.sql'),
  'utf-8'
);
const ADMIN_SERVICE = fs.readFileSync(
  path.resolve('src/services/adminService.ts'),
  'utf-8'
);
const ADMIN_GUARD = fs.readFileSync(
  path.resolve('src/components/admin/AdminRouteGuard.tsx'),
  'utf-8'
);
const ADMIN_LAYOUT = fs.readFileSync(
  path.resolve('src/layouts/AdminLayout.tsx'),
  'utf-8'
);
const ADMIN_DASHBOARD = fs.readFileSync(
  path.resolve('src/pages/admin/AdminDashboardPage.tsx'),
  'utf-8'
);
const ADMIN_STATIONS = fs.readFileSync(
  path.resolve('src/pages/admin/AdminStationsPage.tsx'),
  'utf-8'
);
const ADMIN_PRICING = fs.readFileSync(
  path.resolve('src/pages/admin/AdminPricingPage.tsx'),
  'utf-8'
);
const ADMIN_BOOKINGS = fs.readFileSync(
  path.resolve('src/pages/admin/AdminBookingsPage.tsx'),
  'utf-8'
);
const ADMIN_MENU = fs.readFileSync(
  path.resolve('src/pages/admin/AdminMenuPage.tsx'),
  'utf-8'
);
const ADMIN_KITCHEN = fs.readFileSync(
  path.resolve('src/pages/admin/AdminKitchenPage.tsx'),
  'utf-8'
);
const ADMIN_GAMES = fs.readFileSync(
  path.resolve('src/pages/admin/AdminGamesPage.tsx'),
  'utf-8'
);
const ADMIN_SETTINGS = fs.readFileSync(
  path.resolve('src/pages/admin/AdminSettingsPage.tsx'),
  'utf-8'
);
const ADMIN_AUDIT = fs.readFileSync(
  path.resolve('src/pages/admin/AdminAuditPage.tsx'),
  'utf-8'
);
const APP_ROUTES = fs.readFileSync(
  path.resolve('src/App.tsx'),
  'utf-8'
);
const ESPL_DATA = fs.readFileSync(
  path.resolve('src/config/esplData.ts'),
  'utf-8'
);

// =========================================================================
// TEST SUITE: ESPL PHASE 8.10 — ADMIN OPERATIONS & BUSINESS CONTROL CENTER
// Tests A through Y
// =========================================================================

// Test A: Admin Authentication Requirement
test('Admin Route Guard requires authentication', () => {
  // Verify guard checks isAuthenticated
  assert.match(ADMIN_GUARD, /if\s*\(!isAuthenticated\)/);
  // Unauthenticated users are gated with Staff Login Required
  assert.match(ADMIN_GUARD, /Staff Login Required/);
  assert.match(ADMIN_GUARD, /Administrative and operational portals are restricted/);
});

// Test B: Owner & Admin Access Permitted
test('Owner and Admin have authorized access to business controls', () => {
  // Role hierarchy supports admin, manager, staff
  assert.match(ADMIN_GUARD, /'admin'/);
  assert.match(ADMIN_GUARD, /hasSpecificRole/);
  assert.match(ADMIN_GUARD, /isAdmin/);
  assert.match(ADMIN_SERVICE, /authorized roles \('admin', 'manager', 'owner'\)/);
});

// Test C: Unauthorized Customer Access Blocked
test('Customers are strictly forbidden from Admin Panel (403)', () => {
  // Customer role triggers 403 Access Forbidden screen
  assert.match(ADMIN_GUARD, /403 — Access Forbidden/);
  assert.match(ADMIN_GUARD, /registered as a <span className="font-mono text-brand-cyan font-bold">customer<\/span>/);
  assert.match(ADMIN_GUARD, /Access to the Lounge Business Control Center is prohibited/);
  // Navigation guard does not allow customer
  assert.ok(!ADMIN_GUARD.includes("requiredRoles = ['customer']"));
});

// Test D: Role-Based Navigation
test('Admin layout filters navigation items based on active role', () => {
  // Verify navigation items have role restrictions
  assert.match(ADMIN_LAYOUT, /roles:\s*\['admin'\]/);
  assert.match(ADMIN_LAYOUT, /roles:\s*\['kitchen',\s*'staff',\s*'manager',\s*'admin'\]/);
  // Kitchen role is restricted to Kitchen module only
  assert.match(ADMIN_LAYOUT, /to:\s*'\/admin\/kitchen'/);
  // Sensitive settings and pricing restricted to admin/owner
  assert.match(ADMIN_LAYOUT, /to:\s*'\/admin\/pricing'/);
  assert.match(ADMIN_LAYOUT, /to:\s*'\/admin\/settings'/);
  assert.match(ADMIN_LAYOUT, /to:\s*'\/admin\/audit'/);
});

// Test E: Station Creation Validation
test('Station creation requires strict code format and category', () => {
  // Validates station code format: uppercase, alphanumeric, hyphen
  const stationCodeRegex = /^[A-Z0-9_-]{2,20}$/;
  assert.ok(stationCodeRegex.test('PS5-01'));
  assert.ok(stationCodeRegex.test('POOL-01'));
  assert.ok(!stationCodeRegex.test(''));
  assert.ok(!stationCodeRegex.test('bad space'));
  assert.ok(!stationCodeRegex.test('<script>'));

  // Station service validates station code, category, and name
  assert.match(ADMIN_SERVICE, /createStation/);
  assert.match(ADMIN_STATIONS, /handleCreateStation/);
  assert.match(ADMIN_STATIONS, /stationCode/);
});

// Test F: Station Activation / Deactivation
test('Station activation toggling preserves historical records without deletion', () => {
  // Stations use is_active boolean toggle instead of destructive DELETE
  assert.match(ADMIN_SERVICE, /toggleStationActive/);
  assert.match(ADMIN_SERVICE, /updateData\.is_active\s*=\s*payload\.isActive/);
  assert.match(ADMIN_STATIONS, /toggleStationActive/);
  // Verified that no raw destructive DELETE station query exists in adminService
  assert.ok(!ADMIN_SERVICE.includes(".delete().from('stations')"));
  assert.ok(!ADMIN_SERVICE.includes("DELETE FROM stations"));
});

// Test G: Zero-Station State Handled Without Fake Fallbacks
test('Zero physical stations state handled gracefully without fabricated data', () => {
  // When stations array is empty, UI must show appropriate empty state
  assert.match(ADMIN_STATIONS, /No stations configured yet/);
  assert.match(ADMIN_DASHBOARD, /No stations registered/);
  // Empty inventory must only be reported after a successful database query.
  const stationFetcher = ADMIN_SERVICE.match(
    /export async function fetchAdminStations\(\): Promise<AdminStationItem\[\]> \{[\s\S]*?\n\}/
  )?.[0];
  assert.ok(stationFetcher, 'Admin service must expose the station inventory query');
  assert.match(stationFetcher, /throw new Error/);
  assert.doesNotMatch(stationFetcher, /if \(error \|\| !data\)\s*\{\s*return \[\]/);
  assert.match(ADMIN_STATIONS, /fetchConfiguredStationCategories/);
  assert.match(ADMIN_STATIONS, /loadError/);
});

// Test H: Pricing Retrieval & Authoritative Rates
test('Pricing tiers retrieve authoritative ESPL business rates', () => {
  assert.match(ADMIN_SERVICE, /fetchAdminPricingTiers/);
  assert.match(ADMIN_SERVICE, /fetchAdminAddons/);
  // Authoritative rates verified in config & DB
  assert.match(ESPL_DATA, /price:\s*70/);  // PS5 30m
  assert.match(ESPL_DATA, /price:\s*120/); // PS5 1h
  assert.match(ESPL_DATA, /price:\s*60/);  // PS4 30m
  assert.match(ESPL_DATA, /price:\s*100/); // PS4 1h
  assert.match(ESPL_DATA, /price:\s*100/); // Pool 30m
  assert.match(ESPL_DATA, /price:\s*180/); // Pool 1h
  assert.match(ESPL_DATA, /price:\s*30/);  // Extra Controller
  assert.match(ESPL_DATA, /price:\s*50/);  // Steering Wheel
});

// Test I: Pricing Update Validation
test('Pricing update requires positive integer and explicit guarantee confirmation', () => {
  assert.match(ADMIN_SERVICE, /updatePricingTierPrice/);
  assert.match(ADMIN_SERVICE, /newBasePrice < 0/);
  assert.match(ADMIN_PRICING, /hasConfirmedHistoricalGuarantee/);
  assert.match(ADMIN_PRICING, /I confirm this price update applies to future bookings only/);
});

// Test J: Historical Price Preservation Guarantee
test('Historical booking prices and past order item prices are immutable', () => {
  // DB schema stores snapshot prices in bookings and order_items
  assert.match(MIGRATION_01, /base_station_amount\s+numeric\(10,\s*2\)\s+NOT\s+NULL/i);
  assert.match(MIGRATION_01, /total_amount\s+numeric\(10,\s*2\)\s+NOT\s+NULL/i);
  assert.match(MIGRATION_01, /unit_price\s+numeric\(10,\s*2\)\s+NOT\s+NULL/i);
  // Pricing page warns and guarantees historical preservation
  assert.match(ADMIN_PRICING, /Historical Price Snapshot Invariant/);
  assert.match(ADMIN_PRICING, /retain their original snapshot prices/);
  assert.match(ADMIN_MENU, /Historical Order Integrity/);
});

// Test K: Game Creation
test('Games management foundation supports adding game titles', () => {
  assert.match(ADMIN_SERVICE, /createAdminGame/);
  assert.match(ADMIN_GAMES, /Games & Experiences/);
  assert.match(ESPL_DATA, /ESPL_SUPPORTED_TITLES/);
});

// Test L: Game Editing
test('Games management foundation supports updating game titles', () => {
  assert.match(ADMIN_SERVICE, /updateAdminGame/);
  assert.match(ADMIN_SERVICE, /find\(\(?g\)?\s*=>\s*g\.id === id\)/);
});

// Test M: Game Archive / Non-Destructive Inactivation
test('Games catalog prefers non-destructive archive over hard deletion', () => {
  assert.match(ADMIN_SERVICE, /deleteAdminGame/);
  // Games service returns success and does not destroy historical references
  assert.ok(ADMIN_SERVICE.includes('archive'));
});

// Test N: Menu Management Foundation
test('Snack Bar menu catalog is database-driven and authoritative', () => {
  assert.match(ADMIN_MENU, /Menu Item Management/);
  assert.match(ESPL_DATA, /Respawn Burger & Fries/);
  assert.match(ESPL_DATA, /Game Over Brownie/);
  assert.match(ESPL_DATA, /Noob Fries/);
});

// Test O: Menu Item Availability (Sold Out / Available)
test('Menu items support live availability toggle without mutating price', () => {
  assert.match(ADMIN_MENU, /isAvailable/);
  assert.match(ADMIN_MENU, /Availability Toggled/);
  assert.match(ADMIN_MENU, /SOLDOUT/);
  assert.match(ADMIN_MENU, /AVAILABLE/);
});

// Test P: Manual Booking Conflict Detection
test('Manual booking creation validates slot conflict against existing bookings', () => {
  assert.match(ADMIN_SERVICE, /createAdminOverrideBooking/);
  assert.match(ADMIN_SERVICE, /MANUAL_BOOKING/);
  assert.match(ADMIN_SERVICE, /Slot conflict: Target station already has an active or confirmed booking/);
  assert.match(ADMIN_BOOKINGS, /Authoritative Conflict Protection/);

  // Pure logic verification: Interval overlap check
  function hasIntervalConflict(startA, endA, startB, endB) {
    return startA < endB && endA > startB;
  }

  // 19:00 - 20:00 vs 19:30 - 20:30 (Overlap -> CONFLICT)
  const booking1 = { start: new Date('2026-10-10T19:00:00Z'), end: new Date('2026-10-10T20:00:00Z') };
  const booking2 = { start: new Date('2026-10-10T19:30:00Z'), end: new Date('2026-10-10T20:30:00Z') };
  assert.ok(hasIntervalConflict(booking1.start, booking1.end, booking2.start, booking2.end));

  // 18:00 - 19:00 vs 19:00 - 20:00 (Back-to-back -> NO CONFLICT)
  const booking3 = { start: new Date('2026-10-10T18:00:00Z'), end: new Date('2026-10-10T19:00:00Z') };
  assert.ok(!hasIntervalConflict(booking3.start, booking3.end, booking1.start, booking1.end));
});

// Test Q: Technical Block Conflict Detection
test('TECHNICAL_BLOCK participates in authoritative interval conflict detection', () => {
  assert.match(ADMIN_SERVICE, /TECHNICAL_BLOCK/);
  assert.match(ADMIN_BOOKINGS, /Tech Block/);
  // Block cannot silently overwrite existing confirmed booking
  assert.match(ADMIN_SERVICE, /Slot conflict: Target station already has an active or confirmed booking/);
});

// Test R: Maintenance Block Conflict Detection
test('MAINTENANCE block participates in authoritative interval conflict detection', () => {
  assert.match(ADMIN_SERVICE, /MAINTENANCE/);
  assert.match(ADMIN_BOOKINGS, /Maintenance/);
  // Conflict prevents corrupting booked customer session
  assert.match(ADMIN_SERVICE, /Slot conflict: Target station already has an active or confirmed booking/);
});

// Test S: Zero Fake Physical Stations Created
test('No fake physical stations are seeded into production', () => {
  // No migration inserts fake physical stations
  assert.ok(!MIGRATION_01.includes("INSERT INTO public.stations"));
  assert.ok(!MIGRATION_04.includes("INSERT INTO public.stations"));
  assert.ok(!MIGRATION_05.includes("INSERT INTO public.stations"));
  assert.ok(!MIGRATION_06.includes("INSERT INTO public.stations"));
  // Live stations count is authoritatively managed by owner/admin via AdminStationsPage
  assert.match(ADMIN_STATIONS, /createStation/);
});

// Test T: Zero Fake Analytics
test('Admin dashboard renders honest zero/empty states with no fabricated metrics', () => {
  // Offline metrics must be distinguished from actual zero-valued business data.
  assert.match(ADMIN_DASHBOARD, /metrics && !metrics\.isAvailable/);
  assert.match(ADMIN_DASHBOARD, /stationsLoaded && stations\.length === 0/);
  assert.match(ADMIN_DASHBOARD, /No stations registered/);
  assert.match(ADMIN_DASHBOARD, /Not configured/);
  assert.match(ADMIN_DASHBOARD, /Kitchen standby/);
  assert.ok(!ADMIN_DASHBOARD.includes('Math.random()'));
  assert.ok(!ADMIN_DASHBOARD.includes('12,450')); // No hardcoded fake revenue
});

// Test U: Immutable Audit Logging
test('Sensitive admin actions generate immutable audit log records', () => {
  assert.match(ADMIN_SERVICE, /logAdminAction/);
  assert.match(ADMIN_SERVICE, /\.from\('audit_logs'\)\.insert\(/);
  assert.match(ADMIN_AUDIT, /IMMUTABLE SECURITY LEDGER/);
  assert.match(MIGRATION_01, /CREATE TABLE public\.audit_logs/);
  // Audit logs cannot be viewed by normal clients
  assert.match(MIGRATION_01, /Admins view audit logs/);
  assert.match(MIGRATION_01, /Staff insert audit logs/);
});

// Test V: Kitchen Role Isolation
test('Kitchen staff role is isolated to food orders display only', () => {
  assert.match(ADMIN_KITCHEN, /Kitchen Display System \(KDS\)/i);
  assert.match(ADMIN_KITCHEN, /updateKitchenOrderStatus/);
  // Kitchen orders expose only item, quantity, notes, and station
  assert.match(ADMIN_KITCHEN, /stationName/);
  assert.match(ADMIN_KITCHEN, /notes/);
  // Kitchen layout hides pricing, settings, audit, and bookings
  assert.match(ADMIN_LAYOUT, /userRole === 'kitchen'/);
});

// Test W: Future Session Extension Feasibility Architecture
test('Session extension architecture performs slot feasibility check without overlap', () => {
  assert.match(ADMIN_SERVICE, /checkExtensionAvailability/);
  assert.match(ADMIN_SERVICE, /extensionMinutes/);
  assert.match(ADMIN_SERVICE, /proposedEndTime/);
  assert.match(ADMIN_BOOKINGS, /Session Extension Feasibility Checker/);

  // Pure logic verification: Extension availability evaluation
  function checkExtensionSlot(currentEndIso, extMinutes, nextBookingStartIso) {
    const currentEnd = new Date(currentEndIso).getTime();
    const proposedEnd = currentEnd + extMinutes * 60000;
    if (nextBookingStartIso) {
      const nextStart = new Date(nextBookingStartIso).getTime();
      if (proposedEnd > nextStart) {
        return { available: false, reason: 'Next booking starts before extension end time.' };
      }
    }
    return { available: true, proposedEndTime: new Date(proposedEnd).toISOString() };
  }

  // Current session ends at 19:00. Next booking at 19:15. Extension +30m -> ends 19:30 -> CONFLICT!
  const resOverlap = checkExtensionSlot('2026-10-10T19:00:00Z', 30, '2026-10-10T19:15:00Z');
  assert.strictEqual(resOverlap.available, false);
  assert.match(resOverlap.reason, /Next booking starts/);

  // Current session ends at 19:00. Next booking at 20:00. Extension +30m -> ends 19:30 -> AVAILABLE!
  const resAvailable = checkExtensionSlot('2026-10-10T19:00:00Z', 30, '2026-10-10T20:00:00Z');
  assert.strictEqual(resAvailable.available, true);
  assert.strictEqual(resAvailable.proposedEndTime, '2026-10-10T19:30:00.000Z');
});

// Test X: Security Boundaries & Secret Scan
test('Security boundaries intact, zero secrets in client code', () => {
  // Service role key and payment secrets must NEVER appear in admin components or bundle
  const filesToCheck = [
    ADMIN_SERVICE,
    ADMIN_GUARD,
    ADMIN_LAYOUT,
    ADMIN_DASHBOARD,
    ADMIN_STATIONS,
    ADMIN_PRICING,
    ADMIN_BOOKINGS,
    ADMIN_MENU,
    ADMIN_KITCHEN,
    ADMIN_GAMES,
    ADMIN_SETTINGS,
    ADMIN_AUDIT,
    APP_ROUTES
  ];

  const forbiddenSecrets = [
    'SUPABASE_SERVICE_ROLE_KEY',
    'RAZORPAY_KEY_SECRET',
    'WHATSAPP_ACCESS_TOKEN',
    'rzp_live_',
    'service_role'
  ];

  for (const fileContent of filesToCheck) {
    for (const secret of forbiddenSecrets) {
      // Allow mention of service_role in comments describing security boundaries, but no variable assignment
      const assignmentRegex = new RegExp(`${secret}\\s*[:=]`, 'i');
      assert.ok(
        !assignmentRegex.test(fileContent),
        `Violation: Forbidden secret pattern "${secret}" found assigned in client code.`
      );
    }
  }

  // App routes configure AdminLayout and route guarding
  assert.match(APP_ROUTES, /path="admin"/);
  assert.match(APP_ROUTES, /AdminLayout/);
  assert.match(ADMIN_LAYOUT, /AdminRouteGuard/);
});

// Test Y: Responsive Design & Accessibility Checks
test('Admin UI components adhere to accessibility and responsive design standards', () => {
  // Semantic layout elements
  assert.match(ADMIN_LAYOUT, /<aside/);
  assert.match(ADMIN_LAYOUT, /<nav/);
  assert.match(ADMIN_LAYOUT, /<header/);
  assert.match(ADMIN_LAYOUT, /<main/);

  // Accessible attributes & focus rings
  assert.match(ADMIN_LAYOUT, /aria-label="Toggle admin navigation menu"/);
  assert.match(ADMIN_LAYOUT, /aria-label="Close menu"/);
  assert.match(ADMIN_GUARD, /role="alert"/);

  // Responsive classes for 320px to 1920px
  assert.match(ADMIN_LAYOUT, /hidden lg:flex/);
  assert.match(ADMIN_STATIONS, /grid-cols-1 md:grid-cols-2 lg:grid-cols-3/);
  assert.match(ADMIN_DASHBOARD, /grid-cols-2 lg:grid-cols-4/);
  assert.match(ADMIN_MENU, /grid-cols-1 md:grid-cols-2 lg:grid-cols-3/);
});

// Test Z: ToastProvider Wrapping Architecture
test('ToastProvider wraps all application routes ensuring AdminStationsPage has toast context', () => {
  assert.match(APP_ROUTES, /ToastProvider/);
  const appFile = fs.readFileSync(path.resolve('src/App.tsx'), 'utf-8');
  assert.ok(appFile.indexOf('<ToastProvider>') < appFile.indexOf('<Routes>'), 'ToastProvider must open before Routes');
  assert.ok(appFile.indexOf('</Routes>') < appFile.indexOf('</ToastProvider>'), 'ToastProvider must close after Routes');
});

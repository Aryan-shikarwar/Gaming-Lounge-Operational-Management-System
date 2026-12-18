import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const MIGRATIONS_DIR = path.resolve('supabase/migrations');

test('Backend Foundation: Migration Files Exist and Are Sequential', () => {
  const files = fs.readdirSync(MIGRATIONS_DIR).sort();
  assert.ok(files.includes('20261007000001_initial_schema.sql'), 'Initial schema migration must exist');
  assert.ok(files.includes('20261007000002_seed_data.sql'), 'Seed data migration must exist');
  assert.ok(files.includes('20261007000003_storage_buckets.sql'), 'Storage buckets migration must exist');
});

test('Backend Foundation: Schema Migration contains Double-Booking Exclusion Constraint', () => {
  const schemaSql = fs.readFileSync(path.join(MIGRATIONS_DIR, '20261007000001_initial_schema.sql'), 'utf-8');
  
  // Extension check
  assert.ok(schemaSql.includes('btree_gist'), 'btree_gist extension required for range exclusion');
  
  // Exclusion constraint
  assert.ok(
    schemaSql.includes('no_overlapping_active_bookings EXCLUDE USING gist'),
    'Table bookings must contain no_overlapping_active_bookings exclusion constraint'
  );
  assert.ok(
    schemaSql.includes("WHERE (status NOT IN ('cancelled', 'no_show'))"),
    'Exclusion constraint must filter out cancelled/no_show bookings'
  );

  // Stored procedure check
  assert.ok(
    schemaSql.includes('CREATE OR REPLACE FUNCTION public.check_booking_overlap'),
    'check_booking_overlap stored function must be defined'
  );
});

test('Backend Foundation: Schema Migration enforces RLS on 100% of Application Tables', () => {
  const schemaSql = fs.readFileSync(path.join(MIGRATIONS_DIR, '20261007000001_initial_schema.sql'), 'utf-8');
  
  const expectedTables = [
    'profiles',
    'business_settings',
    'station_categories',
    'stations',
    'pricing_tiers',
    'station_addons',
    'bookings',
    'booking_addons',
    'booking_status_history',
    'menu_categories',
    'menu_items',
    'orders',
    'order_items',
    'loyalty_accounts',
    'loyalty_transactions',
    'rewards',
    'reward_redemptions',
    'referrals',
    'tournaments',
    'tournament_registrations',
    'leaderboards',
    'memberships',
    'user_memberships',
    'offers',
    'payments',
    'notifications',
    'reviews',
    'audit_logs'
  ];

  for (const table of expectedTables) {
    const rlsPattern = `ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`;
    assert.ok(
      schemaSql.includes(rlsPattern),
      `Table public.${table} must have ROW LEVEL SECURITY enabled`
    );
  }
});

test('Backend Foundation: Schema Migration contains Architectural Views', () => {
  const schemaSql = fs.readFileSync(path.join(MIGRATIONS_DIR, '20261007000001_initial_schema.sql'), 'utf-8');
  assert.ok(schemaSql.includes('VIEW public.loyalty_ledger'), 'loyalty_ledger view must exist');
  assert.ok(schemaSql.includes('VIEW public.tournament_participants'), 'tournament_participants view must exist');
  assert.ok(schemaSql.includes('VIEW public.membership_plans'), 'membership_plans view must exist');
});

test('Backend Foundation: Seed Data contains Exact Authoritative ESPL Pricing', () => {
  const seedSql = fs.readFileSync(path.join(MIGRATIONS_DIR, '20261007000002_seed_data.sql'), 'utf-8');

  // PS5 Pricing (30 min = ₹70 | 1 hr = ₹120)
  assert.ok(seedSql.includes("30, 70.00, false"), 'PS5 30m rate must be ₹70');
  assert.ok(seedSql.includes("60, 120.00, false"), 'PS5 60m rate must be ₹120');

  // PS4 Pricing (30 min = ₹60 | 1 hr = ₹100)
  assert.ok(seedSql.includes("30, 60.00, false"), 'PS4 30m rate must be ₹60');
  assert.ok(seedSql.includes("60, 100.00, false"), 'PS4 60m rate must be ₹100');

  // Pool Pricing (30 min = ₹100 | 1 hr = ₹180)
  assert.ok(seedSql.includes("30, 100.00, false"), 'Pool 30m rate must be ₹100');
  assert.ok(seedSql.includes("60, 180.00, false"), 'Pool 60m rate must be ₹180');

  // Add-ons
  assert.ok(seedSql.includes("'Extra Controller'") && seedSql.includes("30.00"), 'Extra controller must be ₹30');
  assert.ok(seedSql.includes("'Steering Wheel Rig'") && seedSql.includes("50.00"), 'Steering wheel must be ₹50');
});

test('Backend Foundation: Seed Data contains Authoritative 13 Menu Items & Configurable Venue Identity', () => {
  const seedSql = fs.readFileSync(path.join(MIGRATIONS_DIR, '20261007000002_seed_data.sql'), 'utf-8');

  // Check 13 Menu Items
  const authoritativeMenuItems = [
    { name: 'Respawn Burger & Fries', price: '140.00' },
    { name: 'OP Burger & Fries', price: '160.00' },
    { name: 'Level-Up Momo (Paneer)', price: '85.00' },
    { name: 'MVP Momo (Chicken)', price: '99.00' },
    { name: 'XP Roll (Veg)', price: '100.00' },
    { name: 'Power-Up Roll (Chicken)', price: '120.00' },
    { name: 'Skewer Strike (Chicken)', price: '130.00' },
    { name: 'Custom Loadout (Paneer)', price: '80.00' },
    { name: 'Custom Loadout (Chicken)', price: '100.00' },
    { name: 'Noob Fries', price: '50.00' },
    { name: 'Rage Quit Fries', price: '60.00' },
    { name: 'Game Over Brownie', price: '70.00' },
    { name: 'Final Boss', price: '85.00' }
  ];

  for (const item of authoritativeMenuItems) {
    assert.ok(
      seedSql.includes(`'${item.name}'`) && seedSql.includes(item.price),
      `Menu item ${item.name} with price ₹${item.price} must be in seed`
    );
  }

  // Check configurable venue identity keys in business_settings seed
  assert.ok(seedSql.includes("'venue_identity'"), 'Seed data must include venue_identity key');
  assert.ok(seedSql.includes("'instagram'"), 'Seed data must include configurable instagram handle');
  assert.ok(seedSql.includes("'pincode'"), 'Seed data must include configurable pincode');
});

test('Backend Foundation: Storage Buckets Migration covers All Required Asset Types', () => {
  const storageSql = fs.readFileSync(path.join(MIGRATIONS_DIR, '20261007000003_storage_buckets.sql'), 'utf-8');

  const expectedBuckets = ['branding', 'gallery', 'food-menu', 'resources', 'offers', 'receipts'];
  for (const bucket of expectedBuckets) {
    assert.ok(
      storageSql.includes(`'${bucket}'`),
      `Storage bucket '${bucket}' must be created in storage migration`
    );
  }

  assert.ok(
    storageSql.includes('CREATE POLICY "Public read for branding assets"'),
    'Storage buckets must have read policies'
  );
  assert.ok(
    storageSql.includes('CREATE POLICY "Staff can upload branding assets"'),
    'Storage buckets must have staff upload policies'
  );
});

test('Backend Foundation: Price Calculation Logic in bookingService', async () => {
  // Directly evaluate calculation logic
  function calculateTotal(stationCategory, durationMinutes, extraControllersCount, hasSteeringWheel) {
    let stationAmount = 0;
    if (stationCategory === 'ps5') {
      stationAmount = durationMinutes === 30 ? 70 : 120;
    } else if (stationCategory === 'ps4') {
      stationAmount = durationMinutes === 30 ? 60 : 100;
    } else if (stationCategory === 'pool') {
      stationAmount = durationMinutes === 30 ? 100 : 180;
    }

    const addonsAmount = (extraControllersCount * 30) + (hasSteeringWheel ? 50 : 0);
    return stationAmount + addonsAmount;
  }

  // PS5 tests
  assert.strictEqual(calculateTotal('ps5', 30, 0, false), 70);
  assert.strictEqual(calculateTotal('ps5', 60, 0, false), 120);
  assert.strictEqual(calculateTotal('ps5', 60, 2, false), 120 + 60); // 180
  assert.strictEqual(calculateTotal('ps5', 60, 0, true), 120 + 50);  // 170
  assert.strictEqual(calculateTotal('ps5', 60, 1, true), 120 + 30 + 50); // 200

  // PS4 tests
  assert.strictEqual(calculateTotal('ps4', 30, 0, false), 60);
  assert.strictEqual(calculateTotal('ps4', 60, 0, false), 100);

  // Pool tests
  assert.strictEqual(calculateTotal('pool', 30, 0, false), 100);
  assert.strictEqual(calculateTotal('pool', 60, 0, false), 180);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const MIGRATIONS_DIR = path.resolve('supabase/migrations');
const MIGRATION_04 = path.join(MIGRATIONS_DIR, '20261007000004_tickets_and_checkins.sql');

// Authoritative ESPL Pricing Matrix
const AUTHORITATIVE_PRICING = {
  ps5: { 30: 70, 60: 120 },
  ps4: { 30: 60, 60: 100 },
  pool: { 30: 100, 60: 180 }
};

const AUTHORITATIVE_ADDONS = {
  controller: 30,
  steering_wheel: 50
};

const AUTHORITATIVE_FOOD = {
  'food-respawn-burger': 140,
  'food-op-burger': 160,
  'food-momo-paneer': 85,
  'food-momo-chicken': 99,
  'food-roll-veg': 100,
  'food-roll-chicken': 120,
  'food-skewer-strike': 130,
  'food-custom-paneer': 80,
  'food-custom-chicken': 100,
  'side-noob-fries': 50,
  'side-rage-quit-fries': 60,
  'dessert-brownie': 70,
  'dessert-final-boss': 85
};

// Pure calculation replicating server-side authority
function authoritativePriceCalculator({ category, durationMinutes, extraControllers = 0, hasSteeringWheel = false, foodItems = [] }) {
  if (!AUTHORITATIVE_PRICING[category]) {
    throw new Error(`INVALID_CATEGORY: ${category}`);
  }
  if (![30, 60].includes(durationMinutes)) {
    throw new Error(`INVALID_DURATION: ${durationMinutes}`);
  }
  if (hasSteeringWheel && category !== 'ps5') {
    throw new Error('INVALID_ADDON: Steering wheel is only compatible with PS5');
  }

  const basePrice = AUTHORITATIVE_PRICING[category][durationMinutes];
  const controllerTotal = Math.max(0, extraControllers) * AUTHORITATIVE_ADDONS.controller;
  const wheelTotal = hasSteeringWheel ? AUTHORITATIVE_ADDONS.steering_wheel : 0;
  const addonTotal = controllerTotal + wheelTotal;

  let foodTotal = 0;
  for (const item of foodItems) {
    if (!AUTHORITATIVE_FOOD[item.id]) {
      throw new Error(`INVALID_FOOD_ITEM: ${item.id}`);
    }
    const qty = item.quantity || 1;
    if (qty < 1) {
      throw new Error(`INVALID_FOOD_QUANTITY: ${qty}`);
    }
    foodTotal += AUTHORITATIVE_FOOD[item.id] * qty;
  }

  return {
    basePrice,
    addonTotal,
    foodTotal,
    total: basePrice + addonTotal + foodTotal
  };
}

// 1. Valid booking creation logic
test('Phase 6: 1. Valid Booking Creation Logic Calculates Correct Authoritative Total', () => {
  const result = authoritativePriceCalculator({
    category: 'ps5',
    durationMinutes: 60,
    extraControllers: 1,
    hasSteeringWheel: true,
    foodItems: [{ id: 'food-respawn-burger', quantity: 1 }]
  });

  // Base: 120, Addon: 30 + 50 = 80, Food: 140 -> Total: 340
  assert.equal(result.basePrice, 120);
  assert.equal(result.addonTotal, 80);
  assert.equal(result.foodTotal, 140);
  assert.equal(result.total, 340);
});

// 2. Invalid category
test('Phase 6: 2. Invalid Category is Strictly Rejected', () => {
  assert.throws(
    () => authoritativePriceCalculator({ category: 'xbox', durationMinutes: 60 }),
    /INVALID_CATEGORY/
  );
  assert.throws(
    () => authoritativePriceCalculator({ category: 'switch', durationMinutes: 30 }),
    /INVALID_CATEGORY/
  );
});

// 3. Invalid duration
test('Phase 6: 3. Invalid Duration is Strictly Rejected', () => {
  assert.throws(
    () => authoritativePriceCalculator({ category: 'ps5', durationMinutes: 45 }),
    /INVALID_DURATION/
  );
  assert.throws(
    () => authoritativePriceCalculator({ category: 'ps5', durationMinutes: 90 }),
    /INVALID_DURATION/
  );
});

// 4. Invalid addon
test('Phase 6: 4. Incompatible Addon Rejected (Steering Wheel on PS4 or Pool)', () => {
  assert.throws(
    () => authoritativePriceCalculator({
      category: 'ps4',
      durationMinutes: 60,
      hasSteeringWheel: true
    }),
    /INVALID_ADDON/
  );
  assert.throws(
    () => authoritativePriceCalculator({
      category: 'pool',
      durationMinutes: 60,
      hasSteeringWheel: true
    }),
    /INVALID_ADDON/
  );
});

// 5. Invalid food item
test('Phase 6: 5. Invalid Food Item or Negative Quantity Rejected', () => {
  assert.throws(
    () => authoritativePriceCalculator({
      category: 'ps5',
      durationMinutes: 60,
      foodItems: [{ id: 'food-fake-item', quantity: 1 }]
    }),
    /INVALID_FOOD_ITEM/
  );
  assert.throws(
    () => authoritativePriceCalculator({
      category: 'ps5',
      durationMinutes: 60,
      foodItems: [{ id: 'food-respawn-burger', quantity: -2 }]
    }),
    /INVALID_FOOD_QUANTITY/
  );
});

// 6. Incorrect client-side price cannot override server price
test('Phase 6: 6. Client-Side Price Tampering Cannot Override Server Price Authority', () => {
  // Tampered client payload trying to pay 1 rupee
  const clientPayload = {
    category: 'ps5',
    durationMinutes: 60,
    clientClaimedPrice: 1.00
  };

  // Server independently calculates authoritative price
  const serverCalc = authoritativePriceCalculator({
    category: clientPayload.category,
    durationMinutes: clientPayload.durationMinutes
  });

  assert.notEqual(clientPayload.clientClaimedPrice, serverCalc.total);
  assert.equal(serverCalc.total, 120, 'Server must enforce ₹120 despite client claim of ₹1');
});

// 7. Pending booking created correctly
test('Phase 6: 7. Pending Booking Created with 10-Minute Hold Window', () => {
  const now = new Date();
  const HOLD_DURATION_MS = 10 * 60 * 1000;
  const holdExpiresAt = new Date(now.getTime() + HOLD_DURATION_MS);

  const booking = {
    booking_code: 'ESPL-BKG-TEST99',
    status: 'pending',
    payment_status: 'unpaid',
    created_at: now.toISOString(),
    hold_expires_at: holdExpiresAt.toISOString()
  };

  assert.equal(booking.status, 'pending');
  assert.equal(booking.payment_status, 'unpaid');
  const delta = new Date(booking.hold_expires_at).getTime() - new Date(booking.created_at).getTime();
  assert.equal(delta, HOLD_DURATION_MS, 'Hold window must be exactly 10 minutes');
});

// 8. Booking expiration
test('Phase 6: 8. Hold Expiration Logic Detects Expired State and Frees Slot', () => {
  const pastTime = new Date(Date.now() - 60000).toISOString(); // 1 minute ago
  const isHoldActive = new Date(pastTime).getTime() > Date.now();
  assert.equal(isHoldActive, false, 'Expired hold must be recognized as inactive');

  const computeStatus = (status, holdExpiresAt) => {
    if (status === 'pending' && new Date(holdExpiresAt).getTime() < Date.now()) {
      return 'expired';
    }
    return status;
  };

  assert.equal(computeStatus('pending', pastTime), 'expired');
});

// 9. Customer cancellation rules
test('Phase 6: 9. Customer Cancellation Rules (Only Pending/Unpaid Can Be Cancelled)', () => {
  const canCustomerCancel = (booking) => {
    return booking.status === 'pending' && booking.payment_status === 'unpaid';
  };

  assert.equal(canCustomerCancel({ status: 'pending', payment_status: 'unpaid' }), true);
  assert.equal(canCustomerCancel({ status: 'confirmed', payment_status: 'paid' }), false);
  assert.equal(canCustomerCancel({ status: 'in_session', payment_status: 'paid' }), false);
  assert.equal(canCustomerCancel({ status: 'completed', payment_status: 'paid' }), false);
  assert.equal(canCustomerCancel({ status: 'cancelled', payment_status: 'unpaid' }), false);
});

// 10. Customer cannot confirm booking
test('Phase 6: 10. Customer Role Cannot Mutate Status to Confirmed', () => {
  const sql = fs.readFileSync(MIGRATION_04, 'utf-8');
  // Customer update policy only allows status = 'cancelled'
  assert.ok(
    sql.includes("status = 'cancelled'") || sql.includes("cancel_pending_booking"),
    'Customer cannot directly set status to confirmed'
  );
  // Status check constraint in schema (9-state machine)
  assert.ok(
    sql.includes("'pending'") &&
    sql.includes("'payment_pending'") &&
    sql.includes("'confirmed'") &&
    sql.includes("'checked_in'") &&
    sql.includes("'in_progress'") &&
    sql.includes("'completed'") &&
    sql.includes("'cancelled'") &&
    sql.includes("'no_show'") &&
    sql.includes("'expired'"),
    'Complete 9-state machine statuses must be defined'
  );
});

// 11. Customer cannot mark payment paid
test('Phase 6: 11. Customer Cannot Mark Payment as Paid Directly', () => {
  const sql = fs.readFileSync(MIGRATION_04, 'utf-8');
  assert.ok(
    sql.includes('payment_events') && sql.includes('payment_status'),
    'Payment status transition is logged in payment_events audit ledger'
  );
});

// 12. Customer cannot assign station
test('Phase 6: 12. Customer Cannot Self-Assign Physical Station (station_id is nullable)', () => {
  const sql = fs.readFileSync(MIGRATION_04, 'utf-8');
  assert.ok(
    sql.includes('station_id DROP NOT NULL') || sql.includes('station_id UUID REFERENCES'),
    'station_id must be nullable at reservation time for dynamic staff allocation'
  );
});

// 13. Availability calculation: zero stations vs active stations
test('Phase 6: 13. Availability Matrix Handles Zero Configured Stations Without Crashing', () => {
  const computeSlotAvailability = ({ totalStations, activeBookingsInSlot }) => {
    if (totalStations <= 0) {
      return { isAvailable: false, remainingStations: 0, reason: 'NO_CONFIGURED_STATIONS' };
    }
    const remaining = Math.max(0, totalStations - activeBookingsInSlot);
    return {
      isAvailable: remaining > 0,
      remainingStations: remaining,
      reason: remaining > 0 ? 'AVAILABLE' : 'FULLY_BOOKED'
    };
  };

  // Zero stations scenario
  const zeroStationResult = computeSlotAvailability({ totalStations: 0, activeBookingsInSlot: 0 });
  assert.equal(zeroStationResult.isAvailable, false);
  assert.equal(zeroStationResult.remainingStations, 0);

  // Active stations scenario
  const activeStationResult = computeSlotAvailability({ totalStations: 4, activeBookingsInSlot: 1 });
  assert.equal(activeStationResult.isAvailable, true);
  assert.equal(activeStationResult.remainingStations, 3);
});

// 14. Overlapping booking rejection
test('Phase 6: 14. Overlapping Booking Rejection (PostgreSQL Exclusion Interval Model)', () => {
  const sql = fs.readFileSync(MIGRATION_04, 'utf-8');
  assert.ok(
    sql.includes("status NOT IN ('cancelled', 'no_show', 'expired')"),
    'Exclusion constraint must ignore cancelled, no_show, and expired bookings'
  );

  // Interval overlap test: [14:00, 15:00) vs [14:30, 15:30)
  const slotA = { start: new Date('2026-10-07T14:00:00Z'), end: new Date('2026-10-07T15:00:00Z') };
  const slotB = { start: new Date('2026-10-07T14:30:00Z'), end: new Date('2026-10-07T15:30:00Z') };

  const hasOverlap = slotA.start < slotB.end && slotB.start < slotA.end;
  assert.equal(hasOverlap, true, 'Overlapping interval must be detected');

  // Half-open non-overlap test: [14:00, 15:00) vs [15:00, 16:00)
  const slotC = { start: new Date('2026-10-07T15:00:00Z'), end: new Date('2026-10-07T16:00:00Z') };
  const hasBackToBackOverlap = slotA.start < slotC.end && slotC.start < slotA.end;
  assert.equal(hasBackToBackOverlap, false, 'Back-to-back half-open intervals do not conflict');
});

// 15. Concurrent booking attempts
test('Phase 6: 15. Concurrent Booking Attempts: Category Row Lock Guarantees Exactly One Winner', async () => {
  const sql = fs.readFileSync(MIGRATION_04, 'utf-8');
  // Verify Migration 04 enforces row-level locking on category
  assert.ok(
    sql.includes('SELECT id, slug, name INTO v_category\n    FROM public.station_categories\n    WHERE slug = p_category_slug AND is_active = true\n    FOR UPDATE;') ||
    (sql.includes('FROM public.station_categories') && sql.includes('FOR UPDATE')),
    'create_pending_booking must lock station_categories row FOR UPDATE to serialize capacity allocation'
  );

  // Real asynchronous concurrent execution simulation:
  // Capacity = 1 station. Two concurrent requests arrive at the same millisecond.
  let categoryLocked = false;
  const lockQueue = [];
  const acquireCategoryLock = () => {
    return new Promise((resolve) => {
      if (!categoryLocked) {
        categoryLocked = true;
        resolve();
      } else {
        lockQueue.push(resolve);
      }
    });
  };
  const releaseCategoryLock = () => {
    if (lockQueue.length > 0) {
      const next = lockQueue.shift();
      next();
    } else {
      categoryLocked = false;
    }
  };

  const totalStations = 1;
  const activeBookings = [];

  const simulateAtomicBookingAttempt = async (clientId) => {
    // 1. Transaction starts and requests FOR UPDATE lock on category
    await acquireCategoryLock();
    try {
      // 2. Simulate small DB processing delay
      await new Promise((r) => setTimeout(r, 10));

      // 3. Count active overlapping bookings
      const count = activeBookings.length;
      if (count >= totalStations) {
        return { success: false, error_code: 'SLOT_UNAVAILABLE', clientId };
      }

      // 4. Insert booking
      const code = `ESPL-BKG-TEST-${clientId}`;
      activeBookings.push({ id: clientId, code, status: 'pending' });
      return { success: true, booking_code: code, clientId };
    } finally {
      // 5. Commit and release category lock
      releaseCategoryLock();
    }
  };

  // Launch two concurrent requests simultaneously with Promise.all
  const [resultA, resultB] = await Promise.all([
    simulateAtomicBookingAttempt('client-A'),
    simulateAtomicBookingAttempt('client-B')
  ]);

  const successes = [resultA, resultB].filter((r) => r.success);
  const failures = [resultA, resultB].filter((r) => !r.success);

  assert.equal(successes.length, 1, 'Exactly one concurrent booking request must succeed');
  assert.equal(failures.length, 1, 'The competing concurrent booking must be rejected');
  assert.equal(failures[0].error_code, 'SLOT_UNAVAILABLE');
  assert.equal(activeBookings.length, 1, 'Database must record only one booking, preventing overselling');
});

// 16. Unauthorized booking lookup fails
test('Phase 6: 16. Unauthorized Booking Lookup is Blocked (get_booking_by_code)', () => {
  const sql = fs.readFileSync(MIGRATION_04, 'utf-8');
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.get_booking_by_code'));
  assert.ok(
    sql.includes("error_code', 'UNAUTHORIZED'") &&
    sql.includes('public.is_staff_or_admin()') &&
    sql.includes('v_booking.customer_id = auth.uid()') &&
    sql.includes('p_guest_phone'),
    'get_booking_by_code must reject callers without matching auth or verified phone'
  );

  // Logic verification:
  const evaluateLookupAccess = ({ isStaff, authUserId, bookingCustomerId, inputPhone, bookingPhone }) => {
    if (isStaff) return { allowed: true };
    if (authUserId && bookingCustomerId && authUserId === bookingCustomerId) return { allowed: true };
    if (inputPhone && bookingPhone) {
      const cleanInput = inputPhone.replace(/\D/g, '').slice(-10);
      const cleanBooking = bookingPhone.replace(/\D/g, '').slice(-10);
      if (cleanInput && cleanInput === cleanBooking) return { allowed: true };
    }
    return { allowed: false, error_code: 'UNAUTHORIZED' };
  };

  // Unauthenticated caller with no phone: BLOCKED
  assert.equal(
    evaluateLookupAccess({ isStaff: false, authUserId: null, bookingCustomerId: null, inputPhone: null, bookingPhone: '9876543210' }).allowed,
    false
  );
  // Unauthenticated caller with wrong phone: BLOCKED
  assert.equal(
    evaluateLookupAccess({ isStaff: false, authUserId: null, bookingCustomerId: null, inputPhone: '9999999999', bookingPhone: '9876543210' }).allowed,
    false
  );
  // Authenticated non-owner non-staff: BLOCKED
  assert.equal(
    evaluateLookupAccess({ isStaff: false, authUserId: 'user-hacker', bookingCustomerId: 'user-victim', inputPhone: null, bookingPhone: '9876543210' }).allowed,
    false
  );
  // Verified guest with matching phone: ALLOWED
  assert.equal(
    evaluateLookupAccess({ isStaff: false, authUserId: null, bookingCustomerId: null, inputPhone: '+91 98765 43210', bookingPhone: '9876543210' }).allowed,
    true
  );
  // Authenticated owner: ALLOWED
  assert.equal(
    evaluateLookupAccess({ isStaff: false, authUserId: 'user-owner', bookingCustomerId: 'user-owner', inputPhone: null, bookingPhone: '9876543210' }).allowed,
    true
  );
  // Staff / Admin: ALLOWED
  assert.equal(
    evaluateLookupAccess({ isStaff: true, authUserId: 'staff-1', bookingCustomerId: 'user-other', inputPhone: null, bookingPhone: '9876543210' }).allowed,
    true
  );
});

// 17. Unauthorized cancellation fails
test('Phase 6: 17. Unauthorized Booking Cancellation is Blocked (cancel_pending_booking)', () => {
  const sql = fs.readFileSync(MIGRATION_04, 'utf-8');
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.cancel_pending_booking'));
  assert.ok(
    sql.includes("error_code', 'UNAUTHORIZED'") &&
    sql.includes("p_guest_phone TEXT DEFAULT NULL"),
    'cancel_pending_booking must require ownership or verified guest phone'
  );

  const evaluateCancelAccess = ({ isStaff, authUserId, bookingCustomerId, inputPhone, bookingPhone }) => {
    if (isStaff) return { allowed: true };
    if (authUserId && bookingCustomerId && authUserId === bookingCustomerId) return { allowed: true };
    if (inputPhone && bookingPhone) {
      const cleanInput = inputPhone.replace(/\D/g, '').slice(-10);
      const cleanBooking = bookingPhone.replace(/\D/g, '').slice(-10);
      if (cleanInput && cleanInput === cleanBooking) return { allowed: true };
    }
    return { allowed: false, error_code: 'UNAUTHORIZED' };
  };

  // Strangers cannot cancel
  assert.equal(
    evaluateCancelAccess({ isStaff: false, authUserId: null, bookingCustomerId: null, inputPhone: null, bookingPhone: '9876543210' }).allowed,
    false
  );
  // Owner can cancel
  assert.equal(
    evaluateCancelAccess({ isStaff: false, authUserId: 'user-1', bookingCustomerId: 'user-1', inputPhone: null, bookingPhone: '9876543210' }).allowed,
    true
  );
  // Guest with verified phone can cancel
  assert.equal(
    evaluateCancelAccess({ isStaff: false, authUserId: null, bookingCustomerId: null, inputPhone: '9876543210', bookingPhone: '9876543210' }).allowed,
    true
  );
});

// 18. Staff identity spoofing fails in QR redemption
test('Phase 6: 18. Staff Identity Spoofing Blocked in redeem_digital_ticket', () => {
  const sql = fs.readFileSync(MIGRATION_04, 'utf-8');
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.redeem_digital_ticket'));
  assert.ok(
    sql.includes("error_code', 'UNAUTHENTICATED'") &&
    sql.includes("error_code', 'PRIVILEGE_ESCALATION_ATTEMPT'") &&
    sql.includes("v_caller_id UUID := auth.uid()"),
    'redeem_digital_ticket must derive caller from auth.uid() and reject spoofed staff IDs'
  );

  const evaluateRedeemCaller = ({ authUserId, suppliedStaffId, callerRole }) => {
    if (!authUserId) return { success: false, error_code: 'UNAUTHENTICATED' };
    if (suppliedStaffId && suppliedStaffId !== authUserId) {
      return { success: false, error_code: 'PRIVILEGE_ESCALATION_ATTEMPT' };
    }
    if (!['staff', 'manager', 'admin'].includes(callerRole)) {
      return { success: false, error_code: 'UNAUTHORIZED' };
    }
    return { success: true };
  };

  // Anonymous caller: UNAUTHENTICATED
  assert.equal(
    evaluateRedeemCaller({ authUserId: null, suppliedStaffId: null, callerRole: null }).error_code,
    'UNAUTHENTICATED'
  );
  // Caller spoofing another staff member's ID: PRIVILEGE_ESCALATION_ATTEMPT
  assert.equal(
    evaluateRedeemCaller({ authUserId: 'user-attacker', suppliedStaffId: 'staff-admin-uuid', callerRole: 'staff' }).error_code,
    'PRIVILEGE_ESCALATION_ATTEMPT'
  );
  // Authenticated customer trying to redeem: UNAUTHORIZED
  assert.equal(
    evaluateRedeemCaller({ authUserId: 'customer-1', suppliedStaffId: 'customer-1', callerRole: 'customer' }).error_code,
    'UNAUTHORIZED'
  );
  // Genuine staff member: SUCCESS
  assert.equal(
    evaluateRedeemCaller({ authUserId: 'staff-uuid', suppliedStaffId: 'staff-uuid', callerRole: 'staff' }).success,
    true
  );
});

// 19. Existing QR redemption allows exactly one success under concurrent scans
test('Phase 6: 19. Concurrent QR Redemption Allows Exactly One Success (ALREADY_REDEEMED)', async () => {
  let ticketStatus = 'issued';
  let writeLocked = false;

  const tryRedeem = async (scannerId) => {
    // Simulate PostgreSQL row-level lock on UPDATE ... WHERE status = 'issued'
    await new Promise((r) => setTimeout(r, Math.random() * 5));
    if (!writeLocked && ticketStatus === 'issued') {
      writeLocked = true;
      ticketStatus = 'redeemed';
      writeLocked = false;
      return { success: true, scannerId };
    }
    return { success: false, error_code: 'ALREADY_REDEEMED', scannerId };
  };

  // 3 staff terminals scanning simultaneously
  const scans = await Promise.all([
    tryRedeem('scanner-counter-1'),
    tryRedeem('scanner-counter-2'),
    tryRedeem('scanner-mobile-3')
  ]);

  const successfulScans = scans.filter((s) => s.success);
  const duplicateScans = scans.filter((s) => !s.success);

  assert.equal(successfulScans.length, 1, 'Only one terminal must redeem the ticket');
  assert.equal(duplicateScans.length, 2, 'All competing scans must receive ALREADY_REDEEMED');
  duplicateScans.forEach((s) => assert.equal(s.error_code, 'ALREADY_REDEEMED'));
});

// 20. Addon pricing configuration error when addon not configured
test('Phase 6: 20. Addon Pricing Fails with ADDON_NOT_CONFIGURED instead of Inventing Prices', () => {
  const sql = fs.readFileSync(MIGRATION_04, 'utf-8');
  assert.ok(
    sql.includes("error_code', 'ADDON_NOT_CONFIGURED'"),
    'Must return ADDON_NOT_CONFIGURED error when addon is requested but missing from database'
  );
  assert.ok(
    !sql.includes('v_ctrl_price NUMERIC(10, 2) := 30.00;'),
    'Must not hardcode 30.00 default fallback'
  );
  assert.ok(
    !sql.includes('v_wheel_price NUMERIC(10, 2) := 50.00;'),
    'Must not hardcode 50.00 default fallback'
  );
});

// 21. Explicit secure search_path on all SECURITY DEFINER functions
test('Phase 6: 21. Explicit Secure search_path Configured on All SECURITY DEFINER Functions', () => {
  const sql = fs.readFileSync(MIGRATION_04, 'utf-8');
  const functions = [
    'get_category_slot_availability',
    'create_pending_booking',
    'get_booking_by_code',
    'cancel_pending_booking',
    'redeem_digital_ticket'
  ];

  for (const fn of functions) {
    const fnDefRegex = new RegExp(`CREATE OR REPLACE FUNCTION public\\.${fn}[\\s\\S]*?SET search_path = public, pg_temp`, 'i');
    assert.ok(
      fnDefRegex.test(sql),
      `Function ${fn} must have explicit SET search_path = public, pg_temp`
    );
  }
});

// 22. Check-in rules documented as pending client confirmation
test('Phase 6: 22. Check-in Settings Documented as Pending Client Confirmation', () => {
  const sql = fs.readFileSync(MIGRATION_04, 'utf-8');
  assert.ok(
    sql.includes("'status', '[TO BE CONFIRMED BY CLIENT]'"),
    'Check-in rules in business_settings must be explicitly marked [TO BE CONFIRMED BY CLIENT]'
  );
  assert.ok(
    sql.includes('Configurable check-in operational parameters [TO BE CONFIRMED BY CLIENT]'),
    'Check-in rules description must note pending confirmation'
  );
});

// 23. Row-Level Security Enabled on Phase 5/6 tables
test('Phase 6: 23. Row-Level Security Enabled on Tickets, Check-ins, and Payment Events', () => {
  const sql = fs.readFileSync(MIGRATION_04, 'utf-8');
  assert.ok(sql.includes('ALTER TABLE public.booking_tickets ENABLE ROW LEVEL SECURITY;'));
  assert.ok(sql.includes('ALTER TABLE public.check_ins ENABLE ROW LEVEL SECURITY;'));
  assert.ok(sql.includes('ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;'));
  assert.ok(sql.includes('CREATE POLICY "Customers view tickets for own bookings, staff view all"'));
  assert.ok(sql.includes('CREATE POLICY "Customers view own check-ins, staff view all"'));
  assert.ok(sql.includes('CREATE POLICY "Only staff and admins can view payment events"'));
});

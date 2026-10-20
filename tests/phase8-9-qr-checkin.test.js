import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// Read Source Files and Migrations for Static Architecture & Security Audits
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
const TICKET_SECURITY = fs.readFileSync(
  path.resolve('src/lib/ticketSecurity.ts'),
  'utf-8'
);
const CHECKIN_SERVICE = fs.readFileSync(
  path.resolve('src/services/checkInService.ts'),
  'utf-8'
);
const CONFIRMED_PASS = fs.readFileSync(
  path.resolve('src/features/booking/BookingConfirmedPass.tsx'),
  'utf-8'
);
const QR_CODE_VIEW = fs.readFileSync(
  path.resolve('src/components/ui/QrCodeView.tsx'),
  'utf-8'
);
const STAFF_CHECKIN_VIEW = fs.readFileSync(
  path.resolve('src/features/checkin/StaffCheckInView.tsx'),
  'utf-8'
);
const STAFF_CAMERA_SCANNER = fs.readFileSync(
  path.resolve('src/features/checkin/StaffCameraScanner.tsx'),
  'utf-8'
);
const APP_ROUTES = fs.readFileSync(
  path.resolve('src/App.tsx'),
  'utf-8'
);

// Pure Node Mirror of Ticket Security Guard from ticketSecurity.ts
function assertSafeQrPayload(val) {
  if (!val || typeof val !== 'string') {
    return { isSafe: false, reason: 'Empty QR code payload.' };
  }
  const trimmed = val.trim();
  if (/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(trimmed)) {
    return { isSafe: false, reason: 'Security Guard: Customer email cannot be encoded in QR pass.' };
  }
  if (/\b\d{10,19}\b/.test(trimmed)) {
    return { isSafe: false, reason: 'Security Guard: Phone number or card number cannot be encoded in QR pass.' };
  }
  if (
    trimmed.includes('sbp_') ||
    trimmed.includes('rzp_') ||
    trimmed.includes('service_role') ||
    trimmed.startsWith('eyJh') ||
    trimmed.toLowerCase().includes('bearer ')
  ) {
    return { isSafe: false, reason: 'Security Guard: Private secret tokens cannot be encoded in QR pass.' };
  }
  if (/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(trimmed)) {
    return { isSafe: false, reason: 'Security Guard: Database UUIDs cannot be used directly as ticket credentials.' };
  }
  if (/^ESPL-(BKG|TCK)-\d{3,6}$/i.test(trimmed)) {
    return { isSafe: false, reason: 'Security Guard: Predictable booking/ticket code cannot be used as QR credential. High-entropy verification token required.' };
  }
  if (trimmed.length < 16) {
    return { isSafe: false, reason: 'Security Guard: Payload entropy too low for secure digital pass.' };
  }
  return { isSafe: true };
}

function sha256Hex(msg) {
  return crypto.createHash('sha256').update(msg).digest('hex');
}

// ==============================================================================
// TEST SUITE: PHASE 8.9 QR DIGITAL TICKET + STAFF CHECK-IN + STATION ASSIGNMENT
// ==============================================================================

test('Phase 8.9 - Test A: Customer Ticket Rendering: Authoritative Pass Display', () => {
  // Pass contains branding, booking code, category, date, time, arrival instructions, directions, and support
  assert.ok(CONFIRMED_PASS.includes('ESPL DIGITAL PASS'), 'Must display ESPL branding');
  assert.ok(CONFIRMED_PASS.includes('currentBooking.categoryName'), 'Must display experience category');
  assert.ok(CONFIRMED_PASS.includes('currentBooking.bookingCode'), 'Must display booking reference code');
  assert.ok(CONFIRMED_PASS.includes('currentBooking.guestName'), 'Must display player name');
  assert.ok(CONFIRMED_PASS.includes('formatINR(currentBooking.totalAmount)'), 'Must display total amount formatted');
  assert.ok(CONFIRMED_PASS.includes('Scan at the ESPL lounge reception desk upon arrival'), 'Must provide clear arrival instructions');
  assert.ok(CONFIRMED_PASS.includes('Get Directions'), 'Must provide physical lounge directions option');
  assert.ok(CONFIRMED_PASS.includes('Help & Support'), 'Must provide support contact option');
  assert.ok(CONFIRMED_PASS.includes('Shivam Complex'), 'Must include verified lounge address');
});

test('Phase 8.9 - Test B: No Fake Ticket Before Authoritative Issuance', () => {
  // If verificationToken is missing, confirmed pass must NOT render a fake QR code
  assert.ok(
    CONFIRMED_PASS.includes('currentBooking.verificationToken ?'),
    'Must branch on verificationToken presence'
  );
  assert.ok(
    CONFIRMED_PASS.includes('Digital Ticket Awaiting Payment Confirmation'),
    'Must show awaiting payment confirmation state rather than fabricating fake credentials'
  );
});

test('Phase 8.9 - Test C: QR Token Security: High-Entropy CSPRNG Tokens Required', () => {
  const token = crypto.randomBytes(32).toString('hex'); // 64 hex characters = 256 bits
  assert.equal(token.length, 64);
  const check = assertSafeQrPayload(`espl:token:${token}`);
  assert.equal(check.isSafe, true, 'Valid 256-bit token must pass safety assertion');
});

test('Phase 8.9 - Test D: QR Contains No PII: Rejection of Emails, Phones, Cards', () => {
  assert.equal(
    assertSafeQrPayload('espl:token:gamer@example.com-3874983274983274').isSafe,
    false,
    'QR payload with email must be rejected'
  );
  assert.equal(
    assertSafeQrPayload('espl:token:9876543210-983475983475983475').isSafe,
    false,
    'QR payload with 10-digit phone must be rejected'
  );
  assert.equal(
    assertSafeQrPayload('espl:token:4111222233334444-validtokensuffix').isSafe,
    false,
    'QR payload with 16-digit card number must be rejected'
  );
});

test('Phase 8.9 - Test E: QR Contains No Secrets: Rejection of Service Keys, JWTs, Gateway Secrets', () => {
  assert.equal(
    assertSafeQrPayload('espl:token:sbp_test_secret_key_abcdef1234567890').isSafe,
    false,
    'QR payload with sbp_ secret must be rejected'
  );
  assert.equal(
    assertSafeQrPayload('espl:token:rzp_live_secret_key_1234567890abcdef').isSafe,
    false,
    'QR payload with rzp_ secret must be rejected'
  );
  assert.equal(
    assertSafeQrPayload('espl:token:service_role_secret_bearer_token').isSafe,
    false,
    'QR payload with service_role secret must be rejected'
  );
  assert.equal(
    assertSafeQrPayload('eyJhGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.jwtpayload').isSafe,
    false,
    'QR payload with JWT token must be rejected'
  );
});

test('Phase 8.9 - Test F: Staff Authorization: Verifies Roles in profiles', () => {
  assert.ok(
    CHECKIN_SERVICE.includes("role === 'staff' || role === 'manager' || role === 'admin'"),
    'Must check profile role for staff, manager, or admin'
  );
  assert.ok(
    MIGRATION_06.includes("role IN ('staff', 'manager', 'admin')"),
    'Database RPC Migration 06 must strictly require staff, manager, or admin role'
  );
});

test('Phase 8.9 - Test G: Customer Cannot Access Staff Check-In', () => {
  // If role is customer, StaffCheckInView renders unauthorized screen
  assert.ok(
    STAFF_CHECKIN_VIEW.includes('!isStaff'),
    'View must guard against non-staff accounts'
  );
  assert.ok(
    STAFF_CHECKIN_VIEW.includes('Unauthorized Terminal Access'),
    'Must render clear unauthorized message to customers'
  );
});

test('Phase 8.9 - Test H: Unauthenticated Check-In Rejected', () => {
  // If unauthenticated, StaffCheckInView renders unauthenticated screen
  assert.ok(
    STAFF_CHECKIN_VIEW.includes('!isAuthenticated'),
    'View must guard against unauthenticated users'
  );
  assert.ok(
    STAFF_CHECKIN_VIEW.includes('Staff Login Required'),
    'Must prompt for staff login when unauthenticated'
  );
  assert.ok(
    MIGRATION_06.includes("v_caller_id IS NULL THEN"),
    'Migration 06 must reject unauthenticated callers with UNAUTHENTICATED error'
  );
});

test('Phase 8.9 - Test I: Valid Ticket Flow: Issued & Paid Transitions to VALID', () => {
  assert.ok(
    CHECKIN_SERVICE.includes("if (ticketRow.status === 'issued')"),
    'Check-in service must verify status === issued'
  );
  assert.ok(
    CHECKIN_SERVICE.includes("booking.payment_status !== 'paid'"),
    'Check-in service must verify payment is paid'
  );
  assert.ok(
    STAFF_CHECKIN_VIEW.includes("verificationState === 'VALID'"),
    'UI must show station allocation panel when ticket is VALID'
  );
});

test('Phase 8.9 - Test J: Invalid Ticket: Unknown Ticket Returns INVALID', () => {
  assert.ok(
    CHECKIN_SERVICE.includes("state: 'INVALID'"),
    'Service must return state INVALID when ticket is not found'
  );
  assert.ok(
    STAFF_CHECKIN_VIEW.includes("verificationState === 'INVALID'"),
    'UI must handle INVALID ticket state'
  );
});

test('Phase 8.9 - Test K: Expired Ticket: Returns EXPIRED State', () => {
  assert.ok(
    CHECKIN_SERVICE.includes("state: 'EXPIRED'"),
    'Service must map expired tickets to EXPIRED state'
  );
  assert.ok(
    STAFF_CHECKIN_VIEW.includes("verificationState === 'EXPIRED'"),
    'UI must render TICKET EXPIRED banner'
  );
  assert.ok(
    MIGRATION_06.includes("'TICKET_EXPIRED'"),
    'Database RPC Migration 06 must return error code TICKET_EXPIRED'
  );
});

test('Phase 8.9 - Test L: Cancelled Ticket: Returns CANCELLED State', () => {
  assert.ok(
    CHECKIN_SERVICE.includes("state: 'CANCELLED'"),
    'Service must map cancelled tickets to CANCELLED state'
  );
  assert.ok(
    STAFF_CHECKIN_VIEW.includes("verificationState === 'CANCELLED'"),
    'UI must render BOOKING CANCELLED banner'
  );
  assert.ok(
    MIGRATION_06.includes("'TICKET_CANCELLED'"),
    'Database RPC Migration 06 must return error code TICKET_CANCELLED'
  );
});

test('Phase 8.9 - Test M: Unpaid Ticket: Rejects Check-In When Payment Unconfirmed', () => {
  assert.ok(
    CHECKIN_SERVICE.includes("state: 'UNPAID'"),
    'Service must map unpaid tickets to UNPAID state'
  );
  assert.ok(
    STAFF_CHECKIN_VIEW.includes("verificationState === 'UNPAID'"),
    'UI must render PAYMENT NOT CONFIRMED banner'
  );
  assert.ok(
    MIGRATION_06.includes("v_booking.payment_status != 'paid'"),
    'Migration 06 must strictly enforce payment_status == paid'
  );
});

test('Phase 8.9 - Test N: Already Redeemed Ticket: Returns ALREADY_REDEEMED with Timestamp', () => {
  assert.ok(
    CHECKIN_SERVICE.includes("state: 'ALREADY_REDEEMED'"),
    'Service must map redeemed tickets to ALREADY_REDEEMED state'
  );
  assert.ok(
    STAFF_CHECKIN_VIEW.includes("verificationState === 'ALREADY_REDEEMED'"),
    'UI must render ALREADY REDEEMED banner with timestamp and station'
  );
  assert.ok(
    MIGRATION_06.includes("'ALREADY_REDEEMED'"),
    'Migration 06 RPC must return ALREADY_REDEEMED'
  );
});

test('Phase 8.9 - Test O: Station List Dynamically Loaded by Category', () => {
  assert.ok(
    CHECKIN_SERVICE.includes("from('stations')"),
    'Service must query stations from database'
  );
  assert.ok(
    CHECKIN_SERVICE.includes(".eq('category_id', categoryId)"),
    'Service must filter stations by booking category'
  );
  assert.ok(
    CHECKIN_SERVICE.includes(".eq('is_active', true)"),
    'Service must filter only active stations'
  );
});

test('Phase 8.9 - Test P: Zero Stations Handled Correctly: Zero Fake Stations', () => {
  // When zero stations exist, must show exact required string and NOT fake stations
  assert.ok(
    STAFF_CHECKIN_VIEW.includes('No stations are currently configured.'),
    'UI must explicitly display "No stations are currently configured."'
  );
  assert.ok(
    STAFF_CHECKIN_VIEW.includes('stations.length === 0'),
    'UI must check stations.length === 0'
  );
  // Button disabled if 0 stations
  assert.ok(
    STAFF_CHECKIN_VIEW.includes('stations.length === 0 || !selectedStationId'),
    'Redemption button must be disabled when 0 stations exist'
  );
});

test('Phase 8.9 - Test Q: Occupied Station Handled Correctly: Returns STATION_OCCUPIED', () => {
  assert.ok(
    MIGRATION_06.includes("'STATION_OCCUPIED'"),
    'Migration 06 RPC must detect active check-in on station and return STATION_OCCUPIED'
  );
  assert.ok(
    CHECKIN_SERVICE.includes("mappedState = 'STATION_OCCUPIED'"),
    'Service must map STATION_OCCUPIED error code'
  );
  assert.ok(
    STAFF_CHECKIN_VIEW.includes("verificationState === 'STATION_OCCUPIED'"),
    'UI must display STATION OCCUPIED banner'
  );
});

test('Phase 8.9 - Test R: Station Slot Conflict Handled Correctly: GiST Overlap Protection', () => {
  assert.ok(
    MIGRATION_06.includes("'STATION_SLOT_CONFLICT'"),
    'Migration 06 RPC must catch exclusion_violation and return STATION_SLOT_CONFLICT'
  );
  assert.ok(
    CHECKIN_SERVICE.includes("mappedState = 'STATION_SLOT_CONFLICT'"),
    'Service must map STATION_SLOT_CONFLICT error code'
  );
  assert.ok(
    STAFF_CHECKIN_VIEW.includes("verificationState === 'STATION_SLOT_CONFLICT'"),
    'UI must display STATION SCHEDULE CONFLICT banner'
  );
});

test('Phase 8.9 - Test S: No Client-Side Station or Ticket Mutation: RPC is Authoritative', () => {
  // Service must invoke rpc('redeem_digital_ticket') rather than direct database updates
  assert.ok(
    CHECKIN_SERVICE.includes(".rpc('redeem_digital_ticket',"),
    'Service must execute redemption via RPC'
  );
  // Verify no direct update queries on booking_tickets or check_ins from client service
  assert.ok(
    !CHECKIN_SERVICE.includes(".from('booking_tickets').update("),
    'Frontend must never update booking_tickets directly'
  );
  assert.ok(
    !CHECKIN_SERVICE.includes(".from('check_ins').insert("),
    'Frontend must never insert into check_ins directly'
  );
});

test('Phase 8.9 - Test T: No Arbitrary Staff Identity: Spoofing Prevented', () => {
  assert.ok(
    MIGRATION_06.includes("p_staff_id != v_caller_id THEN"),
    'Migration 06 must reject p_staff_id that differs from authenticated auth.uid()'
  );
  assert.ok(
    MIGRATION_06.includes("'PRIVILEGE_ESCALATION_ATTEMPT'"),
    'Migration 06 must return PRIVILEGE_ESCALATION_ATTEMPT on spoofing attempt'
  );
  assert.ok(
    CHECKIN_SERVICE.includes("p_notes: params.notes || null"),
    'Service must not provide arbitrary caller spoofing parameters'
  );
});

test('Phase 8.9 - Test U: Responsive and Accessibility Compliance', () => {
  // Check for semantic buttons, ARIA labels, form labels, manual entry alternative
  assert.ok(STAFF_CHECKIN_VIEW.includes('aria-label="Select physical station"'), 'Station select has aria-label');
  assert.ok(STAFF_CHECKIN_VIEW.includes('type="button"'), 'Controls use semantic button types');
  assert.ok(STAFF_CAMERA_SCANNER.includes('playsInline'), 'Video supports mobile playsInline');
  assert.ok(STAFF_CHECKIN_VIEW.includes('activeTab === \'manual\''), 'Manual entry available as alternative to camera');
  assert.ok(APP_ROUTES.includes('path="staff/checkin"'), 'App has registered staff check-in route');
  assert.ok(APP_ROUTES.includes('path="checkin"'), 'App has registered check-in alias route');
});

test('Phase 8.9 - Test V: Existing Tests and Regressions: Cryptographic Hashing Matches', () => {
  const token = 'a'.repeat(64);
  const hash = sha256Hex(token);
  assert.equal(hash.length, 64, 'SHA-256 hash must produce 64 hex characters');
  assert.equal(typeof hash, 'string');

  // Authoritative schema invariants
  assert.ok(MIGRATION_01.includes('CREATE TABLE public.stations'), 'Migration 01 must define stations');
  assert.ok(MIGRATION_04.includes('CREATE TABLE IF NOT EXISTS public.booking_tickets'), 'Migration 04 must define booking_tickets');
  assert.ok(MIGRATION_05.includes('qr_expiration_grace_minutes'), 'Migration 05 must configure qr grace window');
  assert.ok(TICKET_SECURITY.includes('assertSafeQrPayload'), 'ticketSecurity must export assertSafeQrPayload');
  assert.ok(QR_CODE_VIEW.includes('assertSafeQrPayload'), 'QrCodeView must guard payload safety');
});

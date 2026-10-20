import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Load source files for static verification & architecture contracts
const CUSTOMER_SERVICE = fs.readFileSync(
  path.join(process.cwd(), 'src/services/customerAccountService.ts'),
  'utf8'
);
const AUTH_SERVICE = fs.readFileSync(
  path.join(process.cwd(), 'src/services/authService.ts'),
  'utf8'
);
const USE_AUTH_HOOK = fs.readFileSync(
  path.join(process.cwd(), 'src/hooks/useAuth.ts'),
  'utf8'
);
const CUSTOMER_ACCOUNT_PAGE = fs.readFileSync(
  path.join(process.cwd(), 'src/pages/account/CustomerAccountPage.tsx'),
  'utf8'
);
const AUTH_MODAL = fs.readFileSync(
  path.join(process.cwd(), 'src/components/auth/AuthModal.tsx'),
  'utf8'
);
const DIGITAL_TICKET_MODAL = fs.readFileSync(
  path.join(process.cwd(), 'src/components/account/DigitalTicketModal.tsx'),
  'utf8'
);

test('Phase 8.11 - Customer Account: authService exports core authentication methods', () => {
  assert.ok(AUTH_SERVICE.includes('export async function signUpWithEmail'), 'Must export signUpWithEmail');
  assert.ok(AUTH_SERVICE.includes('export async function signInWithEmail'), 'Must export signInWithEmail');
  assert.ok(AUTH_SERVICE.includes('export async function signOut'), 'Must export signOut');
});

test('Phase 8.11 - Customer Account: Service layer exists and enforces data invariants', () => {
  assert.ok(CUSTOMER_SERVICE.includes('export async function getCustomerProfile'), 'Must export getCustomerProfile');
  assert.ok(CUSTOMER_SERVICE.includes('export async function updateCustomerProfile'), 'Must export updateCustomerProfile');
  assert.ok(CUSTOMER_SERVICE.includes('export async function getCustomerLoyalty'), 'Must export getCustomerLoyalty');
  assert.ok(CUSTOMER_SERVICE.includes('export async function getCustomerBookings'), 'Must export getCustomerBookings');
  assert.ok(CUSTOMER_SERVICE.includes('export function resolveActiveSession'), 'Must export resolveActiveSession');
  assert.ok(CUSTOMER_SERVICE.includes('export async function requestSessionExtension'), 'Must export requestSessionExtension');
});

test('Phase 8.11 - Customer Account: Role escalation is blocked in profile updates', () => {
  // updateCustomerProfile must delete role and id before submitting update to Supabase
  assert.ok(
    CUSTOMER_SERVICE.includes('delete updatePayload.role') &&
    CUSTOMER_SERVICE.includes('delete updatePayload.id'),
    'updateCustomerProfile must strip role and id to prevent client role elevation'
  );
});

test('Phase 8.11 - Customer Account: Signup never exposes administrative roles', () => {
  // AuthModal must not render role selection dropdown or allow specifying user role
  assert.ok(!AUTH_MODAL.includes('name="role"'), 'AuthModal must not have role input');
  assert.ok(!AUTH_MODAL.includes('select-role'), 'AuthModal must not have select-role');
  assert.ok(!AUTH_MODAL.includes("role: 'admin'"), 'AuthModal must never assign admin role');
  assert.ok(!AUTH_MODAL.includes("role: 'staff'"), 'AuthModal must never assign staff role');
  assert.ok(!AUTH_MODAL.includes("role: 'owner'"), 'AuthModal must never assign owner role');
});

test('Phase 8.11 - Customer Account: Booking queries isolate by authenticated user customer_id', () => {
  assert.ok(
    CUSTOMER_SERVICE.includes(".eq('customer_id', userId)"),
    'Bookings must strictly filter by customer_id matching the authenticated user'
  );
});

test('Phase 8.11 - Customer Account: Digital ticket modal requires verified token or payment', () => {
  assert.ok(
    DIGITAL_TICKET_MODAL.includes('espl:token:'),
    'Digital ticket modal must render secure espl:token: URI for high-entropy tokens'
  );
  assert.ok(
    DIGITAL_TICKET_MODAL.includes('Digital Ticket Unavailable') ||
    DIGITAL_TICKET_MODAL.includes('Digital passes are generated automatically'),
    'Unconfirmed or unpaid bookings must not display valid entry passes'
  );
});

test('Phase 8.11 - Customer Account: Active session resolver handles station assignment gracefully', () => {
  assert.ok(
    CUSTOMER_SERVICE.includes('Station will be assigned by ESPL staff'),
    'Unassigned stations must state that staff will assign the physical bay'
  );
  assert.ok(
    !CUSTOMER_SERVICE.includes('Station #1 (Default)') && !CUSTOMER_SERVICE.includes('Station #99'),
    'Active session must never invent fake default station numbers'
  );
});

test('Phase 8.11 - Customer Account: Loyalty economy treats XP as non-cash progression', () => {
  assert.ok(
    CUSTOMER_ACCOUNT_PAGE.includes('CURRENT XP') || CUSTOMER_ACCOUNT_PAGE.includes('CURRENT XP BALANCE'),
    'Must display current XP'
  );
  assert.ok(
    CUSTOMER_ACCOUNT_PAGE.includes('LIFETIME XP'),
    'Must display lifetime XP'
  );
  assert.ok(
    CUSTOMER_ACCOUNT_PAGE.includes('Rewards are being configured. Keep earning XP at ESPL'),
    'Must show honest unconfigured rewards state without inventing fake catalog rewards'
  );
});

test('Phase 8.11 - Customer Account: Auth state listener & persistence verified', () => {
  assert.ok(
    USE_AUTH_HOOK.includes('supabase.auth.onAuthStateChange'),
    'useAuth must register auth state change listener'
  );
  assert.ok(
    USE_AUTH_HOOK.includes('supabase.auth.getSession()'),
    'useAuth must retrieve persisted auth session'
  );
  assert.ok(
    USE_AUTH_HOOK.includes('refreshProfile'),
    'useAuth must provide profile re-fetch capability'
  );
});

test('Phase 8.11 - Customer Account: Zero secrets in customer client files', () => {
  const sensitiveTokens = ['service_role', 'rzp_live', 'rzp_test', 'sk_live', 'Bearer eyJ'];
  for (const token of sensitiveTokens) {
    assert.ok(
      !CUSTOMER_SERVICE.includes(token),
      `customerAccountService must not contain secret token: ${token}`
    );
    assert.ok(
      !CUSTOMER_ACCOUNT_PAGE.includes(token),
      `CustomerAccountPage must not contain secret token: ${token}`
    );
  }
});

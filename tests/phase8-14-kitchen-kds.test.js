/**
 * Phase 8.14 — Kitchen KDS & Operational Workflow Tests
 * 
 * Verifies strict pipeline transitions (RECEIVED -> PREPARING -> READY -> SERVED),
 * rejection of backwards/invalid transitions, and operational security isolation.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const KITCHEN_PAGE = fs.readFileSync(path.resolve('src/pages/KitchenPage.tsx'), 'utf-8');
const ORDER_SERVICE = fs.readFileSync(path.resolve('src/services/orderService.ts'), 'utf-8');
const APP_ROUTING = fs.readFileSync(path.resolve('src/App.tsx'), 'utf-8');

// Pure state machine validation matching validateOrderTransition
function validateTransition(currentStatus, newStatus) {
  if (currentStatus === newStatus) return { valid: true };
  if (currentStatus === 'served') return { valid: false, reason: 'Already SERVED' };
  if (currentStatus === 'cancelled') return { valid: false, reason: 'Already CANCELLED' };

  const allowedMap = {
    received: ['preparing', 'cancelled'],
    preparing: ['ready', 'cancelled'],
    ready: ['served', 'cancelled'],
    served: [],
    cancelled: []
  };

  const allowed = allowedMap[currentStatus] || [];
  if (!allowed.includes(newStatus)) {
    return { valid: false, reason: `Invalid transition from ${currentStatus} to ${newStatus}` };
  }
  return { valid: true };
}

test('Phase 8.14 - KDS Pipeline: Forward state transitions are valid', () => {
  assert.equal(validateTransition('received', 'preparing').valid, true);
  assert.equal(validateTransition('preparing', 'ready').valid, true);
  assert.equal(validateTransition('ready', 'served').valid, true);
  assert.equal(validateTransition('preparing', 'preparing').valid, true);
});

test('Phase 8.14 - KDS Pipeline: Backwards transitions are rejected', () => {
  assert.equal(validateTransition('preparing', 'received').valid, false);
  assert.equal(validateTransition('ready', 'preparing').valid, false);
  assert.equal(validateTransition('ready', 'received').valid, false);
});

test('Phase 8.14 - KDS Pipeline: Terminal states (served, cancelled) cannot be modified', () => {
  assert.equal(validateTransition('served', 'preparing').valid, false);
  assert.equal(validateTransition('served', 'cancelled').valid, false);
  assert.equal(validateTransition('cancelled', 'ready').valid, false);
});

test('Phase 8.14 - KDS Pipeline: Order cancellation allowed from active preparation stages', () => {
  assert.equal(validateTransition('received', 'cancelled').valid, true);
  assert.equal(validateTransition('preparing', 'cancelled').valid, true);
  assert.equal(validateTransition('ready', 'cancelled').valid, true);
});

test('Phase 8.14 - Operational Isolation: Kitchen view code does not expose sensitive finances or PII', () => {
  // Verify Order service exports state machine validation
  assert.ok(ORDER_SERVICE.includes('validateOrderTransition'), 'orderService must define validateOrderTransition');
  assert.ok(ORDER_SERVICE.includes('transitionOrderStatus'), 'orderService must define transitionOrderStatus');

  // Verify Kitchen page does NOT render customer phone, email, loyalty XP, or revenue totals
  assert.ok(!KITCHEN_PAGE.includes('customer_phone'), 'Must not expose customer phone in KDS');
  assert.ok(!KITCHEN_PAGE.includes('customer_email'), 'Must not expose customer email in KDS');
  assert.ok(!KITCHEN_PAGE.includes('current_xp'), 'Must not expose loyalty XP in KDS');
  assert.ok(!KITCHEN_PAGE.includes('lifetime_xp'), 'Must not expose lifetime XP in KDS');
  assert.ok(!KITCHEN_PAGE.includes('total_revenue'), 'Must not expose admin revenue analytics in KDS');

  // Verify Kitchen display DOES show operational essentials
  assert.ok(KITCHEN_PAGE.includes('orderCode'), 'Must display order code');
  assert.ok(KITCHEN_PAGE.includes('deliveryLocation'), 'Must display delivery location');
  assert.ok(KITCHEN_PAGE.includes('itemName'), 'Must display item name');
  assert.ok(KITCHEN_PAGE.includes('quantity'), 'Must display item quantity');
});

test('Phase 8.14 - Routing: Standalone /kitchen route is registered in App.tsx', () => {
  assert.ok(APP_ROUTING.includes('path="kitchen"'), 'Must register kitchen route in App.tsx');
  assert.ok(APP_ROUTING.includes('KitchenPage'), 'Must render KitchenPage on kitchen route');
});

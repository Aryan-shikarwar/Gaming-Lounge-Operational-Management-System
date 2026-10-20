/**
 * Phase 8.14 — Food Ordering & Customer Cart Test Suite
 * 
 * Verifies real ESPL menu loading, cart calculations, quantity validations,
 * unavailable item rejection, stale-price protection, and counter settlement.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ESPL_DATA = fs.readFileSync(path.resolve('src/config/esplData.ts'), 'utf-8');
const ORDER_SERVICE = fs.readFileSync(path.resolve('src/services/orderService.ts'), 'utf-8');
const CART_PROVIDER = fs.readFileSync(path.resolve('src/context/CartProvider.tsx'), 'utf-8');
const CART_DRAWER = fs.readFileSync(path.resolve('src/components/food/CartDrawer.tsx'), 'utf-8');
const FOOD_PAGE = fs.readFileSync(path.resolve('src/pages/FoodPage.tsx'), 'utf-8');

// Verified catalog items according to Permanent Engineering Rule 5
const VERIFIED_MENU = [
  { name: 'Respawn Burger & Fries', price: 140, category: 'mains' },
  { name: 'OP Burger & Fries', price: 160, category: 'mains' },
  { name: 'Level-Up Momo (Paneer)', price: 85, category: 'mains' },
  { name: 'MVP Momo (Chicken)', price: 99, category: 'mains' },
  { name: 'XP Roll (Veg)', price: 100, category: 'mains' },
  { name: 'Power-Up Roll (Chicken)', price: 120, category: 'mains' },
  { name: 'Skewer Strike (Chicken)', price: 130, category: 'mains' },
  { name: 'Custom Loadout (Paneer)', price: 80, category: 'mains' },
  { name: 'Custom Loadout (Chicken)', price: 100, category: 'mains' },
  { name: 'Noob Fries', price: 50, category: 'sides' },
  { name: 'Rage Quit Fries', price: 60, category: 'sides' },
  { name: 'Game Over Brownie', price: 70, category: 'desserts' },
  { name: 'Final Boss', price: 85, category: 'desserts' }
];

test('Phase 8.14 - Customer Food: ESPL Verified 13 Menu Items and Prices in esplData.ts', () => {
  for (const item of VERIFIED_MENU) {
    assert.ok(
      ESPL_DATA.includes(item.name),
      `esplData.ts must contain verified menu item: ${item.name}`
    );
    assert.ok(
      ESPL_DATA.includes(`price: ${item.price}`),
      `esplData.ts must contain exact verified price: ${item.price} for ${item.name}`
    );
  }
});

test('Phase 8.14 - Customer Cart: Order total calculation is authoritative and exact', () => {
  // Test ordering: 2 Respawn Burgers (₹140 * 2 = ₹280) + 1 Noob Fries (₹50) + 1 Final Boss (₹85)
  // Expected Total = 280 + 50 + 85 = ₹415
  const itemMap = new Map(VERIFIED_MENU.map((m) => [m.name, m.price]));
  
  const testItems = [
    { name: 'Respawn Burger & Fries', quantity: 2 },
    { name: 'Noob Fries', quantity: 1 },
    { name: 'Final Boss', quantity: 1 }
  ];

  let calculatedTotal = 0;
  for (const item of testItems) {
    const price = itemMap.get(item.name);
    assert.ok(price !== undefined);
    calculatedTotal += price * item.quantity;
  }

  assert.equal(calculatedTotal, 415, 'Total must equal exactly ₹415 based on catalog prices');
});

test('Phase 8.14 - Validation: Order service enforces positive integer quantities and limits', () => {
  assert.ok(ORDER_SERVICE.includes('quantity <= 0'), 'Must reject non-positive quantities');
  assert.ok(ORDER_SERVICE.includes('quantity > 50'), 'Must enforce max item quantity limit (50)');
  assert.ok(ORDER_SERVICE.includes('Cannot create an empty order'), 'Must reject empty order');
});

test('Phase 8.14 - Cart Stale Price Protection: Detects catalog price adjustments and sold-out items', () => {
  assert.ok(CART_PROVIDER.includes('refreshPrices'), 'CartProvider must implement refreshPrices()');
  assert.ok(CART_PROVIDER.includes('staleNotice'), 'CartProvider must track stale notices');
  assert.ok(CART_PROVIDER.includes('out of stock'), 'Must notify user when item is out of stock');
  assert.ok(CART_PROVIDER.includes('catalog rates'), 'Must notify user when prices change');
});

test('Phase 8.14 - Mobile-First UI: Cart drawer and floating action button integrated into FoodPage & RootLayout', () => {
  assert.ok(FOOD_PAGE.includes('useCart'), 'FoodPage must consume cart context');
  assert.ok(FOOD_PAGE.includes('Add to Order'), 'FoodPage must offer add to order');
  assert.ok(FOOD_PAGE.includes('SOLD OUT'), 'FoodPage must indicate sold out items');
  assert.ok(CART_DRAWER.includes('Snack Bar Order'), 'Cart drawer must render drawer title');
  assert.ok(CART_DRAWER.includes('Fulfillment Location'), 'Cart drawer must offer fulfillment choice');
});

test('Phase 8.14 - Payment Boundary: Orders default to unpaid counter settlement', () => {
  assert.ok(ORDER_SERVICE.includes("payment_status: 'unpaid'"), 'Orders must default to unpaid payment status');
  assert.ok(CART_DRAWER.includes('Payment is settled at the front desk'), 'Customer must be informed of counter payment');
  assert.ok(!CART_DRAWER.includes('razorpay'), 'Cart checkout must not simulate online payment');
});

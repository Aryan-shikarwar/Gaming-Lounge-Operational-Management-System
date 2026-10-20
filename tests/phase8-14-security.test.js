/**
 * Phase 8.14 — Food Security, Server-Authoritative Pricing & Migration 10 Safety Tests
 * 
 * Verifies server pricing authority, tamper resistance, SQL security definer hygiene,
 * historical price snapshots, and non-destructive schema design.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

test('Phase 8.14 - Candidate Migration 10: Exists and is non-destructive', () => {
  const migPath = path.join(rootDir, 'supabase', 'migrations', '20261010000010_food_ordering_kitchen.sql');
  assert.ok(fs.existsSync(migPath), 'Candidate Migration 10 file must exist');

  const sql = fs.readFileSync(migPath, 'utf8');

  // Verify non-destructive additions
  assert.ok(/ALTER TABLE public\.orders[\s\S]*?ADD COLUMN IF NOT EXISTS/i.test(sql), 'Must use ADD COLUMN IF NOT EXISTS');
  assert.ok(sql.includes('delivery_location'), 'Must add delivery_location');
  assert.ok(sql.includes('order_notes'), 'Must add order_notes');
  assert.ok(sql.includes('fulfilled_at'), 'Must add fulfilled_at');

  // Verify no destructive statements
  assert.ok(!sql.match(/DROP TABLE (IF EXISTS )?public\.orders/i), 'Must NOT drop orders table');
  assert.ok(!sql.match(/DROP TABLE (IF EXISTS )?public\.order_items/i), 'Must NOT drop order_items table');
  assert.ok(!sql.match(/DROP TABLE (IF EXISTS )?public\.menu_items/i), 'Must NOT drop menu_items table');
  assert.ok(!sql.match(/TRUNCATE/i), 'Must NOT truncate any table');
});

test('Phase 8.14 - Server Pricing Authority: Client cannot specify unit price or total amount in RPC', () => {
  const migPath = path.join(rootDir, 'supabase', 'migrations', '20261010000010_food_ordering_kitchen.sql');
  const sql = fs.readFileSync(migPath, 'utf8');

  // Check RPC signature
  assert.ok(sql.includes('FUNCTION public.create_customer_order'), 'Must define create_customer_order RPC');
  
  // Verify that unit price is looked up from public.menu_items
  assert.ok(
    /SELECT name, price, is_available[\s\S]*?FROM public\.menu_items/i.test(sql),
    'create_customer_order must select name and price authoritative from menu_items table'
  );

  // Verify that client price is NOT accepted as a parameter
  assert.ok(
    !sql.includes('p_total_amount'),
    'RPC must NOT accept a client-provided total_amount'
  );
  assert.ok(
    !sql.includes('p_unit_price'),
    'RPC must NOT accept a client-provided unit_price'
  );
});

test('Phase 8.14 - Security: All SECURITY DEFINER functions use explicit search_path', () => {
  const migPath = path.join(rootDir, 'supabase', 'migrations', '20261010000010_food_ordering_kitchen.sql');
  const sql = fs.readFileSync(migPath, 'utf8');

  // Every SECURITY DEFINER must have SET search_path = public, pg_temp
  const definerMatches = sql.match(/SECURITY DEFINER/gi) || [];
  const searchPathMatches = sql.match(/SET search_path = public, pg_temp/gi) || [];

  assert.ok(definerMatches.length > 0, 'Must have SECURITY DEFINER functions');
  assert.equal(
    searchPathMatches.length,
    definerMatches.length,
    'Every SECURITY DEFINER function must explicitly set search_path = public, pg_temp'
  );
});

test('Phase 8.14 - Historical Price Snapshots: Preserves order_items immutable unit_price', () => {
  const migPath = path.join(rootDir, 'supabase', 'migrations', '20261010000010_food_ordering_kitchen.sql');
  const sql = fs.readFileSync(migPath, 'utf8');

  // Verify order_items insertion captures snapshots
  assert.ok(sql.includes('item_name_snapshot'), 'Must snapshot item name');
  assert.ok(sql.includes('unit_price'), 'Must snapshot unit price');
  assert.ok(sql.includes('total_price'), 'Must snapshot total price');

  // Verify update_menu_item_price does NOT touch order_items
  const updatePriceMatch = sql.match(/FUNCTION public\.update_menu_item_price[\s\S]*?END;\s*\$\$;/i);
  assert.ok(updatePriceMatch, 'update_menu_item_price must be defined');
  assert.ok(!updatePriceMatch[0].includes('order_items'), 'Price update must NEVER update order_items');
});

test('Phase 8.14 - Production Data Integrity: Zero fake production orders or fake customers seeded', () => {
  const migPath = path.join(rootDir, 'supabase', 'migrations', '20261010000010_food_ordering_kitchen.sql');
  const sql = fs.readFileSync(migPath, 'utf8');

  assert.ok(!sql.match(/INSERT INTO public\.orders\s+VALUES/i), 'Must NOT seed fake orders');
  assert.ok(!sql.match(/INSERT INTO public\.order_items\s+VALUES/i), 'Must NOT seed fake order items');
  assert.ok(!sql.match(/INSERT INTO public\.profiles\s+VALUES/i), 'Must NOT seed fake profiles');
});

test('Phase 8.14 - Security: create_customer_order enforces authentication & booking ownership', () => {
  const migPath = path.join(rootDir, 'supabase', 'migrations', '20261010000010_food_ordering_kitchen.sql');
  const sql = fs.readFileSync(migPath, 'utf8');

  // Must check auth.uid() is not null
  assert.ok(
    sql.includes('IF v_customer_id IS NULL THEN'),
    'Must check v_customer_id is not null'
  );
  assert.ok(
    sql.includes('Authentication required to place food orders'),
    'Must reject unauthenticated callers'
  );

  // Must verify booking ownership
  assert.ok(
    /WHERE id = p_booking_id[\s\S]*?AND \(customer_id = v_customer_id/i.test(sql),
    'Must verify booking belongs to authenticated customer'
  );

  // Must revoke from anon
  assert.ok(
    /REVOKE EXECUTE ON FUNCTION public\.create_customer_order FROM anon;/i.test(sql),
    'Must revoke execution from anon'
  );
  assert.ok(
    /GRANT EXECUTE ON FUNCTION public\.create_customer_order TO authenticated;/i.test(sql),
    'Must grant execution only to authenticated'
  );
});


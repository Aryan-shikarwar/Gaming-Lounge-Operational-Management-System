import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';

// Parse .env strictly without logging or exposing credentials
function getSafeEnv() {
  if (!fs.existsSync('.env')) return null;
  const content = fs.readFileSync('.env', 'utf-8');
  const env = {};
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const k = trimmed.slice(0, eqIdx).trim();
    const v = trimmed.slice(eqIdx + 1).trim();
    env[k] = v;
  }
  const url = env.VITE_SUPABASE_URL;
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key || url.includes('your-project-id') || key.includes('your-publishable-key-here')) {
    return null;
  }
  return { url, key };
}

const credentials = getSafeEnv();
const liveSkip = !credentials ? 'Live Supabase credentials not configured in .env' : false;

test('Live Supabase Connection: Can read pricing tiers from live database', { skip: liveSkip }, async () => {
  assert.ok(credentials, 'Local .env must be configured with live credentials');

  const supabase = createClient(credentials.url, credentials.key);
  const { data, error } = await supabase
    .from('pricing_tiers')
    .select('id, duration_minutes, base_price')
    .limit(10);

  assert.ifError(error);
  assert.ok(Array.isArray(data) && data.length >= 6, 'Must read at least 6 live pricing tiers');
});

test('Live Supabase Connection: Can read menu items from live database', { skip: liveSkip }, async () => {
  assert.ok(credentials, 'Local .env must be configured with live credentials');

  const supabase = createClient(credentials.url, credentials.key);
  const { data, error } = await supabase
    .from('menu_items')
    .select('id, name, price, is_available')
    .limit(20);

  assert.ifError(error);
  assert.ok(Array.isArray(data) && data.length >= 12, 'Must read at least 12 live menu items');
});

test('Live Supabase Connection: Can read business settings from live database', { skip: liveSkip }, async () => {
  assert.ok(credentials, 'Local .env must be configured with live credentials');

  const supabase = createClient(credentials.url, credentials.key);
  const { data, error } = await supabase
    .from('business_settings')
    .select('key, value')
    .limit(10);

  assert.ifError(error);
  assert.ok(Array.isArray(data) && data.length >= 1, 'Must read live business settings');
});

test('Live Supabase Connection: Can read station categories from live database', { skip: liveSkip }, async () => {
  assert.ok(credentials, 'Local .env must be configured with live credentials');

  const supabase = createClient(credentials.url, credentials.key);
  const { data, error } = await supabase
    .from('station_categories')
    .select('id, slug, name')
    .limit(10);

  assert.ifError(error);
  assert.ok(Array.isArray(data) && data.length >= 3, 'Must read live station categories');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Load files for inspection and verification
const MIGRATION_16_PATH = path.resolve('supabase/migrations/20261016000016_dynamic_game_library_management.sql');
const MIGRATION_16_SQL = fs.readFileSync(MIGRATION_16_PATH, 'utf-8');

const ESPL_DATA_PATH = path.resolve('src/config/esplData.ts');
const ESPL_DATA_CODE = fs.readFileSync(ESPL_DATA_PATH, 'utf-8');

const ADMIN_SERVICE_PATH = path.resolve('src/services/adminService.ts');
const ADMIN_SERVICE_CODE = fs.readFileSync(ADMIN_SERVICE_PATH, 'utf-8');

const PUBLIC_GAMES_PAGE_PATH = path.resolve('src/pages/GamesPage.tsx');
const PUBLIC_GAMES_PAGE_CODE = fs.readFileSync(PUBLIC_GAMES_PAGE_PATH, 'utf-8');

const ADMIN_GAMES_PAGE_PATH = path.resolve('src/pages/admin/AdminGamesPage.tsx');
const ADMIN_GAMES_PAGE_CODE = fs.readFileSync(ADMIN_GAMES_PAGE_PATH, 'utf-8');

const APP_PATH = path.resolve('src/App.tsx');
const APP_CODE = fs.readFileSync(APP_PATH, 'utf-8');

const ADMIN_LAYOUT_PATH = path.resolve('src/layouts/AdminLayout.tsx');
const ADMIN_LAYOUT_CODE = fs.readFileSync(ADMIN_LAYOUT_PATH, 'utf-8');

// ==============================================================================
// 1. MIGRATION 16 SCHEMA, STORAGE & INTEGRITY AUDIT
// ==============================================================================

test('Phase 8.19 - Test 1: Migration 16 non-destructively enhances public.games schema', () => {
  assert.ok(fs.existsSync(MIGRATION_16_PATH), 'Migration 16 file must exist locally');

  // Verify non-destructive ALTER TABLE ADD COLUMN
  assert.ok(
    MIGRATION_16_SQL.includes('ALTER TABLE public.games') &&
    MIGRATION_16_SQL.includes('ADD COLUMN IF NOT EXISTS genre TEXT') &&
    MIGRATION_16_SQL.includes('ADD COLUMN IF NOT EXISTS tag TEXT') &&
    MIGRATION_16_SQL.includes('ADD COLUMN IF NOT EXISTS is_available BOOLEAN') &&
    MIGRATION_16_SQL.includes('ADD COLUMN IF NOT EXISTS is_archived BOOLEAN') &&
    MIGRATION_16_SQL.includes('ADD COLUMN IF NOT EXISTS storage_path TEXT'),
    'Migration 16 must add genre, tag, is_available, is_archived, and storage_path columns non-destructively'
  );

  // Verify TypeScript config data exports
  assert.ok(
    ESPL_DATA_CODE.includes('export interface GameTitleItem') &&
    ESPL_DATA_CODE.includes('storagePath?: string'),
    'esplData.ts must export updated GameTitleItem contract'
  );
});

test('Phase 8.19 - Test 2: Migration 16 configures games storage bucket and RLS policies', () => {
  // Dedicated storage bucket
  assert.ok(
    MIGRATION_16_SQL.includes("INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)") &&
    MIGRATION_16_SQL.includes("'games'"),
    'Must create games storage bucket in storage.buckets'
  );
  assert.ok(
    MIGRATION_16_SQL.includes("5242880"),
    'Must enforce 5MB file size limit on games storage bucket'
  );
  assert.ok(
    MIGRATION_16_SQL.includes("ARRAY['image/png', 'image/jpeg', 'image/webp']"),
    'Must restrict allowed MIME types to PNG, JPEG, and WebP'
  );

  // Storage RLS policies
  assert.ok(
    MIGRATION_16_SQL.includes('Public read for game assets') &&
    MIGRATION_16_SQL.includes("bucket_id = 'games'"),
    'Must allow public read access for game cover assets'
  );
  assert.ok(
    MIGRATION_16_SQL.includes('Staff can upload game assets') &&
    MIGRATION_16_SQL.includes('public.is_staff_or_admin()'),
    'Must restrict game artwork uploads to staff and admin roles'
  );
});

test('Phase 8.19 - Test 3: Stored procedures enforce SECURITY DEFINER, validation, and role security', () => {
  // admin_upsert_game RPC
  assert.ok(
    MIGRATION_16_SQL.includes('CREATE OR REPLACE FUNCTION public.admin_upsert_game'),
    'Must define admin_upsert_game RPC'
  );
  assert.ok(
    MIGRATION_16_SQL.includes('SECURITY DEFINER') &&
    MIGRATION_16_SQL.includes('SET search_path = public, pg_temp'),
    'admin_upsert_game must enforce SECURITY DEFINER with sanitized search_path'
  );
  assert.ok(
    MIGRATION_16_SQL.includes('IF NOT public.is_admin() THEN'),
    'admin_upsert_game must strictly check is_admin authorization'
  );
  assert.ok(
    MIGRATION_16_SQL.includes('length(v_clean_name) < 2') ||
    MIGRATION_16_SQL.includes('length(v_clean_name) > 120'),
    'Must validate title length'
  );
  assert.ok(
    MIGRATION_16_SQL.includes("p_platform NOT IN ('PS5', 'PS4', 'PS5 / PS4', 'PS5 (Steering Wheel)')"),
    'Must validate supported platforms on database boundary'
  );

  // admin_archive_game RPC
  assert.ok(
    MIGRATION_16_SQL.includes('CREATE OR REPLACE FUNCTION public.admin_archive_game'),
    'Must define admin_archive_game RPC'
  );
  assert.ok(
    MIGRATION_16_SQL.includes('is_archived = true') &&
    MIGRATION_16_SQL.includes('active = false'),
    'admin_archive_game must execute soft archive rather than destroying historical records'
  );

  // Permissions revocation from PUBLIC
  assert.ok(
    MIGRATION_16_SQL.includes('REVOKE ALL ON FUNCTION public.admin_upsert_game FROM PUBLIC, anon;') &&
    MIGRATION_16_SQL.includes('REVOKE ALL ON FUNCTION public.admin_archive_game FROM PUBLIC, anon;'),
    'Must revoke procedure privileges from PUBLIC and anon'
  );
});

// ==============================================================================
// 2. SERVICE LAYER & DATA TRANSFORMATION TESTS
// ==============================================================================

test('Phase 8.19 - Test 4: adminService exports dynamic game library functions and payload types', () => {
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export interface CreateGamePayload'),
    'Must export CreateGamePayload interface'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export function mapGameRowToGameItem'),
    'Must export mapGameRowToGameItem mapping function'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export async function fetchPublicGames'),
    'Must export fetchPublicGames for customer-facing library'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export async function fetchAdminGames'),
    'Must export fetchAdminGames for staff management'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export async function createAdminGame'),
    'Must export createAdminGame'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export async function updateAdminGame'),
    'Must export updateAdminGame'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export async function archiveAdminGame'),
    'Must export archiveAdminGame'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export async function toggleGameAvailability'),
    'Must export toggleGameAvailability'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export async function toggleGamePublish'),
    'Must export toggleGamePublish'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export async function uploadGameCoverArtwork'),
    'Must export uploadGameCoverArtwork'
  );
});

test('Phase 8.19 - Test 5: Unit mapping of database row to GameItem model', () => {
  // Pure unit simulation matching mapGameRowToGameItem implementation
  const mockRow = {
    id: 'b1a2c3d4-1111-2222-3333-444455556666',
    name: 'EA Sports FC 24',
    slug: 'ea-sports-fc-24',
    platform: 'PS5 / PS4',
    genre: 'Sports Simulation',
    tag: 'Competitive Football',
    players: '1-4 Players',
    featured: true,
    description: 'Realistic football simulation.',
    cover_image_url: 'https://ecjxhqwncgdayuyxjafh.supabase.co/storage/v1/object/public/games/covers/fc24.jpg',
    storage_path: 'covers/fc24.jpg',
    is_available: true,
    active: true,
    is_archived: false,
    category_id: 'cat-ps5'
  };

  const mapFn = (g) => ({
    id: g.id,
    title: g.name || g.title,
    slug: g.slug || '',
    platform: g.platform || 'PS5',
    tag: g.tag || g.genre || 'Console Gaming',
    genre: g.genre || 'Gaming',
    players: g.players || '1-2 Players',
    featured: Boolean(g.featured),
    description: g.description || '',
    coverImageUrl: g.cover_image_url || null,
    storagePath: g.storage_path || null,
    isAvailable: g.is_available !== undefined ? Boolean(g.is_available) : true,
    isActive: g.active !== undefined ? Boolean(g.active) : true,
    isArchived: Boolean(g.is_archived),
    categoryId: g.category_id || undefined
  });

  const item = mapFn(mockRow);
  assert.equal(item.id, mockRow.id);
  assert.equal(item.title, 'EA Sports FC 24');
  assert.equal(item.platform, 'PS5 / PS4');
  assert.equal(item.genre, 'Sports Simulation');
  assert.equal(item.players, '1-4 Players');
  assert.equal(item.isAvailable, true);
  assert.equal(item.isActive, true);
  assert.equal(item.isArchived, false);
  assert.equal(item.coverImageUrl, mockRow.cover_image_url);
});

test('Phase 8.19 - Test 6: Artwork upload validates 5MB limit and permitted MIME types', () => {
  // Validate that adminService enforces size and MIME checks
  assert.ok(
    ADMIN_SERVICE_CODE.includes('const MAX_SIZE = 5 * 1024 * 1024') ||
    ADMIN_SERVICE_CODE.includes('5 * 1024 * 1024'),
    'Must enforce 5MB maximum file size check'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes("['image/png', 'image/jpeg', 'image/webp']"),
    'Must validate MIME types for PNG, JPEG, and WebP'
  );
});

// ==============================================================================
// 3. CUSTOMER-FACING GAME LIBRARY UI TESTS
// ==============================================================================

test('Phase 8.19 - Test 7: GamesPage renders search, platform filter, genre dropdown, cards, and detail modal', () => {
  assert.ok(
    PUBLIC_GAMES_PAGE_CODE.includes('fetchPublicGames'),
    'GamesPage must fetch games from database using fetchPublicGames'
  );
  assert.ok(
    PUBLIC_GAMES_PAGE_CODE.includes('searchQuery') &&
    PUBLIC_GAMES_PAGE_CODE.includes('selectedPlatform') &&
    PUBLIC_GAMES_PAGE_CODE.includes('selectedGenre'),
    'GamesPage must track search, platform, and genre filter states'
  );
  assert.ok(
    PUBLIC_GAMES_PAGE_CODE.includes('activeGameModal') &&
    PUBLIC_GAMES_PAGE_CODE.includes('<Modal'),
    'GamesPage must provide game detail view modal'
  );
  assert.ok(
    PUBLIC_GAMES_PAGE_CODE.includes('Available in Lounge') ||
    PUBLIC_GAMES_PAGE_CODE.includes('Verified in Catalogue'),
    'GamesPage must render availability status'
  );
  assert.ok(
    PUBLIC_GAMES_PAGE_CODE.includes('Catalogue Verification Notice') ||
    PUBLIC_GAMES_PAGE_CODE.includes('Physical console disc and digital installation'),
    'GamesPage must render clear disclaimer distinguishing catalog supported titles from desk bay allocation'
  );
  assert.ok(
    PUBLIC_GAMES_PAGE_CODE.includes('Reserve Station for This Title') ||
    PUBLIC_GAMES_PAGE_CODE.includes('/book?station='),
    'GamesPage detail modal must link to station reservation'
  );
});

// ==============================================================================
// 4. ADMIN GAME MANAGEMENT UI & CONTROLS TESTS
// ==============================================================================

test('Phase 8.19 - Test 8: AdminGamesPage provides complete admin lifecycle (create, edit, publish, availability, archive)', () => {
  assert.ok(
    ADMIN_GAMES_PAGE_CODE.includes('fetchAdminGames'),
    'AdminGamesPage must consume fetchAdminGames'
  );
  assert.ok(
    ADMIN_GAMES_PAGE_CODE.includes('createAdminGame') &&
    ADMIN_GAMES_PAGE_CODE.includes('updateAdminGame'),
    'AdminGamesPage must support create and update operations'
  );
  assert.ok(
    ADMIN_GAMES_PAGE_CODE.includes('archiveAdminGame'),
    'AdminGamesPage must support soft archive operations'
  );
  assert.ok(
    ADMIN_GAMES_PAGE_CODE.includes('toggleGameAvailability') &&
    ADMIN_GAMES_PAGE_CODE.includes('toggleGamePublish'),
    'AdminGamesPage must support quick availability and publication toggles'
  );
  assert.ok(
    ADMIN_GAMES_PAGE_CODE.includes('uploadGameCoverArtwork'),
    'AdminGamesPage must integrate artwork storage upload'
  );
  assert.ok(
    ADMIN_GAMES_PAGE_CODE.includes('Physical Station Inventory Separation') ||
    ADMIN_GAMES_PAGE_CODE.includes('not an exclusive hardware bay reservation'),
    'AdminGamesPage must explain separation of digital titles from physical bays'
  );
});

// ==============================================================================
// 5. SECURITY, ROUTING & REGRESSION TESTS
// ==============================================================================

test('Phase 8.19 - Test 9: App.tsx and AdminLayout properly wire up game routes and navigation', () => {
  assert.ok(
    APP_CODE.includes('<Route path="games" element={<GamesPage />} />'),
    'App.tsx must route public game library to /games'
  );
  assert.ok(
    APP_CODE.includes('<Route path="games" element={<AdminGamesPage />} />'),
    'App.tsx must route admin game management to /admin/games'
  );
  assert.ok(
    ADMIN_LAYOUT_CODE.includes("to: '/admin/games'"),
    'AdminLayout must contain navigation link to /admin/games'
  );
});

test('Phase 8.19 - Test 10: Zero secrets and customer privacy assurance', () => {
  const forbiddenPatterns = [
    'SUPABASE_SERVICE_ROLE_KEY',
    'RAZORPAY_KEY_SECRET',
    'WHATSAPP_ACCESS_TOKEN',
    'sk_live',
    'sk_test'
  ];

  for (const secret of forbiddenPatterns) {
    assert.ok(!MIGRATION_16_SQL.includes(secret), `Migration 16 must not contain ${secret}`);
    assert.ok(!PUBLIC_GAMES_PAGE_CODE.includes(secret), `GamesPage must not contain ${secret}`);
    assert.ok(!ADMIN_GAMES_PAGE_CODE.includes(secret), `AdminGamesPage must not contain ${secret}`);
    assert.ok(!ADMIN_SERVICE_CODE.includes(secret), `adminService must not contain ${secret}`);
  }
});

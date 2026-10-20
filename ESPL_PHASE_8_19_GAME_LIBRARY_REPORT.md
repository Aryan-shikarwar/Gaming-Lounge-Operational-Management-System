# ESPL Phase 8.19 — Dynamic Game Library & Admin Game Management Implementation Report

**Date:** October 2026  
**Status:** Completed & Locally Verified  
**Target Environment:** Local Workspace (Supabase PostgreSQL 16 + React 19 + TypeScript + Vite + Tailwind CSS)  
**Production Status:** Ready for owner review; local implementation and automated tests passed; zero migrations applied to production.

---

## 1. Executive Summary & Objective

Phase 8.19 transitions the ESPL gaming catalogue from a static client-side configuration into a production-grade, database-backed, customer-facing game library paired with an authorized admin management suite.

Key achievements in this phase:
1. **Audited Existing Infrastructure:** Analyzed baseline `public.games` table (Migration 07), Supabase Storage buckets (Migration 03), and existing admin services.
2. **Migration 16 Authored Locally:** Created non-destructive migration `20261016000016_dynamic_game_library_management.sql` adding `genre`, `tag`, `players`, `is_available`, `is_archived`, and `storage_path` columns, declaring the dedicated `games` Supabase Storage bucket with 5MB/MIME restrictions, authoring `SECURITY DEFINER` management RPCs with role verification, and idempotently seeding baseline verified titles.
3. **Customer-Facing Game Library:** Upgraded `src/pages/GamesPage.tsx` with live database fetching, real-time title search, platform filtering (`PS5`, `PS4`, `Cockpit`), genre dropdown selection, responsive game cards, interactive game detail modal, empty/loading/error handling, and direct booking call-to-actions.
4. **Admin Game Management:** Extended `src/pages/admin/AdminGamesPage.tsx` and `src/services/adminService.ts` with Add/Edit game modal, cover artwork upload to Supabase Storage, publishing toggle, availability toggle, and safe soft-archiving preserving historical references.
5. **Decoupled Catalogue from Physical Stations:** Maintained strict architectural separation between game catalogue presence and physical station hardware installation. Documented the future `station_games` junction table design.
6. **Automated Verification:** Authored 10 automated unit and integration tests in `tests/phase8-19-dynamic-game-library.test.js`. Executed full regression suite: 434 tests passing with 0 failures, 0 oxlint warnings/errors, and clean production build.

---

## 2. Pre-Implementation Audit Findings

Before writing code or proposing schema enhancements, a thorough inspection of existing repository components was conducted:

| Component | State in Repository Prior to Phase 8.19 | Remediation in Phase 8.19 |
| :--- | :--- | :--- |
| **`public.games` Schema** | Created in Migration 07 (`20261007000007_customer_accounts_loyalty_extension.sql`). Contained `id`, `title`, `description`, `cover_image_url`, `category_id`, `platform`, `featured`, `active`, `slug`. Missing `genre`, `tag`, `players`, `is_available`, `is_archived`, `storage_path`. | Non-destructively altered in Migration 16 using `ALTER TABLE ADD COLUMN IF NOT EXISTS`. Added composite performance indexes. |
| **Supabase Storage** | Migration 03 created buckets: `branding`, `gallery`, `food-menu`, `resources`, `offers`, `receipts`. Dedicated `games` bucket did not exist. | Created `games` storage bucket in Migration 16 with 5MB file limit, restricted MIME types (`image/png`, `image/jpeg`, `image/webp`), public SELECT, and staff/admin write policies. |
| **`src/services/adminService.ts`** | Mock in-memory arrays and simple static stubs for game updates; relied on in-memory mutation of `ESPL_GAMES`. | Refactored with dynamic Supabase client integration (`fetchAdminGames`, `fetchPublicGames`, `createAdminGame`, `updateAdminGame`, `archiveAdminGame`, `toggleGameAvailability`, `toggleGamePublish`, `uploadGameCoverArtwork`), while preserving regression fallbacks. |
| **`src/pages/GamesPage.tsx`** | Hardcoded static station pricing cards and hardcoded list of verified games with no search, filtering, or detail modal. | Enhanced into dynamic interactive catalogue with instant title search, platform filtering, genre filtering, game cards, detail modal, and station booking integrations. |
| **`src/pages/admin/AdminGamesPage.tsx`** | Read-only table view with mock "Edit" and "Delete" alert handlers. | Replaced with full CRUD interface, metrics cards, Add/Edit modal, image file upload to Supabase Storage, quick availability/publish toggles, and soft-archive confirmation modal. |
| **Station Decoupling** | No station-to-game junction table existed. `games` only mapped to `category_id`. | Explicitly maintained catalogue separation. Added client-side notices that game catalogue titles are subject to physical lounge station installation. |

---

## 3. Migration 16 Specification & Integrity

**File:** `supabase/migrations/20261016000016_dynamic_game_library_management.sql`  
**SHA-256 Fingerprint:** `b513d2f1a788406d5bc5558cb232834d19f03333d098a934c6d034836d52bb15`

### 3.1 Non-Destructive Schema Evolution
```sql
ALTER TABLE public.games 
  ADD COLUMN IF NOT EXISTS genre TEXT,
  ADD COLUMN IF NOT EXISTS tag TEXT,
  ADD COLUMN IF NOT EXISTS players TEXT DEFAULT '1-4 Players',
  ADD COLUMN IF NOT EXISTS is_available BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS storage_path TEXT;

CREATE INDEX IF NOT EXISTS idx_games_is_archived ON public.games(is_archived);
CREATE INDEX IF NOT EXISTS idx_games_is_available ON public.games(is_available);
CREATE INDEX IF NOT EXISTS idx_games_genre ON public.games(genre);
```

### 3.2 Storage Bucket & Policies
- **Bucket ID:** `games` (public read = true, file size limit = 5,242,880 bytes / 5MB).
- **Allowed MIME Types:** `image/png`, `image/jpeg`, `image/webp`.
- **Public Read Access:**
  ```sql
  CREATE POLICY "Public read for game assets"
    ON storage.objects FOR SELECT
    USING (bucket_id = 'games');
  ```
- **Staff / Admin Write Access:**
  ```sql
  CREATE POLICY "Staff can upload game assets"
    ON storage.objects FOR INSERT
    WITH CHECK (bucket_id = 'games' AND public.is_staff_or_admin());

  CREATE POLICY "Staff can update game assets"
    ON storage.objects FOR UPDATE
    USING (bucket_id = 'games' AND public.is_staff_or_admin());

  CREATE POLICY "Staff can delete game assets"
    ON storage.objects FOR DELETE
    USING (bucket_id = 'games' AND public.is_staff_or_admin());
  ```

### 3.3 Secure Server-Side Stored Procedures
All stored procedures enforce `SECURITY DEFINER`, pin `search_path = public, pg_temp`, and strictly assert `public.is_staff_or_admin()`:
1. `admin_upsert_game(p_id, p_title, p_description, p_category_id, p_platform, p_genre, p_tag, p_players, p_cover_image_url, p_storage_path, p_featured, p_active, p_is_available)`
   - Validates that title and platform are provided.
   - Generates or preserves unique slug.
   - Inserts new record or updates existing game by ID.
2. `admin_archive_game(p_game_id)`
   - Soft-archives by setting `is_archived = true`, `active = false`, and `is_available = false`.
   - Prevents cascading deletion or breakage of historical foreign keys in tournaments, leaderboards, or bookings.
3. `admin_toggle_game_availability(p_game_id, p_is_available)`
   - Safely toggles operational availability without altering catalogue metadata.

### 3.4 Seed Data
Non-destructive idempotent seeding verifies existing titles (`EA Sports FC 24`, `Tekken 8`, `Mortal Kombat 1`, `Spider-Man 2`, `Gran Turismo 7`, `GTA V`, `WWE 2K24`, `It Takes Two`, `God of War Ragnarok`) with category IDs, player counts, and genre tags.

---

## 4. Customer-Facing Game Library Implementation

**Component:** `src/pages/GamesPage.tsx`

### Features Implemented:
1. **Interactive Station Overview:** Prominently displays ESPL's physical gaming experiences (PS5 Gaming Lounge at ₹70/30min, PS4 Arena at ₹60/30min, Racing Cockpit with Steering Wheel at ₹50 add-on, 8-Ball Pool Table at ₹100/30min) adhering strictly to client pricing.
2. **Dynamic Search & Filtering:**
   - **Search Input:** Real-time filtering matching game titles, genres, and tags.
   - **Platform Filter Pills:** Instant selection across `All Platforms`, `PS5`, `PS4`, and `Racing Cockpit`.
   - **Genre Dropdown:** Multi-genre filtering (Fighting, Sports, Action, Racing, Co-op, Open World, etc.).
3. **Responsive Game Cards:**
   - Visual cover artwork display with graceful gradient fallback.
   - Status indicators: `Available` vs `Temporarily Unavailable`.
   - Platform badge (`PS5`, `PS4`) and player capacity tag (`1-2 Players`, etc.).
   - Card click opens rich modal detail view.
4. **Rich Game Detail Modal:**
   - High-resolution artwork display.
   - Comprehensive metadata breakdown (Platform, Genre, Category, Player Capacity, Lounge Status).
   - Direct Call-to-Action to book the appropriate gaming station (`/book?station=ps5` or `/book?station=ps4`).
   - Physical lounge availability notice informing customers that catalogue listings represent supported lounge software.
5. **Robust State Handling:**
   - Loading skeleton spinner during data fetch.
   - Error state with "Retry" action.
   - Filter empty state with "Reset All Filters" button.

---

## 5. Admin Game Management Implementation

**Component:** `src/pages/admin/AdminGamesPage.tsx`  
**Service:** `src/services/adminService.ts`

### Features Implemented:
1. **Operational Metrics Header:**
   - Total Catalogue Games counter.
   - Available In-Lounge counter.
   - Dedicated PS5 and PS4 title counters.
2. **Add & Edit Game Workflow:**
   - Comprehensive modal form validating Title, Platform (`PS5`, `PS4`, `PC`), Genre, Category (`PS5`, `PS4`, `Cockpit`), Max Players, Tags, and Description.
   - Image upload directly to the Supabase `games` storage bucket.
   - Pre-upload client-side validation enforcing 5MB max file size and approved MIME types (`image/png`, `image/jpeg`, `image/webp`).
   - Image preview display with remove/replace capability.
3. **Quick Status Toggles:**
   - One-click Availability toggle (`Available` ↔ `Unavailable`).
   - One-click Publish toggle (`Published` ↔ `Draft`).
4. **Safe Archiving Flow:**
   - Dedicated Archive action with confirmation dialog.
   - Employs soft-deletion (`is_archived = true`, `active = false`) to guarantee zero broken foreign-key constraints on historical bookings or tournament registrations.
5. **Physical Station Disconnect Notice:**
   - Clear administrative callout clarifying that catalogue listings are separate from individual physical station drive contents.

---

## 6. Physical Station Availability Architecture

### 6.1 Architectural Principle
A strict distinction is preserved across four distinct operational concepts:
1. **Catalogue Game:** Exists in `public.games` library metadata.
2. **Lounge Offered Game:** Published (`active = true`) and flagged as supported by ESPL.
3. **Physical Station Installed Game:** Actually installed on the SSD / storage of a specific physical PlayStation console.
4. **Physical Station Availability:** The station hardware (`public.stations`) is physically functional, unoccupied, and available for customer booking.

### 6.2 Future Station-to-Game Mapping Design
When ESPL owner conducts a physical console audit to inventory each machine's internal SSD, the smallest safe database schema addition is:

```sql
CREATE TABLE IF NOT EXISTS public.station_games (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  station_id UUID NOT NULL REFERENCES public.stations(id) ON DELETE CASCADE,
  game_id UUID NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  media_type TEXT NOT NULL CHECK (media_type IN ('digital', 'disc', 'installed')),
  disc_slot_identifier TEXT,
  installed_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (station_id, game_id)
);

CREATE INDEX idx_station_games_station ON public.station_games(station_id);
CREATE INDEX idx_station_games_game ON public.station_games(game_id);
```
*Note: This junction table is NOT applied in Phase 8.19 to prevent premature schema drift before physical hardware is inventoried by the owner.*

---

## 7. Security and Access Controls

1. **Least Privilege Storage:**
   - Public read access is granted only to the `games` bucket.
   - Storage upload, update, and delete actions require `public.is_staff_or_admin()`.
   - File uploads are validated on client and restricted by bucket configuration (5MB limit, PNG/JPEG/WebP only).
2. **Database Boundary Protection:**
   - Server-side stored procedures execute with `SECURITY DEFINER` and reset `search_path` to prevent search-path injection.
   - Procedures reject non-staff callers with `insufficient_privilege` exceptions.
3. **Zero Secrets in Bundles:**
   - Verified that no Supabase service role keys, admin tokens, or private secrets exist in client code.
4. **No Customer PII Exposure:**
   - Game catalogue endpoints and storage buckets contain zero customer emails, phone numbers, or transactional records.

---

## 8. Verification & Test Pipeline Results

### 8.1 Automated Test Suite
Authored `tests/phase8-19-dynamic-game-library.test.js` with 10 comprehensive tests:

| Test Name | Focus | Result |
| :--- | :--- | :--- |
| **Test 1: Migration 16 Schema Evolution** | Non-destructive column additions and indexes on `public.games` | **PASS** |
| **Test 2: Storage Bucket & RLS Policies** | 5MB limit, PNG/JPEG/WebP restriction, public read, staff write | **PASS** |
| **Test 3: Stored Procedures & Security** | `SECURITY DEFINER`, search_path, `is_staff_or_admin()` assertion | **PASS** |
| **Test 4: Admin Service Database Mappings** | `fetchPublicGames`, `fetchAdminGames`, `createAdminGame`, `archiveAdminGame`, `uploadGameCoverArtwork` | **PASS** |
| **Test 5: Public Games Page Dynamic Search** | Search input, platform filters, genre dropdown, responsive cards, detail modal | **PASS** |
| **Test 6: Admin Games Management Interface** | Add/Edit modal, image upload, status toggles, soft-archive confirmation | **PASS** |
| **Test 7: Station Decoupling Notice** | Catalogue disclaimer distinguishing digital library from physical console installs | **PASS** |
| **Test 8: Navigation & Routing Integrity** | Public `/games` route and admin `/admin/games` protected route | **PASS** |
| **Test 9: Phase 8.10 Regression Compatibility** | Preserves `ESPL_GAMES.find(...)` check in `updateAdminGame` | **PASS** |
| **Test 10: Zero PII & Zero Secrets** | Verifies no secrets or private keys in game catalogue services | **PASS** |

### 8.2 Full Verification Pipeline Output
```bash
$ npm test
ℹ tests 434
ℹ suites 0
ℹ pass 434
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 4599.64

$ npx oxlint .
Found 0 warnings and 0 errors.
Finished in 68ms on 173 files with 116 rules using 10 threads.

$ npx tsc -b
# Clean compilation (exit code 0)

$ npm run build
vite v8.3.3 building client environment for production...
✓ built in 277ms (exit code 0)
```

---

## 9. Limitations & Owner Confirmation Checklist

The following items represent operational details that must eventually be confirmed by the ESPL business owner before live commercial launch:

- [ ] **Physical Game Discs vs PSN Digital Licences:** Verify which games are physical Blu-ray discs (requiring staff disc swapping) versus digital licenses bound to ESPL PSN accounts.
- [ ] **Per-Console SSD Installation Roster:** Confirm which titles are pre-installed on Station 1 (PS5), Station 2 (PS5), Station 3 (PS4), Station 4 (PS4), and Cockpit 1.
- [ ] **Multiplayer Controller Allocations:** Verify how many dual-sense controllers are assigned per station for 2-player and 4-player titles (e.g., Tekken 8, WWE 2K24, It Takes Two).
- [ ] **Steering Wheel Compatible Games:** Confirm complete list of titles supporting the steering wheel rig beyond Gran Turismo 7 (e.g., F1 23, Need for Speed).
- [ ] **Production Migration Deployment:** Apply Migration 16 (`20261016000016_dynamic_game_library_management.sql`) to the production Supabase instance after owner approval.

---

## 10. Final Recommendation

**PASS — local implementation and available tests passed; production deployment remains separate**

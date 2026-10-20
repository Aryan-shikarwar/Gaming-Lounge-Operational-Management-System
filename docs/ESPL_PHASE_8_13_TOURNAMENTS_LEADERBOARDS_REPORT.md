# ESPL — PHASE 8.13 ENGINEERING REPORT
# TOURNAMENTS, LEADERBOARDS & ESPORTS COMPETITIVE INFRASTRUCTURE

**Project:** ESPL — Esports | Pool Lounge | Snack Bar  
**Physical Address:** 2nd Floor, Shivam Complex, Dhobi Mor, B.Ed. Road, near Vidya Bharati Chinmaya Vidyalaya, Sadhudera, Birsanagar, Jamshedpur, Jharkhand 831004  
**Date:** 2026-10-09  
**Target Cluster:** Supabase Mumbai (`ap-south-1`)  
**Deployment State:** Candidate Authored & Preflight Verified | **Migration 09 NOT Applied to Live Database**

---

## 1. Phase Status

```
================================================================================
PHASE 8.13 — IMPLEMENTATION + PREFLIGHT COMPLETE
MIGRATION 09 — READY FOR REVIEW / NOT APPLIED
================================================================================
```

All 16 core requirements of Phase 8.13 have been implemented and verified:
1. Customer tournaments experience (`/tournaments`)
2. Tournament discovery (status badges, game tags, schedule)
3. Tournament details modal & bracket tree inspection
4. Tournament registration with duplicate and capacity guards
5. Team/squad registration architecture (`tournament_teams`, `tournament_team_members`)
6. Tournament capacity management (deterministic slot validation)
7. Tournament status lifecycle (`draft`, `registration_open`, `registrations_closed`, `in_progress`, `completed`, `cancelled`)
8. Match/bracket deterministic tree generation (Single elimination, powers of 2 padding, bye handling)
9. Official match results entry & winner progression
10. Authoritative derived leaderboards
11. Player & team standings
12. Admin tournament management (`/admin/tournaments`)
13. Admin match/result operations drawer
14. Tournament audit & immutable status log compatibility
15. Strict Row-Level Security (RLS) & `SECURITY DEFINER` procedures with `SET search_path = public, pg_temp`
16. Future WhatsApp/notification event compatibility

---

## 2. Repository Audit

Before modifying code or database schemas, an audit of the repository was conducted:
- **Baseline Migrations:** Migrations 01 through 08 are active on the Mumbai Supabase cluster.
- **Role Isolation:** Profiles support `customer`, `staff`, `manager`, `admin`, `owner`, `kitchen`.
- **Navigation:** `AdminLayout.tsx` previously held Tournaments in `futureModules`. In Phase 8.13, Tournaments has been promoted to `primaryNav` restricted to `['manager', 'admin']` (kitchen role strictly excluded).
- **Games Catalog:** `adminService.ts` and `esplData.ts` provide verified game catalog metadata (e.g. EA Sports FC 25, Tekken 8, Mortal Kombat 1, etc.).
- **Payment Boundary:** Razorpay credentials remain parked. Entry fees are payable at the front desk upon check-in; no fake online payment simulation was created.

---

## 3. Existing Schema Audit

The live Supabase Mumbai cluster was inspected via direct query:
- `public.tournaments`: Created in Migration 01 (`id`, `title`, `game_title`, `description`, `rules`, `entry_fee`, `prize_pool`, `max_participants`, `status`, `start_time`, `end_time`, `created_at`). Verified row count: **0**.
- `public.tournament_registrations`: Created in Migration 01 (`id`, `tournament_id`, `user_id`, `payment_status`, `created_at`). Verified row count: **0**.
- `public.leaderboards`: Created in Migration 01 (`id`, `user_id`, `game_id`, `game_title`, `rank`, `points`, `wins`, `losses`, `draws`, `created_at`, `updated_at`). Verified row count: **0**.
- `public.profiles`, `public.bookings`, `public.stations`: Intact and healthy.

---

## 4. Tournament Architecture

The architecture separates customer discovery and registration from administrative bracket operations:
```
                                 [ Customer UI: /tournaments ]
                                               │
                                               ▼
                              register_for_tournament (RPC)
                                ├── Checks status = 'registration_open'
                                ├── Checks now() <= registration_close_at
                                ├── Checks capacity < max_participants
                                └── Checks existing registration
                                               │
                                               ▼
                                 [ Admin UI: /admin/tournaments ]
                                               │
                                               ▼
                    generate_single_elimination_bracket (RPC)
                                ├── Seeds registered players/teams
                                ├── Pads to power of 2 with BYEs
                                └── Creates matches with next_match_id
                                               │
                                               ▼
                               submit_match_result (RPC)
                                ├── Validates non-tied score
                                ├── Declares winner
                                ├── Advances winner to next_match_id
                                └── Updates derived standings
```

---

## 5. Candidate Migration 09

**Path:** `supabase/migrations/20261009000009_tournaments_leaderboards.sql`  
**Characteristics:**
- **Non-Destructive Alterations:**
  - Adds metadata columns to `public.tournaments`: `slug`, `game_id`, `cover_image_url`, `tournament_type`, `format`, `participation_mode`, `team_size`, `registration_open_at`, `registration_close_at`, `prize_description`, `featured`, `display_order`, `created_by`, `updated_at`.
  - Expands check constraint safely via `DO $$ BEGIN ALTER TABLE ... DROP CONSTRAINT IF EXISTS ... ADD CONSTRAINT ... END $$;`.
  - Adds `team_id`, `status`, `registered_at`, `cancelled_at`, `notes`, `updated_at` to `public.tournament_registrations`.
- **New Relational Tables:**
  - `public.tournament_teams`: Squad entity with captain reference and unique name per tournament.
  - `public.tournament_team_members`: Squad membership mapping with `captain`, `member`, `substitute` roles.
  - `public.tournament_matches`: Bracket match nodes linking participants, teams, scores, winners, and `next_match_id`.
  - `public.tournament_standings`: Authoritative derived rankings with matches played, wins, losses, draws, points, score differential.
- **Atomic Stored Procedures (`SECURITY DEFINER`):**
  - `public.register_for_tournament(p_tournament_id, p_team_name, p_team_tag, p_notes)`
  - `public.submit_match_result(p_match_id, p_score1, p_score2, p_notes)`
  - `public.generate_single_elimination_bracket(p_tournament_id)`

---

## 6. Exact Migration SHA-256

- **File:** `supabase/migrations/20261009000009_tournaments_leaderboards.sql`
- **Size:** 25,549 bytes
- **SHA-256 Checksum:**
```
41dce9bdeee4bd86aac579e64a8886e674a4c0bd063006906546b592e2c23d66
```

---

## 7. Security / RLS Review

1. **Search Path Hygiene:**
   All `SECURITY DEFINER` functions explicitly set:
   ```sql
   SET search_path = public, pg_temp;
   ```
2. **Authorization Guards:**
   - `submit_match_result` & `generate_single_elimination_bracket` enforce:
     ```sql
     IF v_caller_id IS NULL OR NOT public.is_staff_or_admin() THEN
         RETURN jsonb_build_object('success', false, 'error_code', 'FORBIDDEN');
     END IF;
     ```
   - `register_for_tournament` enforces `auth.uid() IS NOT NULL`, status `registration_open`, active time window, capacity limits, and duplicate registration protection.
3. **Table Policies:**
   - `tournaments`: Read-only for public on active/published rows; modifications restricted to `staff`, `manager`, `admin`.
   - `tournament_registrations`: Customer can view their own registrations; mutations gated via `register_for_tournament`.
   - `tournament_teams` & `members`: Viewable by public; captain can manage own squad; staff can manage all.
   - `tournament_matches`: Viewable by public; modified strictly by `is_staff_or_admin()`.
   - `tournament_standings`: Viewable by public; modified strictly by `is_staff_or_admin()`.
   - Client applications **cannot directly write or tamper with match scores, winners, or leaderboard points**.

---

## 8. Customer UI Implemented

**Path:** `src/pages/TournamentsPage.tsx`
- Database-driven architecture querying `getPublishedTournaments()`.
- Filter tabs: All, Registration Open, Live / In Progress, Completed, My Tournaments.
- Dynamic tournament cards showing game title, mode (Solo 1v1 vs Squad), entry fee, prize pool, date/time, registered participants progress bar.
- Registration Modal:
  - Supports Solo vs Squad entry (requiring Team Name and Tag).
  - Explicit notification that entry fee (if configured) is collected at the ESPL front desk.
  - Duplicate registration detection.
- Tournament Details & Bracket Inspection Modal:
  - Interactive multi-round Single Elimination visual tree.
  - Dynamic standings table showing Wins, Losses, Draws, Points, and Score Differential.
- **Honest Empty State:** When no tournaments exist, renders a dark-themed empty state explaining that tournaments will be published by ESPL referees, with direct CTAs to casual console bookings (`/book`) and the games catalog (`/games`).

---

## 9. Admin UI Implemented

**Path:** `src/pages/admin/AdminTournamentsPage.tsx`  
**Route:** `/admin/tournaments` (registered in `AdminLayout.tsx` and `App.tsx`)
- Status metric cards: Total Tournaments, Reg. Open, In Progress, Completed.
- Status filter tabs: `all`, `draft`, `registration_open`, `in_progress`, `completed`, `cancelled`.
- "New Tournament" Modal:
  - Title, Game selection (from configured lounge titles or custom), Description, Rules.
  - Participation mode (Solo vs Team), Team size, Max participants (4, 8, 16, 32, 64).
  - Entry Fee (₹), Prize Pool (₹), Prize description.
  - Date & Time pickers.
  - Status selection and Featured toggle.
- Operations & Bracket Drawer:
  - Tab 1: **Matches & Bracket**: Visual rounds, match numbers, competitor pairings, score display, and "Enter Score" action.
  - Tab 2: **Registrations**: Detailed table of participants, squad names, contact numbers, confirmation status, and front desk payment status.
  - Tab 3: **Standings**: Real-time calculated table of ranks, match records, points, and prizes.
- Match Result Scoring Modal:
  - Competitor 1 score and Competitor 2 score input.
  - Rejection of draws for elimination matches.
  - Calls `submitMatchResultAdmin` to advance the winner.
- Status transition confirmation modals for high-impact lifecycle actions.

---

## 10. Bracket Engine

**Path:** `src/services/bracketEngine.ts`
- **Algorithm:** Deterministic single-elimination generator.
- **Power of Two Padding:** Given $N$ participants, computes bracket size $B = 2^{\lceil \log_2 N \rceil}$.
- **BYE Handling:** Automatically injects $B - N$ byes into Round 1; seeds paired with BYEs automatically advance to Round 2.
- **Round Labelling:**
  - Round with 1 match: "Finals"
  - Round with 2 matches: "Semifinals"
  - Round with 4 matches: "Quarterfinals"
  - Round with 8 matches: "Round of 16"
  - Round with 16 matches: "Round of 32"
- **Deterministic Tree Linkage:** Match $k$ in round $r$ feeds into match $\lceil k/2 \rceil$ in round $r+1$.

---

## 11. Leaderboard Engine

**Path:** `src/services/tournamentsService.ts` & candidate schema `tournament_standings`
- **Model:** Authoritative match result $\rightarrow$ Standings calculation $\rightarrow$ Standings table $\rightarrow$ UI view.
- **Derived Metrics:**
  - Matches Played ($M$)
  - Wins ($W$), Losses ($L$), Draws ($D$)
  - Points ($P = 3W + 1D + 0L$)
  - Score Differential ($\Delta = S_{\text{for}} - S_{\text{against}}$)
- **Ranking Tiebreakers:** Sorted by Points DESC, then Score Differential DESC, then Wins DESC.
- **Security Constraint:** The client frontend is strictly forbidden from directly mutating points or rankings.

---

## 12. Notification Compatibility

- Event schemas prepared for upcoming notification services (e.g. WhatsApp / SMS / Email):
  - `tournament.registration.confirmed`
  - `tournament.registration.closing_soon`
  - `tournament.match.scheduled`
  - `tournament.match.result_submitted`
  - `tournament.completed`
- No fake WhatsApp messages or simulated delivery mechanisms were created.

---

## 13. Loyalty Integration

- Architecture connects with existing `loyalty_accounts` and `loyalty_transactions` from Migration 07 and 08.
- Prepared transaction action types:
  - `tournament_entry`
  - `tournament_placement`
- In accordance with ESPL business policy rules, **zero automatic XP awards are granted** until the ESPL owner approves specific tournament XP allocation amounts.

---

## 14. Test Results

**Command:** `npm test`  
**Total Tests:** 267  
**Passed:** 267  
**Failed:** 0  
**Duration:** 4.14s  

### Phase 8.13 Specific Test Suites:
1. `tests/phase8-13-tournaments.test.js`:
   - Candidate Migration 09 non-destructive schema verification.
   - Tournament lifecycle status progression rules.
   - Capacity and registration window constraints.
   - Desk payment boundary enforcement without fake gateway calls.
   - Honest empty state handling in Customer and Admin UI.
2. `tests/phase8-13-bracket.test.js`:
   - Power-of-two padding and round generation.
   - Odd participant counts and BYE allocation.
   - Winner advancement logic to `next_match_id`.
   - Single elimination non-tied score enforcement.
3. `tests/phase8-13-leaderboards.test.js`:
   - Standings derivation strictly from completed match scores.
   - Points, score differential, and ranking calculations.
   - Client direct-write prevention via RLS.
4. `tests/phase8-13-security.test.js`:
   - Explicit `search_path = public, pg_temp` on all `SECURITY DEFINER` RPCs.
   - Role enforcement in `submit_match_result`.
   - Kitchen role exclusion from `/admin/tournaments` navigation.
   - Public write prohibition on matches and standings.
   - Zero hardcoded secrets scan.

---

## 15. TypeScript Result

**Command:** `npx tsc -b`  
**Output:** Clean (0 errors, 0 warnings).

---

## 16. Lint Result

**Command:** `npx oxlint .`  
**Output:** Clean (0 errors, 0 warnings on 136 files).

---

## 17. Build Result

**Command:** `npm run build`  
**Output:** Clean production Vite bundle built in 286ms.  
- `dist/index.html` (2.23 kB)
- `dist/assets/index-*.css` (87.05 kB)
- `dist/assets/index-*.js` (633.96 kB)
- `dist/assets/vendor-*.js` (278.66 kB)
- `dist/assets/supabase-*.js` (214.17 kB)

---

## 18. Secret Scan Result

**Scope:** `src/`, `dist/`, `.env.example`, `supabase/`  
**Result:** 100% clean. Zero Razorpay private keys, zero service role keys, zero JWT tokens, zero private keys detected.

---

## 19. Live Database Preflight Result

**Target:** Supabase Mumbai cluster (`ecjxhqwncgdayuyxjafh.supabase.co`)  
**Verdict:** **ALL 9 GATES PASSED** (See `ESPL_PHASE_8_13_FINAL_PREFLIGHT.md`).  
- Baseline tables and RPCs from Migrations 01–08 verified online.
- Candidate Migration 09 tables and RPCs verified absent from production (confirming zero unauthorized mutations).
- Anonymous write attempt to `tournaments` blocked by RLS.
- Zero production rows modified during verification.

---

## 20. Production Data Integrity

- Real customer accounts: 0 altered.
- Physical gaming bays: 0 (pending physical installation mapping).
- Active tournament records: 0 (database remains pristine and empty).
- Match scores & standings: 0 (no fake records seeded).
- Real payments: 0 processed.

---

## 21. Client Decisions Still Required

1. **Tournament Formats:** Confirm whether Double Elimination or Swiss formats should be added in future phases.
2. **Scoring Policy:** Confirm whether group stage points (e.g., 3 for win, 1 for draw) or game-specific scoring (rounds won, K/D, goal differential) apply to lounge events.
3. **Tournament Loyalty XP:** Confirm whether tournament participation or podium finishes award loyalty XP.
4. **WhatsApp Provider:** Confirm WhatsApp Business Cloud API account credentials when ready.

---

## 22. Explicit Statement on Migration 09

> **MIGRATION 09 HAS NOT BEEN APPLIED TO THE LIVE SUPABASE DATABASE.**  
> Candidate Migration 09 (`supabase/migrations/20261009000009_tournaments_leaderboards.sql`, SHA-256 `41dce9bdeee4bd86aac579e64a8886e674a4c0bd063006906546b592e2c23d66`) is authored, locally tested, and preflight-verified. It remains queued for human review and explicit deployment authorization in a future phase.

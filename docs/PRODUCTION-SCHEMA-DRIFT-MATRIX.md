# ESPL Production Schema Drift Matrix

## Evidence and status convention

This comparison uses the read-only catalog capture at
[production-evidence/20261119T124631+0530](./production-evidence/20261119T124631+0530),
the 22 SELECT statements in
[production_schema_snapshot.sql](../supabase/recovery/production_schema_snapshot.sql),
local migrations 1–20, and
[the reconciliation proposal](../supabase/recovery/20261119000021_forward_reconciliation_proposal.sql).
Evidence file references below use `query-NN.json` within that directory.

Risk: **Critical** means data exposure or finance/security boundary; **High**
means core operations or deployment safety; **Medium** means functionality or
observability; **Low** means limited operational impact. “Owner approval” refers
to explicit approval before any production change; every production change
requires it.

## Summary counts

| Drift category | Confirmed result |
|---|---:|
| Expected tables absent | 2 |
| Expected columns absent | 59 (16 on present tables; 43 on the 2 missing tables) |
| Unexpected public tables/columns | None identified; the 3 views are expected Migration 1 compatibility views |
| Expected RPCs absent | 22 |
| Expected indexes absent | 12 |
| Missing application RLS policies | 2 for the absent closing tables |
| Existing `games` RLS policy definitions mismatched | 2 |
| Food RPC definitions mismatched | 4 |
| Compatibility views with security/grant concerns | 3 |
| Expected Storage bucket absent | 1 (`games`) |
| Expected game-specific Storage policies absent | 3 |
| Confirmed provider default/check mismatch | 1 |
| Production records changed during inspection | 0 |

The 22 absent RPCs are Migration 12 (2), Migration 13 (4), Migration 14 (5),
Migration 15 (2), Migration 16 (3), Migration 17 (4), and Migration 19 (2).
The detailed names and signatures should be taken from their local migration
definitions and revalidated against the final reviewed migration before release.

### Missing Migration 14 table definitions

The actual definition for each relation is **absent**. The expected column
contracts below are taken directly from local Migration 14. The same migration
defines the listed constraints, indexes and RLS.

- `register_shifts` (17 columns): `id uuid PRIMARY KEY DEFAULT
  gen_random_uuid()`; `business_date date NOT NULL`; `shift_label text NOT NULL
  DEFAULT 'General'` with allowed values `Morning`, `Evening`, `General`, `Full
  Day`; `staff_id uuid NOT NULL` FK to `profiles(id) ON DELETE CASCADE`;
  `opened_at timestamptz NOT NULL DEFAULT timezone('utc', now())`;
  `closed_at timestamptz`; `status text NOT NULL DEFAULT 'open'` with allowed
  values `open`, `closed`, `reopened`; `opening_float numeric(10,2) NOT NULL
  DEFAULT 0 CHECK >= 0`; `expected_cash numeric(10,2) DEFAULT 0`;
  `counted_cash numeric(10,2)`; `cash_variance numeric(10,2)`;
  `variance_notes text`; `handover_to_staff_id uuid` FK to `profiles(id)
  ON DELETE SET NULL`; `closing_notes text`; `metadata jsonb DEFAULT '{}'`;
  `created_at` and `updated_at timestamptz NOT NULL DEFAULT
  timezone('utc', now())`.
- `daily_closings` (26 columns): `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`;
  `business_date date UNIQUE NOT NULL`; `status text NOT NULL DEFAULT
  'in_progress'` with allowed values `in_progress`, `closed`, `audited`;
  `closed_by uuid` FK to `profiles(id) ON DELETE SET NULL`; `closed_at
  timestamptz`; `opening_float numeric(10,2) NOT NULL DEFAULT 0 CHECK >= 0`;
  `total_sales`, `gaming_sales`, `food_sales`, `cash_sales`,
  `upi_counter_sales`, `card_counter_sales`, `online_sales`, `unpaid_amount`,
  `cancelled_amount`, `refunded_amount`, `expected_cash` are
  `numeric(10,2) NOT NULL DEFAULT 0`; `counted_cash numeric(10,2)`;
  `cash_variance numeric(10,2)`; `variance_notes text`; `closing_notes text`;
  `unresolved_active_sessions integer NOT NULL DEFAULT 0`;
  `unresolved_unpaid_orders integer NOT NULL DEFAULT 0`; `metadata jsonb
  DEFAULT '{}'`; `created_at` and `updated_at timestamptz NOT NULL DEFAULT
  timezone('utc', now())`.

Expected Migration 14 indexes are `idx_register_shifts_date
(business_date)`, `idx_register_shifts_staff (staff_id)`,
`idx_unique_open_staff_shift UNIQUE (staff_id, business_date) WHERE
status='open'`, and `idx_daily_closings_date (business_date)`. Both tables
enable RLS and have authenticated SELECT policies restricted to profiles with
roles `staff`, `manager`, `admin`, or `owner`. The five absent RPC contracts
are listed below. No row or table is to be fabricated to make these features
appear configured.

## Object-by-object discrepancies

| Object | Expected definition | Actual production definition | Evidence | Risk | Recommended correction | Dependencies | Approval |
|---|---|---|---|---|---|---|---|
| `public.register_shifts` | Migration 14 table: 17 columns, PK, staff/handover FKs, status/amount checks; indexes `idx_register_shifts_date`, `idx_register_shifts_staff`, `idx_unique_open_staff_shift`; RLS and staff-read policy | Relation absent | `query-04`, `query-06`, `query-07`, `query-08`, `query-10`; local Migration 14 | High | Design additive create in one new reconciliation migration only after checking no equivalent object and confirming business workflow; do not create shift records | `profiles`, Migration 14 policy/helper assumptions | Yes |
| `public.daily_closings` | Migration 14 table: 26 columns, unique `business_date`, closing status/cash checks, `closed_by` FK, date index; RLS and staff-read policy | Relation absent | Same catalog queries; local Migration 14 | Critical | Create only through reviewed forward migration after backup restore rehearsal and exact precondition checks | `profiles`, `payments`, `bookings`, `orders`, `check_ins`, shifts and summary logic | Yes |
| `bookings.created_by_staff_id` | Nullable UUID FK to `profiles(id) ON DELETE SET NULL` | Absent | `query-06`; local Migration 13 | Medium | Add nullable with explicit FK after checking duplicate/name/type conflicts | `profiles`, bookings clients | Yes |
| `bookings.cancelled_by` | Nullable UUID FK to `profiles(id) ON DELETE SET NULL` | Absent | `query-06`; local Migration 13 | Medium | Add nullable with explicit FK after checking references and writers | `profiles`, cancellation RPC | Yes |
| `bookings.cancelled_at` | Nullable `timestamptz` | Absent | `query-06`; local Migration 13 | Medium | Add nullable timestamp; retain historical rows unchanged | Cancellation workflow | Yes |
| `check_ins.checked_out_at` | Nullable `timestamptz` | Absent | `query-06`; local Migrations 12/14 | High | Add after lifecycle/occupancy semantics and historical active rows are reviewed | `check_ins`, checkout/session RPCs | Yes |
| `check_ins.checked_out_by` | Nullable UUID FK to `profiles(id) ON DELETE SET NULL` | Absent | `query-06`; local Migration 12 | Medium | Add with explicit FK after caller roles and existing check-in workflow are verified | `profiles`, `check_ins` | Yes |
| `orders.recorded_by` | Nullable UUID FK to `profiles(id) ON DELETE SET NULL` | Absent | `query-06`; local Migration 13 | Medium | Add nullable, preserving existing orders | `profiles`, POS RPC | Yes |
| `orders.payment_method` | Nullable text | Absent | `query-06`; local Migration 13 | Medium | Define allowed values only after checking all existing writers and payment-provider semantics | POS and payment contract | Yes |
| `payments.recorded_by` | Nullable UUID FK to `profiles(id) ON DELETE SET NULL` | Absent | `query-06`; local Migration 13 | Medium | Add nullable; preserve all payment rows | `profiles`, payment/POS writers | Yes |
| `payments.receipt_number` | Nullable text | Absent | `query-06`; local Migration 13 | Low | Add nullable with uniqueness/index decision based on actual receipt rules | POS and receipt workflow | Yes |
| `payments.payment_notes` | Nullable text | Absent | `query-06`; local Migration 13 | Low | Add nullable; review access controls for potentially sensitive notes | Payment UI/RLS | Yes |
| `games.genre` | Nullable text | Absent | `query-06`; local Migration 16 | Low | Add after checking API clients and query/index use | Game administration RPCs | Yes |
| `games.tag` | Nullable text | Absent | `query-06`; local Migration 16 | Low | Add after checking API contract | Game administration RPCs | Yes |
| `games.players` | `text DEFAULT '1-2 Players'`, nullable per local DDL | Absent | `query-06`; local Migration 16 lines 19–24 | Low | Add with exact local type/default only after client contract review | Game administration RPCs | Yes |
| `games.is_available` | `boolean NOT NULL DEFAULT true` | Absent | `query-06`; local Migration 16 lines 19–24 | Medium | Confirm default behavior for existing games; no bulk data rewrite without approval | Games UI/RLS | Yes |
| `games.is_archived` | `boolean NOT NULL DEFAULT false` | Absent | `query-06`; local Migration 16 lines 19–24 | Medium | Confirm archive semantics; do not hide existing rows implicitly | Games UI/RLS | Yes |
| `games.storage_path` | Nullable text | Absent | `query-06`; local Migration 16 | Medium | Add nullable and validate Storage bucket/path policy design first | `games` bucket and Storage policies | Yes |
| `payments.provider` default | Explicit provider consistent with CHECK and writer contract | Default is `'counter'::text`; check permits only `razorpay`, `upi_qr`, `cash`, `card` | `query-06`, `query-07`; Migration 15 changes allowed set | High | Resolve intended tender semantics and all writers; remove or change default only after owner approval and value audit | POS, online payments, Migration 15 | Yes |
| `payments_provider_check` | Must permit the confirmed production tender values, including local intended counter tender values where validated | Existing check allows only four values; local Migration 15 expects `counter_upi` and `counter` as well | `query-07`; Migration 15 | High | Inspect actual provider values first (not inspected in this stage); design one validated constraint matching business rules; never rewrite payment rows to force compliance | Existing payment data, all payment writers | Yes |
| Migration 14 indexes | Four indexes: two shift indexes, one partial unique open shift index, one daily-close date index | Absent with tables | `query-08`; local Migration 14 | Medium | Create only alongside verified compatible tables; check lock/build strategy on production-sized data | Two missing tables | Yes |
| Other expected indexes | `idx_payments_paid_created_at`, `idx_bookings_created_at`, `idx_check_ins_active_station_booking`, and five `games` indexes | 8 expected indexes absent | `query-08`; local Migrations 12/16/20 | Medium | Compare equivalent indexes by definition (not just name), estimate size/lock cost, then add concurrently where supported and appropriate | Related columns, table size, functions | Yes |
| `get_owner_dashboard_metrics(date)` | Migration 20 JSONB RPC; authorized admin/owner; IST business date; actual payments/bookings/stations and closing data | Missing | `query-11`, `query-12`, `query-15`; Migration 20 | High | Install only after its full dependency schema and response contract are verified; explicit grants and role checks | Payments, bookings, check-ins, stations, `daily_closings`; auth/profile roles | Yes |
| `get_business_analytics_report(...)` | Migration 15 analytics JSONB RPC; manager/admin/owner authorization | Missing | Same routine/privilege queries; Migration 15 | Critical | Install after reviewing exact signature, financial definitions, auth checks and grants | Payments, bookings, orders, profiles/auth | Yes |
| `get_active_station_sessions()` | Migration 12/20 active-session RPC with exact local JSON contract and restricted access | Missing | `query-11`, `query-12`, `query-15`; Migrations 12/20 | High | Reconcile one canonical definition and avoid duplicate signature; test check-in lifecycle | `check_ins`, bookings, stations, checkout fields | Yes |
| 19 other missing operational RPCs | Checkout; manual booking, POS, cancellation, admin bookings; five shift/closing RPCs; three game-admin RPCs; four notification worker RPCs; two XP RPCs. See migration files 12–19 for signatures and output contracts | Missing | `query-11`, `query-12`; respective local migrations | High | Implement/reconcile as one dependency-ordered program, preserving existing client contracts; do not replay entire historical migrations | Each migration's table and helper dependencies (below) | Yes |
| `create_customer_order`, `transition_order_status`, `update_menu_item_availability`, `update_menu_item_price` | Migrations 10/18 expect audit writes using `resource_type`/`resource_id`, the live orders schema, and compatible parameter names | All four functions exist, but bodies use legacy `entity_type`/`entity_id`. `transition_order_status` argument is `p_reason` and body uses `cancelled_reason`; local Migration 18 attempts an argument rename and references `cancellation_reason` instead. Full production and expected SQL definitions are captured/reviewed in `query-11` and Migrations 10/18. | `query-11`; Migrations 10/18 | High | Reconcile each body against actual audit-log columns and actual `orders.cancelled_reason`; preserve the existing argument contract or version API explicitly; restore exact least-privilege ACLs | `orders`, menu/order tables, audit log, roles | Yes |
| Food XP/referral award lifecycle | Migration 19 award functions must be idempotent and align with Migration 8 referral qualification | `award_food_order_xp` and `award_referral_xp` absent; `process_qualifying_referral` already exists. Migration 19 references nonexistent `food_orders` and introduces a second referral award path | `query-06`, `query-11`; Migrations 8/19 | Critical | Do not install Migration 19 as written. Define one authoritative award lifecycle, canonical order table and unique idempotency key before adding any RPC | Existing referrals, loyalty tables/transactions, orders | Yes |
| `loyalty_ledger` view | Migration 1: `SELECT * FROM public.loyalty_transactions` | `SELECT id, account_id, xp_change, action_type, reference_id, description, created_at FROM loyalty_transactions`; owner `postgres`; options NULL (not security-invoker); ACL `{postgres=arwdDxtm/postgres,anon=arwdDxtm/postgres,authenticated=arwdDxtm/postgres,service_role=arwdDxtm/postgres}` | `query-05`, `query-13`–`query-15`; Migration 1 | Critical | Preserve name/projection compatibility; remove unnecessary write grants and prevent owner-context RLS bypass only after consumer review | Loyalty source table/RLS, downstream clients | Yes |
| `membership_plans` view | Migration 1: `SELECT * FROM public.memberships` | Explicit 8-column projection (`id`, `name`, `description`, `price`, `duration_days`, `included_hours`, `is_active`, `created_at`); owner `postgres`; options NULL; same broad `arwdDxtm` ACL for postgres/anon/authenticated/service_role | `query-05`, `query-13`–`query-15`; Migration 1 | High | Preserve compatibility; remove unnecessary write grants and address owner-context RLS after consumer review | Membership source table, downstream clients | Yes |
| `tournament_participants` view | Migration 1: `SELECT * FROM public.tournament_registrations` | Explicit 5-column projection (`id`, `tournament_id`, `user_id`, `payment_status`, `created_at`); owner `postgres`; options NULL; same broad `arwdDxtm` ACL for postgres/anon/authenticated/service_role | `query-05`, `query-13`–`query-15`; Migration 1 | High | Preserve compatibility; validate invoker/owner semantics and least-privilege grants | Tournament source table, downstream clients | Yes |
| `games` public-read policy | Migration 16 `USING ((active = true AND is_archived = false) OR public.is_staff_or_admin())` | Actual `USING ((active = true) OR is_staff_or_admin())`; role `{public}`; `WITH CHECK` NULL; `games.is_archived` column is also absent | `query-10`; Migrations 1/16 | Medium | Add archive field and establish safe default first, then update policy in same reviewed change | `games.is_archived`, public game API | Yes |
| `games` admin policy | Migration 16 `USING (public.is_admin()) WITH CHECK (public.is_admin())` | Actual `USING is_admin()`; role `{public}`; `WITH CHECK` NULL | `query-10`; Migrations 1/16 | High | Add explicit `WITH CHECK` using trusted admin predicate after validating predicate ownership and behavior | Profiles/role helper and `games` | Yes |
| `games` Storage bucket | Expected `games` bucket, not public by default unless verified UI requirements say otherwise | Absent; six other buckets exist | `query-17`; local Migration 3/16 | Medium | Confirm public/private asset behavior, MIME/size limits, and ownership before creating | `games.storage_path`, Storage policies | Yes |
| Three game Storage policies | Expected authenticated/admin upload/update/delete/read rules from local Storage/game design | No game-specific policies found among 17 Storage policies | `query-18`; local Migrations 3/16 | High | Define least-privilege policies with explicit bucket and admin conditions; test anon/authenticated behavior | `games` bucket, auth helper | Yes |
| `supabase_migrations.schema_migrations` | Reliable record of applied local migration versions | Schema and table absent; CLI remote list blank for versions 1–20 | `query-20`, `migration_status.json` | High | Do not reconstruct from object existence or insert guessed versions. Recover trustworthy CI/deployment logs or keep history UNKNOWN and use separately approved reconciliation process | External deployment evidence | Yes |

### Exact missing RPC signatures

These are the local expected identity signatures. The actual catalog snapshot
contained no matching routines. Defaults are omitted from identity arguments;
return types and full expected bodies are in the cited local migration.

| Expected RPC | Identity signature | Local source |
|---|---|---|
| `checkout_station_session` | `(uuid, uuid, text)` | Migration 12 |
| `get_active_station_sessions` | `()` | Migrations 12/20 |
| `create_manual_booking` | `(uuid, uuid, timestamptz, integer, text, text, text, integer, boolean, text, text, text)` | Migration 13 |
| `record_counter_pos_transaction` | `(text, text, uuid, uuid, integer, integer, boolean, jsonb, text, text, text)` | Migration 13 |
| `cancel_booking` | `(uuid, text)` | Migration 13 |
| `get_admin_bookings` | `(text, integer)` | Migration 13 |
| `get_daily_sales_summary` | `(date)` | Migration 14 |
| `open_register_shift` | `(date, text, numeric, text)` | Migration 14 |
| `close_register_shift` | `(uuid, numeric, text, uuid)` | Migration 14 |
| `finalize_daily_closing` | `(date, numeric, numeric, text, text)` | Migration 14 |
| `reopen_daily_closing` | `(date, text)` | Migration 14 |
| `get_owner_dashboard_metrics` | `(date)` | Migrations 15/20 |
| `get_business_analytics_report` | `(date, date)` | Migration 15 |
| `admin_upsert_game` | `(text, text, text, text, text, text, text, text, text, uuid, boolean, boolean, boolean, uuid)` | Migration 16 |
| `admin_archive_game` | `(uuid)` | Migration 16 |
| `admin_toggle_game_availability` | `(uuid, boolean)` | Migration 16 |
| `dequeue_notifications_batch` | `(integer, text)` | Migration 17 |
| `update_notification_outbox_status` | `(uuid, text, integer, timestamptz, text, text)` | Migration 17 |
| `record_notification_delivery_event` | `(text, text, text, timestamptz, text, text)` | Migration 17 |
| `purge_old_notification_outbox` | `(integer)` | Migration 17 |
| `award_food_order_xp` | `(uuid)` | Migration 19 |
| `award_referral_xp` | `(uuid)` | Migration 19 |

## Migration-by-migration execution status

**No migration is confirmed applied or confirmed missing as an execution event.**
The migration ledger is absent and CLI remote version output is blank. Objects
can be manually created, altered, or removed, so schema fingerprints alone do
not prove migration execution. All versions remain **UNKNOWN**; “effect evidence”
below only describes whether expected objects are present.

| # | Local migration | Execution status | Production effect evidence |
|---:|---|---|---|
| 1 | `20261007000001_initial_schema.sql` | UNKNOWN | Core schema and three expected compatibility views exist; substantial later drift exists. |
| 2 | `20261007000002_seed_data.sql` | UNKNOWN | Seed records were not inspected; no conclusion. |
| 3 | `20261007000003_storage_buckets.sql` | UNKNOWN | Six buckets exist; expected `games` bucket/policies absent. |
| 4 | `20261007000004_tickets_and_checkins.sql` | UNKNOWN | Related baseline tables/routines partly exist; later lifecycle fields/RPC gaps remain. |
| 5 | `20261007000005_payment_verification_and_ticket_issuance.sql` | UNKNOWN | Payment objects exist; expected provider constraint/default conflict persists. |
| 6 | `20261007000006_station_allocation_concurrency.sql` | UNKNOWN | Related station/ticket objects exist; exact execution cannot be established. |
| 7 | `20261007000007_customer_accounts_loyalty_extension.sql` | UNKNOWN | Loyalty/account objects exist; no trustworthy execution record. |
| 8 | `20261008000008_rewards_offers_memberships_referrals.sql` | UNKNOWN | Related objects and `process_qualifying_referral` exist; not proof of exact file execution. |
| 9 | `20261009000009_tournaments_leaderboards.sql` | UNKNOWN | Compatibility view exists; tournament migration history not proven. |
| 10 | `20261010000010_food_ordering_kitchen.sql` | UNKNOWN | Food schema/functions exist, with function-body drift. |
| 11 | `20261011000011_notification_outbox_preferences.sql` | UNKNOWN | Some notification objects exist; exact execution not established. |
| 12 | `20261012000012_station_session_checkout.sql` | UNKNOWN | Expected checkout/session RPCs and checkout columns are missing. |
| 13 | `20261013000013_counter_pos_manual_booking.sql` | UNKNOWN | Expected POS/manual-booking RPCs and related columns are missing. |
| 14 | `20261014000014_daily_closing_shift_reconciliation.sql` | UNKNOWN | Both tables, their indexes/policies and five RPCs are absent. |
| 15 | `20261015000015_business_analytics_reporting.sql` | UNKNOWN | Both analytics RPCs absent; provider check differs from local expected set. |
| 16 | `20261016000016_dynamic_game_library_management.sql` | UNKNOWN | Six game columns, three game-admin RPCs, bucket and game Storage policies absent; policies drift. |
| 17 | `20261017000017_notification_queue_rpc.sql` | UNKNOWN | Four notification-worker RPCs absent. |
| 18 | `20261018000018_fix_food_ordering_audit_logs_schema.sql` | UNKNOWN | Four food RPCs exist but remain incompatible; Migration 18 itself has an order-column/argument mismatch. |
| 19 | `20261019000019_food_and_referral_xp_ledger.sql` | UNKNOWN | Two award RPCs absent; local file has table/lifecycle conflicts and is not safe to replay. |
| 20 | `20261020000020_owner_dashboard_station_metrics.sql` | UNKNOWN | Dashboard and active-session RPCs absent; indexes/closing-table dependency not fully satisfied. |

## Dependency map and safe reconciliation order

Dependencies below are derived from object references in local SQL and the
fresh catalog. This is a design map, not evidence that migrations ran.

```text
M1 baseline (profiles, bookings, stations, payments, games, audit, RLS helpers)
├─ M2 seed data (requires baseline tables)
├─ M3 Storage buckets/policies (requires Supabase Storage schema and auth helpers)
├─ M4 ticket/check-in tables and booking RPCs (requires M1, pricing/stations)
│  ├─ M5 payment/ticket verification (requires M1 + M4)
│  ├─ M6 allocation concurrency (requires booking/station/ticket objects)
│  └─ M12 checkout/session lifecycle (requires check_ins, bookings, stations,
│     payments and new checked_out_* fields)
├─ M7 customer/loyalty extension (requires profiles/bookings)
│  ├─ M8 rewards, memberships, referral lifecycle (requires loyalty + bookings)
│  │  └─ M19 proposed XP awards must not duplicate M8 referral lifecycle
│  └─ M9 tournaments (requires profiles/customer and tournament schema)
├─ M10 food ordering (requires profiles, menu/order tables, audit log)
│  ├─ M11 notifications/preferences (requires profiles and notification schema)
│  │  └─ M17 worker RPCs (requires M11 queue/outbox tables)
│  ├─ M13 counter POS/manual booking (requires bookings/payments/orders/stations)
│  ├─ M14 shifts/closings (requires profiles, payments, bookings, orders,
│  │  check-ins; creates daily_closings consumed by later reports)
│  ├─ M15 analytics (requires payment/bookings/orders, role checks and M14 data)
│  ├─ M16 game administration (requires games, game fields, Storage bucket/policies)
│  ├─ M18 food audit fixes (requires actual audit-log and orders column definitions)
│  └─ M19 food XP (requires canonical orders and loyalty idempotency design)
└─ M20 owner dashboard (requires payments/bookings/orders/stations/check-ins,
   `daily_closings`, and reconciled Migration 15 RPC contract)
```

Recommended safe order is **not historical replay**: (1) recover/preserve
evidence and prove a backup restore; (2) reconcile actual baseline types,
constraints, owners, ACLs and compatibility views; (3) add compatible nullable
columns and missing tables with explicit policies; (4) correct payment tender
semantics only after inspecting stored provider values and every writer; (5)
repair food and XP lifecycle contracts; (6) install operational RPCs in
dependency order with explicit grants/auth checks; (7) install analytics and
dashboard RPCs; (8) validate Storage, RLS, view security and API contracts; and
(9) run a staged smoke/regression test before separately approved production
deployment. Every step needs preconditions and before/after SELECT checks in the
eventual migration package.

## Preserved production objects and rollback limits

Preserve all existing business tables, rows, indexes, constraints, triggers,
functions, grants, Storage buckets/objects/policies, Auth relationships, and
the three compatibility views. Do not truncate, recreate, or “normalize” data
as a shortcut. Keep migration history UNKNOWN unless trustworthy evidence
becomes available.

No automatic inverse is safe for committed changes: new closing/shift tables
may accumulate records; appended columns may acquire data; replacing functions
requires restoring exact definitions, owners, security settings and ACLs; view
security changes can alter external behavior; and check/foreign-key/index
changes can block or reject writes. A tested backup and forward repair are
required; rollback must not drop data-bearing objects.

## Readiness

**Production deployment: FAIL / NOT SAFE.** Blockers: no proven restorable
backup, unknown migration history, significant schema/RPC gaps, payment
provider conflict, view RLS-bypass/grant risks, and untested application
contracts. Owner approval is required for every production change, but approval
alone does not remove these technical gates.

# ESPL Production Database Reconciliation Audit

> **Superseded by the Stage 1/2 catalog capture (2026-11-19).** The fresh
> snapshot in [PRODUCTION-SCHEMA-SNAPSHOT-REPORT.md](./PRODUCTION-SCHEMA-SNAPSHOT-REPORT.md)
> and [PRODUCTION-SCHEMA-DRIFT-MATRIX.md](./PRODUCTION-SCHEMA-DRIFT-MATRIX.md)
> corrects the earlier public-object count below: production has 40 public base
> tables plus 3 expected Migration 1 compatibility views, not 43 base tables
> plus three unexpected tables. The earlier “20 columns on unexpected tables”
> finding is invalidated. The fresh comparison confirms 59 missing expected
> columns (16 on existing relations and 43 on two missing Migration 14 tables).
> Application migration execution status remains UNKNOWN; no migration is
> confirmed applied or missing as an execution event.

## Executive decision

**NO-GO for production migration deployment.** The production schema is materially
incomplete relative to the local migration set, while the application migration
ledger is absent. The current schema cannot safely be reconciled by replaying the
historical files in order: object presence proves that some matching effects exist,
but does not prove which scripts ran, in what order, or whether the existing
definitions are identical.

This report is based on read-only production catalog queries and local inspection of
all 20 migrations. No migration, repair, SQL write, database reset, setting change,
or business-record modification was performed. The proposed SQL below is illustrative
deployment content only and was **not executed**.

## Target and evidence

- Linked target reported by Supabase CLI: **Production target**, project ref
  `<supabase-project-ref>`.
- Production engine observed through `version()`: **PostgreSQL 17.11**, not
  PostgreSQL 16. The project migrations label PostgreSQL 16 as their target.
- Production session timezone observed: `UTC`. Business-day SQL must continue to
  use explicit `Asia/Kolkata` boundaries rather than the database session timezone.
- `supabase_migrations.schema_migrations` and the `supabase_migrations` schema are
  absent. The Supabase CLI's earlier remote migration list had blank remote
  versions. A retry during this audit failed because the CLI connection terminated
  unexpectedly; no repair or retry with a mutating command was attempted.
- `auth.schema_migrations` and `storage.migrations` are Supabase Auth/Storage
  service ledgers. They do **not** establish execution of the application's
  `supabase/migrations/*.sql` files.
- The production catalog contains **43 public tables**. The local migrations declare
  **42** public tables: two expected tables are absent and three non-migration tables
  are present.
- Catalog comparisons were read-only. In particular, column inventory used
  `information_schema`, constraints used `pg_constraint`, indexes used
  `pg_indexes`, RLS used `pg_class`/`pg_policies`, and RPCs used `pg_proc`.

### Interpretation of migration status

The status column below describes whether the migration's **observable effects**
are present, not whether a missing ledger entry proves it never ran. Where the
effects cannot distinguish a migration from manual/schema drift, the status is
`UNKNOWN`. “Confirmed missing (effects)” means the defining objects are absent now;
it does not prove the file was never executed in the past.

## Migration-by-migration findings

| # | Local migration | Status | Evidence and dependencies |
|---|---|---|---|
| 1 | [20261007000001_initial_schema.sql](../supabase/migrations/20261007000001_initial_schema.sql) | **UNKNOWN** | Baseline public tables and many expected columns, policies, indexes, and helper functions exist. No application ledger or definition hash proves this exact file ran. Later-created tables and unexpected tables make object presence insufficient evidence. |
| 2 | [20261007000002_seed_data.sql](../supabase/migrations/20261007000002_seed_data.sql) | **UNKNOWN** | Seed values may have been inserted by this file or configured manually. The script uses conflict handling that can update existing business settings and catalog values; present data cannot establish its execution history. |
| 3 | [20261007000003_storage_buckets.sql](../supabase/migrations/20261007000003_storage_buckets.sql) | **UNKNOWN** | Storage service objects are separate from the public-schema comparison. Their current state is not reliable proof of this migration's execution or policy definitions. |
| 4 | [20261007000004_tickets_and_checkins.sql](../supabase/migrations/20261007000004_tickets_and_checkins.sql) | **UNKNOWN** | `booking_tickets`, `check_ins`, and `payment_events` exist, and related RPC names are present. This does not verify every policy, function body, or grant from the file. |
| 5 | [20261007000005_payment_verification_and_ticket_issuance.sql](../supabase/migrations/20261007000005_payment_verification_and_ticket_issuance.sql) | **UNKNOWN** | `initiate_payment_order` and `verify_payment_and_issue_ticket` exist. The latter is granted to `service_role` in the observed ACL. Function-name presence does not establish exact body equivalence. |
| 6 | [20261007000006_station_allocation_concurrency.sql](../supabase/migrations/20261007000006_station_allocation_concurrency.sql) | **UNKNOWN** | `redeem_digital_ticket` exists. Its exact implementation and execution history are not established by the catalog. |
| 7 | [20261007000007_customer_accounts_loyalty_extension.sql](../supabase/migrations/20261007000007_customer_accounts_loyalty_extension.sql) | **UNKNOWN** | `games` and the expected loyalty/helper objects exist. Migration 16's later `games` additions are absent; that alone does not establish whether migration 7 itself ran. |
| 8 | [20261008000008_rewards_offers_memberships_referrals.sql](../supabase/migrations/20261008000008_rewards_offers_memberships_referrals.sql) | **UNKNOWN** | Rewards, referral, and membership objects and several related RPCs exist. Two policy names originally created by earlier migrations are intentionally dropped by this file; their absence is not drift (see RLS section). |
| 9 | [20261009000009_tournaments_leaderboards.sql](../supabase/migrations/20261009000009_tournaments_leaderboards.sql) | **UNKNOWN** | Tournament tables and selected RPCs exist. Matching objects do not prove this migration's full policy/function set or body versions. |
| 10 | [20261010000010_food_ordering_kitchen.sql](../supabase/migrations/20261010000010_food_ordering_kitchen.sql) | **UNKNOWN** | `orders`, `order_items`, and food-ordering RPCs exist. Migration 13's later `orders.payment_method` and `orders.recorded_by` additions are absent. |
| 11 | [20261011000011_notification_outbox_preferences.sql](../supabase/migrations/20261011000011_notification_outbox_preferences.sql) | **UNKNOWN** | Notification tables and enqueue/consent RPCs exist. Migration 17's queue RPCs are absent; this does not prove whether migration 11 ran in full. |
| 12 | [20261012000012_station_session_checkout.sql](../supabase/migrations/20261012000012_station_session_checkout.sql) | **CONFIRMED MISSING (effects)** | `check_ins.checked_out_at` and `checked_out_by` are absent; `checkout_station_session` and `get_active_station_sessions` are absent. The prerequisite `check_ins` table exists. |
| 13 | [20261013000013_counter_pos_manual_booking.sql](../supabase/migrations/20261013000013_counter_pos_manual_booking.sql) | **CONFIRMED MISSING (effects)** | All eight migration-specific columns are absent (three on `bookings`, three on `payments`, two on `orders`), and its four RPCs are absent. |
| 14 | [20261014000014_daily_closing_shift_reconciliation.sql](../supabase/migrations/20261014000014_daily_closing_shift_reconciliation.sql) | **CONFIRMED MISSING (effects)** | `register_shifts` and `daily_closings` are absent, as are all five daily/shift RPCs, four indexes, and both table policies. This is a prerequisite for the local owner-dashboard implementation. |
| 15 | [20261015000015_business_analytics_reporting.sql](../supabase/migrations/20261015000015_business_analytics_reporting.sql) | **CONFIRMED MISSING (effects)** | Both reporting RPCs are absent. `payments_provider_check` still allows only the original four provider values, not `counter_upi` and `counter`. |
| 16 | [20261016000016_dynamic_game_library_management.sql](../supabase/migrations/20261016000016_dynamic_game_library_management.sql) | **PARTIALLY PRESENT / EFFECTS MISSING** | The earlier `games` table and base columns exist, but all six migration-specific columns, five indexes, and three admin game RPCs are absent. The expected `games` storage bucket was not found. The live game-read policy also lacks the migration's `is_archived = false` predicate. |
| 17 | [20261017000017_notification_queue_rpc.sql](../supabase/migrations/20261017000017_notification_queue_rpc.sql) | **CONFIRMED MISSING (effects)** | All four queue RPCs are absent; their prerequisite notification tables from migration 11 exist. |
| 18 | [20261018000018_fix_food_ordering_audit_logs_schema.sql](../supabase/migrations/20261018000018_fix_food_ordering_audit_logs_schema.sql) | **UNKNOWN** | The four replacement food RPC names/signatures are present. The catalog cannot prove that their bodies contain this migration's audit-log correction or that the conditional compatibility columns were processed. |
| 19 | [20261019000019_food_and_referral_xp_ledger.sql](../supabase/migrations/20261019000019_food_and_referral_xp_ledger.sql) | **CONFIRMED MISSING (effects)** | `award_food_order_xp` and `award_referral_xp` are absent. Their prerequisite order/loyalty/referral objects exist. |
| 20 | [20261020000020_owner_dashboard_station_metrics.sql](../supabase/migrations/20261020000020_owner_dashboard_station_metrics.sql) | **CONFIRMED MISSING (effects)** | `get_owner_dashboard_metrics(date)`, `get_active_station_sessions()`, and its three indexes are absent. It depends on the earlier business, check-in, and daily-closing schema. |

No migration can be marked **confirmed applied** solely from the current evidence:
the application ledger is missing, and object presence does not prove exact migration
body, order, or permissions.

## Expected versus actual schema

### Public tables

**Expected (42):** the local migrations' declared public tables. **Actual (43).**

Missing expected tables:

- `public.daily_closings`
- `public.register_shifts`

Unexpected tables not declared by local migrations 1–20:

- `public.loyalty_ledger`
- `public.membership_plans`
- `public.tournament_participants`

These may contain legitimate production data. Their provenance, foreign keys,
consumers, and retention requirements must be established before any cleanup or
schema consolidation. Do not drop or rename them as part of this reconciliation.

### Expected versus actual columns

The migration-declared column-name comparison found **59 missing expected columns**
and **20 columns on the three unexpected tables**. No unexpected column was found on
the expected local tables in that comparison.

| Table | Missing expected columns |
|---|---|
| `bookings` | `cancelled_at`, `cancelled_by`, `created_by_staff_id` |
| `check_ins` | `checked_out_at`, `checked_out_by` |
| `games` | `genre`, `is_archived`, `is_available`, `players`, `storage_path`, `tag` |
| `orders` | `payment_method`, `recorded_by` |
| `payments` | `payment_notes`, `receipt_number`, `recorded_by` |
| `register_shifts` | Entire table missing; expected: `business_date`, `cash_variance`, `closed_at`, `closing_notes`, `counted_cash`, `created_at`, `expected_cash`, `handover_to_staff_id`, `id`, `metadata`, `opened_at`, `opening_float`, `shift_label`, `staff_id`, `status`, `updated_at`, `variance_notes` |
| `daily_closings` | Entire table missing; expected: `business_date`, `cancelled_amount`, `card_counter_sales`, `cash_sales`, `cash_variance`, `closed_at`, `closed_by`, `closing_notes`, `counted_cash`, `created_at`, `expected_cash`, `food_sales`, `gaming_sales`, `id`, `metadata`, `online_sales`, `opening_float`, `refunded_amount`, `status`, `total_sales`, `unpaid_amount`, `unresolved_active_sessions`, `unresolved_unpaid_orders`, `updated_at`, `upi_counter_sales`, `variance_notes` |

The 20 actual columns outside the local expected table set are:

- `loyalty_ledger`: `account_id`, `action_type`, `created_at`, `description`, `id`,
  `reference_id`, `xp_change`.
- `membership_plans`: `created_at`, `description`, `duration_days`, `id`,
  `included_hours`, `is_active`, `name`, `price`.
- `tournament_participants`: `created_at`, `id`, `payment_status`, `tournament_id`,
  `user_id`.

This comparison establishes object/column presence only; it is not a complete
column-type, default, nullability, collation, or generated-expression diff.

## Indexes

Of the locally declared public indexes compared by name and table, **68 were found**
and **12 were missing**. No same-name/wrong-table collision was found.

Missing:

```text
idx_bookings_created_at
idx_check_ins_active_station_booking
idx_daily_closings_date
idx_games_display_order
idx_games_featured
idx_games_genre
idx_games_is_archived
idx_games_is_available
idx_payments_paid_created_at
idx_register_shifts_date
idx_register_shifts_staff
idx_unique_open_staff_shift
```

`idx_orders_created_at` is present. The indexes on absent closing/shift tables cannot
be added until those tables exist. Index definitions for expected names already
present were matched by name/table; a full predicate/column-order equivalence review
for every existing index remains a deployment gate.

## Constraints and payment compatibility

Observed constraints on `public.payments` include amount/refund non-negative checks,
foreign keys to bookings/orders, a unique idempotency key, a payment-status check,
and `payments_provider_check`.

The production provider constraint is:

```sql
CHECK (provider = ANY (ARRAY['razorpay', 'upi_qr', 'cash', 'card']))
```

The local migration 15 expects:

```sql
CHECK (provider IN ('razorpay', 'upi_qr', 'cash', 'card', 'counter_upi', 'counter'))
```

The production `payments` table has **zero rows**, so there are currently no stored
provider values to reject. This does not eliminate the need to check for writes
between audit and deployment. The exact definitions of all non-payment constraints,
foreign keys, defaults, and nullability were not exhaustively diffed in this pass;
they remain a required pre-deployment verification.

## RPCs, signatures, and permissions

### Key required signatures

| RPC | Local signature and result | Production |
|---|---|---|
| `get_owner_dashboard_metrics` | `(p_business_date date DEFAULT NULL) RETURNS jsonb` | Missing |
| `get_business_analytics_report` | `(p_start_date date, p_end_date date) RETURNS jsonb` | Missing |
| `get_active_station_sessions` | `() RETURNS TABLE` with 19 declared columns, as in migrations 12 and 20 | Missing |
| `checkout_station_session` | `(p_station_id uuid, p_booking_id uuid DEFAULT NULL, p_staff_notes text DEFAULT NULL) RETURNS jsonb` | Missing |
| `get_daily_sales_summary` | `(p_business_date date DEFAULT NULL) RETURNS jsonb` | Missing |

The production comparison found **22 expected public function names missing**:

```text
admin_archive_game
admin_toggle_game_availability
admin_upsert_game
award_food_order_xp
award_referral_xp
cancel_booking
checkout_station_session
close_register_shift
create_manual_booking
dequeue_notifications_batch
finalize_daily_closing
get_active_station_sessions
get_admin_bookings
get_business_analytics_report
get_daily_sales_summary
get_owner_dashboard_metrics
open_register_shift
purge_old_notification_outbox
record_counter_pos_transaction
record_notification_delivery_event
reopen_daily_closing
update_notification_outbox_status
```

Because these functions do not exist, their expected production function ACLs cannot
be present. The local migrations restrict owner/analytics RPC execution and role
checks in the function body; those protections are not active in production until
the correct definitions and grants are installed. The observed
`verify_payment_and_issue_ticket` ACL is limited to `service_role`, consistent with
its local intent. Several unrelated existing RPCs have PUBLIC and/or `anon`
execution ACLs; their individual function-body guards should be audited before
assuming the ACLs match local least-privilege intent.

### `CREATE OR REPLACE` compatibility

- Migration 15 and 20 both declare `get_owner_dashboard_metrics(date) RETURNS jsonb`.
  Their signatures and return types are compatible for replacement.
- Migrations 12 and 20 declare the same `get_active_station_sessions()` table return
  shape (same 19 output columns and types). Migration 20 changes the implementation
  language/body, which is compatible with `CREATE OR REPLACE` if the deployed
  definition has that same return shape.
- Neither function exists in production now, so there is no current production
  return-type conflict. Do not infer this removes ordering/dependency requirements.
- Migration 20 reads daily-closing data. Ensure migration 14's tables and functions
  are reconciled before using migration 20. The 20-file header says apply after
  migrations 1–15, which includes 14, but production lacks the 14 prerequisites.
- Migration 20 ends with `NOTIFY pgrst, 'reload schema'`; the notification only
  refreshes PostgREST after the function definitions have actually been installed.

## RLS policies and table permissions

- The previous catalog inventory found RLS enabled on all **43** public base tables;
  none had `FORCE ROW LEVEL SECURITY`.
- The local expected policy-name comparison found 92 present policy names and four
  absent names:
  - `daily_closings."Staff can read daily closings"` — absent because the table is
    absent.
  - `register_shifts."Staff can read register shifts"` — absent because the table
    is absent.
  - `referrals."Users create referral entries"` — intentionally dropped by migration
    8, which revokes direct INSERT.
  - `reward_redemptions."Users can create redemptions"` — intentionally dropped by
    migration 8, which revokes direct INSERT.
- A production expression-level inspection found the `games` SELECT policy still
  permits active games without filtering `is_archived`; migration 16 expects
  `(active = true AND is_archived = false) OR public.is_staff_or_admin()`.
  The migration 16 columns and admin RPCs are also missing.
- Policies on bookings, check-ins, orders, payments, referrals, redemptions, and
  stations were present in the sampled catalog. Full expression-by-expression
  comparison for every public policy and full table-level GRANT comparison remain
  deployment gates. RLS being enabled alone does not prove safe grants or correct
  predicates.

## Data and inventory observations

- `public.stations`: **0 rows**.
- Active/overtime `public.check_ins`: **0 rows**.
- `public.payments`: **0 rows**.

Thus there is no registered physical station inventory and no active session in the
production catalog at audit time. The dashboard's zero occupancy is consistent with
that data, not evidence that fake inventory should be created. Do not seed stations
or check-ins; use the approved admin configuration workflow after its schema/RPC
prerequisites are repaired.

## Evidence limits and provenance

The missing application migration ledger means the following cannot be determined
from current evidence:

1. Whether any specific historical migration ran and later drifted, was rolled back,
   or was manually recreated.
2. Whether the three unexpected tables are legacy app objects, imported data, or
   objects from an external integration.
3. Whether existing matching functions/policies/indexes have exactly the local
   definitions.
4. Whether column types/defaults/nullability and all foreign-key/check constraints
   match each migration.
5. Whether the missing remote migration history can be recovered from backups,
   deployment artifacts, CI logs, or a previous operator's records.

The absence of `supabase_migrations` must not be “fixed” by inserting guessed
versions. `auth.schema_migrations`/`storage.migrations` are not substitutes.

## Replay and production risks

- Do **not** run migrations 1–20 wholesale or use `supabase db push`/migration repair
  until the original execution history and actual definitions are reconciled.
- Migration 1 includes non-idempotent baseline DDL such as bare table/index/policy
  creation; replay can fail partway or conflict with existing objects.
- Migration 2 uses conflict updates for business settings, categories, and pricing;
  replay may overwrite manually changed business configuration.
- Migration 3 and migration 16 upsert Storage bucket configuration; replay can alter
  bucket privacy, size, or MIME settings. Migration 3 also creates policies without
  uniformly making every creation idempotent.
- Several migrations create policies after dropping only selected policy names;
  partial replay can fail or leave duplicate/changed security behavior.
- Migration 15 drops and recreates the provider constraint. Verify all live values
  immediately before any future validation.
- Migration 16 seeds and updates game catalog behavior and storage policy state.
- Migration 18 replaces live food RPC bodies. It is not safe to replace without
  capturing current definitions/ACLs and testing the corrected audit-log path.
- Migration 9's bracket-generation RPC deletes existing **scheduled** matches for a
  tournament when that RPC is called. The migration itself defines the function;
  replaying the SQL does not call it, but a post-deployment workflow can remove
  scheduled match records.
- `CREATE TABLE IF NOT EXISTS` does not repair a pre-existing table with the wrong
  columns or constraints. A successful migration run is not proof of compatibility.
- Index creation can take locks and consume disk/IO; assess table size and use a
  suitable deployment window. Current payment and station tables are empty, but
  other table sizes were not established here.

## Proposed SQL changes (not executed)

The following are exact additive statements corresponding to the confirmed missing
columns. They are **not a complete deployment script** and must not be run before
schema type/FK/constraint and migration-lineage verification.

```sql
ALTER TABLE public.check_ins
  ADD COLUMN IF NOT EXISTS checked_out_at timestamptz,
  ADD COLUMN IF NOT EXISTS checked_out_by uuid
    REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS created_by_staff_id uuid
    REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cancelled_by uuid
    REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz;

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS recorded_by uuid
    REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS receipt_number text,
  ADD COLUMN IF NOT EXISTS payment_notes text;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS recorded_by uuid
    REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS payment_method text;

ALTER TABLE public.games
  ADD COLUMN IF NOT EXISTS genre text,
  ADD COLUMN IF NOT EXISTS tag text,
  ADD COLUMN IF NOT EXISTS players text DEFAULT '1-2 Players',
  ADD COLUMN IF NOT EXISTS is_available boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS is_archived boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS storage_path text;

ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS payments_provider_check;

ALTER TABLE public.payments
  ADD CONSTRAINT payments_provider_check
  CHECK (provider IN ('razorpay', 'upi_qr', 'cash', 'card', 'counter_upi', 'counter'))
  NOT VALID;

ALTER TABLE public.payments
  VALIDATE CONSTRAINT payments_provider_check;

CREATE TABLE IF NOT EXISTS public.register_shifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_date date NOT NULL,
  shift_label text NOT NULL DEFAULT 'General'
    CHECK (shift_label IN ('Morning', 'Evening', 'General', 'Full Day')),
  staff_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  opened_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  closed_at timestamptz,
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'closed', 'reopened')),
  opening_float numeric(10, 2) NOT NULL DEFAULT 0 CHECK (opening_float >= 0),
  expected_cash numeric(10, 2) DEFAULT 0,
  counted_cash numeric(10, 2),
  cash_variance numeric(10, 2),
  variance_notes text,
  handover_to_staff_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  closing_notes text,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.daily_closings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_date date UNIQUE NOT NULL,
  status text NOT NULL DEFAULT 'in_progress'
    CHECK (status IN ('in_progress', 'closed', 'audited')),
  closed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  closed_at timestamptz,
  opening_float numeric(10, 2) NOT NULL DEFAULT 0 CHECK (opening_float >= 0),
  total_sales numeric(10, 2) NOT NULL DEFAULT 0,
  gaming_sales numeric(10, 2) NOT NULL DEFAULT 0,
  food_sales numeric(10, 2) NOT NULL DEFAULT 0,
  cash_sales numeric(10, 2) NOT NULL DEFAULT 0,
  upi_counter_sales numeric(10, 2) NOT NULL DEFAULT 0,
  card_counter_sales numeric(10, 2) NOT NULL DEFAULT 0,
  online_sales numeric(10, 2) NOT NULL DEFAULT 0,
  unpaid_amount numeric(10, 2) NOT NULL DEFAULT 0,
  cancelled_amount numeric(10, 2) NOT NULL DEFAULT 0,
  refunded_amount numeric(10, 2) NOT NULL DEFAULT 0,
  expected_cash numeric(10, 2) NOT NULL DEFAULT 0,
  counted_cash numeric(10, 2),
  cash_variance numeric(10, 2),
  variance_notes text,
  closing_notes text,
  unresolved_active_sessions int NOT NULL DEFAULT 0,
  unresolved_unpaid_orders int NOT NULL DEFAULT 0,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_register_shifts_date
  ON public.register_shifts (business_date);
CREATE INDEX IF NOT EXISTS idx_register_shifts_staff
  ON public.register_shifts (staff_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_open_staff_shift
  ON public.register_shifts (staff_id, business_date)
  WHERE status = 'open';
CREATE INDEX IF NOT EXISTS idx_daily_closings_date
  ON public.daily_closings (business_date);

CREATE INDEX IF NOT EXISTS idx_payments_paid_created_at
  ON public.payments (created_at)
  WHERE status = 'paid';
CREATE INDEX IF NOT EXISTS idx_bookings_created_at
  ON public.bookings (created_at);
CREATE INDEX IF NOT EXISTS idx_check_ins_active_station_booking
  ON public.check_ins (station_id, booking_id)
  WHERE status IN ('active', 'overtime');
CREATE INDEX IF NOT EXISTS idx_games_is_archived
  ON public.games (is_archived);
CREATE INDEX IF NOT EXISTS idx_games_is_available
  ON public.games (is_available);
CREATE INDEX IF NOT EXISTS idx_games_genre
  ON public.games (genre);
CREATE INDEX IF NOT EXISTS idx_games_featured
  ON public.games (featured);
CREATE INDEX IF NOT EXISTS idx_games_display_order
  ON public.games (display_order);
```

This schema/index SQL follows the local definitions in migrations 14, 16, and 20.
It still must not be run as a standalone script: `IF NOT EXISTS` will not correct
an existing object with an incompatible definition, and migration 14 also requires
RLS policies and function grants. Install the exact function bodies, RLS policies,
storage objects, and grants only from a reviewed reconciliation migration. Their
source is in local migrations 12–20, particularly:

- `20261012000012_station_session_checkout.sql`
- `20261013000013_counter_pos_manual_booking.sql`
- `20261014000014_daily_closing_shift_reconciliation.sql`
- `20261015000015_business_analytics_reporting.sql`
- `20261016000016_dynamic_game_library_management.sql`
- `20261017000017_notification_queue_rpc.sql`
- `20261018000018_fix_food_ordering_audit_logs_schema.sql`
- `20261019000019_food_and_referral_xp_ledger.sql`
- `20261020000020_owner_dashboard_station_metrics.sql`

Those files should be treated as source material for a reviewed forward reconciliation,
not replayed blindly. The final owner metrics definition is migration 20, which
replaces migration 15's same-signature dashboard RPC; migration 15's analytics RPC
must remain available.

### Recommended safe reconciliation sequence

1. Obtain a fresh production backup/PITR checkpoint and schema-only export. Preserve
   current function definitions, function ACLs, table grants, policy expressions,
   constraints, indexes, and Storage bucket/policy settings.
2. Recover migration history from trustworthy operator records, CI/deployment logs,
   backups, or prior schema dumps. Do not synthesize migration ledger rows.
3. Establish provenance and dependencies for `loyalty_ledger`, `membership_plans`,
   and `tournament_participants`; retain them and their data.
4. Complete a definition-level diff for all columns, defaults, nullability,
   constraints, foreign keys, indexes, RLS expressions, and grants. Resolve every
   difference before applying SQL.
5. Rehearse on a production-like PostgreSQL 17.11 Supabase staging database,
   including current business data shape and role claims. If PostgreSQL 16 remains
   a supported target, test that engine separately as well.
6. After explicit approval, create one or more **new forward reconciliation
   migrations** for verified gaps. Do not edit historical migrations or replay
   uncertain files. Add prerequisites before dependent RPCs; apply migration 14
   objects before migration 20. Preserve all records and unexpected objects.
7. Verify function signatures, JSON contracts, function/table ACLs, RLS expressions,
   payment provider values, and PostgREST schema visibility. Test unauthorized role
   calls and authorized owner/admin/manager calls before frontend deployment.
8. Register migration history only through an approved, evidence-backed process;
   never use migration repair to hide unresolved drift.

## Rollback considerations

- Before deployment, retain a restorable backup and pre-change schema/ACL snapshots.
- Prefer forward corrective migrations. Do not roll back by dropping tables or
  columns after application data may have been written.
- Replacing a function requires preserving the prior `pg_get_functiondef` output and
  ACL first; restore only a reviewed prior definition if a rollback is necessary.
- Reverting the provider check is safe only after proving no rows use
  `counter_upi`/`counter`; production currently has zero payment rows, but recheck at
  deployment time.
- Newly created closing/shift tables may acquire records immediately. Do not drop
  them as a rollback.
- Indexes can be removed only after verifying no query/constraint depends on them.
- Do not delete unexpected tables or data as a cleanup/rollback measure.

## Final readiness

**Production is not ready for deployment of migrations 15 or 20, nor for wholesale
replay of migrations 1–20.** The project reference is confirmed, but historical
application migration execution is not. Critical dependencies are missing:
`daily_closings`, `register_shifts`, checkout fields/RPCs, counter-POS columns/RPCs,
analytics RPCs, and dashboard/session RPCs. The provider constraint is outdated,
and the game archive policy/schema is incomplete.

No production changes were made. The next step is human review of this report and
recovery of reliable migration provenance, followed by a definition-level schema
diff and staging rehearsal. No deployment command was run.

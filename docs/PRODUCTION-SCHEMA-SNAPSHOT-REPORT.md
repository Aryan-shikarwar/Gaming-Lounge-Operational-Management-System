# ESPL Production Schema Snapshot Report

## Status and scope

**Snapshot: PASS (catalog capture completed).**
**Production changes: none.** This report describes metadata only; no
application table rows, customer data, or Storage file bodies were dumped.

The target was the confirmed ESPL project `ecjxhqwncgdayuyxjafh`. A reviewed
22-statement catalog query bundle was run statement-by-statement using the
Supabase CLI read-only transaction option. The capture helper rejects
non-SELECT statements, and the snapshot manifest records the read-only flag.
The exact query bundle is
[production_schema_snapshot.sql](../supabase/recovery/production_schema_snapshot.sql);
the helper is
[capture_production_snapshot.mjs](../supabase/recovery/capture_production_snapshot.mjs).

Raw evidence is in the private local directory
[20261119T124631+0530](./production-evidence/20261119T124631+0530). It includes
22 JSON result sets, a capture manifest, backup inventory and migration status.
The manifest reports capture time `2026-11-19T07:19:45.427Z` and 22 query
results. The evidence directory and files were created with restrictive local
permissions; they contain catalog metadata, not business-row data.

## Snapshot inventory

| Area | Captured result |
|---|---|
| PostgreSQL | 17.11; session timezone UTC; connected role `supabase_read_only_user` |
| Non-system schemas | 8 |
| Relations across those schemas | 87 total; public has 40 base tables and 3 views |
| Columns | 937 |
| Constraints | 364 |
| Indexes | 399, including full definitions and validity/readiness |
| Triggers | 405, with enabled state and trigger definitions |
| RLS policies | 109 across the captured schemas; public 92, Storage 17 |
| Routines | 327, with identity arguments, return types, owners, ACLs, security flags, configurations, and complete definitions |
| Routine/API privileges | Effective EXECUTE for PUBLIC, anon, authenticated and service_role captured; ACL entries also captured |
| Relation privileges | Effective API-role privileges and raw ACL entries captured |
| Sequences | 2, including owner and ownership dependency |
| Storage | 6 buckets and 17 policies; no object contents captured |
| Migration ledger | `supabase_migrations` schema and `schema_migrations` table absent |

Counts are catalog-wide for the captured non-system schemas unless explicitly
marked public or Storage; they include Supabase-managed objects. They are not
counts of ESPL-owned application objects alone.

## Confirmed findings from the fresh capture

1. `public.register_shifts` and `public.daily_closings` are absent. Their
   expected definitions are in local Migration 14.
2. 16 expected columns are absent across existing tables:
   - `bookings`: `created_by_staff_id`, `cancelled_by`, `cancelled_at`
   - `check_ins`: `checked_out_at`, `checked_out_by`
   - `orders`: `recorded_by`, `payment_method`
   - `payments`: `recorded_by`, `receipt_number`, `payment_notes`
   - `games`: `genre`, `tag`, `players`, `is_available`, `is_archived`,
     `storage_path`
3. There are 43 more expected columns in the two absent Migration 14 tables:
   17 on `register_shifts`, 26 on `daily_closings`. The total missing expected
   columns is therefore 59.
4. `payments.provider` has default `'counter'::text` while the validated
   `payments_provider_check` permits only `razorpay`, `upi_qr`, `cash`, and
   `card`. This is a confirmed default/constraint conflict. No payment rows
   were inspected in this stage; stored provider compatibility remains
   unverified.
5. 22 expected RPCs are absent, listed in the drift matrix. In particular,
   `get_business_analytics_report`, `get_owner_dashboard_metrics`,
   `get_active_station_sessions`, the Migration 14 close/shift RPCs, and
   Migration 19 XP RPCs were not found.
6. Four food-order RPCs exist but their definitions are incompatible with
   expected local definitions. `transition_order_status` has argument name
   `p_reason` and refers to `cancelled_reason`; local Migration 18 attempts an
   incompatible argument rename and references `cancellation_reason`.
7. All three compatibility views exist with expected projected columns:
   `loyalty_ledger`, `membership_plans`, `tournament_participants`. They are
   owned by `postgres`, have no `security_invoker` option, and grant broad
   read/write privileges to API roles. Their source tables have RLS enabled
   but not FORCE RLS; owner-context view execution can bypass source-table
   RLS.
8. Both `games` policies exist but differ from local intent: public read does
   not exclude archived games, and the admin policy has no `WITH CHECK`.
9. The expected `games` Storage bucket and its three game-specific policies
   are absent. Six other buckets and 17 Storage policies exist.
10. The application migration ledger is absent, and the CLI remote migration
    status showed no remote versions for local migrations 1–20. Execution
    history remains **UNKNOWN**; blank status is not proof that no migration
    ran.

## Corrections to earlier audit statements

- The earlier count of 43 public “tables” was imprecise: the fresh snapshot
  shows **40 public base tables plus 3 views**. The three compatibility views
  are expected Migration 1 objects, not unexpected tables.
- The previous 20 columns described as being on unexpected tables are
  invalidated. The fresh comparison confirms 59 missing expected columns:
  16 on existing tables and 43 on the two absent Migration 14 tables.
- No migration is now classified as confirmed applied or confirmed not applied.
  The ledger and independent deployment evidence remain unavailable.
- Backup status is updated in
  [PRODUCTION-BACKUP-VERIFICATION.md](./PRODUCTION-BACKUP-VERIFICATION.md):
  Free Plan observed, no managed backup listed, PITR disabled, no restore
  proven.

The per-object comparison and evidence locations are in
[PRODUCTION-SCHEMA-DRIFT-MATRIX.md](./PRODUCTION-SCHEMA-DRIFT-MATRIX.md).
The dependency and migration-history review is in that matrix and the
[restore rehearsal plan](./PRODUCTION-RESTORE-REHEARSAL-PLAN.md).

## Deployment decision

**NOT READY.** A complete schema snapshot is now available, but migration
history is unknown, substantial schema/RPC drift is confirmed, view security
risks remain, and no backup restore has been proven. Do not replay migrations
1–20 or apply the existing proposal as-is. Any eventual deployment requires an
approved, separately rehearsed, forward-only migration after the gates in the
drift matrix and restore plan have passed.

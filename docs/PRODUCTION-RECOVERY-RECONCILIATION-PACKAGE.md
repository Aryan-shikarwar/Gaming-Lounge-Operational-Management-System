# ESPL Production Recovery and Reconciliation Package

## Status and safety boundary

**Preparation and read-only evidence collection only.** A reviewed catalog
snapshot was executed using read-only queries; no production SQL write,
migration, backup, restore, setting change, deployment, or business-record
modification was performed. The local migration files were not edited during
the snapshot stage.

The package is **not deployment-ready**. The catalog capture methodology and
reconciliation plan are summarized below (private raw snapshot artifacts are excluded from the public repository) and in
[PRODUCTION-SCHEMA-SNAPSHOT-REPORT.md](./PRODUCTION-SCHEMA-SNAPSHOT-REPORT.md).
The capture covers catalog metadata, not business rows or Storage file bodies.
The read-only query bundle is
[production_schema_snapshot.sql](../supabase/recovery/production_schema_snapshot.sql).

The proposed SQL is deliberately kept outside `supabase/migrations/` so ordinary
Supabase migration workflows will not discover or apply it. It is a review
candidate, not a production-ready migration. See the known deferrals below.

The four Stage 1/2 deliverables supersede the historical backup/snapshot
statements in this package:
[backup verification](./PRODUCTION-BACKUP-VERIFICATION.md),
[snapshot report](./PRODUCTION-SCHEMA-SNAPSHOT-REPORT.md),
[drift matrix](./PRODUCTION-SCHEMA-DRIFT-MATRIX.md), and
[restore rehearsal plan](./PRODUCTION-RESTORE-REHEARSAL-PLAN.md).

## Target and evidence already collected

- Project: Production Supabase instance, ref `<supabase-project-ref>`.
- Database version and session timezone in the captured catalog: PostgreSQL
  17.11 and UTC.
- Application migration ledger: `supabase_migrations.schema_migrations` was
  absent. Migration execution status therefore remains unknown unless independent
  deployment records establish it.
- Captured public inventory: 40 base tables plus 3 views.
- The expected views are `loyalty_ledger`, `membership_plans`, and
  `tournament_participants`, all declared in Migration 1. Preserve them.
- `register_shifts` and `daily_closings` were absent.
- 59 expected columns are absent: 16 across existing tables and 43 across the
  two missing Migration 14 tables.
- `payments_provider_check` allowed `razorpay`, `upi_qr`, `cash`, and `card`,
  while `payments.provider` defaulted to `counter`. Production had zero payment
  rows at the prior audit; recheck immediately before any approved change.
- The Stage 1/2 snapshot did not inspect business rows. Earlier observations of
  zero stations, zero active/overtime check-ins, and zero payments are
  historical only and must be rechecked before any approved change. Do not
  synthesize stations or sessions.
- The three compatibility views were owner-context views with broad API-role
  grants. Their base tables have RLS enabled but not FORCE RLS, so the views may
  bypass the base-table policies.
- The `games` public-read policy omitted the `is_archived = false` predicate;
  its admin policy lacked `WITH CHECK (is_admin())`.
- Food RPC bodies were out of sync with local Migration 18. Production's
  `transition_order_status` argument is named `p_reason`; local Migration 18
  attempts to rename it and writes the nonexistent `orders.cancellation_reason`
  rather than `orders.cancelled_reason`.
- Migration 19 refers to nonexistent `food_orders` and invalid order statuses.
- Backup inventory previously returned no physical backup records, PITR disabled,
  and WALG enabled. WALG being enabled is not evidence that a restorable backup
  is available. No restore rehearsal was evidenced.

The current catalog facts are evidenced by the timestamped capture. Facts
involving business rows remain historical and are not revalidated by this
catalog-only snapshot.

## Schema snapshot deliverables

The catalog bundle captured server identity/version and
timezone; extensions; relation kinds and owners; RLS and FORCE RLS; view options;
column types/defaults/nullability/identity/generated attributes; constraint
definitions; index definitions and validity; triggers; full policy expressions;
function/procedure signatures, bodies, security properties and ACLs; object and
schema ACL entries; default privileges; sequence ownership/parameters; role
membership; Storage buckets and Storage policies.

The query file is SELECT-only. Storage object file bodies and user data are
intentionally excluded. Catalog queries do not preserve a restorable schema;
an approved logical dump is still needed for a restore rehearsal.
Focused before/after checks for the proposed changes are in
[reconciliation_validation.sql](../supabase/recovery/reconciliation_validation.sql);
it remains a future validation bundle and has not been run against production.

### Future snapshot handling

The catalog snapshot is complete for the statements in its reviewed bundle.
If a later inspection is needed, repeat the read-only capture with a new
timestamped evidence directory and preserve prior evidence unchanged. Do not
run `db push`, migration repair, or DDL. Keep function definitions and ACL
evidence access-controlled. Take any logical dump only after explicit owner
approval and follow the restore plan.

## Backup and restore checklist

### Supported recovery options to evaluate

1. **Supabase-managed backups:** check the project's current plan and dashboard
   for automated daily backup availability, retention, downloadable backup
   files, and supported restore destinations. These options and retention vary
   by plan and can change. See the [Supabase backups guide](https://supabase.com/docs/guides/platform/backups).
   Do not assume a listed backup exists until it appears in the production
   project's backup inventory.
2. **Point-in-Time Recovery (PITR):** prior project metadata reported PITR
   disabled. For a database with no proven backup and planned schema work, PITR
   is strongly recommended if offered for the current plan and the client
   approves the recurring cost. Enabling PITR changes project settings and may
   incur charges; do not enable it as part of this package. See the [PITR documentation](https://supabase.com/docs/guides/platform/backups#point-in-time-recovery-pitr).
3. **Logical PostgreSQL backup:** an approved `pg_dump`/Supabase CLI schema and
   data export can provide an independently stored recovery copy. It requires
   secure credential handling outside chat and must use PostgreSQL tools
   compatible with the source server version. A logical dump is not equivalent
   to Supabase-managed PITR.
4. **Supabase Storage:** database backups do not constitute a verified copy of
   Storage file bodies. Preserve bucket metadata and back up object contents
   separately using an approved method. Also inventory Auth, Edge Functions,
   secrets, custom domains, and other project settings separately; do not assume
   a database restore reproduces them.

### Required backup gate

- [ ] Confirm backup/PITR feature availability, retention, region, and cost in
      the current Supabase project dashboard.
- [ ] Obtain explicit approval before enabling paid features or changing settings.
- [ ] Produce a new backup immediately before any future deployment.
- [ ] Confirm completion timestamp, project ref, size, and download/restore
      availability; record a checksum for downloaded artifacts.
- [ ] Protect dumps and credentials with approved encryption and access controls.
- [ ] Include Storage file objects and non-database configuration in the recovery
      inventory.
- [ ] Do not proceed if the backup is incomplete, stale, or cannot be restored.

### Restore rehearsal in a separate project

1. Create a separate, disposable Supabase project only after approval. Match the
   production PostgreSQL major version (17), region where practical, required
   extensions, and Supabase services. Do not point restore commands at production.
2. Use a copy of the verified backup; never experiment on the sole backup.
3. Follow the current Supabase-supported download/restore workflow for the
   selected backup type. If the dashboard's managed restore flow is in-place
   only, do not click it; use a supported downloadable logical backup or request
   Supabase guidance for a separate-project restore. See the current
   [restore guidance](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore).
4. Restore the database into the disposable project using a PostgreSQL 17 client.
   Keep credentials in the terminal's secure prompt/environment mechanism, not
   command history or chat. Do not dump credentials in logs.
5. Restore/copy Storage objects and approved configuration separately.
6. Verify database version, extension set, object counts, table/column
   definitions, constraints, indexes, functions, grants, RLS policies, sample
   application reads, and representative transactional invariants. Compare
   checksums/counts where appropriate without exposing personal data.
7. Exercise an application smoke test against the disposable project using
   separate test credentials. Confirm that no production origin/ref is configured.
8. Record restore duration, errors, RPO/RTO, and unresolved differences. A
   backup is not considered verified until this rehearsal succeeds.
9. Delete the disposable project only after evidence is retained and deletion is
   explicitly approved.

## Reconciliation proposal

The review candidate is
[20261119000021_forward_reconciliation_proposal.sql](../supabase/recovery/20261119000021_forward_reconciliation_proposal.sql).
It is a new, fail-closed proposal and does not change any historical migration.
It preserves the three view objects and source tables, adds missing columns and
the two missing closing tables, corrects the provider constraint/default,
corrects the `games` policies and view security, preserves `p_reason` on the food
status RPC, uses `cancelled_reason` and canonical audit columns, prevents duplicate
food XP ledger awards, and defines analytics/dashboard/session RPCs with explicit
role checks and grants.

### Required preconditions for each SQL section

| Section | Required precondition | Validation before | Validation after |
|---|---|---|---|
| Preflight | Exact approved production snapshot; baseline tables and three views match expected owners, types and dependencies; no app ledger assumption | Run snapshot bundle; compare every referenced column and constraint to local baseline | Re-run snapshot; no unexpected object/column/ACL change |
| Add columns | The fields are absent, or already present with exactly expected type/nullability/default/FK; no conflicting FK name | `information_schema.columns`, `pg_constraint`, FK target/delete action checks | Confirm all added fields, types, nullability, defaults, FK targets and delete actions |
| Create closing tables | Both tables are absent; all dependencies and referenced profiles exist; names are not occupied by a different relation | Check `to_regclass`, `pg_class`, profile PK and role types | Compare full table, constraint, index, RLS, policy and grant definitions |
| Indexes | No incompatible same-named index; workload and lock window reviewed; duplicate-data checks pass for unique index | Compare `pg_get_indexdef`; check duplicate open shifts and XP references | Compare exact index definitions, validity/readiness and query plans |
| Provider check/default | Current values are all in the approved set; old constraint and `counter` default match audit | Group distinct providers/counts; inspect default and full check expression | Confirm exact check is validated and default is removed so each payment must specify its tender |
| Views/RLS | External consumers inventoried; intended view grants and source table privileges agreed | Capture owner/options/grants/source policies and consumer usage | Confirm same view OIDs/definitions; `security_invoker=true`; no anon/write grants; test caller RLS |
| Food RPCs | Existing signatures and ACLs snapshotted; live behavior is rehearsed; migration argument name retained | `pg_get_functiondef`, `proargnames`, ACL and `orders` column checks | Compare body/signature/grants; test status transitions and audit rows |
| XP ledger | Existing XP records deduplicated/reconciled; order payment and lifecycle semantics approved | Check duplicates by action/reference; inspect payment/refund/order state rules | Verify unique index; duplicate invocation changes balance exactly once; reject unpaid/refunded/unserved |
| Analytics/dashboard | Column contract verified; owner/manager/admin roles and service-role boundary approved | Check every referenced column/function signature and data semantics | Compare JSON key/type contract; IST boundary, refund, authorization and occupancy tests |

The proposal's preflight intentionally stops if the two closing tables already
exist, the legacy provider check differs, or duplicate food/referral awards exist.
It must not be made more permissive merely to force execution. Reconcile such
differences with a separately reviewed migration.

### Known deferrals — proposal is not deployable yet

- The SQL proposal is a focused candidate, **not a complete replacement for all
  missing operational RPCs**. It does not yet include the full checkout RPC from
  Migration 12, counter-POS/manual-booking/cancellation RPCs from Migration 13,
  the daily-close/shift write RPCs from Migration 14, game administration RPCs
  from Migration 16, or notification-worker RPCs from Migration 17.
- It intentionally does not create `award_referral_xp`; Migration 8 already owns
  referral qualification/reward behavior. Migration 19's second reward path
  should not be installed until business rules establish a single authoritative
  award lifecycle.
- The food order-creation replacement retains the local JSON response contract
  but must be integration-tested against the live menu/order schema and existing
  client payloads. Function-body and ACL snapshots are a deployment prerequisite.
- The dashboard candidate's occupancy semantics count a bay as occupied only
  when both an active check-in and checked-in booking exist. Verify that this
  matches the actual check-in lifecycle before adoption.
- The three compatibility views are preserved, but changing them to
  `security_invoker` and removing anonymous/write grants is a behavior change.
  External consumers and source-table grants must be verified before deployment.
- No migration history is reconstructed. A new migration must not be marked
  applied by guessed version. Reconcile via a separately approved forward-only
  release process after recovering trustworthy deployment evidence.
- The source bundle does not yet have a full automated transactional fixture that
  models Supabase roles, Auth helpers, Storage, all live tables and historical
  RPC contracts. The included fixture covers the proposal's subset only.
  PostgreSQL syntax testing alone is not full Supabase integration verification.

## Deployment checklist (future approval required)

- [ ] Recover migration history from trustworthy CI/deployment logs or backups;
      keep unrecoverable versions explicitly UNKNOWN.
- [ ] Obtain complete schema/ACL/Storage snapshot and reconcile every mismatch.
- [ ] Verify backup and successful separate-project restore rehearsal.
- [ ] Review and complete all deferred operational RPCs and the Storage bucket
      and policy inventory.
- [ ] Review SQL with the client, including view privilege behavior, order XP
      eligibility, provider default, and role definitions.
- [ ] Run the complete proposal and application regression suite on an isolated
      PostgreSQL 17.11/Supabase-compatible project.
- [ ] Run business-date, revenue/refund, output-contract, RLS/ACL, station
      occupancy, food lifecycle, and XP idempotency tests.
- [ ] Confirm migration transaction, lock duration, index build strategy,
      monitoring, and an approved maintenance window.
- [ ] Obtain explicit production deployment approval. This package itself does
      not authorize deployment.
- [ ] Apply only a reviewed new forward migration; never replay migrations 1–20
      wholesale, reset, or use migration repair to hide unknown history.
- [ ] Verify PostgREST schema refresh, application smoke tests, error logs, and
      actual station configuration after release. Do not create fake inventory.

## Rollback limitations and data-loss risks

- No verified production backup or restore rehearsal is currently evidenced.
  Without both, production changes are a **NO-GO**.
- PostgreSQL DDL is transactional in this proposal, but a committed migration
  cannot safely be reversed by dropping newly added tables/columns if any
  application has written data into them.
- New tables begin empty. If used after deployment, they will accumulate shift
  and closing records and must be preserved during any rollback.
- Replacing functions requires saved old definitions, argument names, ownership,
  grants, comments and dependent objects. Restoring function text alone does not
  restore ACLs.
- Restoring view owner-context behavior could reintroduce an RLS bypass. Reverting
  view ACLs can break clients; forward-compatible access changes need an
  external-consumer inventory.
- Provider constraint changes must not proceed if any value is unrecognized.
  A rejected check must be resolved from actual payment semantics, never by
  deleting or rewriting payment records.
- The candidate removes the ambiguous `counter` column default rather than
  silently calling an unspecified tender cash/UPI/card. Known application writers
  pass `provider` explicitly; verify all external writers before doing this.
- `CREATE INDEX` can take locks and consume I/O/disk. The production row count and
  table sizes must be checked before selecting the build strategy.
- Do not automatically drop or reverse data, Storage objects, migration history,
  or existing schema objects as rollback.

## Test status

The proposal was applied and exercised on a disposable PostgreSQL **17.11**
cluster built locally from the official PostgreSQL source archive. The test
fixture and assertions are
[test_fixture_pg17.sql](../supabase/recovery/test_fixture_pg17.sql) and
[validate_proposal_pg17.sql](../supabase/recovery/validate_proposal_pg17.sql).

**Result: PASS for this isolated fixture.** The transaction completed; assertions
verified IST-date reporting, paid net revenue and category totals, station
occupancy, active-session output, canonical audit writes, manager/admin
authorization separation, anonymous RPC/view denial, explicit provider enforcement, and
idempotent food XP. A first test-fixture run exposed a missing `updated_at` field
in the fixture (the actual local schema has it); the fixture was corrected and
the complete cluster was recreated and rerun successfully.

This is not a Supabase integration test or a complete schema compatibility test.
The test uses synthetic local data, does not connect to production, and does not
validate omitted operational RPCs, Storage, real RLS policies, production ACLs,
performance/locks, or restore. The complete production snapshot and backup
rehearsal remain deployment gates.

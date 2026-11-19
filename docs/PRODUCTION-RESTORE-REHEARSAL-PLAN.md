# ESPL Production Restore Rehearsal Plan

## Status

**BLOCKED — no verified backup artifact exists in the inspected project, and no
restore has been tested.** This is a plan only. No project was created and no
backup, restore, setting change, or production mutation was initiated.

The production dashboard showed Free Plan, no automated backup entitlement,
PITR disabled, and no backup in the read-only Supabase CLI inventory. See
[PRODUCTION-BACKUP-VERIFICATION.md](./PRODUCTION-BACKUP-VERIFICATION.md).

## Owner decisions and prerequisites

Before the rehearsal, the project owner must:

1. Select and approve a backup method and any associated plan cost or setting
   change. Do not enable PITR or upgrade a plan without separate owner approval.
2. Produce an actual backup artifact and verify its integrity/checksum.
3. Create or approve a disposable **separate** Supabase project or isolated
   PostgreSQL environment. Never use production as the restore target.
4. Confirm the source and target PostgreSQL major versions match. The captured
   production server is PostgreSQL 17.11; use a compatible PostgreSQL 17
   `pg_dump`/`psql` toolchain for logical restore. Use the same required
   extensions and compatible Supabase-managed roles/schemas.
5. Inventory Auth, Storage objects, Edge Functions, project secrets, custom
   domains, Realtime publications, and project settings separately. A database
   dump alone does not recreate these.

Do not share database passwords, API keys, access tokens, or connection strings
in chat, source control, or this report.

## Supported rehearsal paths

### Path A — Supabase-managed backup

Use only if the owner dashboard lists an actual completed backup and provides a
supported restore-to-new-project workflow for that artifact. The inspected
dashboard exposed a “Restore to a new project” link marked beta, but there was
no backup artifact to select. Verify the current Supabase workflow and
eligibility with the owner before proceeding. Choose a new disposable target;
do not use an in-place restore.

### Path B — logical CLI dump

Supabase documents using the CLI to produce separate role, schema, and data
files and restoring into a separately created target. Use the official
[backup/restore CLI guide](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
and current CLI version. The documented source workflow is structurally:

```sh
supabase db dump --remote="<SOURCE_CONNECTION_STRING>" -f roles.sql --role-only
supabase db dump --remote="<SOURCE_CONNECTION_STRING>" -f schema.sql
supabase db dump --remote="<SOURCE_CONNECTION_STRING>" -f data.sql \
  --use-copy --data-only \
  -x "storage.buckets_vectors" -x "storage.vector_indexes"
```

These are owner-run examples only; they were **not** executed for this stage.
The source connection string is a secret and must be obtained and handled
locally by the owner using an approved secure method, never pasted into chat,
shell history, or a committed file. Confirm exclusions and included schemas
against the current Supabase documentation and actual extension inventory
before taking the dump. Protect dump files as sensitive data even when the
snapshot contains catalog metadata only.

For restore, substitute only the new disposable target connection string:

```sh
psql \
  --single-transaction \
  --variable ON_ERROR_STOP=1 \
  --file roles.sql \
  --file schema.sql \
  --command 'SET session_replication_role = replica' \
  --file data.sql \
  --dbname "<DISPOSABLE_TARGET_CONNECTION_STRING>"
```

This is the documented logical restore shape, not a command to run blindly.
Review role conflicts, Supabase-managed roles, extension setup, encryption
features, Auth, Storage metadata, and target compatibility first. The
`session_replication_role` setting suppresses triggers during data loading and
can bypass normal integrity behavior; run only in the isolated target and only
if the current official instructions for the chosen dump require it. Never run
this command against production. If Supabase-managed roles or permissions
conflict, stop and follow current vendor guidance rather than editing
production-derived dumps ad hoc.

If the database uses Vault or column encryption, follow the separate
encryption-root-key instructions in the official guide; do not export or place
key material in this repository. Supabase restore-to-new-project/clone flows
may transfer that key automatically, but that behavior must be confirmed for
the selected flow.

## Rehearsal checklist

### Before restore

- [ ] Confirm backup artifact source, project ref, creation time, PostgreSQL
      version, checksums and encryption.
- [ ] Confirm separate target project ref/name and disposable status with the
      owner. Independently verify the target is not production.
- [ ] Confirm target PostgreSQL 17 compatibility, required extensions, schemas,
      Supabase roles, Auth and Storage prerequisites.
- [ ] Securely store the dump and credentials; restrict file permissions and
      access. Keep secrets out of shell history, logs, screenshots and reports.
- [ ] Record approved source/target identifiers and start time, never secrets.

### Restore

- [ ] Use the supported dashboard “restore to new project” path or the reviewed
      logical restore commands above.
- [ ] Stop immediately on errors; do not suppress errors or continue with a
      partially restored target.
- [ ] Do not connect application clients to the target or expose it publicly.
- [ ] Do not copy production secrets into the test project unless specifically
      required and separately approved; use test-only credentials.

### Post-restore integrity verification

1. Confirm target server version, installed extensions and required schemas.
2. Compare catalog metadata to the source snapshot:
   relations, columns/types/defaults/nullability, constraints/FKs, indexes,
   triggers, routines/definitions/security/ACLs, RLS policies, sequences,
   views/options/owners/grants, default privileges and role memberships.
3. Compare row counts for critical application tables using owner-approved
   aggregate-only checks. Do not publish personal data. Check referential
   integrity, primary/unique constraints and sequences without modifying
   production.
4. Verify Auth-related profile/user relationships, Storage bucket metadata,
   Storage policies and Realtime publication membership. Verify Storage file
   bodies separately because database backups may not contain the objects.
5. Run application-level smoke tests against the isolated target only, with
   test accounts and no external payment/notification side effects.
6. Save a signed-off test record: source/target IDs, artifact checksum, restore
   completion timestamp, validation results, failures, and the person approving
   disposal.
7. A rehearsal passes only if the restore completes without ignored errors and
   critical schema/data integrity checks pass. This does not certify future
   production recoverability if the artifact, restore workflow, or configuration
   changes.

### Disposal

- [ ] Obtain owner approval before deleting the disposable project.
- [ ] Confirm no required test evidence remains solely inside the project.
- [ ] Remove test credentials and revoke test-only integrations.
- [ ] Delete only the specifically confirmed disposable project using the
      Supabase dashboard; never use a broad CLI deletion command.
- [ ] Retain approved checksums and results, not secret-bearing dumps, unless
      the owner explicitly approves secure retention.

## Rollback and risk limitations

A restore rehearsal is not a production rollback plan. PITR was disabled in the
observed project, no managed backup artifact was listed, and no independent
backup or prior successful restore has been verified. A logical dump may omit
Storage file contents and project-level configuration. Database restores may
also differ in Auth, encryption, roles, extensions, and Supabase-managed
objects. Do not begin production schema reconciliation until the owner has
approved and verified a suitable current backup and a successful separate-target
restore.

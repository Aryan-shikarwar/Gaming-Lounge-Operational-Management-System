# ESPL Production Backup Verification

## Status

**Overall: BLOCKED — no verified recoverable backup and no successful restore rehearsal.**
This report records read-only inspection only. No backup, restore, project setting,
database object, or production record was changed.

Evidence was inspected for Supabase project `ecjxhqwncgdayuyxjafh` on
2026-11-19. The local backup inventory is
[backup_inventory.json](./production-evidence/20261119T124631+0530/backup_inventory.json).

## Verification results

| Item | Status | Evidence / qualification |
|---|---|---|
| Current plan | **VERIFIED** | Supabase project dashboard showed Free Plan. |
| Automated managed backups | **NOT AVAILABLE** | Dashboard states Free Plan does not include project backups; `supabase backups list` returned no backups. |
| Most recent successful backup | **NOT AVAILABLE** | No managed backup appeared in the read-only inventory. |
| Managed backup retention | **NOT AVAILABLE** | No managed backup entitlement was shown for the observed Free Plan. Do not infer a retention window from WALG. |
| Downloadable managed backup | **NOT AVAILABLE** | No managed artifact was listed. No manual logical dump was created or verified in this task. |
| PITR status | **VERIFIED — disabled** | Read-only project metadata reported `pitr_enabled=false`. |
| PITR recovery window | **NOT AVAILABLE** | PITR is disabled, so no recovery window was reported. |
| WALG | **VERIFIED — enabled, but not proof of backup** | `walg_enabled=true` was observed. This does not establish a successful backup, artifact availability, or restorability. |
| Independently stored backup | **UNKNOWN / REQUIRES OWNER ACTION** | No independent archive was available to inspect. Owner must identify any off-platform backups and their checksums/access controls. |
| Prior restore test | **UNKNOWN / REQUIRES OWNER ACTION** | No evidence of a successful restore test was found. |
| Separate-project restore | **REQUIRES OWNER ACTION** | Supabase documents logical restore into a separately created project and a “Restore to a new project” flow. Neither has been exercised with an ESPL backup; the dashboard flow was labeled beta during inspection. |

Supabase documents daily managed backups for paid plans and plan-dependent
retention (Pro 7 days, Team 14 days, Enterprise 30 days), and PITR as a paid
add-on. These are product-documentation statements, not project entitlements.
The Free Plan dashboard showed no automated project-backup entitlement.
Sources: [Supabase backups guide](https://supabase.com/docs/guides/platform/backups),
[backup and restore using the CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore),
and [duplicate project / restore to a new project](https://supabase.com/docs/guides/platform/clone-project).

## Owner actions needed to establish backup readiness

1. Decide whether to upgrade or otherwise enable an approved backup option.
   The owner must review cost, retention, region and access before changing the
   plan or enabling PITR. No such change was made.
2. Obtain an actual backup artifact. If using a logical backup, use the
   supported Supabase CLI workflow in a trusted owner environment, protect
   connection credentials, and encrypt the resulting files. The documented CLI
   workflow separates role, schema and data dumps; Storage object bodies and
   non-database project configuration need separate inventory/backup.
3. Record source project, PostgreSQL version, capture time, artifact sizes and
   SHA-256 checksums in an access-controlled recovery record. Do not place
   credentials or raw connection strings in this repository.
4. Perform the rehearsal in a separately created disposable project or isolated
   PostgreSQL environment. Do not select an in-place restore for this rehearsal.
5. Preserve evidence of successful restore and integrity checks before any
   production schema deployment is considered.

## Decision

**Backup gate: FAIL.** There is no verified backup artifact, no known retention
window, and no proven restore. WALG being enabled is insufficient evidence.
Production deployment is not safe to proceed on the evidence available.

See [PRODUCTION-RESTORE-REHEARSAL-PLAN.md](./PRODUCTION-RESTORE-REHEARSAL-PLAN.md)
for the owner-run rehearsal procedure.

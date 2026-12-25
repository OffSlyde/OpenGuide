# Production D1 Schema Audit

**Date:** 2026-12-22  
**Method:** Read-only Cloudflare D1 API queries against `sqlite_master`. No application rows were selected or modified.

## Summary

The database currently bound to the API Worker contains **14 application tables plus the internal `_cf_KV` table**. The D1 metadata field `num_tables` returned zero, but that field is deprecated and documented by Cloudflare as inaccurate; the actual SQLite catalog query is the reliable inventory used here.

No `d1_migrations` table was present in the inspected catalog. The repository currently tracks only `migrations/0002_workspace_sync_token.sql`, so the initial schema creation and migration history are not fully reproducible from Git alone.

## Application table inventory

| Table | Observed purpose from schema and Worker code |
|---|---|
| `users` | Accounts, password hashes and profile fields |
| `sessions` | Hashed session tokens and expiration |
| `organizations` | Organization records and ownership |
| `organization_members` | User membership and role |
| `organization_invites` | Hashed invitations, use limits and revocation |
| `organization_activity` | Organization activity history |
| `projects` | User-owned projects |
| `documents` | User-owned documents and version history JSON |
| `workspace_state` | Per-user workspace revision and sync token |
| `workspace_deletions` | Per-user project/document deletion markers |
| `shared_projects` | Organization-shared projects |
| `shared_documents` | Documents attached to shared projects |
| `shared_posts` | Organization posts |
| `shared_comments` | Comments on shared posts |

The catalog also contains `_cf_KV`, which is treated as an internal platform table and not an application table.

## Observed explicit indexes

- `idx_documents_project`
- `idx_documents_user_updated`
- `idx_org_activity_created`
- `idx_org_invites_org_created`
- `idx_organization_members_org`
- `idx_projects_user_updated`
- `idx_sessions_user`
- `idx_shared_comments_post`
- `idx_shared_documents_org_project_updated`
- `idx_shared_posts_org_date`
- `idx_shared_projects_org_updated`

Primary keys and unique constraints are defined in the table DDL. Notable observed constraints include unique user email, unique session token hash, one organization membership per user, and constrained organization roles.

## Important schema observations

- The `documents.project_id` column is not declared as a foreign key in the observed DDL. Do not assume database-level referential integrity for that relationship.
- Existing project/document ownership is user-scoped. Shared records are organization-scoped and should remain governed by the existing membership/role checks.
- No mission, mission-step, mission-event, mission-artifact, memory, skill-version, entitlement or subscription tables currently exist.
- The current schema contains profile fields on `users`; this audit did not inspect personal records.
- This is a catalog snapshot, not a full data-quality, authorization or privacy audit.

## Required next steps before a migration

1. Preserve a reviewed, sanitized initial schema snapshot in the repository. Exclude all user rows and secret material.
2. Reconcile the existing manually-applied schema and migration 0002. Do not blindly replay a baseline against production.
3. Establish a forward-only migration ledger and a repeatable migration process for new environments.
4. Test additive mission tables against a disposable D1 database.
5. Review foreign keys, tenant-scoped indexes, deletion behavior and organization authorization before rollout.
6. Take a verified backup and define rollback/recovery before any production schema change.

**No DDL, inserts, updates or deletes were executed during this audit.**

## Follow-up audit — 2026-12-25

A second read-only catalog inspection was performed against the current production D1 database. This addendum supersedes the earlier statement above that no migration ledger was present.

- A `d1_migrations` table now exists.
- Its recorded entries are `0002_workspace_sync_token.sql` and `0003_mission_runtime.sql`.
- The production `missions` table does not yet contain `lease_token`, `lease_expires_at`, `last_heartbeat_at` or `recovery_count`.
- The production `mission_steps` table does not yet contain `attempt_count`, `last_error_code` or `execution_key`.
- Therefore `0004_mission_recovery.sql` remains pending in production.
- No `ergavo_snapshots` table exists yet; `0007_ergavo_snapshots.sql` remains pending.
- `0005_email_verification.sql` and `0006_totp_mfa.sql` are also pending in production; the separate security-test branch defines their exact contents.
- The unified forward sequence is `0004_mission_recovery.sql`, `0005_email_verification.sql`, `0006_totp_mfa.sql`, then `0007_ergavo_snapshots.sql`.
- No application rows were selected. No DDL, inserts, updates or deletes were executed.

The separate disposable D1 test database is not currently an exact production clone: it contains mission recovery columns and additional MFA tables, but has no `d1_migrations` ledger and no Snapshot table. It must not be treated as a reproducible staging baseline without reconciliation.

A schema-only production fixture was added at `tests/fixtures/d1-production-schema-2026-12-25.sql`. It contains no application rows or secrets and is used only by automated tests. The new `tests/core/d1-production-migration-chain.test.mjs` test applies pending migrations 0004 through 0007 to that in-memory schema and checks the migration ledger sequence, expected columns, Snapshot ownership constraint and foreign-key integrity.

This fixture is a test snapshot, not a production baseline migration and must never be applied to a live database.


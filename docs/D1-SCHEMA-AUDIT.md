# Production D1 Schema Audit

**Snapshot date:** 2026-12-22 (latest read-only inspection)  
**Database:** `openguide-production` (EU jurisdiction)  
**Method:** Cloudflare D1 API read-only queries against `sqlite_master`, `d1_migrations` and `PRAGMA table_info`. No application records were selected. No writes or DDL were executed.

## Summary

The live database contains **17 application tables**, the internal `_cf_KV` table and the `d1_migrations` migration ledger.

The live migration ledger currently records:

| ID | Migration | Applied at (UTC as stored by D1) |
|---:|---|---|
| 1 | `0002_workspace_sync_token.sql` | `2026-12-22 15:54:34` |
| 2 | `0003_mission_runtime.sql` | `2026-12-22 15:54:34` |

The repository's `0004_mission_recovery.sql` is **not recorded as applied**. Read-only `PRAGMA table_info` checks confirm that the live `missions` table does not yet contain `lease_token`, `lease_expires_at`, `last_heartbeat_at` or `recovery_count`, and `mission_steps` does not yet contain `attempt_count`, `last_error_code` or `execution_key`.

This means the production database is behind the mission-recovery schema expected by the recovery branch. Do not deploy code that depends on those columns until a reviewed migration and rollout are explicitly authorized.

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
| `missions` | User-owned mission runtime records |
| `mission_steps` | Ordered tool steps for missions |
| `mission_events` | Mission status and lifecycle events |

The catalog also contains `_cf_KV` (internal platform table) and `d1_migrations` (migration ledger).

## Observed explicit indexes

- `idx_documents_project`
- `idx_documents_user_updated`
- `idx_mission_events_mission_created`
- `idx_mission_steps_mission_order`
- `idx_missions_user_created`
- `idx_missions_user_status`
- `idx_org_activity_created`
- `idx_org_invites_org_created`
- `idx_organization_members_org`
- `idx_projects_user_updated`
- `idx_sessions_user`
- `idx_shared_comments_post`
- `idx_shared_documents_org_project_updated`
- `idx_shared_posts_org_date`
- `idx_shared_projects_org_updated`

Primary keys and unique constraints are defined in the table DDL. Notable observed constraints include unique user email, unique session token hash, one organization membership per user, unique mission idempotency per user and unique mission step order per mission.

## Security-relevant schema observations

- The `users` table currently has no `email_verified_at`, `mfa_enabled` or TOTP secret columns.
- The `sessions` table has no factor/authentication-level marker or device/session metadata.
- No email-verification, password-reset, MFA-factor, recovery-code or session-device tables currently exist.
- The `documents.project_id` column is not declared as a foreign key in the observed DDL. Do not assume database-level referential integrity for that relationship.
- Existing project/document ownership is user-scoped. Shared records are organization-scoped and should remain governed by the existing membership/role checks.
- This is a catalog and column snapshot, not a full data-quality, authorization or privacy audit. No user rows or secret values were inspected.

## Required next steps before a migration

1. Preserve a reviewed, sanitized initial schema snapshot in the repository. Exclude all user rows and secret material.
2. Keep the migration ledger and repository migration files reconciled; investigate any migration that is present in Git but absent from the live ledger.
3. Review `0004_mission_recovery.sql` against the recovery Worker code and test it against a disposable D1 database before considering rollout.
4. Design email verification as an additive migration only after the account lifecycle and deployment sequence are reviewed.
5. Establish a repeatable migration process for new environments and forward-only migrations.
6. Take a verified backup and define recovery steps before any production schema change.

**No DDL, inserts, updates or deletes were executed during this audit.**

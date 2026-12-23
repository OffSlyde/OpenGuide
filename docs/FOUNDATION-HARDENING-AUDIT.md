# Foundation hardening audit

**Snapshot:** 2026-12-23  
**Scope:** read-only inspection of the deployed production D1 catalog, migration ledger, API Worker deployment metadata, and current GitHub pull-request/CI state.  
**Safety:** no application rows were read; no DDL, DML, migration, secret change, Worker setting change, deployment, or merge was performed.

## Executive findings

1. Production D1 currently contains 17 application tables, the platform-managed `_cf_KV` table, the `d1_migrations` ledger, and SQLite's internal `sqlite_sequence`.
2. The production migration ledger records only:
   - `0002_workspace_sync_token.sql`
   - `0003_mission_runtime.sql`
3. The deployed production schema does not yet include the recovery, email-verification, or TOTP MFA migrations proposed on open feature branches. These must not be enabled or deployed until the complete migration chain is reviewed and rehearsed against a disposable D1 database.
4. The deployed `openguide-api` Worker has Workers Logs and Traces disabled. Enablement should be planned as an explicit operational change after reviewing retention, privacy, sampling, and cost.
5. The repository's browser-smoke workflow currently filters pull-request base branches. This has caused gaps for stacked feature PRs whose base branches are feature branches rather than `main`.

## Production D1 catalog

The live production database was queried through Cloudflare D1's SQL API using only:

```sql
SELECT type, name, tbl_name, sql
FROM sqlite_master
WHERE type IN ('table', 'index')
ORDER BY type, name;
```

The catalog contained these application tables:

- `users`
- `sessions`
- `organizations`
- `organization_members`
- `organization_invites`
- `organization_activity`
- `projects`
- `documents`
- `workspace_state`
- `workspace_deletions`
- `shared_projects`
- `shared_documents`
- `shared_posts`
- `shared_comments`
- `missions`
- `mission_steps`
- `mission_events`

The catalog also contained `_cf_KV`, `d1_migrations`, and `sqlite_sequence`. No application records or user data were selected.

### Migration ledger

Read-only query:

```sql
SELECT id, name, applied_at
FROM d1_migrations
ORDER BY id;
```

Observed rows:

| ID | Migration | Applied at |
|---:|---|---|
| 1 | `0002_workspace_sync_token.sql` | `2026-12-22 15:54:34` |
| 2 | `0003_mission_runtime.sql` | `2026-12-22 15:54:34` |

The repository's main branch does not contain a complete initial schema baseline. The live ledger also does not record migrations `0004_mission_recovery.sql`, `0005_email_verification.sql`, or `0006_totp_mfa.sql`. Those changes remain proposed on unmerged feature branches and must be applied only after a separately reviewed release plan.

## API Worker operational state

The Cloudflare deployment inspection found the production API Worker connected to its production D1 database, Workers AI, and two rate-limit bindings. Its deployed version was at 100% traffic at the time of inspection.

Workers Logs and Traces were both disabled. This reduces operational visibility into request failures, latency, and mission execution. Before enabling them, define:
- structured, minimized event fields;
- sampling and retention settings;
- redaction rules for tokens, emails, prompts, documents and other personal/confidential content;
- access controls for logs and traces;
- a cost/volume review.

No Worker configuration was changed during this audit.

## GitHub PR and CI observations

- PRs `#25`–`#29` form a stacked feature chain for multi-step arithmetic missions, recovery, email verification and TOTP MFA.
- PR `#30` is a temporary validation PR targeting `main`; it is not intended to be merged independently.
- PR `#31` aligns the password policy with the agreed 8–128 character rule and remains a draft.
- The latest browser-smoke run inspected for the current TOTP head completed successfully, including core mission tests and desktop/mobile browser tests.
- A separate temporary validation PR `#32` was opened against `main` to run the same workflow against the combined tree including PR `#31`. It is validation-only and must not be merged independently.
- The current workflow's `pull_request.branches` filter is restrictive for stacked PRs. Consider removing that base-branch filter while retaining the path filters, so relevant changes are tested regardless of the target feature branch.

A green browser-smoke workflow is necessary but does not replace review, production D1 rehearsals, authenticated hosted-D1 acceptance, or mobile Safari acceptance.

## Required hardening gates

### Gate A — Reproducible database history
- Produce a sanitized, reviewed schema baseline from the live catalog.
- Reconcile the baseline with migration `0002` and `0003`; never replay a baseline blindly against production.
- Verify every proposed migration in order on a disposable EU D1 database.
- Check foreign keys, indexes, constraints, tenant ownership and deletion behavior.
- Record checksums/versions and the exact migration ledger state.

### Gate B — Backup and recovery
- Document the production backup/export procedure and verify the resulting artifact.
- Document restore prerequisites and a tested recovery rehearsal on a disposable database.
- Define forward-fix versus restore decisions for additive migrations.
- Require explicit approval before any production D1 mutation.

### Gate C — CI reliability
- Ensure all relevant pull requests run core and browser tests regardless of their base branch.
- Keep CI permissions least-privilege and pin/upgrade actions deliberately.
- Preserve test reports/traces on failure.
- Add migration-order and schema-parity tests to the core suite.

### Gate D — Runtime observability
- Design privacy-minimized structured logs and traces.
- Choose retention and sampling before enabling production observability.
- Add mission-level outcome, failure, latency and cost measurements without storing unnecessary sensitive payloads.

### Gate E — Release safety
- Keep feature PRs in draft until CI, code review and migration review are complete.
- Deploy only after explicit approval, backup verification and a rollback/recovery plan.
- Run authenticated production smoke tests after a separately approved release.
- Never claim unmerged or undeployed functionality is available.

## Immediate next actions

1. Complete CI validation for PR `#31` through validation PR `#32`.
2. Review migration `0004`–`0006` and their dependency chain without applying them to production.
3. Prepare the sanitized schema baseline and migration rehearsal on a disposable database.
4. Propose a separate CI workflow improvement for stacked pull requests.
5. Prepare a privacy-aware observability configuration proposal; do not enable it in production until explicitly approved.

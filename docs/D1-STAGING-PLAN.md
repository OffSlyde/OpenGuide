# ERGAVO Snapshot staging plan

**Status:** preparation only. No Cloudflare resources, bindings, database schema, data or deployments were changed by this audit.

## What has been validated

- GitHub Actions run #183 passed on the unified migration branch: 98 core tests and 10 browser tests.
- The sanitized production schema fixture accepts the ordered migrations `0004_mission_recovery.sql`, `0005_email_verification.sql`, `0006_totp_mfa.sql` and `0007_ergavo_snapshots.sql` in SQLite memory.
- The existing production D1 migration ledger records only `0002_workspace_sync_token.sql` and `0003_mission_runtime.sql`. Migrations 0004–0007 remain unapplied in production.
- Production D1 was inspected through schema catalog queries only. No application rows were selected.

## Existing D1 test database inspection

The database named `openguide-migrations-test-20261224` is the closest existing staging candidate. A read-only `sqlite_master` comparison found:

- It has the same production application tables except `d1_migrations`, which is absent.
- The schema effects of migrations 0002 and 0003 are present too: `workspace_state.sync_token`, the mission runtime tables and their original indexes exist.
- Its `missions`, `mission_steps` and `users` tables already contain the columns added by migrations 0004–0006.
- It already has the indexes from migrations 0004–0006 and the `email_verification_tokens`, `mfa_login_challenges` and `mfa_recovery_codes` tables.
- It does not yet have `ergavo_snapshots` or the two Snapshot indexes.
- Across 33 schema objects common to production and test, the table-definition differences were the expected additional recovery/security columns on those three tables. Other common definitions matched after whitespace normalization.
- No user or application rows were selected.

The separate `openguide-mfa-test-20261223` database is not a suitable Snapshot staging baseline: it has only a partial account/session schema and security-specific tables.

**Important:** the migrations test database has the schema effects of 0004–0006 but no migration ledger. Do not blindly replay those migrations or assume that a missing ledger means the schema is empty. It is not yet a reproducible staging environment.

## Required approval before the next Cloudflare action

Choose one safe path before any write:

1. Authorize reconciling the existing `openguide-migrations-test-20261224` database by adding a migration ledger that accurately records its already-present schema, then applying only the pending Snapshot migration 0007; or
2. Authorize creating a separate disposable D1 database and initializing it from the sanitized production schema plus migrations 0004–0007.

Neither path has been executed. A schema-only export and final structural comparison should precede the write. No production D1 operation is part of either path.

## Preview Worker requirements

- Use a separate Worker name and the isolated D1 database only.
- Bind the preview Worker to its own D1 database; never point it at production.
- Set `ALLOWED_ORIGIN` to the exact HTTPS origin of the preview frontend. The application defaults to the existing production origin when this variable is absent, so a separate preview origin must be explicitly configured.
- Keep production secrets, bindings, routes and deployment untouched.
- Run a real authenticated Worker/API test against the isolated D1 before providing the preview URL.

The preview hostname `https://ergavo-preview.7dwmf9z454.workers.dev` used in unit tests is a test value only; it has not been reserved, deployed or verified.

## iPhone test gate

An iPhone test is not ready until all of these are true:

1. PR #59 and the preview-origin/Worker integration tests have green CI.
2. An isolated D1 schema has been initialized and verified.
3. A separate preview Worker is deployed with the isolated D1 binding and exact preview origin.
4. The real Worker API passes authenticated Snapshot import, list, delete and cross-account isolation checks.

No merge, production migration, production deployment, or live-data test is authorized by this document.

## Deployed Worker metadata check

A read-only Cloudflare metadata check of the currently deployed `openguide` Worker (latest inspected version 96) reported `bindings: []`; its runtime metadata also indicates direct asset serving. Do not assume that this deployed script is already running the backend API from this Git branch or has D1, rate-limiter or AI bindings.

A real preview deployment therefore needs its own explicit binding setup at minimum:

- `DB`: the approved isolated D1 database;
- `CHAT_LIMITER`: required by Snapshot POST rate limiting;
- `AUTH_LIMITER`: required by registration/login rate limiting;
- static assets from `frontend/`.

The `AI` binding is needed for chat and natural-language missions, but is not called by the Snapshot import flow. No binding has been added or changed.

# Durable mission recovery design

Status: implementation design for the multi-step runtime. This document does not authorize applying migrations or deploying Workers.

## Goals

- Resume an interrupted mission without repeating completed, verified steps.
- Ensure only one worker owns a mission execution lease at a time.
- Treat persisted outputs as reusable only when the step is `completed` and its verification record says `passed: true`.
- Keep all reads, claims, updates, and resume operations scoped to the authenticated `user_id`.
- Preserve an auditable event trail for claims, lease expiry, recovery, step retries, and terminal outcomes.

## Runtime invariants

1. A mission may be claimed only from a resumable state and only if its prior lease is absent or expired.
2. Claim acquisition is compare-and-swap: update the mission row with a fresh random lease token and expiry only while the observed state/lease predicate still holds. A worker must verify that it owns the lease before every step transition and before finalizing.
3. A step is reusable only when `status='completed'`, `output_json` parses, and `verification_json.passed === true`. Any other combination is not trusted.
4. Completed verified steps are immutable during resume. Their outputs repopulate the dependency map.
5. A step left `running` by a crashed worker is an ambiguous attempt. It is not marked completed. The recovery policy must be explicit per tool:
   - Pure deterministic tools (currently only `math.calculate`) may be retried after lease expiry.
   - Side-effecting tools must declare an idempotency/reconciliation contract before they can be enabled. Never blindly replay a payment, message, document submission, or other external action.
6. Only the next incomplete step may execute. If a dependency is missing or unverified, fail closed; do not skip forward.
7. Lease loss stops the old worker. It must not write results after another worker has acquired the mission.
8. User-facing resume and mission reads must include `user_id` in every query predicate.

## Proposed schema addition (migration 0004)

Add nullable mission lease fields: `lease_token`, `lease_expires_at`, `last_heartbeat_at`, and `recovery_count` (default 0). Add step fields `attempt_count` (default 0), `last_error_code`, and `execution_key`. Keep the existing status constraints; no schema status expansion is required for the first recovery slice.

The migration must be additive and tested against the existing `0003_mission_runtime.sql` schema. It must not be applied to the live D1 database as part of this PR.

## Recovery flow

1. Authenticate the request and load the mission with `id + user_id`.
2. Reject terminal missions (`completed`, `cancelled`) and non-recoverable states.
3. Acquire a lease with a conditional update. If no row changes, return a conflict (another worker owns it, or state changed).
4. Load ordered steps. Rebuild the dependency map from completed + verified steps; reject corrupt persisted records.
5. For each pending step, or a stale running step whose tool explicitly allows safe retry:
   - confirm lease ownership;
   - resolve only backward references from verified outputs;
   - persist attempt metadata and transition to running;
   - execute through the allowlisted registry;
   - independently verify output;
   - persist output + verification atomically with the completed transition.
6. On success, mark the mission completed and clear the lease using a lease-token predicate.
7. On ordinary failure, persist a structured error and clear the lease. On worker disappearance, leave the lease to expire; the next resume request performs recovery.
8. Append events for every claim, recovered attempt, completed step, lease conflict, and terminal transition.

## API proposal

Add authenticated `POST /api/missions/:id/resume`. The endpoint must enforce the existing per-user rate limit. It returns the current mission for a successful resume, `404` for another user's or missing mission, and `409` when the mission cannot be claimed or is not safely resumable. No route should expose or accept a lease token from the client.

## Safety boundary

The first implementation supports recovery only for the existing deterministic arithmetic tool. It does not enable external actions, approvals, browser automation, email sending, accounting submissions, or file mutations. Human approval is a separate capability: it needs an explicit approval record bound to a specific immutable action payload, actor, timestamp, and expiry before any sensitive tool can run.

## Required tests

- two concurrent resume attempts: exactly one lease acquisition succeeds;
- another user's mission cannot be claimed or read;
- completed verified steps are not executed again;
- completed but unverified/corrupt steps are rejected;
- stale running arithmetic step is retried and attempt count increments;
- pending dependent step resolves from previously verified output;
- lease expiry permits recovery, and a previous lease holder cannot finalize;
- failure stops later steps and records them as skipped;
- lease is cleared on success and controlled failure;
- side-effecting or unregistered tools cannot be resumed;
- idempotent API replay does not create a second mission.

## Rollout

Keep the migration unapplied and the feature behind a server-side gate until schema deployment, concurrency tests, and authenticated end-to-end tests pass. Deploy only after explicit production approval.

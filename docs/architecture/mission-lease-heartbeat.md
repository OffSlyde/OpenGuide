# Mission lease renewal and heartbeat policy

Status: accepted design; implementation deferred until an asynchronous or long-running tool is introduced.

## Current execution model

The only registered tool is `math.calculate`. It is synchronous, deterministic, local to the Worker, and does not yield while executing. A periodic heartbeat cannot run concurrently with a synchronous CPU-bound call in the same isolate. Adding a timer now would therefore create complexity without extending the effective lease during the current tool execution.

The current lease is 120 seconds. That is a recovery/concurrency guard, not a guarantee that future tools may run for 120 seconds without supervision.

## Required invariants

1. A process may renew a lease only when `id`, `user_id`, `lease_token`, an active mission status, and a still-unexpired lease all match.
2. Renewal must update `lease_expires_at` and `last_heartbeat_at` atomically. It must not change `updated_at`, because that field represents mission state activity rather than liveness.
3. A zero-row renewal means ownership is lost. The process must stop before persisting further step output or events.
4. Recovery may claim a mission only after the previous lease has expired and the mission is stale. A heartbeat must prevent a competing recovery claim.
5. Completion and failure events must remain in the same D1 batch as the corresponding terminal transition, before the lease is cleared.
6. Retried tools must be idempotent or explicitly safe to retry. A lease does not make external side effects exactly-once.

## Renewal primitive (when needed)

Use a conditional statement equivalent to:

```sql
UPDATE missions
SET lease_expires_at = ?,
    last_heartbeat_at = ?
WHERE id = ?
  AND user_id = ?
  AND lease_token = ?
  AND status IN ('running', 'verifying')
  AND lease_expires_at > ?
```

The caller must inspect `meta.changes`. Zero changes returns `MISSION_LEASE_LOST`. The expiry check prevents a process from resurrecting an already-expired lease after another process became eligible to recover it.

## Heartbeat policy for asynchronous tools

When an asynchronous tool is added:

- Run a heartbeat loop in the same awaited execution lifetime as the tool call; do not rely on a detached timer that may outlive the Worker request.
- Start with a 120-second lease and renew every 30 seconds (one quarter of the lease).
- Await each renewal; on a failed renewal, abort/cancel the tool if supported and reject its result even if the tool later resolves.
- Stop and await the heartbeat loop in a `finally` block.
- Re-check lease ownership before saving output and before every state transition.
- Define tool-specific timeout, cancellation, idempotency key, and retry policy. For external side effects, use provider idempotency or a reconciliation state rather than blind replay.
- Add deterministic tests for successful renewal, expired lease rejection, wrong-token rejection, heartbeat failure while a tool is pending, cancellation/late result discard, and a competing recovery claimant.

## Why this is deferred

There is no asynchronous tool today. The current synchronous arithmetic call cannot be interrupted by a JavaScript heartbeat while it occupies the isolate. The renewal primitive and loop should be implemented alongside the first asynchronous tool, where its cancellation and idempotency contract can be tested end-to-end. Until then, keep the 120-second lease and current synchronous-only allowlist.

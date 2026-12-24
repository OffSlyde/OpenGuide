# External mission actions: safety and idempotency policy

## Current execution boundary

The mission registry currently exposes only `math.calculate`. It is a deterministic, side-effect-free computation, so retrying an interrupted step is safe after the runtime revalidates its stored input and output.

Do not add an external or state-changing tool to automatic recovery merely because it has a callable API. Recovery must remain allowlisted by tool until that tool has an explicit retry and reconciliation contract.

## Required contract before adding a side-effecting tool

Every future tool must declare and enforce:

- **Risk and effect:** what external state it can change, and whether the effect is reversible.
- **Approval:** whether the user must approve the exact action and payload before execution. Approval must be persisted and bound to the action version and payload hash; edits invalidate it.
- **Idempotency:** a stable operation key derived from the mission, step, and action version, passed to the provider when supported.
- **Attempt state:** distinguish prepared, submitted, confirmed, rejected, and outcome-unknown. A timeout is not proof that the provider did nothing.
- **Reconciliation:** query the provider by operation key or external reference before any retry after an ambiguous outcome.
- **Verification:** independently confirm the resulting external state, not merely a successful HTTP response.
- **Audit:** persist the approval, operation key, provider reference, outcome, verification, and timestamps without storing credentials or unnecessary sensitive payloads.

## Retry rules

1. Pure deterministic computation may be retried after validating persisted inputs and outputs.
2. A provider with documented idempotency support may be retried only with the same stable operation key and within the provider's idempotency retention window.
3. If the provider has no idempotency mechanism, an ambiguous outcome must enter an outcome-unknown state and require reconciliation or human review. Never blindly replay it.
4. A lease prevents concurrent local workers from owning a mission; it does not prevent duplicate effects at an external provider. Provider idempotency and reconciliation are separate requirements.
5. A lost lease must stop local state transitions. A late provider response must not be allowed to overwrite a newer owner's state.

## Mission creation idempotency

The database enforces `UNIQUE(user_id, idempotency_key)`, and persistence is performed as a D1 batch. This protects the final mission record against duplicate creation.

For natural-language tasks, however, plan generation currently occurs before that insert. Concurrent requests using the same key can therefore both call the planner before one wins the unique constraint. The loser re-reads the existing mission and returns it, so duplicate mission persistence is prevented, but duplicate planner work (and provider cost) is not.

This is an acknowledged limitation, not a side-effect safety guarantee. Before planner calls become expensive or are coupled to other external effects, introduce a durable idempotency reservation/claim with an expiry and recovery policy. Do not solve this by treating a pending reservation as a completed mission.

## Scope

This document defines requirements for future tools. It does not authorize adding external actions, automatic retries, production migrations, or production deployments.

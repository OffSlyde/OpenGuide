# Research missions — read-only integration

**Status:** Implemented on a review branch; not merged or deployed.

Research missions use the existing authenticated mission tables and lifecycle while keeping the arithmetic planner and allowlisted math tool unchanged.

## Request contract

The first integration accepts an explicit versioned research question:

```json
{
  "research": {
    "version": 1,
    "text": "Question professionnelle",
    "metier": "administration",
    "scope": { "jurisdiction": "FR" },
    "maxSources": 5
  }
}
```

The current implementation uses an injected deterministic fixture provider. It does not search the public web or call an external service.

## Lifecycle and verification

- Mission tool identifier: `research.evidence`.
- Research question, versioned plan, report and verification record are persisted in the existing mission tables.
- The report retains source IDs, URLs, excerpts, claim statuses, freshness and conflict information.
- Mission verification means report integrity and evidence linkage checks passed. It does **not** mean every claim is true or supported.
- Reports with conflicting, outdated, missing or expert-review evidence remain visible with those explicit statuses.
- Existing per-user mission ownership and idempotency boundaries are retained.

## Safety boundary

No network access, browser fetching, D1 schema migration, knowledge promotion, training, email/calendar action or production deployment is part of this integration. The live-web provider remains a separately reviewed project.

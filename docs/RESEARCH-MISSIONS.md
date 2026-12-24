# Research missions — read-only integration

**Status:** Implemented on a review branch; not merged or deployed. The Worker route is deliberately unavailable until a compatible provider is wired in.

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

The core tests inject a deterministic fixture provider. The public Worker route does not use those fixtures: it requires `env.RESEARCH_PROVIDER` to be a JavaScript-compatible object exposing `search(question)`. When absent or incompatible, it returns `503 RESEARCH_PROVIDER_UNAVAILABLE` before creating a mission.

No compatible provider binding or provider factory is currently configured in this repository. In particular, a normal Cloudflare Worker environment binding is not automatically a JavaScript object with a `search()` method. The integration therefore remains intentionally disabled until the runtime adapter and its configuration are designed and reviewed.

## Lifecycle and verification

- Mission tool identifier: `research.evidence`.
- Research question, versioned plan, report and verification record are persisted in the existing mission tables.
- The report retains source IDs, URLs, excerpts, claim statuses, freshness and conflict information.
- Mission verification means report integrity and evidence linkage checks passed. It does **not** mean every claim is true or supported.
- Reports with conflicting, outdated, missing or expert-review evidence remain visible with those explicit statuses.
- Existing per-user mission ownership and idempotency boundaries are retained.

## Safety boundary

No network access, browser fetching, D1 schema migration, knowledge promotion, training, email/calendar action or production deployment is part of this integration. The live-web provider remains a separately reviewed project. The next implementation must use an explicit Cloudflare-compatible adapter, bounded network access, SSRF protections, domain policy, timeouts, response-size limits and rate limits. It must not introduce a paid dependency or incur usage charges without approval.

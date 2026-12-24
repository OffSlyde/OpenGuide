# Research MVP — deterministic evidence pipeline

**Status:** Core pipeline and mission integration are implemented on review branches; not merged or deployed. The core pipeline is tested with deterministic fixtures only. The Worker API returns 503 until a compatible provider adapter is configured.

## Purpose

This vertical slice establishes the contracts and verification behavior needed before ERGAVO is allowed to research live professional websites. It uses deterministic in-repository fixtures in tests and does not perform external requests.

## Components

- research-schemas.mjs: strict version-1 validators for research questions, source records and reports.
- research-provider.mjs: injected mock provider with bounded, deterministic fixtures for tests only.
- research-pipeline.mjs: validates the request, obtains sources from the injected provider, checks excerpt-to-source linkage, checks requested applicability scope, detects stale evidence and surfaces conflicting values.
- research-mission.mjs: persists a validated read-only research report through the existing mission lifecycle.
- Worker route: refuses requests with 503 unless a compatible provider object exposing `search(question)` is explicitly supplied. No provider factory or compatible Cloudflare binding is configured yet.
- tests/core/research-pipeline.test.mjs and tests/core/worker-missions.test.mjs: exercise supported claims, contradictions, fabricated excerpts, scope mismatch, stale sources, hostile source text, provider failures, malformed records and unavailable-provider behavior.

## Safety properties

- The pipeline has no network or filesystem access.
- Provider injection is explicit; a provider must implement search(question).
- Source content is treated as data. It is never executed or interpreted as instructions.
- A claim is supported only when its exact excerpt occurs in the registered source content.
- A source that does not match the requested scope cannot support the claim.
- Conflicting values are reported as conflicts, not silently ranked.
- Old evidence is marked outdated using a configurable freshness window.
- Missing or invalid evidence does not become a supported claim.
- The mock provider is a test fixture, not a production source.

## Current limitations

This MVP does not search the Internet, fetch pages, parse PDFs, ingest knowledge into long-term memory or provide live research in the Worker API. It does not provide legal, accounting, mechanical or safety advice.

## Next steps

1. Complete review and CI for the fixture-isolation change.
2. Design a Cloudflare-compatible provider adapter without assuming environment bindings can carry arbitrary JavaScript objects.
3. Define URL and domain policy, SSRF defenses, timeouts, response-size limits, redirect handling and rate limits before any page retrieval.
4. Select only a provider/infrastructure option that fits the approved zero-euro budget; do not activate paid services or usage-based APIs without approval.
5. Add live-web integration behind explicit configuration and read-only mission execution.
6. Evaluate source correctness and citation quality on profession-specific and adversarial fixtures before any production rollout.

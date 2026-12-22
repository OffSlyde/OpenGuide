# Research MVP — evidence pipeline

**Status:** Implemented and integrated into the authenticated research-mission API. The provider remains a deterministic fixture; no public-web search or page fetching is enabled.

## Purpose

This vertical slice establishes the contracts and verification behavior needed before OpenGuide researches live professional websites. It demonstrates an end-to-end read-only research mission while keeping external network access disabled.

## Components

- `research-schemas.mjs`: strict version-1 validators for research questions, source records and reports.
- `research-provider.mjs`: injected mock provider with bounded, deterministic fixtures.
- `research-pipeline.mjs`: validates the request, obtains sources from the provider, checks excerpt-to-source linkage, checks requested applicability scope, detects stale evidence and surfaces conflicting values.
- `research-mission.mjs`: persists a read-only research mission, its plan, evidence report, verification result and lifecycle events.
- `POST /api/missions/research`: authenticated route with ownership isolation, request bounds and idempotency.
- Mission UI: research mode is being delivered separately and must not be described as deployed until its pull request is merged and deployment is verified.

## Safety properties

- The current provider has no network or filesystem access.
- Provider injection is explicit; a provider must implement `search(question)`.
- Source content is treated as untrusted data. It is never executed or interpreted as instructions.
- A claim is supported only when its exact excerpt occurs in the registered source content.
- A source that does not match the requested scope cannot support the claim.
- Conflicting values are reported as conflicts, not silently ranked.
- Old evidence is marked outdated using a configurable freshness window.
- Missing or invalid evidence does not become a supported claim.
- `verification.passed` means report structure and evidence linkages passed integrity checks. It does not mean every claim is true, current or undisputed.
- The mock provider is a test fixture, not a production source.

## Current limitations

This MVP does not search the Internet, fetch public pages, parse PDFs, ingest knowledge into long-term memory, or learn automatically from reports. It does not provide legal, accounting, mechanical or safety advice. Research reports must preserve the pipeline's explicit statuses, including conflicting, outdated, not found and requires expert review.

## Next steps

1. Complete review and browser CI for the research mission UI.
2. Select a live provider only after confirming contractual permission for a multi-user SaaS, data-processing terms, query handling, retention rights and publisher-content constraints.
3. Add a separately reviewed public-web provider with SSRF defenses, DNS and redirect validation, domain policies, timeouts, response-size and content-type limits, and rate limits.
4. Keep live search disabled by default until the provider and security reviews are approved.
5. Evaluate source correctness and citation quality on profession-specific fixtures before any production rollout.

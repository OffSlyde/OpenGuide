# Research MVP — deterministic evidence pipeline

**Status:** Implemented on a review branch; not connected to production or the public web.

## Purpose

This first vertical slice establishes the contracts and verification behavior needed before OpenGuide is allowed to research live professional websites. It uses only deterministic in-repository fixtures.

## Components

- research-schemas.mjs: strict version-1 validators for research questions, source records and reports.
- research-provider.mjs: injected mock provider with bounded, deterministic fixtures.
- research-pipeline.mjs: validates the request, obtains sources from the provider, checks excerpt-to-source linkage, checks requested applicability scope, detects stale evidence and surfaces conflicting values.
- tests/core/research-pipeline.test.mjs: exercises supported claims, contradictions, fabricated excerpts, scope mismatch, stale sources, hostile source text, provider failures and malformed records.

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

This MVP does not search the Internet, fetch pages, parse PDFs, ingest knowledge into long-term memory, or connect to /api/missions. It does not provide legal, accounting, mechanical or safety advice. It is an isolated core library for review and automated testing.

## Next steps

1. Pass CI and review the schemas and adversarial tests.
2. Connect this pipeline to a mission in read-only mode, still using fixtures.
3. Add a separately reviewed public-web provider with SSRF defenses, domain policies, timeouts, size limits and rate limits.
4. Evaluate source correctness and citation quality on profession-specific fixtures before any production rollout.

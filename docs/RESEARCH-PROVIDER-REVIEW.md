# Live research provider review

**Review date:** 2026-12-22  
**Decision:** No provider approved for production. Keep the live-provider feature flag off and keep the deterministic fixture as the default.

## Decision criteria

A provider must support all of the following before production use:

1. Contractual permission for one OpenGuide-operated integration to serve multiple authenticated end users in a multi-tenant SaaS.
2. Clear rights to display and use results in mission reports, including source metadata and short excerpts.
3. Retention and caching rights compatible with evidence provenance and replay, or a provider-specific retention policy that prevents prohibited persistence.
4. A suitable DPA and documented subprocessors, international transfers, query retention and deletion behavior.
5. Predictable quotas and spend controls compatible with the project's near-zero-cost development constraint.
6. A stable API contract, bounded responses, and a provider adapter that does not leak provider-specific types into the research pipeline.

Never send personal, confidential, customer, account, credential or document content to a search provider. Queries must be minimized and generalized before leaving OpenGuide.

## Tavily

### What the current documentation says

- The Platform Terms grant a limited, non-transferable and non-sublicensable API right for the customer's internal business purposes. They state that an API key is intended for the customer's use and must not be shared or made available to a third party without prior written consent. The Terms also define Customer Applications, but the third-party access restriction must be clarified for OpenGuide's multi-user SaaS model.
- Tavily's Help Center article "Storing, Caching & Retaining Output", updated 2026-12-20, says Search, Extract and Crawl outputs, metadata, snippets and full response content may be stored and reused long-term, subject to publisher rights and copyright obligations. This is a useful retention position, but it does not override the API-key / third-party-use restriction in the Platform Terms.
- Tavily's EU endpoint page says the EU endpoint is available only to selected customer evaluations and is not generally available. It describes EU query processing and optional zero query retention for enabled evaluation customers. Account, support, billing and aggregated operational data remain in shared US systems.
- Tavily's GDPR/DPA page, updated 2026-11-04, says a DPA can be requested by GDPR-subject self-serve customers. It says infrastructure is primarily US-based and an EU data region may be available only to Enterprise customers.

### Assessment

**Prototype candidate only; not production-approved.** Before use in a multi-user OpenGuide service, obtain written confirmation that the proposed SaaS integration and presentation of outputs to OpenGuide end users are permitted. Confirm the applicable DPA, data region, subprocessor list, query retention, and any zero-retention options for the actual plan and API key.

Do not describe the general self-serve endpoint as EU-resident. Do not rely on the EU endpoint unless Tavily explicitly enables it for the account and confirms the supported API features and contractual terms.

## Brave Search API

### What the current documentation says

- The Search API Terms of Use, last updated 2026-09-01, prohibit storing, caching or creating a database of Search Results except transient storage required for operation of Customer Applications or related systems.
- The same Terms prohibit using Search Results to create, evaluate, train, retrain, fine-tune, benchmark or otherwise improve AI models or services.
- End users must be bound by written obligations substantially similar to the restrictions in the Terms.
- The published pricing page currently advertises $5 per 1,000 Search requests and $5 monthly credits. Pricing and eligibility can change.
- The published DPA states that it does not apply to Search Query Data made through the Search API; the DPA lists AWS US infrastructure and 90-day query-log retention, with Zero Data Retention described for Enterprise clients.

### Assessment

**Not selected for the current evidence-archive design.** Its result-retention restrictions conflict with durable evidence excerpts and report replay unless an applicable enterprise agreement expressly changes the position. End-user contractual obligations would also need to be implemented and reviewed. Do not use the published DPA as proof that search query data is covered as processor data.

## Architecture decision

Keep the existing `SearchProvider.search(question)` boundary provider-neutral. A future adapter must:

- Be explicitly selected by server configuration; never accept an arbitrary provider URL from a user.
- Be disabled by default and fail closed when its feature flag or credentials are absent.
- Use server-side secrets only; never expose API keys to the browser or store them in source control.
- Enforce per-mission request, response-byte, timeout and rate budgets.
- Normalize provider results into the existing versioned `SourceRecord` contract.
- Keep provider-specific retention policy separate from the normalized schema. The persistence layer must know whether metadata, snippets, excerpts or raw content may be retained and for how long.
- Avoid persisting full-page content by default. Preserve only the minimum evidence required, subject to publisher rights and provider terms.
- Record provider name, policy version, retrieval time and applicable retention deadline with provenance.
- Treat all retrieved content as hostile input; never execute it or follow instructions found in it.
- Validate URLs, DNS answers, redirects, ports, schemes and resolved IP addresses before any fetch. Block loopback, private, link-local, reserved and metadata-service addresses to mitigate SSRF and DNS rebinding.
- Respect robots.txt, site terms, rate limits, access controls and copyright. Never bypass authentication, paywalls, CAPTCHAs or technical restrictions.

## Go / no-go checklist

Production activation requires all boxes below to be evidenced:

- [ ] Written provider approval for multi-tenant SaaS use, if required by the contract.
- [ ] DPA / controller-processor role and international-transfer review completed.
- [ ] Query minimization and privacy notice approved.
- [ ] Provider-specific retention and deletion rules implemented and tested.
- [ ] Publisher rights and excerpt limits documented.
- [ ] SSRF, DNS rebinding, redirect, timeout, byte-limit and content-type tests pass.
- [ ] Per-user and global quota / spend limits enforced.
- [ ] Security review and adversarial prompt-injection tests pass.
- [ ] Live-provider feature flag remains off until an explicit production approval.
- [ ] No D1 migration or production deployment without a separate reviewed change.

## Source links

- Tavily Platform Terms: https://www.tavily.com/terms
- Tavily output retention guidance (updated 2026-12-20): https://help.tavily.com/articles/1612400809-storing-caching-retaining-output
- Tavily EU endpoint availability: https://www.tavily.com/eu
- Tavily GDPR, DPA & Security Documentation (updated 2026-11-04): https://help.tavily.com/articles/8202749643-gdpr-dpa-security-documentation
- Brave Search API Terms of Use (updated 2026-09-01): https://api-dashboard.search.brave.com/documentation/resources/terms-of-service
- Brave Search API pricing: https://api-dashboard.search.brave.com/documentation/pricing
- Brave Search API DPA: https://cdn.search.brave.com/search-api/web/v1/client/_app/immutable/assets/brave-search-api-dpa-2025-07-30.PXV8d_5c.pdf

This document is a technical and contractual screening note, not legal advice. Re-check provider terms before implementation or launch.

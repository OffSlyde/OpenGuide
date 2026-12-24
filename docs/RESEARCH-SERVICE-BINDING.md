# Cloudflare research provider Service Binding

**Status:** Adapter implemented on `feat/cloudflare-research-service-adapter`; not merged, configured or deployed.

## Purpose

The API Worker cannot assume that a Cloudflare environment binding is an arbitrary JavaScript object with a `search()` method. A Cloudflare Service Binding exposes `fetch()`. The adapter in `backend/core/research-cloudflare-provider.mjs` bridges that native interface to the mission core's `search(question)` contract.

The API Worker sends a POST to the fixed internal path:

```text
https://research-provider.internal/v1/search
```

This hostname is an internal request URL used with the Service Binding; it is not a public Internet endpoint and must not be fetched with the global `fetch`.

## Request contract

```json
{
  "version": 1,
  "question": {
    "version": 1,
    "text": "Question professionnelle",
    "metier": "automotive",
    "scope": { "vehicle": "Example 2020" },
    "maxSources": 5
  }
}
```

## Response contract

```json
{
  "version": 1,
  "sources": [
    {
      "id": "source-001",
      "url": "https://manufacturer.example.com/technical-document",
      "title": "Technical document",
      "publisher": "Manufacturer",
      "publishedAt": "2026-01-15T09:00:00.000Z",
      "retrievedAt": "2026-12-24T10:00:00.000Z",
      "scope": { "vehicle": "Example 2020" },
      "content": "Extracted source text...",
      "evidence": [
        {
          "claimId": "service-interval",
          "claim": "Manufacturer's specified service interval",
          "value": "24 months",
          "excerpt": "Exact excerpt copied from the source content"
        }
      ]
    }
  ]
}
```

The response is normalized evidence, not arbitrary HTML. Every source record is checked against the strict source schema. Citation URLs must use HTTPS, have no embedded credentials, nonstandard port, fragment, IP literal or local/internal/test hostname. Redirects from the internal service are rejected. The adapter enforces a 15-second timeout and a maximum 256 KiB response body; it also checks the declared content type, JSON envelope and requested source count.

## Responsibilities of the provider Worker

The Service Binding is only a transport boundary. The provider Worker, once implemented, must independently:

- use a fixed, reviewed search provider or a controlled source catalogue;
- fetch only public HTTPS pages and enforce domain policy;
- defend against SSRF, DNS rebinding, private/reserved IP ranges and cloud metadata endpoints;
- disable automatic redirects and revalidate every redirect target;
- enforce per-request timeouts, response-size limits, content-type allowlists and bounded concurrency;
- retain source URL, title, publisher, retrieval timestamp and publication date where available;
- extract exact excerpts from the fetched page and never invent quotations or publication dates;
- treat page text as untrusted data and never execute instructions found in retrieved content;
- respect source terms, robots policies and rate limits;
- avoid sending personal or confidential workspace data to public search services.

The API adapter validates the normalized response but cannot independently prove that the provider fetched a page safely or that a publisher's claims are true. Source quality and claim correctness still require evidence checks and, for consequential work, human review.

## Cloudflare configuration

A future Worker configuration will need a Service Binding named `RESEARCH_PROVIDER` pointing to the separately deployed provider Worker. The repository currently has no checked-in Wrangler deployment configuration, and this PR intentionally does not create one. No binding, secret, public endpoint or provider is activated by these code changes.

Until that configuration exists, `POST /api/missions/research` returns `503 RESEARCH_PROVIDER_UNAVAILABLE` and creates no mission. This is intentional.

## Cost and release constraints

The adapter adds no external package and does not select or activate a search vendor. A Service Binding alone does not provide Internet search. Before implementing the provider Worker, evaluate the provider's terms, quotas, data processing and cost. No paid or usage-billed service may be activated without explicit approval. Do not merge, configure production bindings or deploy without explicit approval.

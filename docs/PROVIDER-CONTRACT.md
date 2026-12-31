# Provider contract

The mission runtime uses a provider adapter boundary so model vendors can be replaced without changing mission orchestration. This is the software-level independence layer for ERGAVO Intelligence; it does not mean ERGAVO owns or has trained the selected model.

## Current contract

A provider implements:

- `id`: stable adapter identifier.
- `model`: explicitly selected model identifier.
- `generateText({ system, prompt, messages?, maxTokens?, temperature?, responseFormat? })`: returns `{ text, provider, model }`. The optional `responseFormat` is currently restricted to `{ type: "json_object" }`.

The current adapters are:

- `createMockProvider()` for deterministic tests only.
- `createCloudflareAiProvider(env, { model })` for a Workers AI binding. A model must be supplied explicitly; the factory has no implicit default.
- `createOpenAiCompatibleProvider({ baseUrl, model, apiKey?, fetchImpl? })` for an explicitly configured HTTPS-compatible endpoint. This adapter does not imply model ownership or hosting by ERGAVO.

The Worker activates a configured text provider only when both `MODEL_PROVIDER` and `MODEL_NAME` are explicitly set. A legacy AI binding alone never activates a provider. Unknown provider identifiers fail closed. No provider, model, secret, billing setting or deployment is enabled by this document.

## Transport and input limits

- Requests accept a bounded system prompt, prompt, message history, token count and temperature. JSON mode is an explicit opt-in and accepts only `{ type: "json_object" }`; arbitrary provider-specific response schemas are rejected. Adapters expose `supportsJsonMode`; the planner requests JSON mode only when the configured adapter explicitly advertises it. Cloudflare activation requires `MODEL_JSON_MODE=true`, which must be set only after checking that the exact model is on Cloudflare's supported-model list.
- The OpenAI-compatible adapter rejects non-HTTPS endpoint URLs, URL credentials, redirects and non-success HTTP responses.
- Requests use a 15-second timeout and `no-store` caching.
- Response bodies must expose a text reader; the adapter rejects bodies over 64 KiB before JSON parsing. JSON-only mock or non-standard response objects are rejected rather than parsed without a size check.
- Provider errors are normalized so response bodies and credentials are not surfaced to the caller.

These are transport safeguards, not a complete network security policy for a future live research fetcher. Research sources still require separate SSRF, DNS/IP, redirect, domain, content and evidence validation.

## Planner and mission integration boundary

`backend/core/mission-planner.mjs` requests a JSON mission proposal using the provider-neutral JSON-mode option. The Cloudflare and OpenAI-compatible adapters translate this to `response_format: { type: "json_object" }`. The proposal is still parsed and passed to `validateMissionPlan`; JSON mode improves formatting reliability but is not a security boundary or correctness guarantee. The mission service persists and executes only validated, allowlisted plans.

The current registered professional tools are:

- `math.calculate`: bounded arithmetic with independent result verification.
- `text.analyze`: local text statistics with independent recomputation.
- `secretariat.correspondence.draft`: correspondence draft based only on supplied facts; human review is required and no message is sent.

The public Worker API can use the configured provider for natural-language mission planning. Provider output remains untrusted: model-generated tool names or arguments are never executed outside the server-side allowlist and validation path.

Research missions are a separate read-only lifecycle. They currently require an injected `RESEARCH_PROVIDER.search(question)` adapter. The deterministic fixture provider is used in tests only and is never substituted for live sources. The public route fails closed with `RESEARCH_PROVIDER_UNAVAILABLE` when no compatible live provider is configured.

## Independence strategy

ERGAVO Intelligence is the orchestration system: mission planning, tool registry, validation, verification, permissions, document workflows, research evidence and user experience. The ERGAVO model is a separate long-term asset to be adapted or developed progressively from an open base, subject to quality, legal, infrastructure and budget checks.

The provider boundary must remain vendor-neutral so a temporary V1 model can later be replaced by an independently hosted or ERGAVO-adapted model without rewriting mission workflows. Model training or paid hosting is not part of the current zero-euro V1 activation.

## Production gates

Before any real provider is enabled, verify the exact model's availability, license, output quality, structured JSON reliability, latency, context limits, rate limits and account-specific free allocation. Confirm that the account cannot incur paid usage without explicit approval. Do not activate a provider, model, secret, binding, billing change or production deployment without the user's explicit authorization.

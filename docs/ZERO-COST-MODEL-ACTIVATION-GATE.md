# Zero-cost model activation gate

## Purpose

This document defines how ERGAVO may use a real model during the V1 phase without violating the approved operating budget of 0 EUR per month. It is an engineering gate, not permission to activate a provider.

## Current state

- The provider adapter boundary is implemented in `backend/core/providers.mjs`.
- A Cloudflare AI binding does not activate inference by itself. Both `MODEL_PROVIDER=cloudflare-ai` and an explicit `MODEL_NAME` are required.
- The OpenAI-compatible adapter is a separate path and may require a paid or externally billed service; it is not an acceptable default for this V1.
- No real model is currently authorized or configured by this contract.
- The isolated preview configuration `wrangler.preview.toml` deliberately has no Workers AI binding, to avoid remote inference usage.
- Read-only Cloudflare inspection returned `usage_model: standard` for the preview Worker. Cloudflare's Workers pricing documentation associates the Standard usage model with Workers Paid; this is a warning requiring account-plan reconciliation, not proof of the account's current subscription.
- Reading the account subscription list was denied because the connected Cloudflare permission scope does not include that endpoint. The actual account plan and billing state therefore remain unverified; do not activate inference.
- The mock provider is for deterministic tests only and must never be presented as real AI output.

## V1 selection rule

A model can be considered for V1 only if all of the following are verified against current official documentation and the actual account configuration:

1. The exact model identifier is currently available to the target Worker account and supports the required text/chat interface.
2. The account's applicable free allocation is sufficient for the expected private test workload.
3. Exceeding the free allocation is blocked or otherwise provably cannot incur charges. Cloudflare's current Workers AI pricing page says the Workers Free allocation is 10,000 Neurons per day and that further operations fail after the limit; the Workers Paid plan bills overage. A free allowance alone is not proof of a zero-cost ceiling.
4. The Worker remains on a free plan and no paid subscription, add-on, top-up, billing method, or paid fallback is enabled.
5. The model license and usage terms permit the intended professional V1 use.
6. Structured mission output can be validated reliably; model output remains untrusted and cannot bypass server-side allowlists, schema validation, or independent verification.
7. A failed, unavailable, or exhausted free allocation returns a clear unavailable response. It must not silently switch to a paid provider or a mock response.

If any item is unverified, the provider remains disabled.

## Required technical safeguards

- Explicit provider and model selection; no implicit model default.
- A separate `MODEL_ACTIVATION_APPROVED=true` deployment flag is also required. Provider/model variables or an AI binding alone cannot activate inference; leave this flag unset until the zero-cost, account-plan and explicit user-authorization gates have all been satisfied. Automated regression coverage verifies that missing this flag keeps inference disabled.
- Provider-neutral adapter so a future ERGAVO-hosted or ERGAVO-adapted model can replace the temporary V1 model.
- Bounded prompt, message count, output tokens, request duration and response size.
- Per-user and global request limits before exposing the service beyond the single-user preview.
- No automatic paid fallback and no retry loop that can multiply consumption.
- Do not invoke Workers AI from local development as a supposedly local test: Cloudflare documents that AI binding calls execute remotely and count toward usage. Do not test a live model until the exact account plan and cost ceiling are verified and the user explicitly authorizes that exact test.
- Clear separation between model planning and deterministic execution.
- Record provider/model identifiers and sanitized operational status, but never store credentials or sensitive prompt contents in ordinary logs.
- Graceful failure on quota exhaustion, timeout, malformed JSON or provider errors.

## Verification checklist before activation

- [x] Read current official Workers AI pricing and free-allocation behavior: 10,000 Neurons/day on Workers Free; operations fail after the daily limit, while Workers Paid bills overage.
- [ ] Reconcile the preview Worker's reported `standard` usage model with the actual account subscription; subscription-list access is currently blocked by connector permissions.
- [ ] Confirm the actual account plan and billing configuration.
- [ ] Confirm no action can upgrade the account or enable paid usage automatically.
- [x] Identify a candidate for ordinary prompt-constrained JSON planning: `@cf/zai-org/glm-4.7-flash`, listed among Workers-Free-accessible models, multilingual, with function calling and a 131,072-token context window. It is **not** on Cloudflare's current JSON Mode supported-model list, so `MODEL_JSON_MODE` must remain unset/false for this candidate; the planner must rely on prompt-constrained JSON plus server-side validation.
- [x] Confirm that Cloudflare JSON Mode is currently documented for a separate list that includes `@cf/meta/llama-3.3-70b-instruct-fp8-fast`; that model is not confirmed here as eligible for Workers Free. Do not combine the free-tier claim for GLM-4.7-Flash with JSON Mode support from a different model.
- [ ] Find and verify one exact model/account combination that satisfies both the required quality and the actual zero-cost conditions. At present, no model has been verified to satisfy all gates.
- [ ] Verify the exact model identifier, availability, license and response schema for the target account. For JSON Mode, verify the exact model is in Cloudflare's supported-model list; never infer support from the generic `response_format` parameter schema.
- [x] Add regression tests proving that provider/model settings and an AI binding cannot activate inference without the separate approval flag; the test suite passed 212/212 and browser suite 46/46 on commit `de9847d74c2eb6f4e8cc8229d7909bc798282f02`.
- [ ] Add explicit quota-exhaustion tests for the selected provider/account, plus timeout, malformed-output and provider-unavailability coverage where not already covered.
- [ ] Review privacy, retention and data-processing terms for professional documents.
- [ ] Obtain explicit user authorization for the exact provider, model and activation scope.

## Long-term ERGAVO model path

The temporary V1 inference provider is not the ERGAVO model. ERGAVO Intelligence remains the orchestration layer (missions, skills, tools, permissions, validation, evidence and user experience). The future ERGAVO model is a distinct asset to be developed progressively from a suitable open base after feasibility, licensing, data governance, evaluation and hosting costs are established. Training or hosting that could incur charges is outside the current V1 authorization.

## Non-goals

This document does not configure bindings, secrets, models, billing, paid plans, production deployments or live inference. It does not claim that any provider's free tier is guaranteed to remain free or available. Cloudflare also documents that Workers AI calls made during local development execute remotely and count toward usage; local development is not an offline or cost-free simulation.

# Zero-cost model activation gate

## Purpose

This document defines how ERGAVO may use a real model during the V1 phase without violating the approved operating budget of 0 EUR per month. It is an engineering gate, not permission to activate a provider.

## Current state

- The provider adapter boundary is implemented in `backend/core/providers.mjs`.
- A Cloudflare AI binding does not activate inference by itself. Both `MODEL_PROVIDER=cloudflare-ai` and an explicit `MODEL_NAME` are required.
- The OpenAI-compatible adapter is a separate path and may require a paid or externally billed service; it is not an acceptable default for this V1.
- No real model is currently authorized or configured by this contract.
- The mock provider is for deterministic tests only and must never be presented as real AI output.

## V1 selection rule

A model can be considered for V1 only if all of the following are verified against current official documentation and the actual account configuration:

1. The exact model identifier is currently available to the target Worker account and supports the required text/chat interface.
2. The account's applicable free allocation is sufficient for the expected private test workload.
3. Exceeding the free allocation is blocked or otherwise provably cannot incur charges. A free allowance alone is not proof of a zero-cost ceiling.
4. The Worker remains on a free plan and no paid subscription, add-on, top-up, billing method, or paid fallback is enabled.
5. The model license and usage terms permit the intended professional V1 use.
6. Structured mission output can be validated reliably; model output remains untrusted and cannot bypass server-side allowlists, schema validation, or independent verification.
7. A failed, unavailable, or exhausted free allocation returns a clear unavailable response. It must not silently switch to a paid provider or a mock response.

If any item is unverified, the provider remains disabled.

## Required technical safeguards

- Explicit provider and model selection; no implicit model default.
- Provider-neutral adapter so a future ERGAVO-hosted or ERGAVO-adapted model can replace the temporary V1 model.
- Bounded prompt, message count, output tokens, request duration and response size.
- Per-user and global request limits before exposing the service beyond the single-user preview.
- No automatic paid fallback and no retry loop that can multiply consumption.
- Clear separation between model planning and deterministic execution.
- Record provider/model identifiers and sanitized operational status, but never store credentials or sensitive prompt contents in ordinary logs.
- Graceful failure on quota exhaustion, timeout, malformed JSON or provider errors.

## Verification checklist before activation

- [ ] Read current official pricing, free allocation, limits and billing behavior.
- [ ] Confirm the actual account plan and billing configuration.
- [ ] Confirm no action can upgrade the account or enable paid usage automatically.
- [ ] Verify the exact model identifier, availability, license and response schema.
- [ ] Add tests for quota exhaustion, timeout, malformed output and provider unavailability.
- [ ] Review privacy, retention and data-processing terms for professional documents.
- [ ] Obtain explicit user authorization for the exact provider, model and activation scope.

## Long-term ERGAVO model path

The temporary V1 inference provider is not the ERGAVO model. ERGAVO Intelligence remains the orchestration layer (missions, skills, tools, permissions, validation, evidence and user experience). The future ERGAVO model is a distinct asset to be developed progressively from a suitable open base after feasibility, licensing, data governance, evaluation and hosting costs are established. Training or hosting that could incur charges is outside the current V1 authorization.

## Non-goals

This document does not configure bindings, secrets, models, billing, paid plans, production deployments or live inference. It does not claim that any provider's free tier is guaranteed to remain free or available.

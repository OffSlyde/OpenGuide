# OpenGuide — production and runtime audit

**Audit date:** 2026-12-22  
**Audited branch:** `main`  
**Scope:** Repository source, mission runtime, research capability, open pull requests, and Cloudflare Worker configuration.  
**Change policy:** This audit is read-only. It does not authorize or perform a production migration, Worker deployment, or merge.

## Executive summary

OpenGuide is further along than the earlier arithmetic-only summary suggested. The current `main` branch contains an authenticated research-mission API and a deterministic evidence-validation pipeline, in addition to the arithmetic mission path. However, the system is not yet a general multi-step professional agent.

The immediate engineering priority is to align documentation with the actual code, complete production acceptance checks, and then extend the mission executor in a bounded, test-first way.

## Verified implementation on main

### Application and infrastructure

- The repository default branch is `main`.
- The API Worker source is `backend/worker.js`; it imports the mission service, research mission service, and Cloudflare AI provider.
- The API Worker uses Cloudflare D1 through `env.DB`, Workers AI through `env.AI`, and per-user mission rate limiting through `env.CHAT_LIMITER`.
- The frontend Worker and API Worker are present in the connected Cloudflare account. At audit time, the API Worker had its latest deployment assigned 100% traffic and retained AI, D1, authentication-rate-limit and chat-rate-limit bindings. The frontend Worker had a 100% traffic deployment and static assets enabled.
- This configuration check confirms deployed Worker resources and bindings; it does not prove authenticated end-to-end application behavior.

### Arithmetic mission path

- `POST /api/missions` authenticates the user, applies a per-user rate limit, validates the request, and invokes `createMissionFromTask` for natural-language requests.
- Natural-language planning is connected to the Cloudflare AI provider through `createCloudflareAiProvider(env)`.
- Provider output is parsed as strict JSON and validated against a server-owned plan schema.
- The server-side tool registry currently exposes only `math.calculate`.
- The runtime independently recomputes and verifies arithmetic results and persists mission, step, and event history.
- The plan validator accepts a bounded list of up to ten steps, but `createMissionFromValidatedPlan` currently rejects every plan whose step count is not exactly one. This is a clear contract/runtime mismatch and the main blocker for multi-step execution.
- Advanced lifecycle states exist in the SQL constraint and product design, but missing-input, approval, cancellation, retry and resumability workflows are not implemented in the arithmetic runtime.

### Research and evidence path

- `backend/core/research-schemas.mjs`, `research-provider.mjs`, `research-pipeline.mjs`, and `research-mission.mjs` exist on `main`.
- `POST /api/missions/research` is authenticated, size-bounded, rate-limited and idempotent.
- Research missions are persisted in the existing mission tables and include source metadata, evidence-linked claims, conflict/staleness classification and report-integrity checks.
- The default provider is a deterministic in-repository fixture. It does not search the public web or fetch live pages.
- A passing research verification means structural integrity and evidence-to-source linkage passed; it does not prove that a claim is true, current or authoritative.
- The research path is a separate read-only mission implementation; it is not yet a general-purpose research tool available to arbitrary multi-step plans.

## Open pull requests observed during the audit

- **PR #21 — Missions UI research demonstrations:** open and marked draft. It adds the research-mode UI and explicitly labels the sources as fictitious fixtures. Its browser smoke workflow was in progress at the time checked. Do not describe this UI as merged or deployed.
- **PR #23 — Research provider terms and retention review:** open. It corrects the research capability's documentation status, clarifies fixture-only behavior, and records provider-contract/privacy go/no-go requirements. Keep live search disabled until those checks are completed.
- The pull requests are independent pieces of work. Review their current state before changing overlapping files or relying on their contents.

## Documentation drift found on main

The following main-branch documents still describe older behavior and should be reconciled with source and the open documentation PR before the next release:

- `docs/MISSIONS-API.md`: describes the older one-step arithmetic contract and says the migration is not applied / UI is absent; parts no longer match the integrated API and deployment snapshot.
- `docs/MISSION-PLANNER.md`: says the planner is not connected to the public endpoint, although the current Worker calls it for natural-language tasks.
- `docs/PROVIDER-CONTRACT.md`: likewise says the planner is not wired into the mission API.
- `docs/RESEARCH-AND-KNOWLEDGE.md`: its status on main predates the research mission API integration; PR #23 addresses this.
- `docs/ROADMAP.md` and parts of `docs/MASTER-PLAN.md`: must distinguish implemented, merged, deployed, and production-accepted capabilities. A deployed Worker is not the same as a fully accepted end-to-end workflow.

## Priority findings

### P0 — Release truth and operational confidence

1. Complete authenticated production smoke tests for registration/login, mission creation, list/detail, idempotent replay, and cross-account isolation.
2. Verify the live D1 migration ledger and schema against the repository. Preserve a sanitized baseline and repeatable forward migration process.
3. Document exact Worker bindings, backup procedure, and rollback procedure without recording secrets.
4. Confirm the latest CI runs for the relevant pull requests have completed successfully before merging.

### P1 — Multi-step runtime

1. Define a typed, versioned step-input contract, including whether later steps may consume prior verified outputs. Never permit arbitrary expressions or model-generated code.
2. Keep the tool registry server-owned and validate every step's tool ID, arguments, permissions, limits and risk class.
3. Execute steps in deterministic order, persist each transition and output, and stop the mission immediately on an invalid plan, failed tool or failed verification.
4. Independently verify every step before its output can be referenced by a later step.
5. Add bounded retries only for explicitly idempotent tools; add cancellation and recovery semantics before long-running work.
6. Keep consequential external actions behind explicit user approval.
7. Add tests for malformed plans, unknown tools, invalid references, dependency ordering, partial failure, replay, tenant isolation and verification failure.

### P2 — Professional skills and deliverables

- Package each métier as a versioned skill with allowed tools, input/output schemas, source policy, risk policy and evaluation fixtures.
- Keep the secretarial/administrative skill as a first-class candidate domain, with draft-first correspondence, document preparation, meeting minutes, scheduling preparation, follow-ups and file organization.
- Add document/image understanding and artifact generation only with traceable inputs and measurable verification.
- Keep live web research disabled until provider contractual permission, DPA, retention, residency, query minimization and SSRF controls have passed review.

## Recommended next sequence

1. Finish reviewing PR #21 and PR #23; do not merge or deploy automatically.
2. Reconcile the main-branch docs with the actual code and deployment state.
3. Complete production acceptance and tenant-isolation checks.
4. Implement multi-step arithmetic as the first bounded runtime extension, with prior-step references and strict validation only if the schema can prove the dependency is valid.
5. Expand the tool registry and introduce the first narrow professional skill only after the runtime maturity gates pass.

## Explicit non-goals for this audit

- No production Worker deployment.
- No D1 schema mutation.
- No enabling public-web research.
- No payment integration.
- No automatic learning or self-modification from user missions.

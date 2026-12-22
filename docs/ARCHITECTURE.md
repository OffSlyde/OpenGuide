# Technical Architecture

**Status:** Transitional architecture. See [INTELLIGENCE-CORE.md](./INTELLIGENCE-CORE.md) for the detailed target design.

## 1. Verified current implementation

The repository currently contains:
- A static frontend in `frontend/`.
- An API Worker in `backend/worker.js`.
- A Cloudflare D1 binding exposed as `env.DB`.
- A Cloudflare Workers AI binding exposed as `env.AI`.
- Existing authentication, profile, organization, project/document workspace and synchronization routes.
- Rate-limit bindings for authentication and chat.
- Playwright smoke tests and a GitHub Actions workflow.

The current intelligence endpoint is `POST /api/chat`. It validates an authenticated request, forwards a short conversation history to one configured Cloudflare AI model, and returns a text response. This is the compatibility baseline, not the target architecture.

## 2. Target architecture

The product is mission-first. A mission is a practical goal that the system plans, executes through registered tools, verifies and turns into a usable deliverable.

Core components:
1. **Mission API and orchestrator** — intake, planning, state transitions, retries, cancellation and result composition.
2. **Provider adapters** — interchangeable model providers behind one internal contract.
3. **Tool registry** — server-owned, typed and permissioned capabilities.
4. **Skills registry** — versioned métier procedures, knowledge references, tool allowlists and evaluation cases.
5. **Memory service** — scoped, permissioned user and organization context.
6. **Verification engine** — schema, calculation, source and success-criteria checks.
7. **Evaluation and observability** — reproducible quality, safety, cost and latency measurements.

The model may propose plans and tool arguments. Only the server orchestrator can validate permissions and execute registered tool implementations. Never execute arbitrary model-generated code.

## 3. Mission request flow

1. Authenticate the user and verify account/organization scope.
2. Validate the mission request and check server-side entitlements.
3. Resolve permitted context and relevant skill.
4. Ask a provider adapter for a structured plan.
5. Validate the plan and identify missing information.
6. Execute approved steps through the tool registry.
7. Verify each result against explicit criteria.
8. Persist mission state and artifact metadata.
9. Return the result, evidence, limitations and next actions.

Consequential external actions require explicit user approval. The first implementation should use deterministic, low-risk tools only.

## 4. Runtime and hosting

The initial implementation should reuse the existing Cloudflare Workers and D1 infrastructure where suitable. Provider credentials and bindings remain server-side. Do not silently switch to a paid provider or promise unlimited usage.

The audited repository does not currently contain a checked-in Wrangler deployment configuration. Record deployment settings and binding names without committing secrets. Verify current provider quotas, data processing terms, regional availability and cost before public launch. A zero-euro monthly budget is a target constraint, not a guarantee of free production capacity.

## 5. Data and migrations

Existing D1 tables already support accounts, sessions, organizations, projects, documents and workspace synchronization. The repository currently tracks the workspace sync-token migration but not an initial full schema baseline.

Before adding mission or memory tables:
- capture and review the current production schema;
- reconcile it with migration history;
- prepare an additive, reversible migration plan;
- verify tenant-scoped foreign keys and indexes;
- test migrations against a disposable database first.

Proposed mission tables and API contracts are documented in [INTELLIGENCE-CORE.md](./INTELLIGENCE-CORE.md).

## 6. Security baseline

- Authentication is mandatory; guest access is not part of the target product.
- Enforce ownership and organization membership server-side.
- Validate all model-produced structured output before use.
- Use an explicit allowlist of tools and strict schemas.
- Treat files, tool results and retrieved content as untrusted.
- Do not use eval, generated SQL, shell commands or arbitrary generated code.
- Require confirmation for consequential external actions.
- Minimize logs and define retention, export and deletion paths.
- Do not train on private user content by default.
- Never let production conversations change code, policies or tool permissions automatically.

## 7. Commercial and brand boundaries

The future commercial brand is undecided. Avoid hard-coding the working repository name into business logic, billing logic or provider adapters. The service is planned to be paid, with a configurable trial currently proposed at seven days. The duration is not final.

Prepare a server-side entitlement boundary, but defer payment integration until task value, provider cost and sustainable quotas have been measured.

## 8. Delivery discipline

- Keep changes in isolated branches and reviewable pull requests.
- Preserve existing authentication, workspace, organization and document flows.
- Add tests for authorization, tenant isolation, malformed plans, tool failures, retries, cancellation and verification.
- Do not merge or deploy without explicit review and validation.

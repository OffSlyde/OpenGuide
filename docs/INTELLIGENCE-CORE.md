# Intelligence Core — Architecture and Implementation Plan

**Status:** Proposed target architecture, based on a read-only audit of `main`.
**Product name:** Working repository name only. The future commercial brand must remain configurable and replaceable.
**Commercial direction:** Account required; paid service planned; a seven-day trial is being considered, not yet finalized.

## 1. Product principle

This product is not a chat interface with a few tools attached. Its primary unit of work is a **mission**: a goal that the system understands, plans, executes through authorized capabilities, verifies, and turns into a usable deliverable.

Conversation is one possible way to describe a mission. It is not the product's architecture or success metric.

A mission must be able to:
- accept a natural-language request, structured inputs, and eventually files;
- ask for essential missing information;
- create a typed, inspectable plan;
- execute only registered server-side tools;
- pause for user approval when an action has consequences;
- verify outputs against explicit criteria;
- resume safely after recoverable failures;
- produce artifacts and a traceable completion report.

## 2. Audit of the current repository

The following observations were verified against the current `main` branch during this audit.

### Existing assets worth preserving

- Cloudflare Worker backend in `backend/worker.js`.
- D1 binding exposed as `env.DB`, Cloudflare AI binding as `env.AI`.
- Existing authentication, secure session cookie, profile, organization, project/document workspace and synchronization routes.
- Per-IP authentication rate limiting and per-user chat rate limiting.
- Frontend already uses authenticated API requests with `credentials: "include"`.
- Playwright smoke tests and a GitHub Actions workflow exist.
- The workspace synchronization optimistic-lock fix is present on `main`.

### Current intelligence limitations

The current `POST /api/chat` route:
1. authenticates the user;
2. applies a message rate limit and input size checks;
3. accepts a client-supplied conversation history;
4. adds one general system instruction;
5. calls one hard-coded Cloudflare model through `env.AI.run`;
6. returns a text answer.

The route does not yet implement a mission state machine, planner, tool registry, skill manifests, task persistence, verification pipeline, resumable execution, provider adapter boundary, or systematic evaluation suite. The frontend keeps the current conversation history in page memory and presents a chat experience.

### Repository gaps to resolve before production expansion

- The repository contains migration `0002_workspace_sync_token.sql`, but no initial D1 schema/baseline migration. The live schema must be captured and reconciled before new tables are added.
- The audited repository tree does not contain a checked-in Wrangler deployment configuration. Current bindings appear to be managed outside the tracked source; deployment configuration and secret ownership should be documented without exporting secrets.
- Existing `VISION.md`, `PRODUCT-SPEC.md`, `ROADMAP.md`, and `ARCHITECTURE.md` contain older assumptions (guest access, donations, optional accounts, and an architecture that describes a chat MVP). This branch updates the product direction and replaces those assumptions.
- The existing backend is a single Worker module. It should be modularized incrementally, not rewritten wholesale.

## 3. Target architecture

```text
Web / Mobile UI
   |
   v
Mission API  ---- Authentication / Entitlements / Tenant checks
   |
   v
Mission Orchestrator
   |---- Intake & context resolver
   |---- Planner (structured plan)
   |---- Policy / permission gate
   |---- Task runtime & state machine
   |---- Tool registry & dispatcher
   |---- Verification engine
   |---- Artifact/result composer
   |
   +---- Provider adapters (Cloudflare AI first; others later)
   +---- Skills registry (versioned métier capabilities)
   +---- Memory service (scoped, permissioned context)
   +---- D1 persistence (missions, steps, events, artifacts metadata)
   +---- Evaluation & observability
```

The orchestrator owns the workflow. Models propose plans and interpret results, but never execute arbitrary generated code or gain direct database access.

### Core modules

| Module | Responsibility | Must not do |
|---|---|---|
| Mission intake | Normalize goal, inputs, user constraints and success criteria | Assume missing facts |
| Planner | Produce a structured plan and identify missing information | Execute tools itself |
| Runtime | Advance mission state, retries, cancellation and recovery | Bypass policy checks |
| Tool registry | Expose allowlisted, typed capabilities | Load arbitrary model-generated code |
| Skills | Package domain procedures, allowed tools, knowledge and tests | Grant permissions by themselves |
| Provider adapters | Normalize model calls and structured outputs | Own product/business logic |
| Memory | Retrieve scoped, relevant, consented context | Mix users or organizations |
| Verification | Check schemas, calculations, constraints and evidence | Mark unchecked claims as verified |
| Artifact composer | Produce documents, tables, plans or other deliverables | Claim an external action occurred without confirmation |
| Evaluation | Measure task success, regressions, cost and latency | Learn directly into production without review |

## 4. Mission lifecycle

Use an explicit state machine. Initial states:

- `draft`: mission created but not yet planned.
- `planning`: model is preparing a structured plan.
- `needs_input`: essential information is missing.
- `ready`: plan is validated and ready to execute.
- `running`: authorized steps are executing.
- `awaiting_approval`: user approval is required before a consequential step.
- `verifying`: outputs are being checked.
- `completed`: success criteria passed and deliverables are available.
- `failed`: execution cannot continue safely.
- `cancelled`: user or policy stopped the mission.

Transitions must be explicit and validated server-side. Every step records its input reference, status, attempt count, timestamps, output reference and safe error code. Avoid storing secrets or unnecessary raw personal content in event logs.

A mission plan should include:
- objective and user-provided constraints;
- assumptions, clearly separated from known facts;
- missing inputs/questions;
- ordered steps with stable IDs;
- tool IDs and validated arguments where relevant;
- expected outputs and verification criteria;
- approval requirements;
- estimated resource usage where available.

## 5. Model/provider boundary

Define an internal provider contract, independent of the current model:

```ts
type ModelRequest = {
  purpose: "classify" | "plan" | "execute" | "verify" | "compose";
  system: string;
  input: unknown;
  outputSchema?: Record<string, unknown>;
  limits: { maxTokens: number; timeoutMs: number };
};

type ModelResult<T> = {
  value: T;
  provider: string;
  model: string;
  usage?: { inputTokens?: number; outputTokens?: number };
};

interface ModelProvider {
  generate<T>(request: ModelRequest): Promise<ModelResult<T>>;
}
```

First implementation: Cloudflare AI adapter around the existing binding. Add a deterministic mock provider for tests. Provider selection belongs to server-side configuration. No paid fallback may be called silently. A model's structured output is untrusted until parsed and validated against a server-owned schema.

## 6. Tool registry and execution policy

Each tool is registered in server code with:
- stable ID and version;
- description and strict input/output schema;
- required permission and tenant scope;
- risk class (`read`, `write`, `external`, `sensitive`);
- timeout and resource limits;
- idempotency/retry policy;
- deterministic verification rules;
- audit metadata policy.

The model may request a tool by ID and provide arguments. The dispatcher validates the ID, schema, user entitlement, organization membership, permission, limits and approval requirements before calling the implementation.

Never use `eval`, `Function`, arbitrary shell execution, generated SQL, or model-written code as a tool. Tool output and retrieved documents are untrusted data and must not be interpreted as system instructions.

Start with deterministic, low-risk tools (for example: arithmetic with unit-aware validation, date/quantity calculations, and structured document assembly). Do not begin with sending emails, submitting forms, purchasing, deleting records or other consequential external actions.

## 7. Skills and métier knowledge

A skill is a versioned package, not just a long system prompt.

Initial manifest shape:

```ts
type SkillManifest = {
  id: string;
  version: string;
  name: string;
  domain: string;
  description: string;
  allowedTools: string[];
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  procedures: string[];
  knowledgeRefs: string[];
  verificationRules: string[];
  evaluationCases: string[];
  riskPolicy: string;
};
```

A skill can guide planning and select tools, but cannot expand the tool registry or grant itself permissions. Skill versions must be reviewable and testable.

Candidate domains include mechanical diagnostics and component identification, administration and document workflows, accounting calculations, and BTP planning. Select the first production skill only after defining a narrow user problem and its measurable success criteria.

## 8. Memory and controlled improvement

Separate memory into scopes:
1. mission working context, retained only as long as needed;
2. user preferences and profile context, visible/editable by the user;
3. organization knowledge, permissioned by membership and role;
4. curated skill knowledge, versioned and maintained by the product.

Every memory record must have an owner/scope, source, purpose, created/updated time, retention rule and deletion path. Retrieval must enforce account and organization boundaries before relevance ranking.

**Improvement is a governed loop, not uncontrolled self-modification:**

1. Collect explicit user feedback and task outcomes where permitted.
2. Remove or minimize personal data and label the source.
3. Convert recurring failures into evaluation cases.
4. Propose a skill, prompt, tool or policy change.
5. Run regression, safety and quality evaluations.
6. Review and approve the release.
7. Monitor the released version and roll back if metrics regress.

Do not train on private user content by default. Do not let production conversations rewrite system instructions, tool permissions, source code or model weights automatically.

## 9. Persistence and data model

A read-only catalog audit of the live D1 database is documented in [D1-SCHEMA-AUDIT.md](./D1-SCHEMA-AUDIT.md): it found 14 application tables plus the internal `_cf_KV` table, with no `d1_migrations` ledger. Do not assume that a missing migration means a table is absent. The catalog audit is not yet a reproducible initial schema baseline.

Proposed additive tables (names are provisional):
- `missions`: owner, optional organization, status, goal summary, skill/version, timestamps and schema version.
- `mission_steps`: mission, stable step ID, sequence, tool ID/version, status, attempts, input/output references, timestamps.
- `mission_events`: append-only state transitions and approvals, with minimized payloads.
- `mission_artifacts`: artifact metadata, storage reference, MIME type, checksum and ownership.
- `memory_items`: scoped memory, provenance, consent/visibility and retention metadata.
- `skill_versions`: published skill manifest/version and evaluation status.

Add tenant-scoped indexes and foreign keys where compatible with the verified live schema. Avoid duplicating existing projects/documents. Mission artifacts should reference existing document records where safe and appropriate.

## 10. API direction

Initial mission API proposal:
- `POST /api/missions`: create a mission and start planning.
- `GET /api/missions/:id`: read mission state and permitted deliverables.
- `POST /api/missions/:id/inputs`: provide requested missing information.
- `POST /api/missions/:id/steps/:stepId/approve`: approve a specific pending action.
- `POST /api/missions/:id/cancel`: cancel a running mission.

All endpoints require authentication, ownership/tenant checks, strict request schemas, rate limits and entitlement checks. Start with request/response polling; add streaming only when it materially improves long-running work. Keep `/api/chat` temporarily as a compatibility surface while the new mission runtime is validated.

## 11. Commercial access model

The product is planned as a paid service. Account creation is mandatory; guest access is not part of the target.

Prepare a server-side entitlement boundary now, but defer payment integration until the task engine and unit economics are understood. Trial length must be configurable; seven days is the current proposal, not a hard-coded assumption. Future entitlements should cover plan, trial state, usage quotas, feature access and subscription status. The server—not the frontend—must enforce entitlements.

Never promise unlimited usage. Measure provider usage and cost per completed mission before defining prices or quotas. Keep brand name, logo, domains, emails and product copy configurable rather than embedded in business logic.

## 12. Delivery sequence

### Phase A — Foundation (this design)
- Document current state and target architecture.
- Capture/reconcile the live D1 schema and deployment bindings.
- Define contracts, state machine, security model and evaluation criteria.

### Phase B — First vertical slice
- Add modular Core files while preserving existing Worker routes.
- Implement provider interface and mock provider.
- Implement mission state machine and persistence.
- Add one deterministic tool and one narrow skill.
- Verify outputs and return a structured artifact.
- Test authorization, tenant isolation, invalid plans, tool failures, retries and cancellation.

### Phase C — Reliability and learning loop
- Add event tracing, evaluation fixtures and regression gates.
- Add user corrections and reviewed skill updates.
- Add safe memory scopes and deletion/export controls.

### Phase D — Product and commercial readiness
- Replace chat-first UI with a mission workspace.
- Add server-side entitlements and configurable trial.
- Integrate billing only after pricing and cost model validation.
- Select and launch the new brand later.

## 13. Definition of done for the first vertical slice

A user with a required account submits one practical mission. The server:
1. validates and stores the mission;
2. asks the provider for a schema-constrained plan;
3. validates the plan;
4. invokes at least one registered deterministic tool;
5. verifies the tool output against explicit criteria;
6. stores a structured artifact;
7. returns a traceable result with any limitations.

Tests must prove that unauthorized tools cannot run, malformed plans are rejected, tool failures do not falsely complete a mission, and user/organization data cannot cross tenant boundaries.

## 14. Operational constraints

- Preserve the existing account, organization, document and workspace flows.
- No production database migration or Worker deployment as part of this design-only phase.
- Use isolated branches and pull requests; no automatic merge or production rollout.
- Keep initial architecture compatible with current Cloudflare infrastructure, but verify current plan limits, quotas, data processing and region before launch. A zero-euro monthly budget is a target constraint, not a guarantee of free production capacity.
- Build and test from a mobile-friendly workflow where possible, without weakening review or release discipline.

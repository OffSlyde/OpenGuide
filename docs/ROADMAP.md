# Product and Engineering Roadmap

**Status:** Proposed sequence; no release dates promised.

## Guiding rule

Build a small, reliable mission engine before expanding the number of métiers. A feature is complete only when it is implemented, tested, reviewed, documented and understandable to its intended users.

## Phase 0 — Audit and architecture

- [x] Review current Worker, frontend, repository docs and tests.
- [x] Identify the current chat-only AI path and existing reusable services.
- [x] Document the mission-first target architecture.
- [ ] Capture and reconcile the live D1 schema with repository migrations.
- [ ] Document deployment bindings and release/rollback procedure without secrets.

**Exit criteria:** current state and safe extension points are verified.

## Phase 1 — Intelligence Core foundation

- [x] Introduce the first modular Core/runtime without removing existing routes.
- [x] Define the initial mission, step, tool, provider and verification contracts.
- [x] Implement the initial server-side mission lifecycle (planning, running, verifying, completed/failed).
- [x] Add a provider-neutral interface and deterministic mock provider.
- [x] Implement a server-owned allowlisted tool registry.
- [x] Add the deterministic low-risk math.calculate tool.
- [x] Add authenticated mission routes, per-user ownership checks, rate limits and execution bounds.
- [x] Add core and Worker-handler integration tests using disposable in-memory SQLite.

**Exit criteria:** the first arithmetic-only mission can be planned, execute a registered tool, verify its output and return a structured result. Multi-step and professional workflows remain out of scope.

## Candidate métiers

Initial candidates include automotive mechanics, secretarial and administrative assistance, general administration and user services, accounting and office management, and BTP/field work. Each skill starts with one narrow task, explicit quality criteria and an evaluation set. Secretarial workflows and a future controlled pilot are detailed in [MASTER-PLAN.md](MASTER-PLAN.md).

## Phase 2 — First métier skill and reliability

The Missions workspace and arithmetic-only vertical slice are now deployed. The next step is not to label the product as generally capable: it is to harden production behavior and build one narrow professional skill with domain-specific evaluation.

- [ ] Select one narrow métier problem with measurable success criteria.
- [ ] Package the first versioned skill and evaluation fixtures.
- [ ] Add explicit missing-information and approval states.
- [ ] Add failure handling, retry policy, cancellation and recovery.
- [ ] Record minimized mission events and verification evidence.
- [ ] Add regression gates and cost/latency measurements.

**Exit criteria:** a real target user can complete the selected task with a measured quality level.

## Phase 3 — Memory and controlled improvement

- [ ] Add scoped mission working memory.
- [ ] Add user-controlled preferences and organization knowledge.
- [ ] Add export, retention and deletion paths.
- [ ] Turn permitted feedback and recurring failures into evaluation cases.
- [ ] Require review and regression tests before skill/prompt releases.

**Exit criteria:** relevant context can improve continuity without crossing tenant boundaries or changing production behavior automatically.

## Phase 4 — Mission-first product experience

- [ ] Replace chat-first presentation with mission intake and progress.
- [ ] Show steps, status, missing inputs, approvals and deliverables.
- [ ] Preserve existing projects, documents and organization workflows.
- [ ] Test real iPhone Safari and desktop journeys.

**Exit criteria:** users can understand what the system is doing and obtain useful deliverables without needing to operate a chatbot.

## Phase 5 — Commercial readiness

- [ ] Define plan and entitlement model.
- [ ] Measure cost per successful mission and capacity limits.
- [ ] Configure trial duration (seven days currently under consideration).
- [ ] Integrate billing only after pricing and terms are approved.
- [ ] Add subscription lifecycle, cancellation, invoices and customer support flows.
- [ ] Select the final commercial brand and replace working identity through configuration.

**Exit criteria:** a sustainable paid service with transparent limits and no hidden billing.

## Release discipline

- No production migration or deployment without review, backup/rollback plan and explicit approval.
- Never claim untested functionality is working.
- Never promise unlimited usage or permanent zero-cost infrastructure.
- Preserve account security, tenant isolation and user control.
- No uncontrolled self-modification or automatic training from private conversations.

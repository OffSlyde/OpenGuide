# ERGAVO (repository OpenGuide) — Master Plan

**Document type:** Product and engineering source of truth  
**Status:** Living plan; updated 2026-12-28  
**Product name:** ERGAVO is the selected product and brand name. The GitHub repository and existing infrastructure retain their OpenGuide names; no repository, domain or service rename is implied.  
**Release dates:** None committed. Quality gates take precedence over calendar targets.

---

## 1. Product north star

Build a professional AI system that helps people and organizations complete real work across trades and office roles.

OpenGuide is not a chatbot with a collection of shortcuts. Its primary unit of value is a **mission**: a goal that the system understands, clarifies, plans, executes through authorized capabilities, verifies and turns into a useful deliverable.

The product succeeds when a person can delegate a clearly scoped piece of work, understand what the AI did, review the evidence and safely use the result.

### Non-negotiable principles

1. **Useful outcomes over message volume.** Measure successful missions and accepted deliverables.
2. **Reliability over feature count.** Every capability needs explicit limits, tests and a definition of done.
3. **Human control.** Consequential actions require appropriate permission and approval.
4. **Verifiability.** Separate facts, assumptions, generated content and independently checked results.
5. **Privacy by design.** Enforce user and organization boundaries in every read and write path.
6. **Modularity.** Skills, tools, providers and commercial identity must be replaceable.
7. **Controlled improvement.** Feedback creates evaluation cases and reviewed releases; it never rewrites production behavior autonomously.
8. **Mobile-first accessibility.** Complex workflows should remain understandable on a phone.
9. **Sustainable operation.** Measure infrastructure and model cost per successful mission before setting prices or quotas.

## 2. Product and business decisions

- An account is required; there is no guest mode.
- The hosted service is planned to be paid.
- A seven-day trial is being considered, but duration and terms are not final.
- The commercial name, logo and visual identity will be chosen later.
- Model providers must remain interchangeable.
- Billing must not be introduced before the product has demonstrated repeatable value and its operating costs are understood.
- No production launch date is promised.

## 3. Intended users and professional domains

OpenGuide should support multiple professional domains through versioned skills. These are candidate domains, not claims that the skills already exist.

### Initial candidate domains

| Domain | Example mission families | Important quality controls |
|---|---|---|
| Automotive mechanics | Identify components, explain procedures, interpret technical information, prepare diagnostic checklists and clear diagrams | Vehicle/version matching, source traceability, safety warnings, no invented torque/specification values |
| Secretarial and administrative assistance | Draft correspondence, prepare and format documents, summarize emails, write meeting minutes, organize files, schedule appointments, track follow-ups and prepare administrative records | Confidentiality, correct names/dates/recipients, source-to-summary traceability, human approval before sending or changing records |
| General administration and user services | Explain procedures, prepare case summaries, organize supporting documents and draft responses | Current official sources, clear distinction between guidance and decisions, human review for eligibility or rights |
| Accounting and office management | Reconcile structured data, perform calculations, prepare reviewable tables and draft reports | Deterministic calculations, traceable inputs, explicit assumptions, accountant review |
| BTP and field work | Quantities, site reports, document preparation, plan interpretation and intervention checklists | Units, version control, source references, safety boundaries and professional validation |

### Secretarial skill — explicit addition

Secretarial and administrative work is a first-class candidate skill, not merely a generic writing feature.

Potential workflows:
- Drafting letters, emails, notes and internal communications.
- Formatting documents from templates and supplied information.
- Preparing meeting agendas and minutes from notes or recordings where legally and appropriately supplied.
- Managing appointment proposals and calendar preparation.
- Tracking deadlines, pending files, responses and follow-up actions.
- Classifying, naming and organizing documents.
- Summarizing correspondence and extracting action items.
- Preparing tables, lists, reports and administrative dossiers.

Safety and trust requirements:
- Never send an email, letter or external message without the required user approval.
- Never silently alter an official record or shared file.
- Confirm recipients, dates, attachments and factual details before an external action.
- Respect confidentiality and organization permissions.
- Keep an audit trail for edits and external actions.
- Distinguish a draft from a sent message or completed administrative action.
- Do not use real confidential workplace data in early tests unless an appropriate privacy, security and consent process is in place.

### Future pilot testing with secretaries

The user may be able to arrange for secretaries to test OpenGuide after the product is stable enough for a controlled pilot. This is a potential validation opportunity, not a confirmed commitment or scheduled event.

Before that pilot:
1. Select a small set of frequent, low-risk secretarial tasks.
2. Define measurable acceptance criteria with the participating professionals.
3. Prepare synthetic or anonymized sample files and workflows.
4. Obtain informed participation and explain what data is collected and where it is processed.
5. Start with draft-only workflows; keep sending, filing and record-changing actions behind explicit approval.
6. Measure correctness, time saved, correction rate, usability and trust.
7. Record failures and convert them into regression tests before expanding the skill.

## 4. Target technical architecture

The existing Cloudflare Workers + D1 architecture should be extended incrementally, not replaced wholesale.

Core components:
- **Mission intake:** normalize goal, constraints, files and success criteria.
- **Orchestrator:** coordinate planning, policy checks, runtime and completion.
- **Planner:** produce typed, inspectable plans and request missing information.
- **Mission runtime:** manage states, retries, cancellation, recovery and resumability.
- **Tool registry:** server-owned, allowlisted, typed tools with permissions and limits.
- **Skills registry:** versioned métier procedures, knowledge, allowed tools and evaluation fixtures.
- **Provider adapters:** normalized text/model calls with provider-neutral contracts.
- **Memory:** scoped mission, user and organization context with retention and deletion controls.
- **Verification engine:** schema checks, deterministic calculations, source validation and domain-specific rules.
- **Artifact composer:** produce documents, spreadsheets, diagrams and structured reports.
- **Observability and evaluation:** trace mission steps, failures, latency, cost and quality.
- **Entitlements:** server-side plans, quotas and trial rules, introduced before commercial launch.

Models may propose plans and interpret outputs. They must not execute arbitrary generated code, issue unrestricted SQL, access the database directly or grant themselves permissions.

## 5. Current implementation snapshot — 2026-12-22

This section is a factual snapshot, not a release claim.

### Existing production foundations

- Cloudflare frontend Worker and API Worker.
- D1 database for accounts, sessions, profiles, organizations, projects, documents and workspace state.
- Authenticated API requests and secure session handling.
- Rate limiting and server-side AI binding.
- Workspace synchronization with an optimistic-lock token fix deployed to production.
- Existing chat endpoint remains a conversational model call, not the finished mission orchestrator.

### Merged and deployed changes

- **PR #5 — Architecture and D1 schema audit:** merged into `main`; this document and the mission-first architecture decisions are now part of the main branch.
- **PR #6 — Mission runtime:** merged into `main`; the first authenticated mission API, planner, provider adapter, arithmetic tool and additive schema are in the production-bound source.
- **PR #8 and PR #9:** their integration-test and UI work was first merged into the mission development branch. The relevant changes were then ported into **PR #10**, based directly on `main`, and merged into `main`.
- **PR #10 — Release integration:** merged into `main`; includes the Missions workspace, desktop/mobile browser tests, Worker/SQLite integration tests and the secretarial skill preview card.
- **PR #3 — UX navigation improvements:** remains open and is not included in this production release.

### Production state — 2026-12-22

- A full D1 export completed before the mission schema change.
- Migration `0003_mission_runtime.sql` was applied to the production D1 database. It creates `missions`, `mission_steps`, `mission_events` and their indexes.
- The `d1_migrations` bookkeeping table was initialized with the already-applied `0002_workspace_sync_token.sql` and the new `0003_mission_runtime.sql` entries. The original pre-existing schema still needs a proper baseline migration.
- API Worker `openguide-api` version **22** is deployed at **100% traffic**, with the existing AI, D1 and rate-limit bindings preserved.
- Frontend Worker `openguide` version **94** is deployed at **100% traffic**.
- A live browser check confirmed that the public site now displays the Missions navigation entry and the planned “Secrétariat & assistance administrative” skill card.
- The current CI run for PR #10 passed: 32 core/Worker integration tests and 4 desktop/mobile browser smoke tests. The integration database is disposable in-memory SQLite, not hosted Cloudflare D1.

### Current first vertical slice

The first production mission runtime supports one narrow arithmetic operation through the server-registered `math.calculate` tool. It validates a model-proposed plan, executes the allowlisted operation, independently verifies the result and persists mission history. The deployed UI allows authenticated users to submit a natural-language arithmetic task and review the plan, result, verification and history.

This is a real deployed technical vertical slice, not yet a general professional AI or a completed métier skill. Unsupported professional tasks are intentionally rejected. Production end-to-end testing with an authenticated user and live D1 remains to be completed.

### Isolated development preview — 2026-12-28

The following status applies only to the development branch `feat/isolated-preview-worker-origin`. It must not be read as a production release statement.

- The branch head is `5f2aa209b94cc2e7e09d504998f1845022a2ab82`.
- The latest GitHub Actions run checked for this branch, run `52266085664`, completed successfully.
- The isolated preview includes the authenticated mission runtime and two deterministic tools: `math.calculate` and `text.analyze`.
- `text.analyze` accepts non-empty text up to 20,000 characters and returns word, character, sentence and paragraph counts plus an estimated reading time. Its analysis runs locally in the Worker and its output is independently recomputed for verification.
- The preview UI exposes a dedicated text-analysis input and dynamically reports available capabilities.
- The preview does not have the `env.AI` model binding or `RESEARCH_PROVIDER` binding. Natural-language AI planning and live research therefore remain unavailable in this environment.
- This successful isolated-preview workflow does not mean the feature has been merged to `main`, deployed to production, or accepted through a real-user production test.

Production remains at the separate state described in the dated production snapshot above. No production deployment or merge is authorized by this update.

## 6. Roadmap and exit criteria

### Phase 0 — Product and repository alignment

- [x] Establish mission-first product direction.
- [x] Audit the existing Worker and D1 schema.
- [x] Document the target Core architecture.
- [x] Add this Master Plan as the central project reference.
- [ ] Reconcile the initial D1 schema and tracked migrations.
- [ ] Document deployment bindings and release/rollback procedures without secrets.

**Exit:** the documented product direction matches the code and production environment.

### Phase 1 — Stabilize the current foundation

- [x] Fix the Node.js ES module test configuration for the Worker integration suite.
- [x] Obtain green CI on the current heads of PRs #6, #8 and #9.
- [x] Review and integrate the mission runtime, Worker integration tests and Missions UI through PR #10.
- [ ] Review and integrate the separate UX improvements in PR #3.
- [ ] Complete authorization and tenant-isolation review.
- [x] Review migration 0003 in SQLite and apply it to production after a full D1 export backup.
- [ ] Rehearse future migrations against a disposable Cloudflare D1 database.
- [ ] Establish a reproducible migration ledger and sanitized schema baseline.
- [ ] Test authentication, workspace sync, documents and organization permissions.
- [ ] Perform real iPhone Safari and desktop acceptance tests.
- [x] Capture a full D1 export before applying migration 0003.
- [ ] Document a repeatable backup and rollback runbook for future releases.

**Exit:** reviewed, tested and reproducible foundation; no unresolved critical security or data-integrity issue.

### Phase 2 — First production mission runtime

- [x] Merge the Core and release integration into the production-bound main branch.
- [x] Apply the mission schema after backup.
- [x] Deploy API runtime version 22 with existing bindings preserved.
- [x] Publish frontend version 94 after API compatibility and CI checks.
- [x] Add visible arithmetic-only limitations to the Missions UI.
- [ ] Complete authenticated production smoke tests for create/list/detail/replay and cross-account isolation.
- [ ] Add monitoring and a documented rollback procedure for the deployed mission runtime.

**Exit:** authenticated users can complete the supported arithmetic mission in the deployed product, and its behavior is observable and recoverable.

### Phase 3 — Runtime maturity

- [ ] Multi-step missions with validated transitions.
- [ ] Missing-information and awaiting-approval states.
- [ ] Retry policy, idempotency, cancellation and safe recovery.
- [ ] Long-running/background task execution where justified.
- [ ] Artifact lifecycle and downloadable outputs.
- [ ] Traceable verification evidence and final mission report.
- [ ] Cost, latency and failure telemetry.
- [ ] Regression and adversarial tests.

**Exit:** the engine can safely run and recover a bounded multi-step workflow.

### Phase 4 — First professional skill

- [ ] Choose one narrow, measurable professional task.
- [ ] Create a versioned skill manifest and domain knowledge boundary.
- [ ] Register only the tools needed for that task.
- [ ] Define source requirements, verification rules and human approvals.
- [ ] Create representative evaluation cases, including edge cases and failures.
- [ ] Test with domain professionals and iterate.

**Exit:** target users can complete the selected task with measured quality and an acceptable correction rate.

### Phase 5 — Secretarial skill and pilot

- [ ] Interview potential secretary testers about repetitive, time-consuming tasks.
- [ ] Select a small set of high-frequency, low-risk workflows.
- [ ] Build draft-first correspondence, document preparation, meeting minutes and follow-up support.
- [ ] Add permissions and explicit approvals for email sending, calendar changes, filing and external communications.
- [ ] Create synthetic/anonymized test packs.
- [ ] Complete privacy, confidentiality and organization-access review.
- [ ] Run a small voluntary pilot when the product is stable.
- [ ] Measure time saved, factual accuracy, correction rate, task completion and user trust.

**Exit:** secretaries can complete selected workflows reliably, with documented limitations and safe approval boundaries.

### Phase 6 — Expand métier coverage and deliverables

- [ ] Add further skills only when each has a defined user, task, toolset and evaluation standard.
- [ ] Support reliable Word, spreadsheet, PDF, report and diagram generation.
- [ ] Add document and image understanding with source traceability.
- [ ] Add cross-skill orchestration only after individual skills are dependable.

**Exit:** multiple professional domains work through the same secure mission engine.

### Phase 7 — Memory and controlled improvement

- [ ] Mission working memory.
- [ ] User-controlled preferences and organization knowledge.
- [ ] Export, retention, correction and deletion controls.
- [ ] Feedback-to-evaluation pipeline.
- [ ] Reviewed skill and prompt releases with regression gates.

**Exit:** continuity improves without cross-account leakage or uncontrolled production learning.

### Phase 8 — Commercial readiness

- [ ] Measure cost per successful mission and capacity.
- [ ] Define subscription plans, entitlements and quotas.
- [ ] Finalize trial duration and terms.
- [ ] Integrate billing and invoices.
- [ ] Add cancellation, support and account lifecycle processes.
- [ ] Select final brand and commercial identity.
- [ ] Complete legal, privacy, security and operational readiness reviews.

**Exit:** sustainable paid service with transparent limits and support.

### Phase 9 — Ecosystem expansion

- [ ] More model providers and routing policies.
- [ ] External integrations with scoped permissions.
- [ ] Developer extension/skill interfaces.
- [ ] Additional languages and accessibility improvements.
- [ ] Organization/team workflows and governance.

**Exit:** extensible platform without compromising the reliability of the Core.

## 7. Definition of done for any feature

A feature is not complete because code has been committed or a pull request is green.

It is complete only when:
- The user problem and intended audience are clear.
- Inputs, outputs, permissions and failure modes are documented.
- Unit and integration tests cover normal and adverse cases.
- Tenant isolation and privacy implications are reviewed.
- UI states include loading, empty, success, failure and recovery where relevant.
- Accessibility and mobile behavior are checked.
- The feature is deployed to the intended environment.
- Real acceptance checks confirm the deployed behavior.
- Documentation and this roadmap are updated.

## 8. Project health and progress measurement

Do not use one percentage as a substitute for evidence. Track separate dimensions:
- Foundation and infrastructure.
- Mission runtime.
- Professional skill coverage.
- Verification quality.
- Security and privacy.
- User experience.
- Commercial readiness.

A percentage may be used as a rough planning estimate, but it must state its scope and be updated only when exit criteria are met.

Suggested product-level metrics:
- Verified mission completion rate.
- Deliverable acceptance and correction rate.
- Time to useful output.
- Failure and recovery rates.
- Verification pass/fail rate.
- Permission/approval compliance.
- Cross-tenant security test results.
- Cost and latency per successful mission.
- User-reported usefulness and trust.

## 9. Risk register

| Risk | Mitigation |
|---|---|
| Model invents facts or procedures | Source traceability, domain rules, deterministic checks and human review |
| Cross-account data exposure | Server-side ownership checks, tenant tests and least privilege |
| Incorrect external action | Draft-first behavior, confirmation and audit trail |
| Migration damages existing data | Rehearsal, verified backup, forward-only migration and rollback plan |
| Scope expands too quickly | One narrow skill at a time; exit criteria |
| Provider lock-in | Provider-neutral contract and adapter tests |
| AI costs become unsustainable | Cost telemetry, quotas and workload routing |
| Pilot exposes confidential workplace data | Synthetic/anonymized data first, consent and privacy review |
| UI implies unsupported capabilities | Explicit scope and capability messaging |

## 10. Working method

- Work in small, reviewable feature branches and pull requests.
- Keep pull requests draft until their tests and review are complete.
- Do not merge or deploy without explicit approval.
- Do not mutate production D1 without a reviewed migration, backup and rollback plan.
- Never claim untested functionality is available.
- Prefer completing one milestone well over starting several unfinished ones.
- Update this Master Plan when a meaningful decision, implementation or acceptance milestone changes.

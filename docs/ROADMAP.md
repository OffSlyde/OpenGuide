# Product and Engineering Roadmap

**Status:** Proposed sequence; no release dates promised.

## Guiding rule

Build a small, reliable mission engine before expanding the number of métiers. A feature is complete only when it is implemented, tested, reviewed, documented and understandable to its intended users.

## Verified implementation snapshot — 31 December 2026

The following foundation is implemented on the isolated preview branch. This snapshot describes code and test coverage; it is not a production-readiness or general-availability claim.

- [x] Modular mission core: provider adapters, planner, engine, service and recovery modules.
- [x] Server-owned tool registry with deterministic calculation, local text analysis and secretariat draft tools.
- [x] Persisted mission lifecycle, owner-scoped reads, idempotency, execution leases and recovery for supported missions.
- [x] Independent verification for supported deterministic tools and draft outputs.
- [x] Research mission lifecycle and evidence validation; fixtures are test-only and the public route fails closed without a real provider.
- [x] Project/document workflows, history, import/export and snapshot backup/restore foundations.
- [x] Provider-neutral text inference adapter with explicit provider and model selection, including model-capability-gated JSON-mode requests for mission planning. No live model is enabled on Preview.
- [x] Research-provider security contract and zero-cost model activation gate documented.
- [x] Initial real-model evaluation protocol documented with 14 synthetic scenarios, a 100-point rubric and explicit safety thresholds. It has not been run against a live model.
- [x] Latest CI run #701 on PR head `d91730f9dadc86602b37e45930cc6deec98b4ce2`: **208/208 automated tests passed**, **46/46 desktop/mobile browser tests passed**, zero failures.
- [x] Latest known successful isolated Preview deployment remains run #697, code commit `bc086948c38de1ecc5c7169337d02c7c0a72abc3`, version `ebe444f0-3b97-4321-ad97-e57b7136a401`. The later #701 run was documentation-only and skipped deployment.

**Current limits:** the Preview has no real AI provider, so natural-language planning and AI conversation are unavailable there. Live web research is also unavailable. Document workflows and backup/restore foundations are implemented and covered by automated desktop/mobile cases, but real-device multi-device synchronization and restore acceptance remain open. No production deployment has been performed.

## Current release blockers

1. **Real model inference at 0 EUR/month:** the adapter now requests constrained JSON mode for mission plans, but no provider/model is authorized or activated. Cloudflare documents a 10,000-Neuron daily Workers Free allocation and hard failure after the free limit; `@cf/zai-org/glm-4.7-flash` is a candidate for prompt-constrained JSON, but it is not on Cloudflare's JSON Mode supported-model list. A different model, `@cf/meta/llama-3.3-70b-instruct-fp8-fast`, is listed for JSON Mode, but its Workers Free eligibility is not verified. No single model currently meets both gates. The preview has no AI binding. The Cloudflare API reports `usage_model: standard` for the preview Worker, while the connected API scope cannot read subscriptions to reconcile the account plan. This must be resolved before activation.
2. **Live research:** the security contract is documented, but a secure DNS/IP-pinned transport must be demonstrated. If the runtime cannot guarantee a connection to a validated public IP, direct fetch remains disabled.
3. **Document reliability:** finish end-to-end import/export, history, backup/restore and multi-device behavior checks.
4. **iPhone acceptance:** verify complete user journeys and error states on the intended iPhone browser experience.
5. **Release review:** threat-model review, regression checks, recovery/rollback review and a clear testable-V1 checklist.

## Phase 0 — Audit and architecture

- [x] Review current Worker, frontend, repository docs and tests.
- [x] Identify the current chat-only AI path and existing reusable services.
- [x] Document the mission-first target architecture.
- [ ] Capture and reconcile the live D1 schema with repository migrations.
- [ ] Document deployment bindings and release/rollback procedure without secrets.

**Exit criteria:** current state and safe extension points are verified.

## Phase 1 — Intelligence Core foundation

- [x] Modular mission engine, typed server-owned tool registry and provider-neutral adapter.
- [x] Deterministic tools and independently verified draft workflows.
- [x] Unit, integration and desktop/mobile browser regression suite.
- [ ] Complete authorization and tenant-isolation review before multi-user exposure.
- [ ] Complete mission cancellation, retry and recovery review across all supported tools.

**Exit criteria:** a mission can be planned, execute a registered tool, verify its output and return a structured artifact.

## Deployment strategy — multi-environment ERGAVO

The product target is to serve organizations of different sizes through one mission-oriented core, with deployment options that match their security and operational requirements. This is an architectural direction, not a claim that these deployment modes are available today.

- **ERGAVO Cloud UE:** shared service with strict tenant isolation, EU-based hosting and processing objectives, per-organization access controls, retention settings and auditable operations.
- **ERGAVO Private:** dedicated environment for an organization, hosted in a controlled private cloud or dedicated infrastructure.
- **ERGAVO Sovereign:** customer-managed installation on its own infrastructure, with an offline/air-gapped mode where operationally required.

### Architecture requirements to preserve from the V1

- Keep the mission engine independent from any single model provider or hosting platform.
- Make storage, model inference, retrieval and integrations explicit adapters so deployment-specific implementations can be selected.
- Enforce organization and document permissions server-side before retrieval, tool execution or response generation.
- Keep tenant identifiers and authorization context attached to every mission, artifact, event and knowledge source.
- Make data location, processing location, backups, logs, support access and subprocessors explicit deployment properties.
- Support encryption, key management, audit trails, retention/deletion controls, backup/restore and controlled updates.
- Support offline operation only as a separate deployment profile with local model/runtime requirements.

### Delivery sequence

- [ ] Design tenant and authorization boundaries into the Intelligence Core.
- [x] Keep provider and storage interfaces deployment-neutral.
- [x] Request JSON mode for model-generated mission plans only when the exact adapter/model declares support; otherwise rely on prompt-constrained JSON plus server-side validation.
- [ ] Deliver Cloud UE as the first operational target, once provider, hosting and compliance choices are approved.
- [ ] Design Private deployment after the core and organization workspace are stable.
- [ ] Validate Sovereign/offline feasibility separately, including hardware sizing, model licensing, patching and security operations.

No paid AI provider, new hosting commitment or production infrastructure is to be activated without explicit approval.

## Candidate métiers

Initial candidates include automotive mechanics, secretarial and administrative assistance, general administration and user services, accounting and office management, and BTP/field work. Each skill starts with one narrow task, explicit quality criteria and an evaluation set.

## Phase 2 — First métier skill and reliability

- [x] Implement first secretariat drafts: correspondence, meeting minutes and administrative documents.
- [x] Define measurable quality criteria and an initial representative evaluation set in `docs/roadmap/ERGAVO-MODEL-EVALUATION-V1.md`. The protocol is documented but not yet run against a real model. Existing deterministic regression tests validate schemas, allowlists, recomputation and draft-only behavior, but do not yet measure real-model task quality.
- [ ] Add explicit missing-information and approval states to all future consequential workflows.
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

## Security, inference and CI update — 31 December 2026

- `docs/RESEARCH-PROVIDER-SECURITY-CONTRACT.md` defines the required protections for any future live research fetcher, including DNS resolution, public-IP validation, pinned transport, TLS, redirect revalidation and bounded responses.
- `docs/ZERO-COST-MODEL-ACTIVATION-GATE.md` defines the conditions for any V1 model activation. `docs/roadmap/ERGAVO-MODEL-EVALUATION-V1.md` defines the synthetic evaluation corpus, scoring rubric and hard safety thresholds required before accepting a real model. Cloudflare's Workers AI free allowance is 10,000 Neurons/day with requests failing after the limit on Workers Free; Workers Paid bills overage. GLM-4.7-Flash is listed among free-plan models but is not on the JSON Mode supported list; the model documented for JSON Mode has not been verified as free-plan eligible. Local development calls execute remotely and count toward usage. The preview's `standard` Worker usage model and unavailable subscription read mean the account's plan must be reconciled before any inference.
- PR CI #698 and push CI #697 both completed successfully on `bc086948c38de1ecc5c7169337d02c7c0a72abc3`: **208/208 automated tests** and **46/46 desktop/mobile browser tests**, zero failures. The push workflow also deployed the isolated Preview successfully at `https://ergavo-preview.7dwmf9z454.workers.dev`, version `ebe444f0-3b97-4321-ad97-e57b7136a401`. This is a Preview deployment only; it has no configured real AI provider.
- PR #62 remains open, draft and unmerged. The model adapters now negotiate JSON Mode explicitly and tests cover both capable and non-capable providers. No real model, live research provider, secret, billing change, paid service or production deployment has been activated.


## Validation — verrou d’activation IA (31 décembre 2026)

- Le fournisseur IA exige désormais trois éléments distincts : identifiant du fournisseur, identifiant du modèle et `MODEL_ACTIVATION_APPROVED=true`. Une liaison `AI` seule, ou des variables fournisseur/modèle sans cette approbation, laisse l’inférence désactivée.
- Validation du commit `de9847d74c2eb6f4e8cc8229d7909bc798282f02` : **212/212 tests automatisés** et **46/46 tests navigateur** réussis, zéro échec.
- Le contrôle est couvert par des tests de non-activation. Il ne valide pas encore le quota réel, la formule du compte Cloudflare ni la qualité d’un modèle en production : ces portes restent fermées.
- La PR #62 reste en brouillon. Aucun binding Workers AI, secret, modèle réel, service payant ou déploiement de production n’a été activé.


## Validation — erreurs du fournisseur IA (31 décembre 2026)

- Le traitement des erreurs du fournisseur dans le parcours de mission conserve désormais les statuts adaptés : quota `429`, réponse invalide `502`, indisponibilité `503` et délai dépassé `504`.
- Les messages retournés sont assainis et ne divulguent pas le détail interne du fournisseur.
- Commit `74ff44d6b381c06e3e19877ccb76b1e695d480fa` : GitHub Actions run #734 terminé avec succès — **213/213 tests automatisés**, **46/46 tests navigateur** (Chromium desktop et WebKit mobile), zéro échec.
- La Preview isolée a été déployée par le workflow. Cela ne constitue pas une validation sur appareil iPhone réel et n’active aucun fournisseur IA réel.
- Aucun modèle, secret, service payant ou déploiement de production n’a été activé ; la PR #62 reste en brouillon et non fusionnée.

# Product and Engineering Roadmap

**Status:** Proposed sequence; no release dates promised.

## Guiding rule

Build a small, reliable mission engine before expanding the number of métiers. A feature is complete only when it is implemented, tested, reviewed, documented and understandable to its intended users.

## Verified implementation snapshot — 28 December 2026

The following foundation is implemented on the isolated preview branch. This snapshot describes code and test coverage; it is not a production-readiness or general-availability claim.

- [x] Modular mission core: provider adapters, planner, engine, service and recovery modules.
- [x] Server-owned tool registry with deterministic `math.calculate` and local `text.analyze` tools.
- [x] Persisted mission lifecycle, owner-scoped reads, idempotency, execution leases and recovery for supported arithmetic missions.
- [x] Independent verification for the supported deterministic tools.
- [x] Authenticated, owner-scoped approval-record storage and decision endpoints, with expiry, action fingerprint integrity checks and audit events.
- [x] Unit, integration and desktop/mobile browser smoke tests; latest tested commit: `5b4003dbe94833289aebfae2bf67d1ae66dda21c`.
- [x] Isolated Cloudflare preview deployed from that exact commit; no production deployment was performed.

**Current limits:** the preview has no AI provider binding, so natural-language planning and AI conversation are unavailable there. The supported local text-analysis path does not require AI. Approval storage/routes are only a foundation: no execution path creates approval requests or resumes an approved mission. Organization-level tenant boundaries, real professional skills, and production readiness remain incomplete.

**Next engineering priorities:** (1) test the authenticated account and local text-analysis journey in the preview; (2) define and implement a narrow first professional skill with evaluation fixtures; (3) only then connect a provider-neutral AI runtime after explicit provider/cost approval; (4) complete end-to-end approval gating before adding any write or external-action tool.

## Phase 0 — Audit and architecture

- [x] Review current Worker, frontend, repository docs and tests.
- [x] Identify the current chat-only AI path and existing reusable services.
- [x] Document the mission-first target architecture.
- [ ] Capture and reconcile the live D1 schema with repository migrations.
- [ ] Document deployment bindings and release/rollback procedure without secrets.

**Exit criteria:** current state and safe extension points are verified.

## Phase 1 — Intelligence Core foundation

- [ ] Introduce modular Core/orchestrator code without breaking existing routes.
- [ ] Define mission, step, tool, skill, provider and verification contracts.
- [ ] Implement a server-side mission state machine.
- [ ] Add a provider-neutral interface and deterministic mock provider.
- [ ] Implement a server-owned typed tool registry.
- [ ] Add one deterministic low-risk tool.
- [ ] Add authorization, tenant isolation and execution limits.
- [ ] Add unit and integration tests.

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
- Treat offline operation as a separate deployment profile with local model/runtime requirements; do not imply that it is achieved merely by putting the web app on an intranet.

### Delivery sequence

- [ ] Design tenant and authorization boundaries into the Intelligence Core.
- [ ] Keep provider and storage interfaces deployment-neutral.
- [ ] Deliver Cloud UE as the first operational target, once provider, hosting and compliance choices are approved.
- [ ] Design Private deployment after the core and organization workspace are stable.
- [ ] Validate Sovereign/offline feasibility separately, including hardware sizing, model licensing, patching and security operations.

No paid AI provider, new hosting commitment or production infrastructure is to be activated without explicit approval.

## Candidate métiers

Initial candidates include automotive mechanics, secretarial and administrative assistance, general administration and user services, accounting and office management, and BTP/field work. Each skill starts with one narrow task, explicit quality criteria and an evaluation set. Secretarial workflows and a future controlled pilot are detailed in [MASTER-PLAN.md](MASTER-PLAN.md).

## Phase 2 — First métier skill and reliability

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


## ERGAVO V1 — état vérifié au 30 décembre 2026

- **Intelligence Core :** moteur de missions, registre d'outils, validation, vérification, idempotence et reprise sont implémentés sur la branche de travail. Les parcours couverts comprennent calculs, analyse de texte et brouillons de correspondance.
- **Fournisseur IA :** adaptateurs découplés et durcis ; sélection explicite du fournisseur et du modèle. Aucun fournisseur réel n'est activé sur la Preview.
- **Recherche :** pipeline d'évidence et cycle de mission testés avec fournisseur de fixtures. La route publique refuse les fixtures et reste indisponible tant qu'un adaptateur de recherche réel, sûr et compatible avec le budget n'est pas conçu.
- **Documents et espace :** projets, documents, historique, import/export et sauvegarde/restauration sont présents ; la validation complète des parcours et de la synchronisation multi-appareils reste à terminer.
- **Qualité :** GitHub Actions #614 : 182 tests sur 182 réussis, y compris les tests navigateur ordinateur/mobile. La Preview isolée a été déployée avec succès sur une base de test, sans fournisseur IA.
- **À faire avant la V1 testable :** choisir et valider un fournisseur réellement utilisable à 0 €/mois ; terminer les parcours métier prioritaires et documentaires ; vérifier sécurité, synchronisation, ergonomie iPhone et gestion des erreurs ; réaliser une revue de sortie complète.
- **Limites de livraison :** PR #62 encore en brouillon, non fusionnée. Pas de déploiement de production, pas de dépense et pas d'activation de fournisseur sans accord explicite.



## Secretarial meeting-minutes draft — 30 December 2026
- Added `backend/skills/secretariat/meeting-minutes.mjs`: deterministic meeting-minutes draft generation from explicitly supplied facts.
- Covers participants, topics, decisions, action items, owners, due dates and next meeting; missing information remains visibly marked.
- Enforces field allowlists, bounded text/list sizes and structured action-item validation.
- Output is a draft, requires human review and performs no external action.
- Added five focused tests in `tests/core/secretariat-meeting-minutes.test.mjs`.
- GitHub Actions push run #620 passed the mission-engine test suite and desktop/mobile browser smoke tests: **187/187 tests passed, zero failures**.
- The skill is not yet registered in the mission engine or planner; end-to-end natural-language invocation is still a release gate. Isolated Preview deployment was still running at the last status check.
- Commits: `d287993743e1736893df502dbdc29b51ce7a71e4` (skill), `8435c9362f162230e017b261fd31a1839eb23308` (tests).


## Meeting-minutes mission integration — 30 December 2026
- Registered `secretariat.meeting-minutes.draft` in the mission engine and exposed it in the public tool registry.
- Added strict single-step plan validation, bounded skill input validation, deterministic execution and independent exact-output verification.
- Updated the mission planner contract so it can propose meeting-minutes plans using only supplied facts.
- Updated the unsupported-action response to describe the newly supported meeting-minutes capability.
- Added mission-engine tests for tool registration, validation, execution, input resolution and tamper detection, plus a mission-service end-to-end test for persistence and verification.
- Validation is pending for the integration commits; the previous 187/187 result applies to the standalone skill before mission-engine integration.
- Commits: engine `203f875b28e73b63b306635285baa0eed9849fd4`, planner `285161a83bf505c1083e7869bd81b6a9cf475d0a`, engine tests `3291940cf917f50455afe1d4669d9276a416aa7e`, mission E2E `4d7912aef7953a140478e50af8bea6797b82cf9a`, user-facing capability text/test `da2dbef458d05a38984b7bc38b970999d6639d5b` and `4f85503270f181c5b121d1458a09f92fe30fc691`.


## Administrative document drafting — 30 December 2026
- Added `backend/skills/secretariat/administrative-document.mjs` for administrative notes, document requests, document transmissions and follow-up drafts.
- Inputs are strictly allowlisted and bounded; supplied facts are preserved without inventing dates, references or supporting details.
- Missing information is listed explicitly. Every result remains a draft, requires human review, performs no external action and carries a warning that legal/regulatory requirements and supporting documents must be checked.
- Added six focused standalone tests and registered `secretariat.administrative-document.draft` in the mission engine with single-step plan validation and independent exact-output verification.
- Exposed the tool in the mission planner and added mission-engine plus end-to-end mission-service tests.
- Commits: skill `25dc6bf8f702bb9c1ce79bcee9a5a813f7c7d198`; standalone tests `b90f3441bf016d76890b794c511f153d5d31a9f7`; engine `a145e4913f08472e72c49ea06a92d4319f043956`; planner `56ff02da4efe9bcbd3a6ebab5821cd616aa5c18f`; engine tests `70df8cf8924fa9cce47816574b1d9f3a4916f4cc`; mission-service E2E `cf550d6ad54e8e9537862c4e0ec2d499a5430144`.
- CI run #633 exposed a syntax error in the meeting-minutes planner prompt. The invalid escaping was corrected in commit `22082c69df3d9a9675772e68f35503e6c1941f8c`. The failure is not counted as a pass; automated validation of the corrected and subsequent administrative-document commits is still pending.


## Correction du contrôle CI des missions Worker — 30 décembre 2026
- Le run PR #648 a exécuté 199 tests : 186 réussis, 13 en échec.
- Deux causes ont été identifiées dans les tests : les attentes de la liste de capacités n'avaient pas été mises à jour après l'ajout des deux outils du secrétariat ; le prompt système du planner dépassait la limite de 4 000 caractères imposée par le contrat fournisseur, provoquant un refus avant l'appel du modèle simulé.
- Le plafond du prompt système est maintenant de 8 000 caractères, toujours borné, avec un test de limite à 8 000/8 001 caractères.
- Les attentes du test Worker couvrent maintenant les cinq outils enregistrés et utilisent les identifiants de capacité plutôt que des positions fragiles.
- Commits de correction : `b408a9093da7a6fd49419ed3fd8defb5731ae069`, `bcc0f723802d8f23b88181750ec12cc58381725e`, `ef775b32197c948f4fe235eae80b5fda805003a7`.
- Le nouveau run CI n'est pas encore visible ; aucun résultat positif n'est revendiqué à ce stade.


## Validation update — 30 December 2026

- The latest branch head `b08e1881d3edfc43207b8dca2e60e06d796ac811` passed both GitHub Actions runs #659 (push) and #660 (pull request).
- Each run completed **202/202 automated tests** and **46/46 desktop/mobile browser tests**, with zero failures.
- Run #659 also completed the isolated Cloudflare Preview deployment successfully. The deployed Preview version was `676e2601-9a74-4c33-bd65-79c75db41b9c`; run #660 skipped deployment because the push run already deployed the same commit.
- The mission engine now includes deterministic administrative-document and meeting-minutes drafting alongside the previously integrated capabilities. Both remain draft-only, use supplied facts, require human review and perform no external action.
- This validation confirms the tested code and browser smoke suite only. It does not validate live model inference, live web research, production data migration, complete document restore/synchronization, or final iPhone acceptance.
- PR #62 remains open, draft and unmerged. No production deployment, paid provider, billing change or model activation was performed.


## Validation update — 30 December 2026 (latest security-test commit)

- Commit `1589d6269d8853a6ab37afcfae46f4d8d9266e33` adds regression coverage for abbreviated and mixed-radix IPv4 loopback spellings, IPv6 loopback, and local hostnames with trailing DNS root dots.
- GitHub Actions push run #668 passed **206/206 automated tests** and **46/46 desktop/mobile browser tests**, with zero failures.
- Run #668 also deployed the isolated Cloudflare Preview successfully. This confirms deployment of the test commit to the isolated Preview only; it is not a production deployment.
- The URL schema checks remain a first-line input validation only. A real research fetch adapter still requires DNS resolution and rejection of private/reserved IP answers, redirect revalidation, bounded response handling and source-content validation before live research can be enabled.
- Live model inference and live web research remain unavailable on this Preview. No provider, paid service, secret, billing change or production deployment was activated.
- PR #62 remains open, draft and unmerged.


## Recherche en direct — contrat de sécurité documenté (31 décembre 2026)

- Ajout de `docs/RESEARCH-PROVIDER-SECURITY-CONTRACT.md` dans le commit `2e2c11f084960268d90409295d4af85112a7ee7a`.
- Le document sépare découverte, validation de destination/transport et extraction de preuves ; il interdit de considérer une URL candidate comme une autorisation de fetch.
- Il définit les barrières SSRF requises : résolution DNS, rejet de toute réponse privée/réservée, connexion épinglée à une IP validée avec TLS authentifié, redirections manuelles revalidées, limites de temps et de taille.
- Point de décision : une résolution DNS préalable suivie d'un `fetch(hostname)` non épinglé n'est pas considérée suffisante contre le DNS rebinding. Si l'environnement ne permet pas de garantir le pinning réseau, le fetch direct doit rester désactivé.
- Le document définit les tests négatifs obligatoires et confirme que le pipeline actuel n'effectue aucun accès réseau ; les fixtures restent réservées aux tests.
- La CI du commit documentaire doit encore être confirmée. Aucun fournisseur, service externe, secret, dépense ou déploiement de production n'a été activé.

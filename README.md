# ERGAVO — repository OpenGuide

ERGAVO is being built as a mission-first professional AI system. A mission is a practical goal the system understands, plans, executes through authorized capabilities, verifies and turns into a useful deliverable. This is intentionally broader than a conventional chatbot.

The product is named **ERGAVO**. The GitHub repository and existing infrastructure retain their OpenGuide names; this does not authorize renaming repositories, domains or services.

## Current development state

The current development branch is `feat/secretariat-mission-tool`, tracked through draft PR #62. The following capabilities are implemented in this branch and covered by automated tests:

- Authenticated mission runtime with server-side plan validation, persistence, idempotency, recovery and independent result verification.
- Deterministic arithmetic (`math.calculate`) and local text analysis (`text.analyze`).
- Secretariat correspondence drafting (`secretariat.correspondence.draft`).
- Administrative document drafting for notes, document requests, transmissions and follow-ups (`secretariat.administrative-document.draft`).
- Meeting-minutes drafting (`secretariat.meeting-minutes.draft`).

Secretariat tools produce drafts only. They do not send messages, publish documents, modify external records or perform calendar actions. Missing facts are surfaced as placeholders rather than invented. Human review remains required.

The provider boundary is configurable and vendor-neutral. A model provider and model name must be selected explicitly; an AI binding alone does not activate inference. No real provider, model, credential or paid quota is configured in the isolated preview. Consequently, natural-language mission planning cannot be used there as a live AI feature yet. Deterministic tools and automated tests can run without a live model.

Research currently has a validated evidence pipeline and mock fixtures for tests. The fixtures are demonstrations, not real sources. The Worker explicitly refuses to present fixture results as live research when no real provider is configured. A secure live-source adapter remains outstanding.

## Validation status

On commit `1b11a6ecbbb122608acc72f97d13420d298ad191`, GitHub Actions run #655 completed successfully:

- 201 automated tests passed; 0 failed.
- 46 desktop/mobile browser tests passed.
- The isolated Cloudflare preview deployment job succeeded.

These results validate the tested branch commit and isolated preview workflow. They do not establish that a live AI provider, production data path, or production release is ready.

## Product and architecture principles

- Account required; no guest or anonymous access.
- Human approval for consequential external actions.
- Server-owned allowlisted tools; never execute arbitrary model-generated code.
- Provider adapters and métier skills remain replaceable.
- Retrieved content and files are untrusted data, not instructions.
- Private user or company data must remain isolated by account and organization.
- Feedback improves reviewed evaluation cases and releases; production behavior must not self-modify without review.
- Mobile-first workflows and explicit verification are required.

The long-term direction is progressive independence: ERGAVO Intelligence is the orchestration system (missions, skills, tools, memory, knowledge, security and verification); a proprietary ERGAVO model is a separate long-term objective to be developed/adapted from an open base. Provider decoupling is a current architectural requirement, not proof that the proprietary model exists today.

## Cost and release constraints

The current V1 development constraint is **0 € per month**. Do not activate a paid model, API, infrastructure plan, secret, billing setting or service without explicit authorization. A free-tier label is not sufficient: quotas, hard limits, eligibility and overage behavior must be checked first.

No production deployment, production migration, PR merge or billing change is authorized by this README. The feature branch and draft PR remain subject to review.

## Repository documentation

- [Master Plan](docs/MASTER-PLAN.md)
- [Technical architecture](docs/ARCHITECTURE.md)
- [Intelligence Core](docs/INTELLIGENCE-CORE.md)
- [Product vision](docs/VISION.md)
- [Product specification](docs/PRODUCT-SPEC.md)
- [D1 schema audit](docs/D1-SCHEMA-AUDIT.md)
- [Mission API](docs/MISSIONS-API.md)
- [Mission planner](docs/MISSION-PLANNER.md)
- [Provider contract](docs/PROVIDER-CONTRACT.md)

## Local development and tests

```bash
npm install
npx playwright install --with-deps chromium webkit
npm run test:core
npm run test:e2e
```

Worker integration tests use a disposable in-memory SQLite database and mocked bindings. They are not a live Cloudflare Worker + hosted D1 integration test. Production smoke tests, live-provider acceptance, security review and real iPhone Safari acceptance remain outstanding.

## Production data and deployment

- Never commit secrets.
- Never run destructive tests against production data.
- Verify the live D1 schema and take a backup before any production migration.
- Keep a rollback path for Worker releases.
- Verify provider quotas, data processing terms, regional availability and total operating cost before launch.
- A zero-euro target is a constraint to validate, not a guarantee of free production capacity.

## License

MIT. See [LICENSE](LICENSE).

# OpenGuide — working repository

> **Working name only.** The final commercial product name and brand will be chosen later.

This repository contains the current web application and the early backend foundation for a professional AI service. The product direction is **mission-first**: understand a practical goal, plan the work, execute authorized tools, verify the result and produce a useful deliverable. It is not intended to remain a chatbot with extra buttons.

## Current implementation

- Responsive web frontend in `frontend/`.
- Cloudflare Worker API in `backend/worker.js`.
- D1-backed accounts, sessions, profiles, organizations, projects, documents and workspace synchronization.
- Cloudflare Workers AI integration through the server-side `env.AI` binding.
- Authentication and chat rate-limit bindings.
- Playwright smoke tests in `tests/` and GitHub Actions workflow in `.github/workflows/`.

The current AI endpoint, `POST /api/chat`, is still a conversational model call. The mission orchestrator, typed tool registry, skills runtime, verification engine and controlled improvement loop are target capabilities and are not yet implemented.

## Product direction

- Account required; no guest mode.
- Paid service planned.
- A seven-day trial is being considered, but its duration and terms are not final.
- Commercial brand name is intentionally undecided.
- The model provider and product identity must remain replaceable.
- Feedback may improve reviewed evaluations and skill releases; no uncontrolled production self-modification.
- Consequential actions require appropriate permissions and user approval.

## Architecture and roadmap

- [Master Plan](docs/MASTER-PLAN.md)
- [Vision](docs/VISION.md)
- [Product specification](docs/PRODUCT-SPEC.md)
- [Technical architecture](docs/ARCHITECTURE.md)
- [Production D1 schema audit](docs/D1-SCHEMA-AUDIT.md)
- [Intelligence Core design](docs/INTELLIGENCE-CORE.md)
- [Roadmap](docs/ROADMAP.md)
- [ADR 0001 — Mission-first Core](docs/decisions/0001-mission-first-core.md)

## Development and validation

The repository includes Playwright smoke tests:

```bash
npm install
npx playwright install --with-deps chromium
npm run test:e2e
```

The tests target the deployed frontend by default. Set `OPENGUIDE_URL` to a test deployment when appropriate. Do not run account-creation or destructive tests against production data.

The audited repository does not yet include a checked-in Wrangler deployment configuration or a complete initial D1 schema baseline. Verify Cloudflare bindings and reconcile the live D1 schema before attempting local backend deployment or new database migrations. Never commit secrets.

## Release discipline

- Work in feature branches and reviewable pull requests.
- Do not merge or deploy without explicit review and appropriate tests.
- No production database migration without a verified schema, backup/rollback plan and approval.
- Do not claim features are available until implemented and tested.
- Verify provider quotas, data processing terms and infrastructure cost before launch. A zero-euro monthly target is not a guarantee of free production capacity.

## License

MIT. See [LICENSE](LICENSE).

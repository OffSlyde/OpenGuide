# OpenGuide — working repository

> **Working name only.** The final commercial product name and brand will be chosen later.

OpenGuide is being developed as a mission-first professional AI system. Its goal is to help people complete real work: understand a task, plan it, use authorized tools, verify results and produce a useful deliverable. The long-term product is broader than the current prototype.

## Current implementation

- Responsive frontend with required user accounts and authenticated workspace.
- Cloudflare Worker API with D1-backed accounts, sessions, profiles, organizations, projects, documents and workspace synchronization.
- Existing conversational assistant through `POST /api/chat`.
- First mission runtime through `POST /api/missions`, `GET /api/missions` and `GET /api/missions/:id`.
- Server-owned tool registry currently exposes only `math.calculate`.
- Natural-language mission planning, strict plan validation, one-step arithmetic execution, independent result verification and mission history.
- Missions workspace in the frontend, including plan, result, verification state and recent history.
- Rate limiting, authenticated access and per-user mission isolation.

**Important limitation:** the current mission runtime supports one simple arithmetic operation only. Unsupported professional tasks are rejected. The deployed Missions workspace is a technical vertical slice, not yet a general professional assistant or a completed métier skill.

The public Compétences métiers page includes a planned **Secrétariat & assistance administrative** domain. This is a roadmap preview only; the secretarial skill is not yet implemented.

## Product direction

- Account required; no guest mode.
- Paid hosted service planned; a seven-day trial is being considered but is not final.
- Commercial brand name is intentionally undecided.
- Model provider and product identity must remain replaceable.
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
- [Missions API](docs/MISSIONS-API.md)
- [Mission planner](docs/MISSION-PLANNER.md)
- [Provider contract](docs/PROVIDER-CONTRACT.md)

## Development and validation

Install dependencies and browser engines:

```bash
npm install
npx playwright install --with-deps chromium webkit
```

Run the core and Worker integration suites:

```bash
npm run test:core
```

Run desktop and mobile browser smoke tests:

```bash
npm run test:e2e
```

The Worker integration tests use a disposable in-memory SQLite database and a mocked Workers AI binding. They are not a live Cloudflare Worker + hosted D1 integration test. Production smoke tests and real iPhone Safari acceptance remain outstanding.

## Production and data migrations

- Production uses Cloudflare Workers and a D1 database in the EU.
- Mission schema migration `0003_mission_runtime.sql` has been applied to production after a full D1 export.
- The `d1_migrations` bookkeeping table records the previously applied workspace-sync migration and the mission runtime migration.
- The original pre-existing D1 schema still needs a complete, checked-in baseline migration.
- The repository does not yet contain a complete Wrangler deployment configuration. Verify Worker bindings and the live schema before changing deployment infrastructure.
- Never commit secrets or run destructive tests against production data.

## Release discipline

- Work in feature branches and reviewable pull requests.
- Do not claim a feature is available until it is deployed and tested.
- No production database migration without a verified schema and backup.
- Keep a rollback path for Worker releases and document data migration consequences.
- Verify provider quotas, data processing terms and infrastructure cost before launch. A zero-euro monthly target is not a guarantee of free production capacity.

## License

MIT. See [LICENSE](LICENSE).

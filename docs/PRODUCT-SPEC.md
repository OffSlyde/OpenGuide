# Product Specification

**Status:** Target product direction; detailed scope will evolve as the Core is implemented.

## 1. Product summary

A professional AI service that completes practical missions. It is not designed around open-ended chat as its primary function. Users describe an outcome; the system clarifies essential information, plans, executes authorized steps, verifies results and produces deliverables.

The final commercial name is undecided.

## 2. Target users

Workers, professionals, freelancers, small businesses and organizations that need practical assistance across trades and office work. Initial candidate domains include mechanics, secretarial and administrative assistance, general administration, accounting and BTP.

## 3. Primary product object: mission

A mission contains:
- a goal and user constraints;
- required inputs and missing information;
- a versioned skill, when applicable;
- a structured execution plan;
- steps, tools and approval requirements;
- verification criteria and evidence;
- outputs/artifacts and a final report;
- status, timestamps and a traceable history.

A conversation may help create or refine a mission, but is not itself the unit of completion.

## 4. Core capabilities

### Must build

- Mandatory account authentication.
- Mission creation and explicit lifecycle/state.
- Structured planning and validation.
- Server-owned registry of typed, permissioned tools.
- Provider-neutral model adapter.
- Deterministic output verification.
- Structured deliverables and mission history.
- Clear uncertainty, assumptions, errors and approval requests.
- Tenant isolation for personal and organization data.
- Evaluation fixtures and regression tests.

### Later, after the first vertical slice

- Versioned skills for multiple métiers.
- Scoped user and organization memory.
- Resumable long-running missions and background execution.
- Document and image understanding.
- External integrations with approval and audit.
- Controlled feedback-to-evaluation improvement loop.
- Server-side entitlements, configurable trial and billing.

## 5. Mission lifecycle

Initial states: draft, planning, needs_input, ready, running, awaiting_approval, verifying, completed, failed and cancelled. Transitions are validated server-side and every step has a typed status and recorded outcome.

## 6. First vertical slice

Choose one narrow, low-risk professional task. The first implementation must:
1. authenticate and authorize the user;
2. store a mission;
3. generate and validate a structured plan;
4. invoke at least one registered deterministic tool;
5. verify its output;
6. store a structured artifact;
7. return a traceable result with limitations.

Do not start with consequential external actions or arbitrary code execution.

## 7. UX

- The main action is “accomplish a task” rather than “start chatting”.
- Show mission progress, current step, required inputs and deliverables.
- Ask only for essential missing information.
- Make approvals and irreversible actions explicit.
- Keep advanced details accessible without overwhelming beginners.
- Design mobile-first and provide clear recovery when a mission fails.

## 8. Privacy and security

- Account required; no guest access.
- Enforce user and organization access on every server route.
- Treat model plans, uploaded files and tool outputs as untrusted.
- Never execute generated code or generated SQL.
- Keep sensitive actions behind confirmation and permission checks.
- Define retention, export and deletion before expanding memory.
- Do not train on private user content by default.
- Do not let production feedback modify model behavior without review and tests.

## 9. Commercial model

The service is planned as paid. A seven-day trial is under consideration, not a finalized promise. Trial duration, plan limits and billing rules must be configurable and enforced server-side. No payment integration should precede measurement of cost per successful mission and a sustainable pricing model.

## 10. Product metrics

Primary:
- verified mission completion rate.

Secondary:
- user acceptance/correction rate;
- verification failure rate;
- time to useful deliverable;
- recoverable failure rate;
- repeat use;
- cost and latency per completed mission;
- safety and tenant-isolation test results.

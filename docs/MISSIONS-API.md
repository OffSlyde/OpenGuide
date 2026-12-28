# Missions API — first natural-language vertical slice

This API demonstrates an authenticated mission lifecycle: accept a task, ask a text-only provider for a proposed plan, validate that plan against a server-owned tool registry, execute the registered tool, independently verify its result, and persist the mission and event history.

The current scope is intentionally narrow. The current allowlist contains `math.calculate` and `text.analyze`. The latter performs bounded local text statistics without sending the supplied text to an AI provider. This is not yet a general professional task agent.

## Authentication

All routes require an existing OpenGuide session cookie. Guest access is not supported. Mission reads are scoped to the authenticated user.

## Create a mission from natural language

`POST /api/missions`

Headers:
- `Content-Type: application/json`
- Optional `Idempotency-Key`: 1–128 characters from `A-Z a-z 0-9 . _ : -`.

Body:

```json
{
  "task": "Calcule 12 multiplié par 8"
}
```

The server selects the provider and model from its own configuration. Provider output is untrusted text: it must be strict JSON and pass the server's plan validator. The model cannot select arbitrary tools, execute code, access D1, or call external services. The current allowlist contains `math.calculate` and `text.analyze`.

The validated plan is persisted with a server-generated step ID. The runtime executes the registered arithmetic operation, recomputes the expected value independently, and persists the result, verification record and lifecycle events.

A task that cannot be represented by one supported arithmetic operation returns HTTP 422 without creating a mission. A provider outage returns HTTP 503 without creating a mission.

## Create a structured arithmetic mission

The previous structured request remains supported:

```json
{
  "title": "Calculer le total",
  "input": {
    "operation": "multiply",
    "left": 12,
    "right": 8
  }
}
```

Allowed operations: `add`, `subtract`, `multiply`, `divide`.

Operands must be finite numbers between -1,000,000 and 1,000,000. Division by zero and non-finite results are rejected. The tool identifier is selected by the server and is not accepted from the client.

## Create a local text-analysis mission

`POST /api/missions`

Headers:
- `Content-Type: application/json`
- Optional `Idempotency-Key` with the same format as above.

Body:

```json
{
  "toolId": "text.analyze",
  "input": {
    "text": "Paste the text to analyze here."
  }
}
```

This explicit tool request bypasses the natural-language planner and does not call an AI provider. The text is processed by the registered local tool and is limited to 20,000 characters. The result contains word count, Unicode character count, non-whitespace character count, sentence count, paragraph count and estimated reading time at 200 words per minute. The verifier independently recalculates the statistics before the mission is marked completed.

The route requires authentication, persists the mission and its events, and supports idempotent retries. The request body is bounded to accommodate JSON-escaped text up to the tool's character limit.

## Idempotency

If an idempotency key is reused for the same natural-language task, the original mission is returned. Reusing the key with a different task returns HTTP 409. Structured arithmetic requests retain payload comparison using their title and input. Text-analysis requests compare the supplied text.

## List missions

`GET /api/missions`

Returns the latest 50 missions owned by the authenticated user. This list is intentionally compact and does not include full plans or event histories.

## Read one mission

`GET /api/missions/{missionId}`

Returns the plan, input, result, verification, step and event history. A mission belonging to another user is indistinguishable from a missing mission and returns HTTP 404.

## Human approval requests (foundation only)

The Worker also exposes two authenticated owner-scoped routes for approval records:

- `GET /api/missions/approvals/pending`: lists up to 50 unexpired pending approvals belonging to the current user.
- `POST /api/missions/{missionId}/approvals/{approvalId}/decision`: accepts exactly `{"decision":"approved"}` or `{"decision":"rejected"}`.

The server derives the decision actor from the authenticated session. A decision is one-time, checks expiry and validates the stored action fingerprint against its persisted action payload. Rejection cancels the paused mission; expiry also cancels it. Decisions and their mission events are persisted together.

**Important limitation:** this is storage and decision infrastructure only. No currently registered tool has a high-risk write, external-action or communication capability, and no execution path creates approval requests or resumes an approved mission. An approval response therefore does not execute an action. The existing tools remain low-risk calculation and local text analysis. Do not treat this foundation as an end-to-end approval workflow.

## Lifecycle

The initial implementation persists these transitions:

`planning → running → verifying → completed`

Runtime errors are recorded as `failed`. The schema reserves additional states for future user-input and approval workflows. Approval request storage and decision routes exist as a foundation, but execution gating and resumption after approval are not implemented.

## Deployment prerequisite

Apply `migrations/0003_mission_runtime.sql` to a disposable or non-production test database before exercising the API. It has not been applied to the production D1 database. Do not deploy the Worker before the migration is reviewed, tested and approved.

## Current limitations

- Natural-language planning is provider-backed but limited to one arithmetic step.
- Unsupported tasks are rejected; there is no fallback to arbitrary tool execution.
- Execution is synchronous within the request.
- No background queue, multi-step execution, general professional skills, or end-to-end human approval flow is included yet. The current UI does not create or display approval requests.
- Provider errors are surfaced as a generic service-unavailable result; raw provider output is not returned to the user.

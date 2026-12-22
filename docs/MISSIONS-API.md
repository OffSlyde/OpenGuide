# Missions API — first natural-language vertical slice

This API is the first deployed mission workflow in OpenGuide. It accepts a task, asks a text-only provider for a proposed plan, validates that plan against a server-owned tool registry, executes the registered tool, independently verifies its result, and persists the mission and event history.

The current scope is intentionally narrow. Only one arithmetic step using `math.calculate` is supported. This is not yet a general professional task agent.

## Authentication and ownership

All routes require an existing OpenGuide session cookie. Guest access is not supported. Mission list and detail reads are scoped to the authenticated user. A mission belonging to another user is indistinguishable from a missing mission and returns HTTP 404.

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

The server selects the provider and model from its own configuration. Provider output is untrusted text: it must be strict JSON and pass the server's plan validator. The model cannot select arbitrary tools, execute code, access D1, or call external services. The current allowlist contains only `math.calculate`.

The validated plan is persisted with a server-generated step ID. The runtime executes the registered arithmetic operation, recomputes the expected value independently, and persists the result, verification record and lifecycle events.

A task that cannot be represented by one supported arithmetic operation returns HTTP 422 without creating a mission. A provider outage returns HTTP 503 without creating a mission.

## Create a structured arithmetic mission

The structured request remains supported:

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

## Idempotency

If an idempotency key is reused for the same natural-language task, the original mission is returned. Reusing the key with a different task returns HTTP 409. Structured requests retain payload comparison using their title and arithmetic input.

## List missions

`GET /api/missions`

Returns the latest 50 missions owned by the authenticated user. This list is intentionally compact and does not include full plans or event histories.

## Read one mission

`GET /api/missions/{missionId}`

Returns the plan, input, result, verification, step and event history.

## Lifecycle

The implemented synchronous path persists these transitions:

`planning → running → verifying → completed`

Runtime errors are recorded as `failed`. The schema reserves additional states for future user-input and approval workflows; those states are not implemented in this slice.

## User interface

The authenticated Missions workspace lets a user submit a natural-language task, inspect the proposed plan and arithmetic inputs, review the result and verification status, and reopen recent mission history. It clearly states that only a single arithmetic operation is currently supported.

## Production and validation status

- Migration `migrations/0003_mission_runtime.sql` has been applied to the production D1 database after a full D1 export backup.
- The API Worker mission runtime and frontend Missions workspace have been deployed.
- The release CI passed core tests, Worker-handler integration tests using disposable in-memory SQLite, and desktop Chromium/mobile WebKit browser smoke tests.
- These integration tests do not exercise hosted production D1. An authenticated production smoke test for create/list/detail/replay and cross-account isolation remains outstanding.

## Current limitations

- Natural-language planning is provider-backed but limited to one arithmetic step.
- Unsupported tasks are rejected; there is no fallback to arbitrary tool execution.
- Execution is synchronous within the request.
- No multi-step execution, background queue, general professional skills, or human approval flow is included yet.
- Provider errors are surfaced as a generic service-unavailable result; raw provider output is not returned to the user.

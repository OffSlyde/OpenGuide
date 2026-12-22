# Provider contract

The mission runtime uses a provider adapter boundary so model vendors can be replaced without changing mission orchestration.

## Current contract

A provider implements:

- `id`: stable adapter identifier.
- `model`: configured model identifier.
- `generateText({ system, prompt, maxTokens?, temperature? })`: returns `{ text, provider, model }`.

The current adapters are:

- `createMockProvider()` for deterministic tests.
- `createCloudflareAiProvider(env)` for the existing Workers AI binding.

## Planner integration boundary

`backend/core/mission-planner.mjs` now requests a JSON mission proposal from any provider implementing this contract. The proposal is parsed strictly and passed to `validateMissionPlan`. The current planner accepts exactly one arithmetic step using `math.calculate`; it rejects unknown tools, invalid inputs, unexpected fields, malformed JSON and multi-step plans.

The planner returns a validated proposal only. It does not execute tools, access D1, or create a mission. It is not yet connected to the public missions API.

## Security boundary

Provider output is untrusted text. The adapter exposes no tool registry, tool execution, database, or mission mutation capability. Model-generated tool names or arguments are never executed directly. Security relies on strict parsing, exact field validation, the server-side allowlist, and independent verification—not on prompt compliance.

## Limits

Provider selection is server configuration, never a user-controlled request field. Provider calls need explicit timeout, retry, cost, and telemetry policies before being used in production mission flows. The current planner is deliberately narrow and does not represent a general professional task planner.

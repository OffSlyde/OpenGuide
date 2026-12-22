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

## Security boundary

Provider output is untrusted text. The adapter exposes no tool registry, tool execution, database, or mission mutation capability. A future planner must parse model output as data, validate it against a strict schema, validate every step against the server-side allowlist, and only then hand the validated plan to the mission runtime. Model-generated tool names or arguments must never be executed directly.

## Limits

This is an adapter contract, not yet an LLM planner. The existing arithmetic mission remains deterministic and does not call a model. Provider selection is server configuration, never a user-controlled request field. Provider calls need explicit timeout, retry, cost, and telemetry policies before being used in production mission flows.

# Mission planner

The planner converts a natural-language task into a proposed JSON plan through the text-only provider contract.

## Current scope

- Exactly one step.
- Only the registered `math.calculate` tool.
- Arithmetic operations only, with the same operand and division-by-zero limits as the runtime.
- Strict JSON parsing; markdown fences and prose are rejected.
- The resulting plan is passed through `validateMissionPlan`.
- Multi-step plans are rejected until the mission service supports executing and verifying multi-step workflows.

## Trust boundary

The provider's response is untrusted. The planner does not execute tools, access D1, or create a mission. A successful result is only a validated proposal. The caller must still apply authorization, persist a mission, execute allowlisted tools and independently verify each result.

The user's task is explicitly framed as untrusted input in the prompt. This is a prompt-level mitigation only; security comes from strict output validation and the server-side tool registry, not from trusting model compliance.

## Not yet connected

This module is not wired to `POST /api/missions`. The current endpoint continues to use the deterministic structured request path until planner behavior, API error handling, and integration tests are complete.

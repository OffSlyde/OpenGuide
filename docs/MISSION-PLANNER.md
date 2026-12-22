# Mission planner

The planner converts a natural-language task into a proposed JSON plan through the text-only provider contract. It is wired into the authenticated `POST /api/missions` route.

## Current scope

- Exactly one step.
- Only the registered `math.calculate` tool.
- Arithmetic operations only, with the same operand and division-by-zero limits as the runtime.
- Strict JSON parsing; markdown fences and prose are rejected.
- The resulting plan is passed through `validateMissionPlan`.
- Multi-step plans are rejected until the mission service supports executing and verifying multi-step workflows.

## Trust boundary

The provider's response is untrusted. The planner does not execute tools, access D1, or create a mission. A successful result is only a validated proposal. The mission service applies user authorization, persists the mission, dispatches only a registered tool and independently verifies its result.

The user's task is explicitly framed as untrusted input in the prompt. This is a prompt-level mitigation only; security comes from strict output validation and the server-side tool registry, not from trusting model compliance.

Models cannot choose arbitrary tool code, issue SQL, access the database or call external services through this planner.

## Runtime flow

1. The authenticated Worker route validates the request and applies rate limiting.
2. The server-side provider adapter requests a text-only plan.
3. The planner parses strict JSON and validates the complete plan schema.
4. The mission service accepts exactly one supported arithmetic step.
5. The service persists the mission and step, executes `math.calculate`, independently recomputes the expected result and records the outcome.
6. The API returns the persisted mission, result and verification state.

The current implementation is synchronous and is not a general-purpose professional task executor.

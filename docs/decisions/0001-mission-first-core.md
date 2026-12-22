# ADR 0001 — Mission-first intelligence core

- **Status:** Accepted as the implementation direction; details remain subject to review.
- **Date:** 2026-12-22

## Context
The current API accepts a conversation history and returns one model-generated text response. The product direction is a professional AI system that completes practical work, rather than a chatbot with a collection of shortcuts. The future commercial brand is undecided; accounts are mandatory; a paid service with a configurable trial (currently proposed as seven days) is planned.

## Decision
Make a mission the primary unit of work. A server-owned orchestrator will plan and execute explicit steps through a typed allowlist of tools, apply permission and approval gates, verify results, and return traceable artifacts. Model providers, skills, memory, UI and commercial identity remain replaceable modules.

Models may propose structured plans and tool arguments. They may not execute arbitrary code, access the database directly, grant permissions, or mark their own results as verified. User feedback can inform reviewed evaluation and skill improvements, but cannot modify production behavior automatically.

## Consequences
- More engineering than a direct chat completion, but tasks become inspectable, resumable and testable.
- Tool permissions, tenant isolation, audit events and verification become first-class requirements.
- Existing authentication, workspace, organization and document features are preserved and integrated incrementally.
- The current chat endpoint remains temporarily for compatibility while the mission runtime is validated.
- Billing and brand selection are deferred; entitlement checks and configurable trial metadata are designed in advance.

## Alternatives rejected
- **Keep chat as the core and add ad hoc buttons:** does not provide mission state, execution guarantees or verification.
- **Let the model generate and run arbitrary code:** unacceptable security and reliability risk.
- **Fine-tune or self-modify automatically from live conversations:** creates privacy, safety and regression risks before there is an evaluation framework.

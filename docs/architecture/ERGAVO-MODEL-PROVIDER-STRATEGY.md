# ERGAVO model-provider strategy

## Objective

Keep ERGAVO Intelligence independent from any single inference vendor. The mission planner and chat route consume the same text-only provider contract: `generateText({ system, prompt, messages?, maxTokens, temperature })`. The optional `messages` array preserves native `system`, `user`, and `assistant` roles for multi-turn chat; mission planning can continue using the simpler system-plus-prompt form.

A provider returns text plus non-secret provider/model identifiers. Model output remains untrusted: it cannot directly dispatch tools, mutate state, or bypass mission validation and human approval.

## Current adapters

- `mock`: deterministic test adapter.
- `cloudflare-ai`: existing Workers AI binding adapter, retained for compatibility.
- `openai-compatible`: transport adapter for a separately hosted service implementing the chat-completions protocol.

The OpenAI-compatible protocol is only an integration format. It does not imply that the underlying model is open-weight, owned by ERGAVO, or suitable for commercial use.

## Runtime configuration

No provider is activated in an environment without configuration.

Supported environment variables:

| Variable | Purpose |
| --- | --- |
| `MODEL_PROVIDER` | `cloudflare-ai` or `openai-compatible` |
| `MODEL_NAME` | Exact model identifier expected by the provider |
| `MODEL_BASE_URL` | HTTPS base URL for an OpenAI-compatible endpoint |
| `MODEL_API_KEY` | Optional secret bearer token for that endpoint |

If `MODEL_PROVIDER` is omitted, the legacy Cloudflare adapter is selected only when the existing `AI` binding is present. An explicit provider identifier takes precedence. Unknown identifiers and invalid endpoint configuration fail closed.

The compatible adapter requires HTTPS and rejects URLs containing credentials, query strings, or fragments. The API key must be stored as a server-side secret, never in frontend code, source control, logs, or API responses.

## Zero-cost development rule

Do not configure a paid endpoint, create credentials, rent GPU capacity, run paid training, or deploy a model without explicit user approval. The isolated preview must remain without AI bindings or model endpoint secrets until separately authorized.

Local tests use mocked fetch responses and do not contact an external model service.

## Progressive model ownership

1. Preserve the provider-neutral contract and runtime isolation.
2. Evaluate candidate open-weight models for license, commercial-use rights, language quality, tool-planning reliability, context size, memory requirements, and inference cost.
3. Build reviewed, permissioned, privacy-safe professional evaluation datasets.
4. Adapt a selected base model using reproducible fine-tuning experiments; retain dataset provenance, model lineage, evaluation results, and rollback capability.
5. Host the adapted model on infrastructure controlled by ERGAVO when performance, security, and economics justify it.
6. Treat training from scratch as a distant research option, not a V1 requirement.

## Not yet implemented

- A selected open-weight base model.
- Training and evaluation pipelines.
- Model artifact storage and version registry.
- Self-hosted inference infrastructure.
- Automatic provider failover. Provider changes must remain explicit and observable.

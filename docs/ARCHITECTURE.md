[ARCHITECTURE.md](https://github.com/user-attachments/files/36650247/ARCHITECTURE.md)
# OpenGuide — Technical Architecture

**Version:** 1.0  
**Status:** Initial target architecture; implementation details must be validated during deployment.

## 1. Architecture goals

- Work from an iPhone using browser-based development tools.
- Keep initial infrastructure spending at 0 €/month.
- Keep provider credentials out of the frontend.
- Separate UI, application logic, and AI providers.
- Make it possible to replace a model provider without rewriting the product.
- Keep the core source code portable and documented.

## 2. Proposed initial stack

| Layer | Initial choice | Responsibility |
|---|---|---|
| Source control | GitHub | Source, issues, review, documentation |
| Frontend hosting | Cloudflare Pages | Static web application |
| API/backend | Cloudflare Workers | API routes, validation, quotas, orchestration |
| Initial AI runtime | Cloudflare Workers AI | Hosted inference within available quota |
| Future relational storage | Cloudflare D1 or another portable database | Accounts and structured data |
| Future file storage | Cloudflare R2 or compatible object storage | User files, subject to privacy design |

This is a proposal, not a guarantee of permanent free service. Verify current provider quotas, terms, data processing, and regional availability before production use.

## 3. High-level request flow

1. Browser sends a request to the OpenGuide API over HTTPS.
2. Worker validates the request, origin, size, and input schema.
3. Worker applies abuse protection and quota checks.
4. OpenGuide Core selects an available AI adapter.
5. The adapter calls the configured provider using server-side bindings/secrets.
6. Worker normalizes the response and returns it to the frontend.
7. Frontend displays the response and any relevant limitations.

## 4. Suggested repository structure

```text
OpenGuide/
├── frontend/
│   ├── index.html
│   ├── assets/
│   ├── styles/
│   ├── scripts/
│   └── locales/
│       ├── fr.json
│       └── en.json
├── worker/
│   ├── src/
│   │   ├── index.js
│   │   ├── routes/
│   │   ├── services/
│   │   ├── ai/
│   │   └── security/
│   └── wrangler.toml
├── docs/
│   ├── VISION.md
│   ├── PRODUCT-SPEC.md
│   ├── ARCHITECTURE.md
│   ├── ROADMAP.md
│   ├── SECURITY.md
│   └── CONTRIBUTING.md
├── tests/
├── LICENSE
├── README.md
└── .gitignore
```

## 5. API design (initial)

### `POST /api/chat`

Purpose: send a user message and receive an assistant response.

Example request:

```json
{
  "message": "Help me write a professional email",
  "language": "en",
  "conversation": []
}
```

Example response:

```json
{
  "answer": "Here is a suggested draft...",
  "provider": "configured-provider",
  "model": "configured-model"
}
```

Implementation requirements:
- Validate JSON and allowed fields.
- Enforce request body and message length limits.
- Validate supported language values.
- Do not trust client-supplied roles or tool instructions.
- Apply per-IP/session abuse controls appropriate to the provider.
- Never return secrets or internal credentials.
- Return safe, structured error responses.
- Avoid logging message contents by default.

## 6. AI adapter design

Use a provider-neutral internal contract. Provider-specific request formats must remain inside adapter modules.

Conceptual interface:

```javascript
async function generateResponse({
  messages,
  task,
  limits
}) {
  // Select configured adapter and normalize its response.
}
```

Do not hardcode a real provider key, model name, or paid fallback into public frontend code. Model identifiers and provider settings belong in server-side configuration.

## 7. Security baseline

- HTTPS only.
- Strict input validation.
- Request size limits.
- CORS restricted to the production origin and required development origins.
- Rate limiting or equivalent abuse controls.
- Secrets stored in provider-side secret bindings.
- No secrets in Git history, source maps, frontend bundles, or logs.
- Treat uploaded files and retrieved web content as untrusted.
- Protect against prompt injection and unsafe tool execution.
- Require user confirmation for consequential external actions.
- Document data retention and deletion.

CORS is not authentication and is not sufficient abuse protection by itself.

## 8. Guest mode and future accounts

MVP:
- No mandatory account.
- Session context may be held in browser memory or local storage only after clearly explaining the implications.
- No sensitive long-term data should be stored in an unprotected browser profile.

Future:
- Introduce accounts only with a documented authentication, authorization, deletion, backup, and privacy design.
- Keep account functionality optional.
- Ensure users can export their work.

## 9. Portability

Avoid coupling product logic to a single provider:
- Keep AI adapters isolated.
- Keep provider-specific environment variables documented.
- Avoid relying on proprietary data formats.
- Keep deployment configuration and migration notes in the repository.
- Review vendor lock-in before adding persistent storage or workflows.

## 10. Operational safeguards

- Start with conservative quotas.
- Fail closed when a provider quota is exhausted.
- Never silently switch to a paid provider.
- Show a clear temporary-unavailability message.
- Monitor aggregate usage without collecting unnecessary personal content.
- Re-check provider terms and quotas before public launch.

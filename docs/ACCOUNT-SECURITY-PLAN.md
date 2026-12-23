# Account security implementation plan

**Status (22 December 2026):** password policy and the email-verification flow are implemented on draft branches; real email delivery is intentionally deferred until OpenGuide has its final domain and sender identity. A first TOTP MFA implementation is now added on `feat/totp-mfa`; it requires a 32-byte `TOTP_ENCRYPTION_KEY` Worker secret and migration `0006_totp_mfa.sql` before use. It has not been enabled in production.

## Current baseline

- Registration validates the email format and, in this branch, enforces a password length of 12–128 characters with uppercase, lowercase, a digit and a non-whitespace special character.
- New registrations now create a pending account and a hashed, single-use verification token; no session is created until the email is confirmed. Existing accounts with `email_verification_required = 0` remain compatible.
- The email-verification module generates a random 256-bit base64url token, stores only its SHA-256 digest and applies a 30-minute expiry. Worker routes now cover registration, verification and generic resend responses; login is blocked while verification is required. The Brevo HTTP integration is implemented but requires configuration and has not sent real email.
- Login now issues a short-lived MFA challenge instead of a session when TOTP is enabled. Enrollment requires an authenticated session and explicit code confirmation. TOTP secrets are AES-GCM encrypted; recovery codes are shown once and stored as SHA-256 hashes. TOTP step replay is rejected. This feature remains unconfigured until a Worker encryption secret and migration are supplied.
- Session cookies are HttpOnly, Secure and SameSite=Lax. Session tokens are random and only their SHA-256 hashes are stored in D1. Sessions currently have a fixed 30-day expiry.
- Password hashes currently use PBKDF2-HMAC-SHA-256 with 100,000 iterations and a per-user salt. This should be reviewed and strengthened with a compatible, migration-aware approach; do not silently invalidate existing hashes.
- Rate limiting is currently applied to registration and login by IP and route. Account-aware throttling and anti-enumeration behavior need further work.
- No email or SMS delivery provider has been configured or verified.
- The production D1 schema has 14 application tables, but no `d1_migrations` table was found. The initial schema is not fully reproducible from the repository. See [D1 schema audit](./D1-SCHEMA-AUDIT.md).

## Recommended delivery sequence

### 1. Email verification

- Schema draft added as `migrations/0005_email_verification.sql`; it adds `users.email_verified_at` and a token table storing only SHA-256 digests. It is sequenced after `0004_mission_recovery.sql` on the stacked feature branch and has not been applied to any database.
- The migration grandfather-marks existing accounts as verified at their original creation timestamp to avoid locking out current users; new registrations must explicitly set `email_verified_at = NULL`. Review this compatibility policy before rollout.
- Select and configure a real transactional email provider compatible with Cloudflare Workers and the project's cost target.
- Implemented on the draft branch: verification endpoint, registration/login gating and resend endpoint around the token table.
- Give tokens a short expiry, single-use semantics and safe resend behavior.
- Do not issue an authenticated session or permit access to protected APIs until the email address is verified.
- Avoid account enumeration in registration and resend responses.
- Never return verification tokens in API responses or write them to logs.
- Integration tests cover pending registration, no session before confirmation, login gating, successful confirmation, replay rejection and provider failure cleanup. Expiry is covered by token unit tests. Additional resend throttling, cross-account and broader abuse tests remain required.

### 2. Two-factor authentication

- Prefer TOTP (RFC 6238) as the initial second factor; do not make SMS the default.
- Require an explicit enrollment confirmation before enabling MFA.
- Encrypt TOTP secrets at rest using authenticated encryption (for example AES-GCM) with a key held as a Cloudflare Worker secret, not in D1 or source control.
- Generate one-time recovery codes, show them only once and store only secure hashes.
- Require MFA after password verification before creating the final authenticated session.
- Add recovery and disable flows that require appropriate re-authentication and audit events.
- Consider passkeys/WebAuthn as a later enhancement.

### 3. Account recovery and sessions

- Add password-reset tokens with hashing, short expiry and single-use semantics.
- Revoke existing sessions after a successful password reset, with a clear user-facing explanation.
- Add a session inventory and revoke-one/revoke-all actions.
- Consider shorter or risk-based session lifetimes for sensitive actions.
- Keep generic login failures and strengthen throttling by both IP and account identifier without creating denial-of-service weaknesses.

### 4. Password storage

- Review the current PBKDF2 parameters against current platform capabilities and performance constraints.
- Prefer a modern password-hashing implementation only if it is supported reliably in the Workers runtime and can be migrated safely.
- If parameters are increased, support rehash-on-success so existing users can continue to sign in.
- Never log, return or persist plaintext passwords.

## Database and rollout safeguards

- Do not apply a production migration until the initial schema has been reconstructed, reconciled with the live D1 catalog and committed as a reviewed baseline.
- Add forward-only migrations and test them against a disposable D1 database first.
- Back up production data and define recovery steps before any production DDL.
- Keep each security capability in a separate reviewed pull request or clearly isolated change set.
- Do not enable a new mandatory factor for existing accounts until enrollment, recovery and support paths are tested.
- No production migration, provider secret, email send, merge or deployment is authorized by this plan.

## Required test coverage

- Verification: valid, expired, reused, tampered, resend, duplicate registration and unverified API access.
- MFA: correct/incorrect TOTP, time-window boundaries, replay handling, enrollment confirmation, recovery-code single use and secret encryption/decryption.
- Recovery: valid/expired/reused reset token, session revocation and account isolation.
- Sessions: expiry, logout, revoke one, revoke all, concurrent requests and cross-user access.
- Abuse resistance: IP and account throttling, enumeration behavior and safe error responses.
- Tenant isolation: a user must never read or mutate another user's account, documents, projects, sessions or security factors.

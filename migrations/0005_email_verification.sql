-- Email ownership verification.
-- Apply only after 0004_mission_recovery.sql on environments using the stacked
-- mission-recovery branch. Existing accounts remain compatible; newly registered
-- accounts must explicitly set email_verification_required = 1.
ALTER TABLE users ADD COLUMN email_verified_at TEXT;
ALTER TABLE users ADD COLUMN email_verification_required INTEGER NOT NULL DEFAULT 0
  CHECK(email_verification_required IN (0, 1));

CREATE TABLE email_verification_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  used_at TEXT
);

CREATE INDEX idx_email_verification_tokens_user_created
  ON email_verification_tokens(user_id, created_at DESC);

CREATE INDEX idx_email_verification_tokens_expiry
  ON email_verification_tokens(expires_at);

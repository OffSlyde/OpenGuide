-- TOTP MFA, encrypted secrets and one-time recovery codes.
ALTER TABLE users ADD COLUMN totp_secret_ciphertext TEXT;
ALTER TABLE users ADD COLUMN totp_enabled_at TEXT;
ALTER TABLE users ADD COLUMN totp_last_step INTEGER NOT NULL DEFAULT -1;
CREATE TABLE mfa_login_challenges (
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 token_hash TEXT NOT NULL UNIQUE,
 expires_at TEXT NOT NULL,
 created_at TEXT NOT NULL,
 used_at TEXT
);
CREATE INDEX idx_mfa_login_challenges_expiry ON mfa_login_challenges(expires_at);
CREATE TABLE mfa_recovery_codes (
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 code_hash TEXT NOT NULL,
 created_at TEXT NOT NULL,
 used_at TEXT
);
CREATE INDEX idx_mfa_recovery_codes_user ON mfa_recovery_codes(user_id,used_at);

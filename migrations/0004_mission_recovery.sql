-- Additive metadata for lease-based mission recovery.
-- Apply only after reviewing the live D1 schema and deployment procedure.
ALTER TABLE missions ADD COLUMN lease_token TEXT;
ALTER TABLE missions ADD COLUMN lease_expires_at TEXT;
ALTER TABLE missions ADD COLUMN last_heartbeat_at TEXT;
ALTER TABLE missions ADD COLUMN recovery_count INTEGER NOT NULL DEFAULT 0 CHECK(recovery_count >= 0);

ALTER TABLE mission_steps ADD COLUMN attempt_count INTEGER NOT NULL DEFAULT 0 CHECK(attempt_count >= 0);
ALTER TABLE mission_steps ADD COLUMN last_error_code TEXT;
ALTER TABLE mission_steps ADD COLUMN execution_key TEXT;

CREATE INDEX idx_missions_recovery_lease
  ON missions(status, lease_expires_at);
CREATE INDEX idx_mission_steps_execution_key
  ON mission_steps(execution_key);

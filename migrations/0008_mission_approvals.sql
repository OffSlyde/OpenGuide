-- Durable, user-owned human approval requests for mission steps.
-- Additive migration. Apply to disposable D1 first; do not deploy to production yet.
CREATE TABLE IF NOT EXISTS mission_approvals (
  id TEXT PRIMARY KEY,
  mission_id TEXT NOT NULL REFERENCES missions(id) ON DELETE CASCADE,
  step_id TEXT NOT NULL REFERENCES mission_steps(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tool_id TEXT NOT NULL,
  action_fingerprint TEXT NOT NULL CHECK (length(action_fingerprint) = 64),
  action_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','approved','rejected','expired')),
  requested_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  decided_at TEXT,
  decided_by TEXT REFERENCES users(id),
  UNIQUE (mission_id, step_id),
  CHECK (
    (status = 'pending' AND decided_at IS NULL AND decided_by IS NULL) OR
    (status IN ('approved','rejected','expired') AND decided_at IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_mission_approvals_user_status
  ON mission_approvals (user_id, status, requested_at DESC);
CREATE INDEX IF NOT EXISTS idx_mission_approvals_mission
  ON mission_approvals (mission_id, step_id);

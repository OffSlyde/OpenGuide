-- Additive mission runtime schema. Apply only after reviewing the live schema and migration procedure.
CREATE TABLE missions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  title TEXT NOT NULL,
  goal TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('draft','planning','needs_input','ready','running','awaiting_approval','verifying','completed','failed','cancelled')),
  tool_id TEXT NOT NULL,
  input_json TEXT NOT NULL,
  plan_json TEXT NOT NULL,
  result_json TEXT,
  verification_json TEXT,
  error_code TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT,
  UNIQUE(user_id,idempotency_key)
);
CREATE INDEX idx_missions_user_created ON missions(user_id,created_at DESC);
CREATE INDEX idx_missions_user_status ON missions(user_id,status);

CREATE TABLE mission_steps (
  id TEXT PRIMARY KEY,
  mission_id TEXT NOT NULL REFERENCES missions(id) ON DELETE CASCADE,
  step_order INTEGER NOT NULL,
  tool_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending','running','completed','failed','skipped')),
  input_json TEXT NOT NULL,
  output_json TEXT,
  verification_json TEXT,
  started_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(mission_id,step_order)
);
CREATE INDEX idx_mission_steps_mission_order ON mission_steps(mission_id,step_order);

CREATE TABLE mission_events (
  id TEXT PRIMARY KEY,
  mission_id TEXT NOT NULL REFERENCES missions(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX idx_mission_events_mission_created ON mission_events(mission_id,created_at);

-- OpenGuide production schema snapshot
-- Captured: 2026-12-24
-- Source: read-only SELECT from sqlite_master on openguide-production.
-- Scope: application tables and explicit application indexes only.
-- No user rows, credentials, tokens, secrets, or Cloudflare internal tables are included.
--
-- IMPORTANT:
-- This is a reference snapshot of the LIVE schema after migrations 0002 and 0003.
-- It is NOT a forward migration and must NOT be applied to the live production DB.
-- It is suitable as a reviewed schema reference for disposable environment setup.
-- If used to initialize a fresh DB, do not subsequently replay migrations 0002 or 0003.
-- Reconcile this snapshot with the versioned migration history before adopting it
-- as a formal baseline. Keep the Cloudflare-managed d1_migrations ledger separate.

PRAGMA foreign_keys = ON;

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  first_name TEXT NOT NULL DEFAULT '',
  last_name TEXT NOT NULL DEFAULT '',
  display_name TEXT NOT NULL DEFAULT '',
  profession TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  avatar_data TEXT NOT NULL DEFAULT ''
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);

CREATE TABLE organization_members (
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('owner','admin','moderator','member')),
  joined_at TEXT NOT NULL,
  PRIMARY KEY (organization_id,user_id),
  UNIQUE(user_id)
);

CREATE TABLE organization_invites (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_by TEXT NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL,
  max_uses INTEGER NOT NULL DEFAULT 1,
  uses INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  revoked_at TEXT
);

CREATE TABLE organization_activity (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL DEFAULT '',
  target_id TEXT NOT NULL DEFAULT '',
  details TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE documents (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id TEXT,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  history_json TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE workspace_state (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  sync_token TEXT NOT NULL DEFAULT ''
);

CREATE TABLE workspace_deletions (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL CHECK(item_type IN ('project','document')),
  item_id TEXT NOT NULL,
  deleted_at TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY(user_id,item_type,item_id)
);

CREATE TABLE shared_projects (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE shared_documents (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  shared_project_id TEXT NOT NULL REFERENCES shared_projects(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE shared_posts (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE shared_comments (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES shared_posts(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);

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

CREATE TABLE mission_events (
  id TEXT PRIMARY KEY,
  mission_id TEXT NOT NULL REFERENCES missions(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX idx_documents_project ON documents(user_id, project_id);
CREATE INDEX idx_documents_user_updated ON documents(user_id, updated_at);
CREATE INDEX idx_mission_events_mission_created ON mission_events(mission_id,created_at);
CREATE INDEX idx_mission_steps_mission_order ON mission_steps(mission_id,step_order);
CREATE INDEX idx_missions_user_created ON missions(user_id,created_at DESC);
CREATE INDEX idx_missions_user_status ON missions(user_id,status);
CREATE INDEX idx_org_activity_created ON organization_activity(organization_id, created_at DESC);
CREATE INDEX idx_org_invites_org_created ON organization_invites(organization_id, created_at DESC);
CREATE INDEX idx_organization_members_org ON organization_members(organization_id);
CREATE INDEX idx_projects_user_updated ON projects(user_id, updated_at);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_shared_comments_post ON shared_comments(post_id,created_at);
CREATE INDEX idx_shared_documents_org_project_updated ON shared_documents(organization_id,shared_project_id,updated_at);
CREATE INDEX idx_shared_posts_org_date ON shared_posts(organization_id,created_at DESC);
CREATE INDEX idx_shared_projects_org_updated ON shared_projects(organization_id,updated_at);

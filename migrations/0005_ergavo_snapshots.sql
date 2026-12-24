-- Private, user-owned snapshots for the first manual import experience.
-- Additive migration. Test against disposable D1 before any deployment.
CREATE TABLE IF NOT EXISTS ergavo_snapshots (
  scope_key TEXT NOT NULL,
  owner_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  snapshot_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  canonical_url TEXT NOT NULL,
  host TEXT NOT NULL,
  title TEXT NOT NULL,
  body_text TEXT NOT NULL,
  metier TEXT NOT NULL,
  collected_at TEXT NOT NULL,
  published_at TEXT,
  content_hash TEXT NOT NULL CHECK (length(content_hash) = 64),
  previous_content_hash TEXT CHECK (previous_content_hash IS NULL OR length(previous_content_hash) = 64),
  revision INTEGER NOT NULL CHECK (revision >= 1),
  source_status TEXT NOT NULL CHECK (source_status = 'unverified'),
  permission_basis TEXT NOT NULL CHECK (length(permission_basis) BETWEEN 10 AND 500),
  PRIMARY KEY (scope_key, snapshot_id),
  UNIQUE (scope_key, source_id, canonical_url, metier),
  CHECK (
    (scope_key = 'public' AND owner_user_id IS NULL) OR
    (substr(scope_key, 1, 4) = 'org:' AND length(scope_key) > 4 AND owner_user_id IS NULL) OR
    (substr(scope_key, 1, 5) = 'user:' AND length(scope_key) > 5 AND owner_user_id IS NOT NULL AND owner_user_id = substr(scope_key, 6))
  )
);

CREATE INDEX IF NOT EXISTS idx_ergavo_snapshots_scope_metier
  ON ergavo_snapshots (scope_key, metier, collected_at DESC);

CREATE INDEX IF NOT EXISTS idx_ergavo_snapshots_source
  ON ergavo_snapshots (scope_key, source_id, canonical_url);

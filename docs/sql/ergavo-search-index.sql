-- ERGAVO Search document index schema
-- Review artifact only. Do NOT execute against production without an approved migration.
-- Documents are partitioned by scope_key: "public" or "org:<organization-id>".

CREATE TABLE IF NOT EXISTS ergavo_search_documents (
  scope_key TEXT NOT NULL CHECK (
    scope_key = 'public' OR
    (substr(scope_key, 1, 4) = 'org:' AND length(scope_key) BETWEEN 5 AND 132)
  ),
  document_id TEXT NOT NULL CHECK (length(document_id) BETWEEN 1 AND 128),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 500),
  body_text TEXT NOT NULL CHECK (length(body_text) BETWEEN 1 AND 100000),
  url TEXT NOT NULL CHECK (substr(url, 1, 8) = 'https://'),
  metier TEXT NOT NULL DEFAULT 'general',
  tags_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tags_json)),
  collected_at TEXT NOT NULL,
  published_at TEXT,
  source_status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (source_status IN ('unverified', 'verified', 'disputed', 'outdated', 'restricted')),
  source_type TEXT NOT NULL DEFAULT 'web',
  PRIMARY KEY (scope_key, document_id)
);

CREATE INDEX IF NOT EXISTS idx_ergavo_search_scope_metier
  ON ergavo_search_documents (scope_key, metier, collected_at DESC);

CREATE INDEX IF NOT EXISTS idx_ergavo_search_scope_status
  ON ergavo_search_documents (scope_key, source_status, collected_at DESC);

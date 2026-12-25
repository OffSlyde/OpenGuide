import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const fixture = new URL("../fixtures/d1-production-schema-2026-12-25.sql", import.meta.url);
const migration = name => readFileSync(new URL("../../migrations/" + name, import.meta.url), "utf8");

function columns(db, table) {
  return db.prepare("PRAGMA table_info(" + table + ")").all().map(row => row.name);
}

test("production D1 schema accepts pending mission recovery and Snapshot migrations", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(readFileSync(fixture, "utf8"));
    assert.deepEqual(
      db.prepare("SELECT name FROM d1_migrations ORDER BY id").all().map(row => row.name),
      ["0002_workspace_sync_token.sql", "0003_mission_runtime.sql"]
    );

    db.exec(migration("0004_mission_recovery.sql"));
    db.prepare("INSERT INTO d1_migrations (name) VALUES (?)").run("0004_mission_recovery.sql");
    db.exec(migration("0005_ergavo_snapshots.sql"));
    db.prepare("INSERT INTO d1_migrations (name) VALUES (?)").run("0005_ergavo_snapshots.sql");

    for (const column of ["lease_token", "lease_expires_at", "last_heartbeat_at", "recovery_count"]) {
      assert.ok(columns(db, "missions").includes(column), "missions must contain " + column);
    }
    for (const column of ["attempt_count", "last_error_code", "execution_key"]) {
      assert.ok(columns(db, "mission_steps").includes(column), "mission_steps must contain " + column);
    }

    assert.ok(db.prepare(
      "SELECT 1 FROM sqlite_master WHERE type='table' AND name='ergavo_snapshots'"
    ).get());
    assert.deepEqual(
      db.prepare("SELECT name FROM d1_migrations ORDER BY id").all().map(row => row.name),
      [
        "0002_workspace_sync_token.sql",
        "0003_mission_runtime.sql",
        "0004_mission_recovery.sql",
        "0005_ergavo_snapshots.sql"
      ]
    );

    db.prepare(
      "INSERT INTO users (id,email,password_hash,created_at) VALUES (?,?,?,?)"
    ).run("alice", "alice@example.test", "not-a-real-hash", "2026-12-25T00:00:00.000Z");

    const insert = db.prepare(`
      INSERT INTO ergavo_snapshots (
        scope_key, owner_user_id, snapshot_id, source_id, canonical_url, host,
        title, body_text, metier, collected_at, published_at, content_hash,
        previous_content_hash, revision, source_status, permission_basis
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, NULL, 1, 'unverified', ?)
    `);
    insert.run(
      "user:alice", "alice", "snapshot-1", "manual-alice",
      "https://docs.example.org/guide", "docs.example.org", "Guide",
      "Contenu de test", "administration", "2026-12-25T00:00:00.000Z",
      "a".repeat(64), "Document rédigé par moi et autorisé à être conservé."
    );
    assert.throws(() => insert.run(
      "user:bob", "alice", "snapshot-2", "manual-bob",
      "https://docs.example.org/other", "docs.example.org", "Autre guide",
      "Autre contenu", "administration", "2026-12-25T00:00:00.000Z",
      "b".repeat(64), "Document rédigé par moi et autorisé à être conservé."
    ), /CHECK constraint failed/);

    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  } finally {
    db.close();
  }
});

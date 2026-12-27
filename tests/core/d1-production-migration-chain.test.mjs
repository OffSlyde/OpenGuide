import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const fixture = new URL("../fixtures/d1-production-schema-2026-12-25.sql", import.meta.url);
const migration = name => readFileSync(new URL("../../migrations/" + name, import.meta.url), "utf8");

function columns(db, table) {
  return db.prepare("PRAGMA table_info(" + table + ")").all().map(row => row.name);
}

function tableExists(db, table) {
  return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table));
}

test("production D1 schema accepts the unified recovery, security and Snapshot migration sequence", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(readFileSync(fixture, "utf8"));
    assert.deepEqual(
      db.prepare("SELECT name FROM d1_migrations ORDER BY id").all().map(row => row.name),
      ["0002_workspace_sync_token.sql", "0003_mission_runtime.sql"]
    );

    const orderedMigrations = [
      "0004_mission_recovery.sql",
      "0005_email_verification.sql",
      "0006_totp_mfa.sql",
      "0007_ergavo_snapshots.sql"
    ];
    for (const name of orderedMigrations) {
      db.exec(migration(name));
      db.prepare("INSERT INTO d1_migrations (name) VALUES (?)").run(name);
    }

    for (const column of ["lease_token", "lease_expires_at", "last_heartbeat_at", "recovery_count"]) {
      assert.ok(columns(db, "missions").includes(column), "missions must contain " + column);
    }
    for (const column of ["attempt_count", "last_error_code", "execution_key"]) {
      assert.ok(columns(db, "mission_steps").includes(column), "mission_steps must contain " + column);
    }
    for (const column of ["email_verified_at", "email_verification_required", "totp_secret_ciphertext", "totp_enabled_at", "totp_last_step"]) {
      assert.ok(columns(db, "users").includes(column), "users must contain " + column);
    }

    for (const table of ["email_verification_tokens", "mfa_login_challenges", "mfa_recovery_codes", "ergavo_snapshots"]) {
      assert.ok(tableExists(db, table), table + " must exist");
    }
    assert.deepEqual(
      db.prepare("SELECT name FROM d1_migrations ORDER BY id").all().map(row => row.name),
      [
        "0002_workspace_sync_token.sql",
        "0003_mission_runtime.sql",
        ...orderedMigrations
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


test("pre-migrated staging D1 can rebuild its missing ledger and apply only Snapshot migration 0007", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(readFileSync(fixture, "utf8"));
    for (const name of [
      "0004_mission_recovery.sql",
      "0005_email_verification.sql",
      "0006_totp_mfa.sql"
    ]) {
      db.exec(migration(name));
    }

    // Model the existing staging database: schema changes exist, migration ledger does not.
    db.exec("DROP TABLE d1_migrations");
    assert.equal(tableExists(db, "d1_migrations"), false);
    assert.ok(columns(db, "missions").includes("lease_token"));
    assert.ok(columns(db, "mission_steps").includes("execution_key"));
    assert.ok(columns(db, "users").includes("totp_secret_ciphertext"));
    assert.ok(tableExists(db, "email_verification_tokens"));
    assert.ok(tableExists(db, "mfa_login_challenges"));
    assert.ok(tableExists(db, "mfa_recovery_codes"));

    db.exec(`
      CREATE TABLE d1_migrations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT UNIQUE,
        applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
      )
    `);
    const record = db.prepare("INSERT INTO d1_migrations (name) VALUES (?)");
    for (const name of [
      "0002_workspace_sync_token.sql",
      "0003_mission_runtime.sql",
      "0004_mission_recovery.sql",
      "0005_email_verification.sql",
      "0006_totp_mfa.sql"
    ]) record.run(name);

    db.exec(migration("0007_ergavo_snapshots.sql"));
    record.run("0007_ergavo_snapshots.sql");

    assert.ok(tableExists(db, "ergavo_snapshots"));
    assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_ergavo_snapshots_scope_metier'").get());
    assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_ergavo_snapshots_source'").get());
    assert.deepEqual(
      db.prepare("SELECT name FROM d1_migrations ORDER BY id").all().map(row => row.name),
      [
        "0002_workspace_sync_token.sql",
        "0003_mission_runtime.sql",
        "0004_mission_recovery.sql",
        "0005_email_verification.sql",
        "0006_totp_mfa.sql",
        "0007_ergavo_snapshots.sql"
      ]
    );
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  } finally {
    db.close();
  }
});

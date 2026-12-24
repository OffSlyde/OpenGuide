import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const migration = name => readFileSync(new URL(`../../migrations/${name}`, import.meta.url), "utf8");

function databaseBeforeSecurityMigrations() {
  const db = new DatabaseSync(":memory:");
  const baseline = readFileSync(new URL("../fixtures/production-schema-before-security.sql", import.meta.url), "utf8");
  // This sanitized schema snapshot reflects production after migrations 0002/0003.
  // It contains schema only: no user rows, credentials, tokens or secrets.
  db.exec(baseline);
  return db;
}

test("migrations 0004-0006 apply in order and preserve legacy account defaults", () => {
  const db = databaseBeforeSecurityMigrations();
  try {
    db.exec(migration("0004_mission_recovery.sql"));
    db.exec(migration("0005_email_verification.sql"));
    db.exec(migration("0006_totp_mfa.sql"));

    db.prepare("INSERT INTO users (id,email,password_hash,created_at) VALUES (?,?,?,?)")
      .run("legacy-user", "legacy@example.test", "test-hash", "2026-01-01T00:00:00.000Z");
    const legacy = db.prepare(
      "SELECT email_verification_required,totp_last_step,totp_secret_ciphertext,totp_enabled_at FROM users WHERE id=?"
    ).get("legacy-user");
    assert.equal(legacy.email_verification_required, 0);
    assert.equal(legacy.totp_last_step, -1);
    assert.equal(legacy.totp_secret_ciphertext, null);
    assert.equal(legacy.totp_enabled_at, null);

    const columns = table => new Set(db.prepare(`PRAGMA table_info(${table})`).all().map(row => row.name));
    for (const column of ["lease_token", "lease_expires_at", "last_heartbeat_at", "recovery_count"]) {
      assert.ok(columns("missions").has(column), `missions.${column} must exist`);
    }
    for (const column of ["attempt_count", "last_error_code", "execution_key"]) {
      assert.ok(columns("mission_steps").has(column), `mission_steps.${column} must exist`);
    }
    for (const column of ["email_verified_at", "email_verification_required", "totp_secret_ciphertext", "totp_enabled_at", "totp_last_step"]) {
      assert.ok(columns("users").has(column), `users.${column} must exist`);
    }
  } finally {
    db.close();
  }
});

test("security child records cascade when their owning account is deleted", () => {
  const db = databaseBeforeSecurityMigrations();
  try {
    db.exec(migration("0004_mission_recovery.sql"));
    db.exec(migration("0005_email_verification.sql"));
    db.exec(migration("0006_totp_mfa.sql"));
    db.prepare("INSERT INTO users (id,email,password_hash,created_at) VALUES (?,?,?,?)")
      .run("user-1", "user@example.test", "test-hash", "2026-01-01T00:00:00.000Z");
    db.prepare("INSERT INTO email_verification_tokens (id,user_id,token_hash,expires_at,created_at) VALUES (?,?,?,?,?)")
      .run("email-token-1", "user-1", "hash-1", "2026-01-02T00:00:00.000Z", "2026-01-01T00:00:00.000Z");
    db.prepare("INSERT INTO mfa_login_challenges (id,user_id,token_hash,expires_at,created_at) VALUES (?,?,?,?,?)")
      .run("challenge-1", "user-1", "hash-2", "2026-01-02T00:00:00.000Z", "2026-01-01T00:00:00.000Z");
    db.prepare("INSERT INTO mfa_recovery_codes (id,user_id,code_hash,created_at) VALUES (?,?,?,?)")
      .run("recovery-1", "user-1", "hash-3", "2026-01-01T00:00:00.000Z");

    db.prepare("DELETE FROM users WHERE id=?").run("user-1");
    for (const table of ["email_verification_tokens", "mfa_login_challenges", "mfa_recovery_codes"]) {
      assert.equal(db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count, 0, `${table} should cascade`);
    }
  } finally {
    db.close();
  }
});

test("migration constraints reject invalid recovery counters and duplicate security tokens", () => {
  const db = databaseBeforeSecurityMigrations();
  try {
    db.exec(migration("0004_mission_recovery.sql"));
    db.exec(migration("0005_email_verification.sql"));
    db.exec(migration("0006_totp_mfa.sql"));
    db.prepare("INSERT INTO users (id,email,password_hash,created_at) VALUES (?,?,?,?)")
      .run("user-1", "user@example.test", "test-hash", "2026-01-01T00:00:00.000Z");
    db.prepare("INSERT INTO missions (id,user_id,idempotency_key,title,goal,status,tool_id,input_json,plan_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .run("mission-1", "user-1", "mission-key-1", "Test mission", "Validate constraints", "running", "math.calculate", "{}", "{}", "2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z");
    assert.throws(() => db.prepare("UPDATE missions SET recovery_count=-1 WHERE id=?").run("mission-1"));
    assert.throws(() => db.prepare("UPDATE users SET email_verification_required=2 WHERE id=?").run("user-1"));

    const insertToken = db.prepare("INSERT INTO email_verification_tokens (id,user_id,token_hash,expires_at,created_at) VALUES (?,?,?,?,?)");
    insertToken.run("token-1", "user-1", "same-hash", "2026-01-02T00:00:00.000Z", "2026-01-01T00:00:00.000Z");
    assert.throws(() => insertToken.run("token-2", "user-1", "same-hash", "2026-01-02T00:00:00.000Z", "2026-01-01T00:00:00.000Z"));
  } finally {
    db.close();
  }
});


test("security migrations preserve existing production-schema accounts and missions", () => {
  const db = databaseBeforeSecurityMigrations();
  try {
    db.prepare("INSERT INTO users (id,email,password_hash,created_at) VALUES (?,?,?,?)")
      .run("existing-user", "existing@example.test", "existing-hash", "2026-01-01T00:00:00.000Z");
    db.prepare(`INSERT INTO missions
      (id,user_id,idempotency_key,title,goal,status,tool_id,input_json,plan_json,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
      .run("existing-mission", "existing-user", "existing-key", "Existing mission", "Preserve existing data",
        "completed", "math.calculate", "{}", "{}", "2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z");
    db.prepare(`INSERT INTO mission_steps
      (id,mission_id,step_order,tool_id,status,input_json,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?)`)
      .run("existing-step", "existing-mission", 1, "math.calculate", "completed", "{}",
        "2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z");

    db.exec(migration("0004_mission_recovery.sql"));
    db.exec(migration("0005_email_verification.sql"));
    db.exec(migration("0006_totp_mfa.sql"));

    const mission = db.prepare("SELECT recovery_count,lease_token,lease_expires_at FROM missions WHERE id=?")
      .get("existing-mission");
    const step = db.prepare("SELECT attempt_count,last_error_code,execution_key FROM mission_steps WHERE id=?")
      .get("existing-step");
    assert.equal(mission.recovery_count, 0);
    assert.equal(mission.lease_token, null);
    assert.equal(mission.lease_expires_at, null);
    assert.equal(step.attempt_count, 0);
    assert.equal(step.last_error_code, null);
    assert.equal(step.execution_key, null);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM users WHERE id=?").get("existing-user").count, 1);
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  } finally {
    db.close();
  }
});

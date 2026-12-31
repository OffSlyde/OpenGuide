import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

function sqliteD1(db) {
  return {
    prepare(sql) {
      let values = [];
      const statement = db.prepare(sql);
      return {
        bind(...args) { values = args; return this; },
        async first() { return statement.get(...values) ?? null; },
        async all() { return { results: statement.all(...values) }; },
        async run() {
          const result = statement.run(...values);
          return { meta: { changes: Number(result.changes) } };
        }
      };
    }
  };
}

function createSnapshotSqlite() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec("CREATE TABLE users (id TEXT PRIMARY KEY)");
  db.exec("INSERT INTO users (id) VALUES ('alice'), ('bob')");
  db.exec(readFileSync(new URL("../../migrations/0007_ergavo_snapshots.sql", import.meta.url), "utf8"));
  return db;
}

import { createD1SnapshotRepository } from "../../backend/core/ergavo-snapshot-d1.mjs";

function fakeD1() {
  const calls = [];
  let saved = null;
  return {
    calls,
    db: {
      prepare(sql) {
        const statement = {
          values: [],
          bind(...values) { this.values = values; return this; },
          async first() {
            calls.push({ kind: "first", sql, values: this.values });
            return saved;
          },
          async all() {
            calls.push({ kind: "all", sql, values: this.values });
            return { results: saved ? [{ ...saved, body_text: String(saved.body_text).slice(0, 240) }] : [] };
          },
          async run() {
            calls.push({ kind: "run", sql, values: this.values });
            saved = {
              snapshot_id: this.values[2], source_id: this.values[3], canonical_url: this.values[4],
              host: this.values[5], title: this.values[6], body_text: this.values[7],
              metier: this.values[8], collected_at: this.values[9], published_at: this.values[10],
              content_hash: this.values[11], previous_content_hash: this.values[12],
              revision: this.values[13], source_status: this.values[14], permission_basis: this.values[15]
            };
            return { meta: { changes: 1 } };
          }
        };
        return statement;
      }
    }
  };
}
const record = {
  id: "service-public:aaaaaaaaaaaaaaaaaaaaaaaa",
  sourceId: "service-public", url: "https://www.service-public.fr/particuliers",
  host: "www.service-public.fr", title: "Démarches administratives",
  text: "Contenu de test", metier: "administration",
  collectedAt: "2026-12-24T10:00:00.000Z", publishedAt: null,
  contentHash: "a".repeat(64), previousContentHash: null, revision: 1, sourceStatus: "unverified",
  permissionBasis: "Contenu dont je possède les droits."
};

test("persists and retrieves a snapshot inside its fixed scope", async () => {
  const fake = fakeD1();
  const repo = createD1SnapshotRepository(fake.db);
  const write = await repo.upsertSnapshot(record);
  const read = await repo.getSnapshot(record.sourceId, record.url, record.metier);
  assert.equal(write.scope, "public");
  assert.equal(write.changes, 1);
  assert.equal(read.contentHash, record.contentHash);
  assert.equal(read.text, record.text);
  assert.equal(read.permissionBasis, record.permissionBasis);
  assert.equal(fake.calls[0].values[0], "public");
  assert.equal(fake.calls[0].values[1], null);
  assert.equal(fake.calls[1].values[0], "public");
});

test("keeps organization snapshots isolated by repository scope", async () => {
  const fakeA = fakeD1();
  const fakeB = fakeD1();
  const repoA = createD1SnapshotRepository(fakeA.db, { organizationId: "tenant-a" });
  const repoB = createD1SnapshotRepository(fakeB.db, { organizationId: "tenant-b" });
  await repoA.upsertSnapshot(record);
  await repoB.getSnapshot(record.sourceId, record.url, record.metier);
  assert.equal(fakeA.calls[0].values[0], "org:tenant-a");
  assert.equal(fakeB.calls[0].values[0], "org:tenant-b");
});

test("rejects malformed records and invalid tenant identifiers", async () => {
  const fake = fakeD1();
  const repo = createD1SnapshotRepository(fake.db);
  await assert.rejects(repo.upsertSnapshot({ ...record, contentHash: "not-a-hash" }), /invalid snapshot record/);
  assert.throws(() => createD1SnapshotRepository(fake.db, { organizationId: "../other" }), /invalid organizationId/);
  await assert.rejects(repo.getSnapshot("source", "http://insecure.example.org", "general"), /invalid canonicalUrl/);
});

test("stores private snapshots under a server-selected user scope", async () => {
  const fake = fakeD1();
  const repo = createD1SnapshotRepository(fake.db, { userId: "account-123" });
  const saved = await repo.upsertSnapshot(record);
  assert.equal(saved.scope, "user:account-123");
  assert.equal(fake.calls[0].values[0], "user:account-123");
  assert.equal(fake.calls[0].values[1], "account-123");
});

test("rejects ambiguous user and organization scope", () => {
  const fake = fakeD1();
  assert.throws(() => createD1SnapshotRepository(fake.db, {
    userId: "account-123", organizationId: "tenant-a"
  }), /choose either/);
});

test("lists only snapshots in the fixed user scope with bounded pagination", async () => {
  const fake = fakeD1();
  const repo = createD1SnapshotRepository(fake.db, { userId: "account-123" });
  await repo.upsertSnapshot(record);
  const items = await repo.listSnapshots({ limit: 500, offset: 0 });
  assert.equal(items.length, 1);
  assert.equal(items[0].id, record.id);
  assert.equal(fake.calls.at(-1).values[0], "user:account-123");
  assert.equal(fake.calls.at(-1).values[1], 50);
});


test("Snapshot SQL enforces exact scope and owner relationships", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("PRAGMA foreign_keys = ON");
    db.exec("CREATE TABLE users (id TEXT PRIMARY KEY)");
    db.exec("INSERT INTO users (id) VALUES ('alice'), ('bob')");
    const migration = readFileSync(new URL("../../migrations/0007_ergavo_snapshots.sql", import.meta.url), "utf8");
    db.exec(migration);

    const insert = db.prepare(`
      INSERT INTO ergavo_snapshots (
        scope_key, owner_user_id, snapshot_id, source_id, canonical_url, host,
        title, body_text, metier, collected_at, published_at, content_hash,
        previous_content_hash, revision, source_status, permission_basis
      ) VALUES (?, ?, ?, ?, ?, 'example.org',
        'Title', 'Body', 'administration', '2026-12-24T10:00:00.000Z', NULL,
        ?, NULL, 1, 'unverified', 'Permission confirmed by importer')
    `);
    let sequence = 0;
    const add = (scope, owner) => {
      const id = "snapshot-" + (++sequence);
      return insert.run(scope, owner, id, "source-" + id, "https://example.org/" + id, "a".repeat(64));
    };

    assert.doesNotThrow(() => add("public", null));
    assert.doesNotThrow(() => add("org:tenant-a", null));
    assert.doesNotThrow(() => add("user:alice", "alice"));

    assert.throws(() => add("public", "alice"), /CHECK constraint failed/);
    assert.throws(() => add("org:tenant-a", "alice"), /CHECK constraint failed/);
    assert.throws(() => add("user:alice", "bob"), /CHECK constraint failed/);
    assert.throws(() => add("user:alice", null), /CHECK constraint failed/);
    assert.throws(() => add("unknown", null), /CHECK constraint failed/);
  } finally {
    db.close();
  }
});


test("D1 adapter integration isolates real SQLite snapshots between users", async () => {
  const db = createSnapshotSqlite();
  try {
    const d1 = sqliteD1(db);
    const alice = createD1SnapshotRepository(d1, { userId: "alice" });
    const bob = createD1SnapshotRepository(d1, { userId: "bob" });
    const aliceRecord = { ...record, id: "alice-snapshot" };
    const bobRecord = { ...record, id: "bob-snapshot", text: "Bob's private content", contentHash: "b".repeat(64) };

    await alice.upsertSnapshot(aliceRecord);
    await bob.upsertSnapshot(bobRecord);

    assert.equal((await alice.getSnapshot(record.sourceId, record.url, record.metier)).text, record.text);
    assert.equal((await bob.getSnapshot(record.sourceId, record.url, record.metier)).text, bobRecord.text);
    assert.equal((await alice.listSnapshots()).length, 1);
    assert.equal((await bob.listSnapshots()).length, 1);

    const owners = db.prepare("SELECT scope_key, owner_user_id FROM ergavo_snapshots ORDER BY scope_key").all()
      .map(row => ({ scope_key: row.scope_key, owner_user_id: row.owner_user_id }));
    assert.deepEqual(owners, [
      { scope_key: "user:alice", owner_user_id: "alice" },
      { scope_key: "user:bob", owner_user_id: "bob" }
    ]);

    assert.equal((await alice.deleteSnapshot("alice-snapshot")).changes, 1);
    assert.equal(await alice.getSnapshot(record.sourceId, record.url, record.metier), null);
    assert.equal((await bob.getSnapshot(record.sourceId, record.url, record.metier)).text, bobRecord.text);
  } finally {
    db.close();
  }
});

test("D1 adapter integration rejects a repository for a nonexistent user", async () => {
  const db = createSnapshotSqlite();
  try {
    const repo = createD1SnapshotRepository(sqliteD1(db), { userId: "charlie" });
    await assert.rejects(repo.upsertSnapshot({ ...record, id: "orphan-snapshot" }));
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM ergavo_snapshots").get().count, 0);
  } finally {
    db.close();
  }
});


test("D1 compare-and-swap allows only one writer from the same previous revision", async () => {
  const db = createSnapshotSqlite();
  try {
    const repo = createD1SnapshotRepository(sqliteD1(db), { userId: "alice" });
    await repo.upsertSnapshot(record);
    const previousHash = record.contentHash;
    const first = {
      ...record, id: "revision-two-a", title: "Version A", text: "Contenu A",
      contentHash: "b".repeat(64), previousContentHash: previousHash, revision: 2
    };
    const second = {
      ...record, id: "revision-two-b", title: "Version B", text: "Contenu B",
      contentHash: "c".repeat(64), previousContentHash: previousHash, revision: 2
    };
    const outcomes = await Promise.allSettled([
      repo.upsertSnapshot(first),
      repo.upsertSnapshot(second)
    ]);
    assert.equal(outcomes.filter(item => item.status === "fulfilled").length, 1);
    const rejected = outcomes.find(item => item.status === "rejected");
    assert.equal(rejected.reason.code, "SNAPSHOT_CONFLICT");
    const current = await repo.getSnapshot(record.sourceId, record.url, record.metier);
    assert.equal(current.revision, 2);
    assert.ok([first.contentHash, second.contentHash].includes(current.contentHash));
    assert.equal(current.previousContentHash, previousHash);
  } finally {
    db.close();
  }
});

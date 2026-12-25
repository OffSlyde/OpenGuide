import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { createD1SnapshotRepository } from "../../backend/core/ergavo-snapshot-d1.mjs";
import { handleSnapshotApi } from "../../backend/core/ergavo-snapshot-api.mjs";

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

function createDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec("CREATE TABLE users (id TEXT PRIMARY KEY)");
  db.exec("INSERT INTO users (id) VALUES ('alice'), ('bob')");
  db.exec(readFileSync(new URL("../../migrations/0005_ergavo_snapshots.sql", import.meta.url), "utf8"));
  return db;
}

function request(method, body, path = "/api/snapshots") {
  return new Request("https://worker.test" + path, {
    method,
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}

function payload(text) {
  return {
    url: "https://docs.example.org/guide",
    title: "Guide documentaire",
    text,
    metier: "administration",
    permissionConfirmed: true,
    permissionBasis: "Document rédigé par moi et autorisé à être conservé."
  };
}

test("Snapshot API persists private imports and isolates users through SQLite", async () => {
  const db = createDatabase();
  try {
    const d1 = sqliteD1(db);
    const aliceRepo = createD1SnapshotRepository(d1, { userId: "alice" });
    const bobRepo = createD1SnapshotRepository(d1, { userId: "bob" });

    const aliceCreate = await handleSnapshotApi(
      request("POST", payload("A".repeat(300))),
      { userId: "alice", repository: aliceRepo }
    );
    const bobCreate = await handleSnapshotApi(
      request("POST", payload("Contenu privé rédigé par Bob.")),
      { userId: "bob", repository: bobRepo }
    );

    assert.equal(aliceCreate.status, 201);
    assert.equal(bobCreate.status, 201);
    const storedStatuses = db.prepare(
      "SELECT snapshot_id, source_status FROM ergavo_snapshots ORDER BY snapshot_id"
    ).all().map(row => ({ snapshot_id: row.snapshot_id, source_status: row.source_status }));
    assert.deepEqual(storedStatuses, [
      { snapshot_id: aliceCreate.body.snapshot.id, source_status: "unverified" },
      { snapshot_id: bobCreate.body.snapshot.id, source_status: "unverified" }
    ].sort((a, b) => a.snapshot_id.localeCompare(b.snapshot_id)));

    const aliceList = await handleSnapshotApi(request("GET"), { userId: "alice", repository: aliceRepo });
    const bobList = await handleSnapshotApi(request("GET"), { userId: "bob", repository: bobRepo });
    assert.equal(aliceList.body.snapshots.length, 1);
    assert.equal(bobList.body.snapshots.length, 1);
    assert.equal(aliceList.body.snapshots[0].text.length, 240);
    assert.equal(aliceList.body.snapshots[0].id, aliceCreate.body.snapshot.id);
    assert.equal(bobList.body.snapshots[0].id, bobCreate.body.snapshot.id);

    const aliceDelete = await handleSnapshotApi(
      request("DELETE", undefined, "/api/snapshots/" + encodeURIComponent(aliceCreate.body.snapshot.id)),
      { userId: "alice", repository: aliceRepo }
    );
    assert.equal(aliceDelete.status, 200);

    const aliceAfterDelete = await handleSnapshotApi(request("GET"), { userId: "alice", repository: aliceRepo });
    const bobAfterDelete = await handleSnapshotApi(request("GET"), { userId: "bob", repository: bobRepo });
    assert.equal(aliceAfterDelete.body.snapshots.length, 0);
    assert.equal(bobAfterDelete.body.snapshots.length, 1);
    assert.equal(bobAfterDelete.body.snapshots[0].id, bobCreate.body.snapshot.id);
  } finally {
    db.close();
  }
});

test("Snapshot API rejects missing permission attestation without writing to SQLite", async () => {
  const db = createDatabase();
  try {
    const repository = createD1SnapshotRepository(sqliteD1(db), { userId: "alice" });
    const result = await handleSnapshotApi(
      request("POST", { ...payload("Texte sans autorisation."), permissionConfirmed: false }),
      { userId: "alice", repository }
    );
    assert.equal(result.status, 400);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM ergavo_snapshots").get().count, 0);
  } finally {
    db.close();
  }
});

test("Snapshot API applies its pagination bounds before querying SQLite", async () => {
  const db = createDatabase();
  try {
    const repository = createD1SnapshotRepository(sqliteD1(db), { userId: "alice" });
    const result = await handleSnapshotApi(request("GET", undefined, "/api/snapshots?limit=51"), {
      userId: "alice", repository
    });
    assert.equal(result.status, 400);
    assert.deepEqual(result.body, { error: "Pagination invalide. Limite : 1 à 50 résultats ; décalage maximal : 1 000 000." });
  } finally {
    db.close();
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import { handleSnapshotApi } from "../../backend/core/ergavo-snapshot-api.mjs";

function memoryRepository() {
  const rows = new Map();
  const key = (sourceId, url, metier) => [sourceId, url, metier].join("|");
  return {
    rows,
    async getSnapshot(sourceId, url, metier) { return rows.get(key(sourceId, url, metier)) ?? null; },
    async upsertSnapshot(record) { rows.set(key(record.sourceId, record.url, record.metier), record); },
    async listSnapshots({ limit = 20, offset = 0 } = {}) {
      return [...rows.values()].sort((a,b) => b.collectedAt.localeCompare(a.collectedAt)).slice(offset, offset + limit);
    },
    async deleteSnapshot(id) {
      for (const [k, value] of rows) {
        if (value.id === id) { rows.delete(k); return { changes: 1 }; }
      }
      return { changes: 0 };
    }
  };
}
const payload = {
  url: "https://www.service-public.fr/particuliers",
  title: "Guide administratif",
  text: "Texte fourni manuellement par le propriétaire du document.",
  metier: "administration",
  permissionConfirmed: true,
  permissionBasis: "Je possède les droits sur ce texte et son import."
};
const request = (method, body, path = "/api/snapshots") =>
  new Request("https://worker.test" + path, {
    method,
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });

test("requires an authenticated user and a user-scoped repository", async () => {
  const denied = await handleSnapshotApi(request("GET"), { repository: memoryRepository() });
  assert.equal(denied.status, 401);
  const allowed = await handleSnapshotApi(request("GET"), { userId: "user-1", repository: memoryRepository() });
  assert.equal(allowed.status, 200);
});

test("rejects pagination outside the public API bounds", async () => {
  const repo = memoryRepository();
  for (const query of ["?limit=0", "?limit=51", "?limit=-1", "?offset=-1", "?offset=1000001", "?limit=1.5"]) {
    const result = await handleSnapshotApi(request("GET", undefined, "/api/snapshots" + query), {
      userId: "user-1", repository: repo
    });
    assert.equal(result.status, 400, query);
  }
  const valid = await handleSnapshotApi(request("GET", undefined, "/api/snapshots?limit=50&offset=1000000"), {
    userId: "user-1", repository: repo
  });
  assert.equal(valid.status, 200);
});

test("requires explicit permission confirmation before storing content", async () => {
  const repo = memoryRepository();
  const result = await handleSnapshotApi(request("POST", { ...payload, permissionConfirmed: false }), {
    userId: "user-1", repository: repo
  });
  assert.equal(result.status, 400);
  assert.equal(repo.rows.size, 0);
});

test("rejects unsafe URLs and invalid métier values", async () => {
  const repo = memoryRepository();
  const unsafe = await handleSnapshotApi(request("POST", { ...payload, url: "http://insecure.example.org/" }), {
    userId: "user-1", repository: repo
  });
  assert.equal(unsafe.status, 400);
  const invalidMetier = await handleSnapshotApi(request("POST", { ...payload, metier: "bad métier" }), {
    userId: "user-1", repository: repo
  });
  assert.equal(invalidMetier.status, 400);
  assert.equal(repo.rows.size, 0);
});

test("creates a private snapshot, detects identical content, lists and deletes it", async () => {
  const repo = memoryRepository();
  const created = await handleSnapshotApi(request("POST", payload), { userId: "user-1", repository: repo });
  assert.equal(created.status, 201);
  assert.equal(created.body.snapshot.status, "created");
  assert.match(created.body.snapshot.contentHash, /^[a-f0-9]{64}$/);
  assert.equal(repo.rows.size, 1);
  const stored = [...repo.rows.values()][0];
  assert.equal(stored.permissionBasis, payload.permissionBasis);
  assert.equal(stored.sourceStatus, "unverified");

  const duplicate = await handleSnapshotApi(request("POST", payload), { userId: "user-1", repository: repo });
  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.body.snapshot.status, "unchanged");

  const listed = await handleSnapshotApi(request("GET"), { userId: "user-1", repository: repo });
  assert.equal(listed.body.snapshots.length, 1);
  const deleted = await handleSnapshotApi(request("DELETE", undefined, "/api/snapshots/" + encodeURIComponent(stored.id)), {
    userId: "user-1", repository: repo
  });
  assert.equal(deleted.status, 200);
  assert.equal(repo.rows.size, 0);
});

test("rejects oversized JSON requests", async () => {
  const repo = memoryRepository();
  const result = await handleSnapshotApi(request("POST", { ...payload, text: "x".repeat(300_001) }), {
    userId: "user-1", repository: repo
  });
  assert.equal(result.status, 413);
});


test("returns 409 when a concurrent snapshot update wins the compare-and-swap", async () => {
  const repo = memoryRepository();
  repo.upsertSnapshot = async () => {
    const conflict = new Error("stale revision");
    conflict.code = "SNAPSHOT_CONFLICT";
    throw conflict;
  };
  const result = await handleSnapshotApi(request("POST", payload), { userId: "user-1", repository: repo });
  assert.equal(result.status, 409);
  assert.match(result.body.error, /modifié simultanément/);
});

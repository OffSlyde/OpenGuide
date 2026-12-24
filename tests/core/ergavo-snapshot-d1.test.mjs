import test from "node:test";
import assert from "node:assert/strict";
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

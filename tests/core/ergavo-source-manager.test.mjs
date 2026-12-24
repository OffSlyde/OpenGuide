import test from "node:test";
import assert from "node:assert/strict";
import { createSourceRegistry } from "../../backend/core/ergavo-source-registry.mjs";
import { createSnapshotIngestor } from "../../backend/core/ergavo-snapshot-ingest.mjs";

const approved = {
  id: "service-public", name: "Service Public", hosts: ["www.service-public.fr"],
  metiers: ["administration"], sourceType: "official", status: "approved",
  permissionStatus: "verified", robotsStatus: "verified", license: "Manual review completed",
  reviewer: "ERGAVO reviewer", reviewedAt: "2026-12-20T10:00:00.000Z"
};
const snapshot = {
  sourceId: "service-public", url: "https://www.service-public.fr/particuliers",
  title: "Démarches administratives", text: "Contenu documentaire fourni explicitement.",
  metier: "administration", collectedAt: "2026-12-24T10:00:00.000Z"
};
function setup(maxBytes) {
  const registry = createSourceRegistry([approved]);
  const records = new Map();
  const repository = {
    async getSnapshot(sourceId, url, metier) { return records.get([sourceId, url, metier].join("|")) ?? null; },
    async upsertSnapshot(record) { records.set([record.sourceId, record.url, record.metier].join("|"), record); }
  };
  return { ingestor: createSnapshotIngestor({ registry, repository, maxBytes }), records };
}

test("manual user attestation is distinct from independently verified permission", () => {
  const attested = createSourceRegistry([{ ...approved, permissionStatus: "user-attested", robotsStatus: "not-applicable" }]);
  assert.equal(attested.isApprovedFor(approved.id, approved.hosts[0], "administration"), true);
  const attestedForCrawl = createSourceRegistry([{ ...approved, permissionStatus: "user-attested", robotsStatus: "verified" }]);
  assert.equal(attestedForCrawl.isApprovedFor(approved.id, approved.hosts[0], "administration"), false);
});

test("source approval requires explicit permission and robots review", () => {
  const pending = createSourceRegistry([{ ...approved, status: "pending" }]);
  assert.equal(pending.isApprovedFor(approved.id, approved.hosts[0], "administration"), false);
  const unchecked = createSourceRegistry([{ ...approved, robotsStatus: "not-verified" }]);
  assert.equal(unchecked.isApprovedFor(approved.id, approved.hosts[0], "administration"), false);
  const registry = createSourceRegistry([approved]);
  assert.equal(registry.isApprovedFor(approved.id, approved.hosts[0], "administration"), true);
});

test("rejects host mismatch and profession outside source scope", async () => {
  const { ingestor } = setup();
  await assert.rejects(ingestor.ingest({ ...snapshot, url: "https://other.example.org/page" }), /not approved/);
  await assert.rejects(ingestor.ingest({ ...snapshot, metier: "automotive" }), /not approved/);
});

test("rejects invalid URLs, invalid dates and oversized snapshots", async () => {
  const { ingestor } = setup(10);
  await assert.rejects(ingestor.ingest({ ...snapshot, url: "http://www.service-public.fr/" }), /safe HTTPS/);
  await assert.rejects(ingestor.ingest({ ...snapshot, text: "court", collectedAt: "yesterday" }), /snapshot date/);
  await assert.rejects(ingestor.ingest({ ...snapshot, text: "ce contenu est trop long" }), /maxBytes/);
});

test("creates a fingerprinted snapshot and treats identical content as a no-op", async () => {
  const { ingestor, records } = setup();
  const first = await ingestor.ingest(snapshot);
  const second = await ingestor.ingest(snapshot);
  assert.equal(first.status, "created");
  assert.match(first.contentHash, /^[a-f0-9]{64}$/);
  assert.equal(second.status, "unchanged");
  assert.equal(records.size, 1);
});

test("changed content creates a new revision and retains prior fingerprint", async () => {
  const { ingestor, records } = setup();
  const first = await ingestor.ingest(snapshot);
  const second = await ingestor.ingest({ ...snapshot, text: "Contenu documentaire mis à jour." });
  assert.equal(second.status, "updated");
  assert.equal(second.revision, 2);
  const saved = [...records.values()][0];
  assert.equal(saved.previousContentHash, first.contentHash);
  assert.equal(saved.revision, 2);
  assert.equal(saved.sourceStatus, "unverified");
});

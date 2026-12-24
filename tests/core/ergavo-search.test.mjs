import test from "node:test";
import assert from "node:assert/strict";
import { buildSearchIndex, searchIndex } from "../../backend/core/ergavo-search.mjs";

const docs = [
  { id: "brake-fluid", title: "Liquide de frein : entretien", text: "Le liquide de frein doit être contrôlé selon les préconisations du constructeur. Remplacement et purge du circuit de freinage.", url: "https://www.bosch.com/automotive/brakes", metier: "automotive", tags: ["freinage", "maintenance"], collectedAt: "2026-12-01T10:00:00.000Z", publishedAt: "2026-10-01T00:00:00.000Z", sourceStatus: "verified", sourceType: "technical" },
  { id: "admin-letter", title: "Rédiger un courrier administratif", text: "Méthode de rédaction d'un courrier professionnel, suivi des demandes et classement des dossiers.", url: "https://www.service-public.fr/particuliers", metier: "administration", tags: ["courrier", "secrétariat"], collectedAt: "2026-12-02T10:00:00.000Z", sourceStatus: "unverified", sourceType: "official" },
  { id: "general-maintenance", title: "Maintenance préventive", text: "Planifier les opérations de maintenance et conserver les preuves d'intervention.", url: "https://developer.mozilla.org/en-US/docs/Web", metier: "general", tags: ["maintenance"], collectedAt: "2026-12-03T10:00:00.000Z", sourceStatus: "verified", sourceType: "guide" }
];

test("indexes valid documents and returns deterministic lexical results", () => {
  const index = buildSearchIndex(docs);
  const first = searchIndex(index, "liquide frein");
  const second = searchIndex(index, "liquide frein");
  assert.equal(index.size, 3);
  assert.deepEqual(first, second);
  assert.equal(first.total, 1);
  assert.equal(first.results[0].id, "brake-fluid");
  assert.deepEqual(first.results[0].matchedTerms, ["liquide", "frein"]);
});

test("normalizes French accents and boosts title and tags", () => {
  const index = buildSearchIndex(docs);
  const result = searchIndex(index, "secretariat courrier");
  assert.equal(result.total, 1);
  assert.equal(result.results[0].id, "admin-letter");
});

test("applies profession filter while retaining general documents", () => {
  const index = buildSearchIndex(docs);
  const result = searchIndex(index, "maintenance", { metier: "automotive" });
  assert.deepEqual(result.results.map(item => item.id).sort(), ["brake-fluid", "general-maintenance"]);
});

test("supports source status, source type and bounded result limit", () => {
  const index = buildSearchIndex(docs);
  const result = searchIndex(index, "maintenance", { sourceStatus: "verified", sourceType: "guide", limit: 500 });
  assert.equal(result.total, 1);
  assert.equal(result.results.length, 1);
  assert.equal(result.results[0].id, "general-maintenance");
});

test("rejects malformed, unsafe and duplicate documents", () => {
  assert.throws(() => buildSearchIndex([{ ...docs[0], url: "http://insecure.example.org" }]), /invalid search document/);
  assert.throws(() => buildSearchIndex([{ ...docs[0], url: "https://127.0.0.1/private" }]), /invalid search document/);
  assert.throws(() => buildSearchIndex([{ ...docs[0], url: "https://service.internal/data" }]), /invalid search document/);
  assert.throws(() => buildSearchIndex([docs[0], docs[0]]), /duplicate document id/);
});

test("returns empty results for malformed queries and validates document dates", () => {
  const index = buildSearchIndex(docs);
  assert.equal(searchIndex(index, "").total, 0);
  assert.equal(searchIndex(index, "x".repeat(257)).total, 0);
  assert.throws(() => buildSearchIndex([{ ...docs[0], collectedAt: "yesterday" }]), /invalid search document/);
});

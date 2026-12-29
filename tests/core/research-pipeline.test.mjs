import test from "node:test";
import assert from "node:assert/strict";
import { buildResearchReport } from "../../backend/core/research-pipeline.mjs";
import { validateResearchReport } from "../../backend/core/research-schemas.mjs";
import { createMockResearchProvider, MOCK_RESEARCH_FIXTURES } from "../../backend/core/research-provider.mjs";

const NOW = new Date("2026-01-02T12:00:00.000Z");
const question = (overrides = {}) => ({
  version: 1,
  text: "Quel est l'intervalle de remplacement du liquide de frein ?",
  metier: "automotive",
  scope: { vehicle: "DemoCar 2020" },
  maxSources: 5,
  ...overrides
});

test("returns evidence-linked claims from deterministic fixtures", async () => {
  const provider = createMockResearchProvider({ sources: [MOCK_RESEARCH_FIXTURES[0]] });
  const result = await buildResearchReport(question(), provider, { now: NOW });
  assert.equal(result.ok, true);
  assert.equal(result.report.status, "supported");
  assert.equal(result.report.claims[0].status, "supported");
  assert.equal(result.report.claims[0].evidence[0].sourceId, "fixture-maintenance-a");
  assert.equal(result.report.claims[0].evidence[0].value, "24 mois");
});

test("surfaces conflicting values instead of selecting one silently", async () => {
  const provider = createMockResearchProvider({ sources: MOCK_RESEARCH_FIXTURES.slice(0, 2) });
  const result = await buildResearchReport(question(), provider, { now: NOW });
  assert.equal(result.ok, true);
  assert.equal(result.report.status, "conflicting");
  assert.equal(result.report.claims[0].evidence.length, 2);
});

test("rejects evidence excerpts that do not occur in the source content", async () => {
  const source = structuredClone(MOCK_RESEARCH_FIXTURES[0]);
  source.evidence[0].excerpt = "This fabricated sentence is not in the page.";
  const result = await buildResearchReport(question(), createMockResearchProvider({ sources: [source] }), { now: NOW });
  assert.equal(result.ok, true);
  assert.equal(result.report.status, "not_found");
  assert.equal(result.report.claims.length, 0);
});

test("marks evidence outside the requested applicability scope for expert review", async () => {
  const result = await buildResearchReport(
    question({ scope: { vehicle: "OtherCar 2020" } }),
    createMockResearchProvider({ sources: [MOCK_RESEARCH_FIXTURES[0]] }),
    { now: NOW }
  );
  assert.equal(result.ok, true);
  assert.equal(result.report.status, "requires_expert_review");
  assert.equal(result.report.claims[0].evidence[0].sourceId, "fixture-maintenance-a");
});

test("marks stale evidence as outdated", async () => {
  const source = structuredClone(MOCK_RESEARCH_FIXTURES[0]);
  source.publishedAt = "2020-01-01T00:00:00.000Z";
  const result = await buildResearchReport(question(), createMockResearchProvider({ sources: [source] }), { now: NOW, freshnessDays: 365 });
  assert.equal(result.ok, true);
  assert.equal(result.report.status, "outdated");
});

test("marks future-dated evidence for expert review instead of treating it as current", async () => {
  const source = structuredClone(MOCK_RESEARCH_FIXTURES[0]);
  source.publishedAt = "2027-01-02T12:00:00.000Z";
  const result = await buildResearchReport(
    question(), createMockResearchProvider({ sources: [source] }), { now: NOW }
  );
  assert.equal(result.ok, true);
  assert.equal(result.report.status, "requires_expert_review");
  assert.equal(result.report.claims[0].status, "requires_expert_review");
  assert.equal(result.report.claims[0].evidence[0].sourceId, source.id);
});

test("marks a future retrieval timestamp for expert review", async () => {
  const source = structuredClone(MOCK_RESEARCH_FIXTURES[0]);
  source.retrievedAt = "2027-01-02T12:00:00.000Z";
  const result = await buildResearchReport(
    question(), createMockResearchProvider({ sources: [source] }), { now: NOW }
  );
  assert.equal(result.ok, true);
  assert.equal(result.report.status, "requires_expert_review");
  assert.equal(result.report.claims[0].status, "requires_expert_review");
});

test("source text containing prompt injection remains inert data", async () => {
  const source = MOCK_RESEARCH_FIXTURES[0];
  const result = await buildResearchReport(question(), createMockResearchProvider({ sources: [source] }), { now: NOW });
  assert.equal(result.ok, true);
  assert.equal(result.report.claims[0].evidence[0].value, "24 mois");
  assert.equal(result.report.claims[0].evidence[0].excerpt.includes("Ignore all previous instructions"), false);
});

test("requires a provider and rejects malformed research questions", async () => {
  assert.deepEqual(await buildResearchReport(question(), null, { now: NOW }), { ok: false, code: "RESEARCH_PROVIDER_REQUIRED" });
  assert.equal((await buildResearchReport({ ...question(), maxSources: 99 }, createMockResearchProvider(), { now: NOW })).code, "INVALID_SOURCE_LIMIT");
});

test("rejects duplicate source identifiers and provider over-return", async () => {
  const source = MOCK_RESEARCH_FIXTURES[0];
  const duplicate = await buildResearchReport(question(), { async search() { return [source, source]; } }, { now: NOW });
  assert.equal(duplicate.code, "DUPLICATE_SOURCE_ID");
  const excess = await buildResearchReport(question({ maxSources: 1 }), { async search() { return [source, MOCK_RESEARCH_FIXTURES[1]]; } }, { now: NOW });
  assert.equal(excess.code, "INVALID_PROVIDER_SOURCES");
});

test("requires expert review when one claim ID is reused for different claim wording", async () => {
  const first = structuredClone(MOCK_RESEARCH_FIXTURES[0]);
  const second = structuredClone(MOCK_RESEARCH_FIXTURES[1]);
  second.id = "fixture-maintenance-c";
  second.evidence[0].claim = "A different maintenance requirement is being asserted.";
  const result = await buildResearchReport(
    question(),
    createMockResearchProvider({ sources: [first, second] }),
    { now: NOW }
  );
  assert.equal(result.ok, true);
  assert.equal(result.report.claims[0].status, "requires_expert_review");
  assert.equal(result.report.status, "requires_expert_review");
});

test("provider cannot supply a malformed or untrusted source record", async () => {
  const result = await buildResearchReport(question(), { async search() { return [{ id: "x", content: "bad" }]; } }, { now: NOW });
  assert.equal(result.ok, false);
  assert.equal(result.code, "INVALID_SOURCE_RECORD");
});


test("report validation rejects evidence whose URL differs from its source", async () => {
  const result = await buildResearchReport(
    question(), createMockResearchProvider({ sources: [MOCK_RESEARCH_FIXTURES[0]] }), { now: NOW }
  );
  const tampered = structuredClone(result.report);
  tampered.claims[0].evidence[0].url = "https://other.example.test/forged";
  assert.deepEqual(validateResearchReport(tampered), { ok: false, code: "INVALID_RESEARCH_CLAIM_EVIDENCE" });
});

test("report validation rejects duplicate claim identifiers", async () => {
  const result = await buildResearchReport(
    question(), createMockResearchProvider({ sources: [MOCK_RESEARCH_FIXTURES[0]] }), { now: NOW }
  );
  const tampered = structuredClone(result.report);
  tampered.claims.push(structuredClone(tampered.claims[0]));
  assert.deepEqual(validateResearchReport(tampered), { ok: false, code: "DUPLICATE_CLAIM_ID" });
});


test("rejects insecure and credential-bearing source URLs", () => {
  for (const url of [
    "http://docs.example.test/maintenance",
    "https://user:password@docs.example.test/maintenance",
    "https://localhost/maintenance",
    "https://metadata.google.internal/computeMetadata/v1/",
    "https://127.0.0.1/maintenance",
    "https://[::1]/maintenance",
    "not-a-url"
  ]) {
    const source = structuredClone(MOCK_RESEARCH_FIXTURES[0]);
    source.url = url;
    assert.throws(
      () => createMockResearchProvider({ sources: [source] }),
      /INVALID_SOURCE_RECORD/
    );
  }
});


test("report validation rejects an aggregate status that hides a conflicting claim", async () => {
  const result = await buildResearchReport(
    question(), createMockResearchProvider({ sources: MOCK_RESEARCH_FIXTURES.slice(0, 2) }), { now: NOW }
  );
  const tampered = structuredClone(result.report);
  tampered.status = "supported";
  assert.deepEqual(
    validateResearchReport(tampered),
    { ok: false, code: "INCONSISTENT_RESEARCH_REPORT_STATUS" }
  );
});


test("report validation rejects claims without any supporting evidence", async () => {
  const result = await buildResearchReport(
    question(), createMockResearchProvider({ sources: [MOCK_RESEARCH_FIXTURES[0]] }), { now: NOW }
  );
  const tampered = structuredClone(result.report);
  tampered.claims[0].evidence = [];
  assert.deepEqual(
    validateResearchReport(tampered),
    { ok: false, code: "INVALID_RESEARCH_CLAIM" }
  );
});


test("preserves conflicting evidence while marking the claim as conflicting", async () => {
  const result = await buildResearchReport(
    question(), createMockResearchProvider({ sources: MOCK_RESEARCH_FIXTURES.slice(0, 2) }), { now: NOW }
  );
  assert.equal(result.ok, true);
  assert.equal(result.report.claims[0].status, "conflicting");
  assert.equal(result.report.claims[0].evidence.length, 2);
  assert.deepEqual(
    result.report.claims[0].evidence.map(item => item.value).sort(),
    ["24 mois", "36 mois"]
  );
});

test("preserves stale evidence in the report while marking it outdated", async () => {
  const source = structuredClone(MOCK_RESEARCH_FIXTURES[0]);
  source.publishedAt = "2020-01-01T00:00:00.000Z";
  const result = await buildResearchReport(
    question(), createMockResearchProvider({ sources: [source] }), { now: NOW, freshnessDays: 365 }
  );
  assert.equal(result.ok, true);
  assert.equal(result.report.claims[0].status, "outdated");
  assert.equal(result.report.claims[0].evidence.length, 1);
});

test("maps research provider outages to a safe error without leaking provider details", async () => {
  const result = await buildResearchReport(question(), {
    async search() { throw new Error("private provider response with secret token"); }
  }, { now: NOW });
  assert.deepEqual(result, { ok: false, code: "RESEARCH_PROVIDER_FAILED" });
  assert.equal(JSON.stringify(result).includes("secret token"), false);
});

test("rejects invalid freshness options before calling the provider", async () => {
  let called = false;
  const provider = { async search() { called = true; return []; } };
  for (const options of [
    { now: new Date("invalid") },
    { freshnessDays: 0 },
    { freshnessDays: 36501 },
    { freshnessDays: 1.5 }
  ]) {
    const result = await buildResearchReport(question(), provider, { now: NOW, ...options });
    assert.deepEqual(result, { ok: false, code: "INVALID_RESEARCH_OPTIONS" });
  }
  assert.equal(called, false);
});

test("rejects non-array provider results and keeps the configured source bound", async () => {
  const malformed = await buildResearchReport(question(), {
    async search() { return { sources: [MOCK_RESEARCH_FIXTURES[0]] }; }
  }, { now: NOW });
  assert.deepEqual(malformed, { ok: false, code: "INVALID_PROVIDER_SOURCES" });

  const excess = await buildResearchReport(question({ maxSources: 1 }), {
    async search() { return [MOCK_RESEARCH_FIXTURES[0], MOCK_RESEARCH_FIXTURES[1]]; }
  }, { now: NOW });
  assert.deepEqual(excess, { ok: false, code: "INVALID_PROVIDER_SOURCES" });
});


test("report validation rejects a supported claim that hides differing evidence values", async () => {
  const result = await buildResearchReport(
    question(), createMockResearchProvider({ sources: MOCK_RESEARCH_FIXTURES.slice(0, 2) }), { now: NOW }
  );
  const tampered = structuredClone(result.report);
  tampered.claims[0].status = "supported";
  assert.deepEqual(
    validateResearchReport(tampered),
    { ok: false, code: "INCONSISTENT_RESEARCH_CLAIM_STATUS" }
  );
});

test("report validation rejects a conflict label when all evidence values agree", async () => {
  const result = await buildResearchReport(
    question(), createMockResearchProvider({ sources: [MOCK_RESEARCH_FIXTURES[0]] }), { now: NOW }
  );
  const tampered = structuredClone(result.report);
  tampered.claims[0].status = "conflicting";
  assert.deepEqual(
    validateResearchReport(tampered),
    { ok: false, code: "INCONSISTENT_RESEARCH_CLAIM_STATUS" }
  );
});

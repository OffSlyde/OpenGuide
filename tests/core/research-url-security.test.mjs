import test from "node:test";
import assert from "node:assert/strict";
import { validateSourceRecord } from "../../backend/core/research-schemas.mjs";
import { MOCK_RESEARCH_FIXTURES } from "../../backend/core/research-provider.mjs";

test("rejects local and loopback hostnames with trailing DNS root dots", () => {
  for (const url of [
    "https://localhost./maintenance",
    "https://localhost../maintenance",
    "https://service.localhost./maintenance",
    "https://metadata.google.internal./computeMetadata/v1/",
    "https://127.0.0.1./maintenance"
  ]) {
    const source = { ...structuredClone(MOCK_RESEARCH_FIXTURES[0]), url };
    assert.deepEqual(validateSourceRecord(source), { ok: false, code: "INVALID_SOURCE_RECORD" }, url);
  }
});

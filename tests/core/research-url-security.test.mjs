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

test("rejects alternate numeric spellings of the IPv4 loopback address", () => {
  for (const url of [
    "https://2130706433/maintenance",
    "https://0x7f000001/maintenance",
    "https://0177.0.0.1/maintenance"
  ]) {
    const source = { ...structuredClone(MOCK_RESEARCH_FIXTURES[0]), url };
    assert.deepEqual(validateSourceRecord(source), { ok: false, code: "INVALID_SOURCE_RECORD" }, url);
  }
});


test("rejects abbreviated and mixed-radix IPv4 loopback spellings", () => {
  for (const url of [
    "https://127.1/maintenance",
    "https://127.0.1/maintenance",
    "https://0x7f.0.0.1/maintenance",
    "https://0177.1/maintenance"
  ]) {
    const source = { ...structuredClone(MOCK_RESEARCH_FIXTURES[0]), url };
    assert.deepEqual(validateSourceRecord(source), { ok: false, code: "INVALID_SOURCE_RECORD" }, url);
  }
});

test("rejects IPv6 loopback and local names with trailing DNS root dots", () => {
  for (const url of [
    "https://[::1]/maintenance",
    "https://printer.local./maintenance",
    "https://service.internal../maintenance"
  ]) {
    const source = { ...structuredClone(MOCK_RESEARCH_FIXTURES[0]), url };
    assert.deepEqual(validateSourceRecord(source), { ok: false, code: "INVALID_SOURCE_RECORD" }, url);
  }
});

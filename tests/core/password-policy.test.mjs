import test from "node:test";
import assert from "node:assert/strict";
import { validatePassword } from "../../backend/core/password-policy.mjs";

test("accepts a password meeting all five requirements", () => {
  assert.deepEqual(validatePassword("OpenGuide!2026"), { valid: true, error: null });
});

test("rejects passwords shorter than 12 characters", () => {
  assert.match(validatePassword("Abc!1234567").error, /12 et 128/);
});

test("requires uppercase, lowercase, digit and special character", () => {
  for (const password of ["openguide!2026", "OPENGUIDE!2026", "OpenGuide!abcd", "OpenGuide2026"]) {
    assert.equal(validatePassword(password).valid, false, password);
  }
});

test("does not count whitespace as a special character", () => {
  assert.match(validatePassword("OpenGuide 2026").error, /caractère spécial/);
});

test("rejects passwords over 128 characters", () => {
  assert.match(validatePassword("Aa1!" + "x".repeat(125)).error, /12 et 128/);
});

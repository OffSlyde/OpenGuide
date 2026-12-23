import test from "node:test";
import assert from "node:assert/strict";
import { validatePassword } from "../../backend/core/password-policy.mjs";

test("accepts passwords with at least 8 characters without composition requirements", () => {
  for (const password of ["abcdefgh", "12345678", "OpenGuide!2026"]) {
    assert.deepEqual(validatePassword(password), { valid: true, error: null });
  }
});

test("rejects passwords shorter than 8 characters", () => {
  assert.match(validatePassword("abcdefg").error, /8 et 128/);
});

test("rejects passwords over 128 characters", () => {
  assert.match(validatePassword("x".repeat(129)).error, /8 et 128/);
});

test("rejects non-string passwords", () => {
  assert.equal(validatePassword(null).valid, false);
});

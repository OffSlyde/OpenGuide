import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { createVerificationToken, hashVerificationToken, isVerificationTokenUsable } from "../../backend/core/email-verification.mjs";

globalThis.crypto ??= webcrypto;

test("creates a high-entropy token and stores only a SHA-256 digest", async () => {
  const now = Date.parse("2026-12-22T12:00:00.000Z");
  const result = await createVerificationToken({ now });
  assert.equal(result.token.length, 43);
  assert.match(result.tokenHash, /^[a-f0-9]{64}$/);
  assert.equal(result.expiresAt, "2026-12-22T12:30:00.000Z");
  assert.notEqual(result.token, result.tokenHash);
});

test("accepts only the matching, unexpired and unused token", async () => {
  const now = Date.parse("2026-12-22T12:00:00.000Z");
  const result = await createVerificationToken({ now });
  const input = { token: result.token, tokenHash: result.tokenHash, expiresAt: result.expiresAt, now };
  assert.equal(await isVerificationTokenUsable(input), true);
  assert.equal(await isVerificationTokenUsable({ ...input, token: result.token + "x" }), false);
  assert.equal(await isVerificationTokenUsable({ ...input, usedAt: "2026-12-22T12:01:00.000Z" }), false);
  assert.equal(await isVerificationTokenUsable({ ...input, now: now + 30 * 60 * 1000 }), false);
});

test("rejects malformed tokens and invalid expiry windows", async () => {
  await assert.rejects(hashVerificationToken("short"), /invalide/);
  await assert.rejects(createVerificationToken({ ttlMs: 1000 }), /validité/);
  assert.equal(await isVerificationTokenUsable({ token: "short", tokenHash: "x", expiresAt: "not-a-date" }), false);
});

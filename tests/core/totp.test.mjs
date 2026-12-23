import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { generateTotpCode,verifyTotpCode,generateTotpSecret,encryptTotpSecret,decryptTotpSecret,generateRecoveryCodes,hashRecoveryCode } from "../../backend/core/totp.mjs";
globalThis.crypto??=webcrypto;
test("TOTP matches RFC 6238 SHA-1 test vector at 59 seconds",async()=>{assert.equal(await generateTotpCode("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",1),"287082");});
test("TOTP accepts a valid code once within the configured time window",async()=>{const secret=generateTotpSecret(),now=1_700_000_000_000,step=Math.floor(now/30000),code=await generateTotpCode(secret,step);assert.equal(await verifyTotpCode(secret,code,{now,window:1}),step);assert.equal(await verifyTotpCode(secret,code,{now,window:1,lastStep:step}),null);assert.equal(await verifyTotpCode(secret,"abc123",{now}),null);});
test("TOTP secrets are authenticated-encrypted and recovery codes are one-time-ready",async()=>{const key=Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url"),secret=generateTotpSecret(),encrypted=await encryptTotpSecret(secret,key);assert.notEqual(encrypted,secret);assert.equal(await decryptTotpSecret(encrypted,key),secret);await assert.rejects(()=>decryptTotpSecret(encrypted,Buffer.alloc(32,7).toString("base64url")));const codes=generateRecoveryCodes();assert.equal(codes.length,10);assert.equal(new Set(codes).size,10);assert.equal(await hashRecoveryCode(codes[0]),await hashRecoveryCode(codes[0]));});

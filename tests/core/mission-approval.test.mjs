import test from "node:test";
import assert from "node:assert/strict";
import { classifyToolApproval, validateApprovalDecision } from "../../backend/core/mission-approval.mjs";

test("read and compute tools may execute automatically", () => {
  assert.deepEqual(classifyToolApproval({ id: "text.analyze", risk: "read" }), {
    allowed: true, requiresApproval: false, reason: "LOW_RISK_AUTOMATED"
  });
  assert.equal(classifyToolApproval({ id: "math.calculate", risk: "compute" }).requiresApproval, false);
});

test("writes and external actions require human approval", () => {
  for (const risk of ["write", "external_action", "communication"]) {
    assert.deepEqual(classifyToolApproval({ id: "future.tool", risk }), {
      allowed: true, requiresApproval: true, reason: "HUMAN_APPROVAL_REQUIRED"
    });
  }
});

test("unknown and malformed tools fail closed", () => {
  assert.equal(classifyToolApproval({ id: "future.tool", risk: "unknown" }).allowed, false);
  assert.equal(classifyToolApproval({ id: "future.tool" }).reason, "UNKNOWN_RISK");
  assert.equal(classifyToolApproval(null).reason, "INVALID_TOOL_DESCRIPTOR");
});

test("approval is bound to the exact action and authenticated actor", () => {
  const approval = {
    status: "approved", actorId: "user-123",
    actionFingerprint: "sha256:action-abc",
    approvedAt: "2026-12-28T10:00:00.000Z",
    expiresAt: "2026-12-28T10:15:00.000Z"
  };
  assert.deepEqual(validateApprovalDecision({
    approval, actorId: "user-123", actionFingerprint: "sha256:action-abc",
    now: "2026-12-28T10:05:00.000Z"
  }), { valid: true, code: "APPROVAL_VALID" });
  assert.equal(validateApprovalDecision({
    approval, actorId: "user-456", actionFingerprint: "sha256:action-abc"
  }).code, "APPROVAL_ACTOR_MISMATCH");
  assert.equal(validateApprovalDecision({
    approval, actorId: "user-123", actionFingerprint: "sha256:other-action"
  }).code, "APPROVAL_ACTION_MISMATCH");
});

test("expired and future approvals are rejected", () => {
  const approval = {
    status: "approved", actorId: "user-123", actionFingerprint: "sha256:action-abc",
    approvedAt: "2026-12-28T10:00:00.000Z", expiresAt: "2026-12-28T10:15:00.000Z"
  };
  assert.equal(validateApprovalDecision({
    approval, actorId: "user-123", actionFingerprint: "sha256:action-abc",
    now: "2026-12-28T10:16:00.000Z"
  }).code, "APPROVAL_EXPIRED_OR_NOT_YET_VALID");
  assert.equal(validateApprovalDecision({
    approval: { ...approval, approvedAt: "2026-12-28T10:20:00.000Z" },
    actorId: "user-123", actionFingerprint: "sha256:action-abc",
    now: "2026-12-28T10:10:00.000Z"
  }).code, "APPROVAL_EXPIRED_OR_NOT_YET_VALID");
  assert.equal(validateApprovalDecision({
    approval: { ...approval, expiresAt: "invalid" },
    actorId: "user-123", actionFingerprint: "sha256:action-abc"
  }).code, "APPROVAL_EXPIRY_INVALID");
});

test("missing, pending and malformed approvals are rejected", () => {
  assert.equal(validateApprovalDecision({ approval: null, actorId: "u", actionFingerprint: "f" }).code, "APPROVAL_MISSING");
  assert.equal(validateApprovalDecision({
    approval: { status: "pending" }, actorId: "u", actionFingerprint: "f"
  }).code, "APPROVAL_NOT_GRANTED");
  assert.equal(validateApprovalDecision({
    approval: { status: "approved", actorId: "u", actionFingerprint: "f", approvedAt: "not-a-date", expiresAt: "2026-12-28T11:00:00.000Z" },
    actorId: "u", actionFingerprint: "f"
  }).code, "APPROVAL_TIMESTAMP_INVALID");
});

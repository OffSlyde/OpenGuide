const AUTO_EXECUTION_RISKS = new Set(["read", "compute"]);
const APPROVAL_REQUIRED_RISKS = new Set(["write", "external_action", "communication"]);

/**
 * Classify whether a registered tool may execute without a human decision.
 * Unknown or malformed risk levels fail closed. Callers must enforce this
 * decision before invoking a tool; this function never approves an action.
 */
export function classifyToolApproval(tool) {
  if (!tool || typeof tool !== "object" || typeof tool.id !== "string" || !tool.id.trim()) {
    return { allowed: false, requiresApproval: true, reason: "INVALID_TOOL_DESCRIPTOR" };
  }
  if (typeof tool.risk !== "string") {
    return { allowed: false, requiresApproval: true, reason: "UNKNOWN_RISK" };
  }
  if (AUTO_EXECUTION_RISKS.has(tool.risk)) {
    return { allowed: true, requiresApproval: false, reason: "LOW_RISK_AUTOMATED" };
  }
  if (APPROVAL_REQUIRED_RISKS.has(tool.risk)) {
    return { allowed: true, requiresApproval: true, reason: "HUMAN_APPROVAL_REQUIRED" };
  }
  return { allowed: false, requiresApproval: true, reason: "UNKNOWN_RISK" };
}

/** Validate that an approval belongs to this actor and this exact action. */
export function validateApprovalDecision({ approval, actionFingerprint, actorId, now: currentTime = new Date() }) {
  if (!approval || typeof approval !== "object" || Array.isArray(approval)) {
    return { valid: false, code: "APPROVAL_MISSING" };
  }
  if (approval.status !== "approved") return { valid: false, code: "APPROVAL_NOT_GRANTED" };
  if (typeof actorId !== "string" || !actorId || approval.actorId !== actorId) {
    return { valid: false, code: "APPROVAL_ACTOR_MISMATCH" };
  }
  if (typeof actionFingerprint !== "string" || !actionFingerprint ||
      approval.actionFingerprint !== actionFingerprint) {
    return { valid: false, code: "APPROVAL_ACTION_MISMATCH" };
  }
  if (typeof approval.approvedAt !== "string" || !Number.isFinite(Date.parse(approval.approvedAt))) {
    return { valid: false, code: "APPROVAL_TIMESTAMP_INVALID" };
  }
  if (typeof approval.expiresAt !== "string" || !Number.isFinite(Date.parse(approval.expiresAt))) {
    return { valid: false, code: "APPROVAL_EXPIRY_INVALID" };
  }
  const approvedAt = Date.parse(approval.approvedAt);
  const expiresAt = Date.parse(approval.expiresAt);
  const nowMs = currentTime instanceof Date ? currentTime.getTime() : Date.parse(currentTime);
  if (!Number.isFinite(nowMs) || approvedAt > nowMs || expiresAt <= nowMs || approvedAt >= expiresAt) {
    return { valid: false, code: "APPROVAL_EXPIRED_OR_NOT_YET_VALID" };
  }
  return { valid: true, code: "APPROVAL_VALID" };
}

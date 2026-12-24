const ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;
const METIER_PATTERN = /^[a-z0-9_-]{1,40}$/i;
const SOURCE_TYPES = new Set(["official", "technical", "reference", "educational", "professional"]);
const STATUSES = new Set(["pending", "approved", "suspended", "revoked"]);
const REVIEW_STATES = new Set(["verified", "user-attested", "not-verified", "not-applicable"]);

function validHost(host) {
  return typeof host === "string" && host === host.toLowerCase() &&
    host.length <= 253 && host.includes(".") &&
    !host.startsWith(".") && !host.endsWith(".") &&
    !/[\s/@:#?*]/.test(host) &&
    !/\.(local|internal|test|example)$/i.test(host);
}

/**
 * Normalize a source record. Approval is deliberately separate from URL validity:
 * an HTTPS URL is not evidence that collection is permitted.
 */
export function normalizeSourceEntry(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const { id, name, hosts, metiers, sourceType, status = "pending",
    permissionStatus = "not-verified", robotsStatus = "not-verified",
    license, termsUrl = null, reviewer = null, reviewedAt = null, policyNotes = "" } = input;
  if (typeof id !== "string" || !ID_PATTERN.test(id)) return null;
  if (typeof name !== "string" || !name.trim() || name.length > 200) return null;
  if (!Array.isArray(hosts) || !hosts.length || hosts.length > 20 ||
      hosts.some(host => !validHost(host)) || new Set(hosts).size !== hosts.length) return null;
  if (!Array.isArray(metiers) || !metiers.length || metiers.length > 50 ||
      metiers.some(value => typeof value !== "string" || !METIER_PATTERN.test(value))) return null;
  if (!SOURCE_TYPES.has(sourceType) || !STATUSES.has(status) ||
      !REVIEW_STATES.has(permissionStatus) || !REVIEW_STATES.has(robotsStatus)) return null;
  if (typeof license !== "string" || !license.trim() || license.length > 500) return null;
  if (termsUrl !== null) {
    try { const u = new URL(termsUrl); if (u.protocol !== "https:" || u.username || u.password) return null; }
    catch { return null; }
  }
  if (reviewer !== null && (typeof reviewer !== "string" || reviewer.length > 120)) return null;
  if (reviewedAt !== null && (typeof reviewedAt !== "string" || !Number.isFinite(Date.parse(reviewedAt)))) return null;
  if (typeof policyNotes !== "string" || policyNotes.length > 2000) return null;
  return Object.freeze({ id, name: name.trim(), hosts: [...hosts], metiers: [...new Set(metiers)],
    sourceType, status, permissionStatus, robotsStatus, license, termsUrl, reviewer, reviewedAt, policyNotes });
}

export function createSourceRegistry(entries = []) {
  if (!Array.isArray(entries) || entries.length > 1000) throw new TypeError("entries must be an array of at most 1000 items");
  const sources = new Map();
  for (const raw of entries) {
    const source = normalizeSourceEntry(raw);
    if (!source) throw new TypeError("invalid source registry entry");
    if (sources.has(source.id)) throw new TypeError("duplicate source id");
    sources.set(source.id, source);
  }
  return Object.freeze({
    get(id) { return sources.get(id) ?? null; },
    list() { return [...sources.values()]; },
    isApprovedFor(id, host, metier) {
      const source = sources.get(id);
      return Boolean(source && source.status === "approved" &&
        (source.permissionStatus === "verified" || (source.permissionStatus === "user-attested" && source.robotsStatus === "not-applicable")) &&
        ["verified", "not-applicable"].includes(source.robotsStatus) &&
        source.hosts.includes(host) && (source.metiers.includes(metier) || source.metiers.includes("general")));
    }
  });
}

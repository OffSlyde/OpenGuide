const MAX_TEXT = 4000;
const MAX_SOURCES = 10;
const MAX_EVIDENCE = 20;
const fail = code => ({ ok: false, code });
const isRecord = value => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const exactKeys = (value, keys) => Object.keys(value).length === keys.length && Object.keys(value).every(key => keys.includes(key));
const validIsoDate = value => typeof value === "string" && Number.isFinite(Date.parse(value)) && value.length >= 20 && value[4] === "-" && value[7] === "-" && value[10] === "T";
const validText = (value, max = MAX_TEXT) => typeof value === "string" && value.trim().length > 0 && value.length <= max;
const validHttpsUrl = value => {
  if (typeof value !== "string" || value.length > 2000) return false;
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.+$/, "");
    // Source records must identify public DNS names, never local or literal IP targets.
    // This is a schema-level guard, not a substitute for DNS/IP checks in a future fetch adapter.
    const ipLiteral = hostname.includes(":") || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname);
    const localName = hostname === "localhost" || hostname.endsWith(".localhost") ||
      hostname.endsWith(".local") || hostname.endsWith(".internal");
    return url.protocol === "https:" && Boolean(hostname) && !url.username && !url.password &&
      !ipLiteral && !localName;
  } catch {
    return false;
  }
};

export function validateResearchQuestion(value) {
  if (!isRecord(value) || !exactKeys(value, ["version", "text", "metier", "scope", "maxSources"])) return fail("INVALID_RESEARCH_QUESTION");
  if (value.version !== 1 || !validText(value.text, 1000) || !validText(value.metier, 80)) return fail("INVALID_RESEARCH_QUESTION");
  if (!isRecord(value.scope) || Object.keys(value.scope).length > 8 ||
      Object.entries(value.scope).some(([key, item]) => !/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(key) || !validText(item, 120))) return fail("INVALID_RESEARCH_SCOPE");
  if (!Number.isInteger(value.maxSources) || value.maxSources < 1 || value.maxSources > MAX_SOURCES) return fail("INVALID_SOURCE_LIMIT");
  return { ok: true, value };
}

export function validateSourceRecord(value) {
  const keys = ["id", "url", "title", "publisher", "publishedAt", "retrievedAt", "scope", "content", "evidence"];
  if (!isRecord(value) || !exactKeys(value, keys)) return fail("INVALID_SOURCE_RECORD");
  if (!/^[a-zA-Z0-9._:-]{1,100}$/.test(value.id) ||
      !validHttpsUrl(value.url) ||
      !validText(value.title, 240) || !validText(value.publisher, 160) ||
      !validIsoDate(value.retrievedAt) || (value.publishedAt !== null && !validIsoDate(value.publishedAt)) ||
      !validText(value.content, 20000) || !isRecord(value.scope) ||
      Object.entries(value.scope).some(([key, item]) => !validText(key, 40) || !validText(item, 120)) ||
      !Array.isArray(value.evidence) || value.evidence.length > MAX_EVIDENCE) return fail("INVALID_SOURCE_RECORD");
  for (const item of value.evidence) {
    if (!isRecord(item) || !exactKeys(item, ["claimId", "claim", "value", "excerpt"]) ||
        !/^[a-zA-Z0-9._:-]{1,100}$/.test(item.claimId) || !validText(item.claim, 500) ||
        !validText(item.value, 300) || !validText(item.excerpt, 1000)) return fail("INVALID_EVIDENCE_RECORD");
  }
  return { ok: true, value };
}

export function validateResearchReport(value) {
  const statuses = new Set(["supported", "partially_supported", "conflicting", "outdated", "not_found", "requires_expert_review"]);
  if (!isRecord(value) || value.version !== 1 || !validText(value.question, 1000) ||
      !validText(value.metier, 80) ||
      !Array.isArray(value.sources) || value.sources.length > MAX_SOURCES ||
      !Array.isArray(value.claims) || value.claims.length > MAX_EVIDENCE * MAX_SOURCES ||
      !statuses.has(value.status) || !validIsoDate(value.generatedAt)) return fail("INVALID_RESEARCH_REPORT");

  const sourceById = new Map();
  for (const source of value.sources) {
    if (!isRecord(source) || !exactKeys(source, ["id", "url", "title", "publisher", "publishedAt", "retrievedAt", "scope"]) ||
        !/^[a-zA-Z0-9._:-]{1,100}$/.test(source.id) || !validHttpsUrl(source.url) ||
        !validText(source.title, 240) || !validText(source.publisher, 160) ||
        !validIsoDate(source.retrievedAt) || (source.publishedAt !== null && !validIsoDate(source.publishedAt)) ||
        !isRecord(source.scope) ||
        Object.entries(source.scope).some(([key, item]) => !validText(key, 40) || !validText(item, 120))) {
      return fail("INVALID_RESEARCH_SOURCE");
    }
    if (sourceById.has(source.id)) return fail("DUPLICATE_SOURCE_ID");
    sourceById.set(source.id, source);
  }

  const claimIds = new Set();
  for (const claim of value.claims) {
    if (!isRecord(claim) || !validText(claim.id, 100) || !validText(claim.text, 500) ||
        !statuses.has(claim.status) || !Array.isArray(claim.evidence) || claim.evidence.length < 1 || claim.evidence.length > MAX_SOURCES * MAX_EVIDENCE) return fail("INVALID_RESEARCH_CLAIM");
    if (claimIds.has(claim.id)) return fail("DUPLICATE_CLAIM_ID");
    claimIds.add(claim.id);
    for (const item of claim.evidence) {
      const source = isRecord(item) ? sourceById.get(item.sourceId) : null;
      if (!source || !validHttpsUrl(item.url) || item.url !== source.url ||
          !validText(item.excerpt, 1000) || !validText(item.value, 300) ||
          (item.publishedAt !== null && !validIsoDate(item.publishedAt)) ||
          item.publishedAt !== source.publishedAt) return fail("INVALID_RESEARCH_CLAIM_EVIDENCE");
    }
    // A report must not label materially different evidence values as simply supported,
    // nor claim a conflict when every cited source gives the same value.
    const evidenceValues = new Set(claim.evidence.map(item => item.value));
    if ((claim.status === "conflicting" && evidenceValues.size < 2) ||
        (claim.status === "supported" && evidenceValues.size > 1)) {
      return fail("INCONSISTENT_RESEARCH_CLAIM_STATUS");
    }
  }
  const statusOrder = ["conflicting", "outdated", "requires_expert_review", "partially_supported", "supported", "not_found"];
  const expectedStatus = value.claims.length
    ? statusOrder.find(status => value.claims.some(claim => claim.status === status)) || "not_found"
    : "not_found";
  if (value.status !== expectedStatus) return fail("INCONSISTENT_RESEARCH_REPORT_STATUS");
  return { ok: true, value };
}

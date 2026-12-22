const MAX_TEXT = 4000;
const MAX_SOURCES = 10;
const MAX_EVIDENCE = 20;
const fail = code => ({ ok: false, code });
const isRecord = value => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const exactKeys = (value, keys) => Object.keys(value).length === keys.length && Object.keys(value).every(key => keys.includes(key));
const validIsoDate = value => typeof value === "string" && Number.isFinite(Date.parse(value)) && /^\d{4}-\d{2}-\d{2}T/.test(value);
const validText = (value, max = MAX_TEXT) => typeof value === "string" && value.trim().length > 0 && value.length <= max;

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
      typeof value.url !== "string" || !/^https:\/\/[a-z0-9.-]+(?::\d+)?\//i.test(value.url) || value.url.length > 2000 ||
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
      !Array.isArray(value.sources) || value.sources.length > MAX_SOURCES ||
      !Array.isArray(value.claims) || value.claims.length > MAX_EVIDENCE * MAX_SOURCES ||
      !statuses.has(value.status) || !validIsoDate(value.generatedAt)) return fail("INVALID_RESEARCH_REPORT");
  const sourceIds = new Set(value.sources.map(source => source.id));
  if (sourceIds.size !== value.sources.length) return fail("DUPLICATE_SOURCE_ID");
  for (const claim of value.claims) {
    if (!isRecord(claim) || !validText(claim.id, 100) || !validText(claim.text, 500) ||
        !statuses.has(claim.status) || !Array.isArray(claim.evidence) ||
        claim.evidence.some(item => !isRecord(item) || !sourceIds.has(item.sourceId) ||
          !validText(item.excerpt, 1000) || !validText(item.value, 300))) return fail("INVALID_RESEARCH_CLAIM");
  }
  return { ok: true, value };
}

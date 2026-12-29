import {
  validateResearchQuestion,
  validateResearchReport,
  validateSourceRecord
} from "./research-schemas.mjs";

const DAY_MS = 86400000;
const STATUS_ORDER = ["conflicting", "outdated", "requires_expert_review", "partially_supported", "supported", "not_found"];

function scopeMatches(required, actual) {
  return Object.entries(required).every(([key, value]) => actual[key] === value);
}

function classifyEvidence(items, requiredScope, now, freshnessDays) {
  const applicable = items.filter(item => scopeMatches(requiredScope, item.source.scope));
  if (!applicable.length) return { status: "requires_expert_review", evidence: items.map(item => item.evidence) };

  // A provider must not be able to reuse one claim ID for different claim text.
  // Keep the evidence visible, but do not silently attach it to the first wording.
  const claimTexts = new Set(items.map(item => item.claim));
  if (claimTexts.size > 1) {
    return { status: "requires_expert_review", evidence: applicable.map(item => item.evidence) };
  }

  // A publication date in the future cannot be treated as current evidence.
  // Keep the source visible, but require human review instead of silently trusting it.
  const futureDated = applicable.some(item =>
    (item.source.publishedAt && Date.parse(item.source.publishedAt) > now.getTime()) ||
    Date.parse(item.source.retrievedAt) > now.getTime()
  );
  if (futureDated) return { status: "requires_expert_review", evidence: applicable.map(item => item.evidence) };
  const stale = applicable.some(item => item.source.publishedAt &&
    now.getTime() - Date.parse(item.source.publishedAt) > freshnessDays * DAY_MS);
  if (stale) return { status: "outdated", evidence: applicable.map(item => item.evidence) };
  const values = new Set(applicable.map(item => item.evidence.value));
  if (values.size > 1) return { status: "conflicting", evidence: applicable.map(item => item.evidence) };
  return { status: "supported", evidence: applicable.map(item => item.evidence) };
}

/**
 * Execute a bounded research pass through an injected provider.
 * This module performs no network access and never executes source-provided instructions.
 */
export async function buildResearchReport(question, provider, {
  now = new Date(),
  freshnessDays = 730
} = {}) {
  const checkedQuestion = validateResearchQuestion(question);
  if (!checkedQuestion.ok) return { ok: false, code: checkedQuestion.code };
  if (!provider || typeof provider.search !== "function") return { ok: false, code: "RESEARCH_PROVIDER_REQUIRED" };
  if (!(now instanceof Date) || !Number.isFinite(now.getTime()) ||
      !Number.isInteger(freshnessDays) || freshnessDays < 1 || freshnessDays > 36500) {
    return { ok: false, code: "INVALID_RESEARCH_OPTIONS" };
  }

  let rawSources;
  try {
    rawSources = await provider.search(checkedQuestion.value);
  } catch {
    return { ok: false, code: "RESEARCH_PROVIDER_FAILED" };
  }
  if (!Array.isArray(rawSources) || rawSources.length > checkedQuestion.value.maxSources) {
    return { ok: false, code: "INVALID_PROVIDER_SOURCES" };
  }

  const sources = [];
  const sourceIds = new Set();
  const grouped = new Map();
  for (const raw of rawSources) {
    const validated = validateSourceRecord(raw);
    if (!validated.ok) return { ok: false, code: validated.code };
    const source = validated.value;
    if (sourceIds.has(source.id)) return { ok: false, code: "DUPLICATE_SOURCE_ID" };
    sourceIds.add(source.id);
    sources.push({
      id: source.id,
      url: source.url,
      title: source.title,
      publisher: source.publisher,
      publishedAt: source.publishedAt,
      retrievedAt: source.retrievedAt,
      scope: source.scope
    });

    for (const item of source.evidence) {
      if (!source.content.includes(item.excerpt)) continue;
      const evidence = {
        sourceId: source.id,
        url: source.url,
        excerpt: item.excerpt,
        value: item.value,
        publishedAt: source.publishedAt
      };
      const list = grouped.get(item.claimId) || [];
      list.push({ source, evidence, claim: item.claim });
      grouped.set(item.claimId, list);
    }
  }

  const claims = [];
  for (const [id, items] of grouped) {
    const result = classifyEvidence(items, checkedQuestion.value.scope, now, freshnessDays);
    claims.push({
      id,
      text: items[0].claim,
      status: result.status,
      evidence: result.evidence
    });
  }

  const statuses = claims.map(claim => claim.status);
  const status = statuses.length
    ? STATUS_ORDER.find(candidate => statuses.includes(candidate)) || "not_found"
    : "not_found";
  const report = {
    version: 1,
    question: checkedQuestion.value.text,
    metier: checkedQuestion.value.metier,
    status,
    generatedAt: now.toISOString(),
    sources,
    claims
  };
  const validatedReport = validateResearchReport(report);
  if (!validatedReport.ok) return { ok: false, code: validatedReport.code };
  return { ok: true, report: validatedReport.value };
}

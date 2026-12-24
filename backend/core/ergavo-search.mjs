const MAX_DOCUMENTS = 10000;
const MAX_QUERY_LENGTH = 256;
const MAX_TEXT_LENGTH = 100000;
const MAX_RESULTS = 100;
const TOKEN_PATTERN = /[\p{L}\p{N}]+/gu;

function tokens(value) {
  return String(value ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr")
    .match(TOKEN_PATTERN) || [];
}

function validDate(value) {
  if (typeof value !== "string" || !value) return false;
  return Number.isFinite(Date.parse(value));
}

export function normalizeSearchDocument(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const { id, title, text, url, metier = "general", tags = [], collectedAt, publishedAt = null,
    sourceStatus = "unverified", sourceType = "web" } = input;
  if (typeof id !== "string" || !/^[A-Za-z0-9._:-]{1,128}$/.test(id)) return null;
  if (typeof title !== "string" || !title.trim() || title.length > 500) return null;
  if (typeof text !== "string" || !text.trim() || text.length > MAX_TEXT_LENGTH) return null;
  if (typeof url !== "string") return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port ||
      parsed.hash || !parsed.hostname || parsed.hostname === "localhost" ||
      /^(?:\d{1,3}\.){3}\d{1,3}$/.test(parsed.hostname) || parsed.hostname.includes(":") ||
      !parsed.hostname.includes(".") || /\.(local|internal|test|example)$/i.test(parsed.hostname)) return null;
  } catch { return null; }
  if (typeof metier !== "string" || !/^[a-z0-9_-]{1,40}$/i.test(metier)) return null;
  if (!Array.isArray(tags) || tags.length > 30 || tags.some(tag => typeof tag !== "string" || tag.length > 60)) return null;
  if (!validDate(collectedAt) || (publishedAt !== null && !validDate(publishedAt))) return null;
  if (!["unverified", "verified", "disputed", "outdated", "restricted"].includes(sourceStatus)) return null;
  if (typeof sourceType !== "string" || !/^[a-z0-9_-]{1,40}$/i.test(sourceType)) return null;
  return Object.freeze({ id, title: title.trim(), text, url, metier, tags: [...tags], collectedAt,
    publishedAt, sourceStatus, sourceType });
}

/**
 * Build a deterministic, in-memory lexical index from already-authorized documents.
 * This function performs no network access and stores no data outside this instance.
 */
export function buildSearchIndex(documents = []) {
  if (!Array.isArray(documents) || documents.length > MAX_DOCUMENTS) {
    throw new TypeError("documents must be an array of at most 10000 items");
  }
  const normalized = [];
  const ids = new Set();
  for (const raw of documents) {
    const doc = normalizeSearchDocument(raw);
    if (!doc) throw new TypeError("invalid search document");
    if (ids.has(doc.id)) throw new TypeError("duplicate document id");
    ids.add(doc.id);
    const titleTokens = tokens(doc.title);
    const bodyTokens = tokens(doc.text);
    const tagTokens = tokens(doc.tags.join(" "));
    const frequencies = new Map();
    for (const token of bodyTokens) frequencies.set(token, (frequencies.get(token) || 0) + 1);
    normalized.push({ doc, titleTokens, bodyTokens, tagTokens, frequencies, length: bodyTokens.length });
  }
  const documentFrequency = new Map();
  for (const item of normalized) {
    for (const term of new Set([...item.titleTokens, ...item.bodyTokens, ...item.tagTokens])) {
      documentFrequency.set(term, (documentFrequency.get(term) || 0) + 1);
    }
  }
  const averageLength = normalized.length
    ? normalized.reduce((sum, item) => sum + item.length, 0) / normalized.length : 0;
  return Object.freeze({ documents: normalized, documentFrequency, averageLength, size: normalized.length });
}

/**
 * Search the in-memory index. Scores are lexical relevance signals, not source-trust scores.
 */
export function searchIndex(index, query, options = {}) {
  if (!index || !Array.isArray(index.documents) || typeof query !== "string" ||
      !query.trim() || query.length > MAX_QUERY_LENGTH) {
    return { query: typeof query === "string" ? query : "", total: 0, results: [] };
  }
  const terms = [...new Set(tokens(query))];
  if (!terms.length) return { query, total: 0, results: [] };
  const limit = Number.isInteger(options.limit) ? Math.min(Math.max(options.limit, 1), MAX_RESULTS) : 10;
  const metier = typeof options.metier === "string" ? options.metier : null;
  const sourceStatus = typeof options.sourceStatus === "string" ? options.sourceStatus : null;
  const sourceType = typeof options.sourceType === "string" ? options.sourceType : null;
  const phrase = tokens(query).join(" ");
  const totalDocs = Math.max(index.size, 1);
  const k1 = 1.2, b = 0.75;
  const results = [];
  for (const item of index.documents) {
    const { doc } = item;
    if (metier && doc.metier !== metier && doc.metier !== "general") continue;
    if (sourceStatus && doc.sourceStatus !== sourceStatus) continue;
    if (sourceType && doc.sourceType !== sourceType) continue;
    let score = 0;
    const matchedTerms = [];
    for (const term of terms) {
      const tf = item.frequencies.get(term) || 0;
      const titleHits = item.titleTokens.filter(token => token === term).length;
      const tagHits = item.tagTokens.filter(token => token === term).length;
      if (!tf && !titleHits && !tagHits) continue;
      matchedTerms.push(term);
      const df = index.documentFrequency.get(term) || 0;
      const idf = Math.log(1 + (totalDocs - df + 0.5) / (df + 0.5));
      const norm = tf ? (tf * (k1 + 1)) /
        (tf + k1 * (1 - b + b * item.length / Math.max(index.averageLength, 1))) : 0;
      score += idf * norm + titleHits * idf * 2.5 + tagHits * idf * 1.5;
    }
    if (!matchedTerms.length) continue;
    const titlePhrase = tokens(doc.title).join(" ").includes(phrase);
    const bodyPhrase = tokens(doc.text).join(" ").includes(phrase);
    if (titlePhrase) score += 2;
    else if (bodyPhrase) score += 0.5;
    results.push({ id: doc.id, title: doc.title, url: doc.url, metier: doc.metier,
      tags: doc.tags, collectedAt: doc.collectedAt, publishedAt: doc.publishedAt,
      sourceStatus: doc.sourceStatus, sourceType: doc.sourceType,
      score: Number(score.toFixed(6)), matchedTerms });
  }
  results.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return { query, total: results.length, results: results.slice(0, limit) };
}

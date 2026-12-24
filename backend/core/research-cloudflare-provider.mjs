import { validateResearchQuestion, validateSourceRecord } from "./research-schemas.mjs";

const MAX_RESPONSE_BYTES = 256 * 1024;
const DEFAULT_TIMEOUT_MS = 15_000;
const INTERNAL_URL = "https://research-provider.internal/v1/search";

function isPublicCitationUrl(value) {
  if (typeof value !== "string" || value.length > 2000) return false;
  let url;
  try { url = new URL(value); } catch { return false; }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || url.username || url.password ||
      (url.port && url.port !== "443") || url.hash ||
      !host.includes(".") || host.endsWith(".") ||
      host === "localhost" || host.endsWith(".localhost") ||
      host.endsWith(".local") || host.endsWith(".internal") ||
      host.endsWith(".test") || host.endsWith(".example") ||
      /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(":")) return false;
  return true;
}

async function readBoundedBody(response, limit) {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > limit) throw new Error("RESEARCH_PROVIDER_RESPONSE_TOO_LARGE");
  if (!response.body) throw new Error("RESEARCH_PROVIDER_EMPTY_RESPONSE");
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel();
        throw new Error("RESEARCH_PROVIDER_RESPONSE_TOO_LARGE");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

/**
 * Adapts a Cloudflare Service Binding to the research provider contract.
 * The bound Worker must return normalized, source-backed records; it is responsible
 * for its own search policy and SSRF-safe page retrieval.
 */
export function createCloudflareResearchProvider(env, {
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxResponseBytes = MAX_RESPONSE_BYTES
} = {}) {
  const binding = env?.RESEARCH_PROVIDER;
  if (!binding || typeof binding.fetch !== "function") return null;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 30_000 ||
      !Number.isInteger(maxResponseBytes) || maxResponseBytes < 1024 || maxResponseBytes > MAX_RESPONSE_BYTES) {
    throw new TypeError("INVALID_RESEARCH_PROVIDER_OPTIONS");
  }

  return Object.freeze({
    id: "cloudflare-service-binding",
    async search(question) {
      const checked = validateResearchQuestion(question);
      if (!checked.ok) throw new TypeError(checked.code);
      const signal = AbortSignal.timeout(timeoutMs);
      let response;
      try {
        response = await binding.fetch(new Request(INTERNAL_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Accept": "application/json" },
          body: JSON.stringify({ version: 1, question: checked.value }),
          redirect: "manual",
          signal
        }));
      } catch {
        throw new Error("RESEARCH_PROVIDER_UNAVAILABLE");
      }
      if (response.status < 200 || response.status >= 300) throw new Error("RESEARCH_PROVIDER_BAD_STATUS");
      if (response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
        throw new Error("RESEARCH_PROVIDER_INVALID_CONTENT_TYPE");
      }
      const raw = await readBoundedBody(response, maxResponseBytes);
      let payload;
      try { payload = JSON.parse(raw); } catch { throw new Error("RESEARCH_PROVIDER_INVALID_JSON"); }
      if (!payload || typeof payload !== "object" || Array.isArray(payload) ||
          Object.keys(payload).length !== 2 || payload.version !== 1 ||
          !Array.isArray(payload.sources) || payload.sources.length > checked.value.maxSources) {
        throw new Error("RESEARCH_PROVIDER_INVALID_PAYLOAD");
      }
      for (const source of payload.sources) {
        const validated = validateSourceRecord(source);
        if (!validated.ok || !isPublicCitationUrl(source.url)) {
          throw new Error("RESEARCH_PROVIDER_INVALID_SOURCE");
        }
      }
      return payload.sources;
    }
  });
}

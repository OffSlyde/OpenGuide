import test from "node:test";
import assert from "node:assert/strict";
import { createCloudflareResearchProvider } from "../../backend/core/research-cloudflare-provider.mjs";
import { MOCK_RESEARCH_FIXTURES } from "../../backend/core/research-provider.mjs";

const question = {
  version: 1,
  text: "Intervalle de remplacement du liquide de frein",
  metier: "automotive",
  scope: { vehicle: "DemoCar 2020" },
  maxSources: 5
};

function service(responseFactory) {
  return { RESEARCH_PROVIDER: { fetch: async request => responseFactory(request) } };
}
function jsonResponse(payload, status = 200, headers = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json", ...headers }
  });
}

test("returns null when the Cloudflare Service Binding is not configured", () => {
  assert.equal(createCloudflareResearchProvider({}), null);
  assert.equal(createCloudflareResearchProvider({ RESEARCH_PROVIDER: {} }), null);
});

test("calls the internal service binding with a fixed URL and versioned question", async () => {
  let captured;
  const source = structuredClone(MOCK_RESEARCH_FIXTURES[0]);
  source.url = "https://docs.example.com/maintenance/interval-a";
  const provider = createCloudflareResearchProvider(service(async request => {
    captured = request;
    return jsonResponse({ version: 1, sources: [source] });
  }));
  const result = await provider.search(question);
  assert.equal(result.length, 1);
  assert.equal(new URL(captured.url).hostname, "research-provider.internal");
  assert.equal(new URL(captured.url).pathname, "/v1/search");
  assert.equal(captured.method, "POST");
  assert.deepEqual((await captured.json()).question, question);
  assert.equal(captured.redirect, "manual");
});

test("rejects redirects and non-success responses", async () => {
  const provider = createCloudflareResearchProvider(service(async () => new Response(null, {
    status: 302, headers: { Location: "https://attacker.example/" }
  })));
  await assert.rejects(provider.search(question), /RESEARCH_PROVIDER_BAD_STATUS/);
});

test("rejects wrong content type, malformed JSON and malformed envelopes", async () => {
  const wrongType = createCloudflareResearchProvider(service(async () =>
    new Response("{}", { headers: { "Content-Type": "text/html" } })));
  await assert.rejects(wrongType.search(question), /RESEARCH_PROVIDER_INVALID_CONTENT_TYPE/);

  const malformedJson = createCloudflareResearchProvider(service(async () =>
    new Response("{", { headers: { "Content-Type": "application/json" } })));
  await assert.rejects(malformedJson.search(question), /RESEARCH_PROVIDER_INVALID_JSON/);

  const malformedEnvelope = createCloudflareResearchProvider(service(async () => jsonResponse({ sources: [] })));
  await assert.rejects(malformedEnvelope.search(question), /RESEARCH_PROVIDER_INVALID_PAYLOAD/);
});

test("rejects source URLs with credentials, private hosts, IP literals or non-HTTPS schemes", async () => {
  for (const url of [
    "http://example.com/page",
    "https://user:pass@example.com/page",
    "https://127.0.0.1/admin",
    "https://localhost/admin",
    "https://service.internal/data",
    "https://metadata.google.internal/"
  ]) {
    const source = structuredClone(MOCK_RESEARCH_FIXTURES[0]);
    source.url = url;
    const provider = createCloudflareResearchProvider(service(async () =>
      jsonResponse({ version: 1, sources: [source] })));
    await assert.rejects(provider.search(question), /RESEARCH_PROVIDER_INVALID_SOURCE/);
  }
});

test("rejects oversized payloads and providers that return too many sources", async () => {
  const oversized = createCloudflareResearchProvider(service(async () =>
    new Response("x".repeat(2048), {
      headers: { "Content-Type": "application/json", "Content-Length": "2048" }
    })), { maxResponseBytes: 1024 });
  await assert.rejects(oversized.search(question), /RESEARCH_PROVIDER_RESPONSE_TOO_LARGE/);

  const tooMany = createCloudflareResearchProvider(service(async () =>
    jsonResponse({ version: 1, sources: Array(6).fill(MOCK_RESEARCH_FIXTURES[0]) })));
  await assert.rejects(tooMany.search(question), /RESEARCH_PROVIDER_INVALID_PAYLOAD/);
});

test("rejects invalid provider options and malformed questions before calling the binding", async () => {
  assert.throws(() => createCloudflareResearchProvider(service(async () => jsonResponse({ version: 1, sources: [] })), { timeoutMs: 1 }));
  let calls = 0;
  const provider = createCloudflareResearchProvider(service(async () => {
    calls += 1;
    return jsonResponse({ version: 1, sources: [] });
  }));
  await assert.rejects(provider.search({ ...question, maxSources: 99 }), /INVALID_SOURCE_LIMIT/);
  assert.equal(calls, 0);
});

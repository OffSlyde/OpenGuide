import test from "node:test";
import assert from "node:assert/strict";
import { createCloudflareAiProvider, createMockProvider } from "../../backend/core/providers.mjs";

const request = { system: "You are a planner.", prompt: "Describe a safe plan.", maxTokens: 120, temperature: 0.1 };

test("mock provider implements the text-only provider contract", async () => {
  const provider = createMockProvider({ response: "  plan text  " });
  assert.equal(provider.id, "mock");
  assert.deepEqual(await provider.generateText(request), {
    text: "plan text", provider: "mock", model: "mock-v1"
  });
});

test("Cloudflare adapter maps the provider contract to the AI binding", async () => {
  let call;
  const provider = createCloudflareAiProvider({
    AI: { async run(model, payload) { call = { model, payload }; return { response: "draft plan" }; } }
  }, { model: "test-model" });
  const result = await provider.generateText(request);
  assert.equal(result.text, "draft plan");
  assert.equal(result.provider, "cloudflare-ai");
  assert.equal(call.model, "test-model");
  assert.deepEqual(call.payload.messages, [
    { role: "system", content: request.system },
    { role: "user", content: request.prompt }
  ]);
  assert.equal(call.payload.max_tokens, 120);
});

test("Cloudflare adapter accepts the alternate Workers AI response shape", async () => {
  const provider = createCloudflareAiProvider({
    AI: { async run() { return { choices: [{ message: { content: "alternative shape" } }] }; } }
  });
  assert.equal((await provider.generateText(request)).text, "alternative shape");
});

test("provider boundary rejects invalid requests before calling the model", async () => {
  let called = false;
  const provider = createCloudflareAiProvider({
    AI: { async run() { called = true; return { response: "unexpected" }; } }
  });
  await assert.rejects(provider.generateText({ ...request, maxTokens: 99999 }), /INVALID_MAX_TOKENS/);
  await assert.rejects(provider.generateText({ ...request, prompt: "" }), /INVALID_PROVIDER_PROMPT/);
  assert.equal(called, false);
});

test("provider adapter rejects empty model output", async () => {
  const provider = createCloudflareAiProvider({
    AI: { async run() { return { response: "   " }; } }
  });
  await assert.rejects(provider.generateText(request), /PROVIDER_EMPTY_RESPONSE/);
});

test("provider output is text only and does not expose a tool dispatcher", () => {
  const provider = createMockProvider();
  assert.equal(typeof provider.generateText, "function");
  assert.equal("executeTool" in provider, false);
  assert.equal("tools" in provider, false);
});

const DEFAULT_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const MAX_PROMPT_CHARS = 12000;
const MAX_OUTPUT_TOKENS = 1200;

function validateRequest(request) {
  if (!request || typeof request !== "object") throw new TypeError("INVALID_PROVIDER_REQUEST");
  if (typeof request.system !== "string" || !request.system.trim() || request.system.length > 4000) {
    throw new TypeError("INVALID_SYSTEM_PROMPT");
  }
  if (typeof request.prompt !== "string" || !request.prompt.trim() || request.prompt.length > MAX_PROMPT_CHARS) {
    throw new TypeError("INVALID_PROVIDER_PROMPT");
  }
  const maxTokens = request.maxTokens ?? 700;
  if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > MAX_OUTPUT_TOKENS) {
    throw new RangeError("INVALID_MAX_TOKENS");
  }
  const temperature = request.temperature ?? 0.2;
  if (typeof temperature !== "number" || !Number.isFinite(temperature) || temperature < 0 || temperature > 1) {
    throw new RangeError("INVALID_TEMPERATURE");
  }
  return { system: request.system.trim(), prompt: request.prompt.trim(), maxTokens, temperature };
}

function normalizeText(value) {
  if (typeof value !== "string" || !value.trim()) throw new Error("PROVIDER_EMPTY_RESPONSE");
  return value.trim();
}

/**
 * Provider contract: generate text only.
 * Provider output is untrusted data and must never directly dispatch tools or mutate state.
 */
export function createMockProvider({ response = "mock response", model = "mock-v1" } = {}) {
  return Object.freeze({
    id: "mock",
    model,
    async generateText(request) {
      validateRequest(request);
      return { text: normalizeText(response), provider: "mock", model };
    }
  });
}

export function createCloudflareAiProvider(env, { model = DEFAULT_MODEL } = {}) {
  if (!env?.AI || typeof env.AI.run !== "function") throw new TypeError("CLOUDFLARE_AI_BINDING_REQUIRED");
  if (typeof model !== "string" || !model.trim() || model.length > 160) throw new TypeError("INVALID_MODEL");
  return Object.freeze({
    id: "cloudflare-ai",
    model,
    async generateText(request) {
      const input = validateRequest(request);
      const result = await env.AI.run(model, {
        messages: [
          { role: "system", content: input.system },
          { role: "user", content: input.prompt }
        ],
        max_tokens: input.maxTokens,
        temperature: input.temperature
      });
      const text = result?.response ?? result?.choices?.[0]?.message?.content;
      return { text: normalizeText(text), provider: "cloudflare-ai", model };
    }
  });
}

import test from "node:test";
import assert from "node:assert/strict";
import { createCloudflareAiProvider, createMockProvider, createOpenAiCompatibleProvider, createConfiguredTextProvider } from "../../backend/core/providers.mjs";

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
  }, { model: "test-model", jsonMode: true });
  const result = await provider.generateText({ ...request, responseFormat: { type: "json_object" } });
  assert.equal(result.text, "draft plan");
  assert.equal(result.provider, "cloudflare-ai");
  assert.equal(call.model, "test-model");
  assert.deepEqual(call.payload.messages, [
    { role: "system", content: request.system },
    { role: "user", content: request.prompt }
  ]);
  assert.equal(call.payload.max_tokens, 120);
  assert.deepEqual(call.payload.response_format, { type: "json_object" });
});

test("Cloudflare adapter accepts the alternate Workers AI response shape", async () => {
  const provider = createCloudflareAiProvider({
    AI: { async run() { return { choices: [{ message: { content: "alternative shape" } }] }; } }
  }, { model: "test-model" });
  assert.equal((await provider.generateText(request)).text, "alternative shape");
});

test("Cloudflare adapter requires an explicit model when constructed directly", () => {
  assert.throws(() => createCloudflareAiProvider({ AI: { async run() { return { response: "must not run" }; } } }), /INVALID_MODEL/);
});

test("provider boundary rejects invalid requests before calling the model", async () => {
  let called = false;
  const provider = createCloudflareAiProvider({
    AI: { async run() { called = true; return { response: "unexpected" }; } }
  }, { model: "test-model" });
  await assert.rejects(provider.generateText({ ...request, maxTokens: 99999 }), /INVALID_MAX_TOKENS/);
  await assert.rejects(provider.generateText({ ...request, prompt: "" }), /INVALID_PROVIDER_PROMPT/);
  await assert.rejects(provider.generateText({ ...request, responseFormat: { type: "json_schema", json_schema: {} } }), /INVALID_RESPONSE_FORMAT/);
  assert.equal(called, false);
});

test("provider adapter rejects empty model output", async () => {
  const provider = createCloudflareAiProvider({
    AI: { async run() { return { response: "   " }; } }
  }, { model: "test-model" });
  await assert.rejects(provider.generateText(request), /PROVIDER_EMPTY_RESPONSE/);
});

test("all provider adapters reject oversized UTF-8 model output", async () => {
  const oversized = "é".repeat(32769); // 65,538 UTF-8 bytes
  const cloudflare = createCloudflareAiProvider({
    AI: { async run() { return { response: oversized }; } }
  }, { model: "test-model" });
  await assert.rejects(cloudflare.generateText(request), /MODEL_PROVIDER_RESPONSE_TOO_LARGE/);

  const mock = createMockProvider({ response: oversized });
  await assert.rejects(mock.generateText(request), /MODEL_PROVIDER_RESPONSE_TOO_LARGE/);
});

test("provider output is text only and does not expose a tool dispatcher", () => {
  const provider = createMockProvider();
  assert.equal(typeof provider.generateText, "function");
  assert.equal("executeTool" in provider, false);
  assert.equal("tools" in provider, false);
});

test("OpenAI-compatible adapter sends the common text contract to a hosted model endpoint", async () => {
  let call;
  const provider=createOpenAiCompatibleProvider({
    baseUrl:"https://models.example.test/v1",
    model:"ergavo-test",
    apiKey:"test-secret",
    jsonMode:true,
    fetchImpl:async (url,options)=>{
      call={url,options};
      return {ok:true,text:async()=>JSON.stringify({choices:[{message:{content:"  hosted answer  "}}]})};
    }
  });
  const result=await provider.generateText({ ...request, responseFormat: { type: "json_object" } });
  assert.equal(result.text,"hosted answer");
  assert.equal(result.provider,"openai-compatible");
  assert.equal(call.url,"https://models.example.test/v1/chat/completions");
  assert.equal(call.options.headers.Authorization,"Bearer test-secret");
  assert.equal(call.options.redirect,"error");
  assert.equal(call.options.cache,"no-store");
  assert.deepEqual(JSON.parse(call.options.body).messages,[
    {role:"system",content:request.system},
    {role:"user",content:request.prompt}
  ]);
  assert.deepEqual(JSON.parse(call.options.body).response_format,{type:"json_object"});
});

test("OpenAI-compatible adapter rejects insecure or credential-bearing endpoint URLs", () => {
  assert.throws(()=>createOpenAiCompatibleProvider({baseUrl:"http://models.example.test",model:"m"}),/MODEL_BASE_URL_MUST_BE_HTTPS/);
  assert.throws(()=>createOpenAiCompatibleProvider({baseUrl:"https://user:pass@models.example.test",model:"m"}),/MODEL_BASE_URL_MUST_BE_HTTPS/);
});

test("configured provider remains inactive when no provider is configured", () => {
  assert.equal(createConfiguredTextProvider({}),null);
});

test("provider and model settings cannot activate inference without separate approval", () => {
  assert.equal(createConfiguredTextProvider({
    MODEL_PROVIDER:"cloudflare-ai",
    MODEL_NAME:"@cf/example/open-model",
    AI:{async run(){throw new Error("must remain inactive");}}
  }),null);
});

test("an AI binding alone never activates a provider implicitly", () => {
  assert.equal(createConfiguredTextProvider({
    AI:{async run(){return {response:"must remain inactive"};}}
  }),null);
});

test("Cloudflare provider configuration requires an explicit model name", () => {
  assert.throws(()=>createConfiguredTextProvider({
    MODEL_PROVIDER:"cloudflare-ai",
    MODEL_ACTIVATION_APPROVED:"true",
    AI:{async run(){return {response:"must not run"};}}
  }),/MODEL_NAME_REQUIRED/);
});

test("explicit Cloudflare configuration uses only the explicitly selected model", () => {
  const provider=createConfiguredTextProvider({
    MODEL_PROVIDER:"cloudflare-ai",
    MODEL_ACTIVATION_APPROVED:"true",
    MODEL_NAME:"@cf/example/open-model",
    AI:{async run(){return {response:"ok"};}}
  });
  assert.equal(provider.id,"cloudflare-ai");
  assert.equal(provider.model,"@cf/example/open-model");
  assert.equal(provider.supportsJsonMode,false);
  const jsonProvider=createConfiguredTextProvider({MODEL_PROVIDER:"cloudflare-ai",MODEL_ACTIVATION_APPROVED:"true",MODEL_NAME:"@cf/example/open-model",MODEL_JSON_MODE:"true",AI:{async run(){return {response:"ok"};}}});
  assert.equal(jsonProvider.supportsJsonMode,true);
});

test("configured provider selects an explicitly configured compatible endpoint", () => {
  const provider=createConfiguredTextProvider({
    MODEL_PROVIDER:"openai-compatible",
    MODEL_ACTIVATION_APPROVED:"true",
    MODEL_BASE_URL:"https://models.example.test/v1",
    MODEL_NAME:"ergavo-local"
  });
  assert.equal(provider.id,"openai-compatible");
  assert.equal(provider.model,"ergavo-local");
});

test("configured provider rejects unknown provider identifiers", () => {
  assert.throws(()=>createConfiguredTextProvider({MODEL_PROVIDER:"unknown",MODEL_ACTIVATION_APPROVED:"true",MODEL_NAME:"test-model"}),/UNSUPPORTED_MODEL_PROVIDER/);
});

test("OpenAI-compatible adapter omits authorization when no API key is configured", async () => {
  let headers;
  const provider=createOpenAiCompatibleProvider({
    baseUrl:"https://models.example.test/v1/",
    model:"open-model",
    jsonMode:true,
    fetchImpl:async (_url,options)=>{
      headers=options.headers;
      return {ok:true,text:async()=>JSON.stringify({choices:[{message:{content:"answer"}}]})};
    }
  });
  await provider.generateText({ ...request, responseFormat: { type: "json_object" } });
  assert.equal("Authorization" in headers,false);
});

test("OpenAI-compatible adapter reports HTTP failures without exposing response bodies", async () => {
  const provider=createOpenAiCompatibleProvider({
    baseUrl:"https://models.example.test/v1",
    model:"open-model",
    fetchImpl:async()=>({ok:false,status:429})
  });
  await assert.rejects(provider.generateText(request),/MODEL_PROVIDER_HTTP_429/);
});

test("OpenAI-compatible adapter rejects empty model output", async () => {
  const provider=createOpenAiCompatibleProvider({
    baseUrl:"https://models.example.test/v1",
    model:"open-model",
    fetchImpl:async()=>({ok:true,text:async()=>JSON.stringify({choices:[{message:{content:"  "}}]})})
  });
  await assert.rejects(provider.generateText(request),/PROVIDER_EMPTY_RESPONSE/);
});

test("explicit provider configuration takes precedence over a legacy AI binding", () => {
  assert.throws(()=>createConfiguredTextProvider({
    MODEL_PROVIDER:"unknown",
    MODEL_ACTIVATION_APPROVED:"true",
    MODEL_NAME:"test-model",
    AI:{async run(){return {response:"should not be called"};}}
  }),/UNSUPPORTED_MODEL_PROVIDER/);
});

test("provider adapters preserve native system, user, and assistant message roles", async () => {
  let payload;
  const provider=createOpenAiCompatibleProvider({
    baseUrl:"https://models.example.test/v1",
    model:"role-aware-model",
    fetchImpl:async (_url,options)=>{
      payload=JSON.parse(options.body);
      return {ok:true,text:async()=>JSON.stringify({choices:[{message:{content:"continued"}}]})};
    }
  });
  const messages=[
    {role:"system",content:"System rules"},
    {role:"user",content:"First question"},
    {role:"assistant",content:"Previous answer"},
    {role:"user",content:"Follow-up"}
  ];
  await provider.generateText({system:"unused",prompt:"Follow-up",messages});
  assert.deepEqual(payload.messages,messages);
});

test("provider rejects malformed or unsafe conversation message histories", async () => {
  const provider=createMockProvider();
  await assert.rejects(provider.generateText({
    system:"rules",prompt:"hello",messages:[{role:"tool",content:"untrusted"}]
  }),/INVALID_PROVIDER_MESSAGE/);
  await assert.rejects(provider.generateText({
    system:"rules",prompt:"hello",messages:[{role:"user",content:"missing system"}]
  }),/PROVIDER_SYSTEM_MESSAGE_REQUIRED/);
  await assert.rejects(provider.generateText({
    system:"rules",prompt:"hello",messages:Array.from({length:13},()=>({role:"user",content:"x"}))
  }),/INVALID_PROVIDER_MESSAGES/);
});


test("OpenAI-compatible adapter applies a bounded request timeout", async () => {
  let signal;
  const provider=createOpenAiCompatibleProvider({
    baseUrl:"https://models.example.test/v1",
    model:"open-model",
    fetchImpl:async (_url,options)=>{
      signal=options.signal;
      return {ok:true,text:async()=>JSON.stringify({choices:[{message:{content:"answer"}}]})};
    }
  });
  await provider.generateText(request);
  assert.equal(typeof signal?.aborted,"boolean");
});

test("OpenAI-compatible adapter rejects oversized declared and actual response bodies", async () => {
  const declared=createOpenAiCompatibleProvider({
    baseUrl:"https://models.example.test/v1",
    model:"open-model",
    fetchImpl:async()=>({
      ok:true,
      headers:{get:()=>String(65537)},
      text:async()=>"{}"
    })
  });
  await assert.rejects(declared.generateText(request),/MODEL_PROVIDER_RESPONSE_TOO_LARGE/);

  const actual=createOpenAiCompatibleProvider({
    baseUrl:"https://models.example.test/v1",
    model:"open-model",
    fetchImpl:async()=>({
      ok:true,
      headers:{get:()=>null},
      text:async()=>" ".repeat(65537)
    })
  });
  await assert.rejects(actual.generateText(request),/MODEL_PROVIDER_RESPONSE_TOO_LARGE/);
});

test("OpenAI-compatible adapter rejects JSON-only response adapters without a bounded text body", async () => {
  const provider=createOpenAiCompatibleProvider({baseUrl:"https://models.example.test/v1",model:"open-model",fetchImpl:async()=>({ok:true,json:async()=>({choices:[{message:{content:"answer"}}]})})});
  await assert.rejects(provider.generateText(request),/MODEL_PROVIDER_INVALID_RESPONSE/);
});

test("OpenAI-compatible adapter rejects malformed JSON responses", async () => {
  const provider=createOpenAiCompatibleProvider({
    baseUrl:"https://models.example.test/v1",
    model:"open-model",
    fetchImpl:async()=>({ok:true,text:async()=>"not-json"})
  });
  await assert.rejects(provider.generateText(request),/MODEL_PROVIDER_INVALID_JSON/);
});


test("provider accepts expanded bounded planner instructions and rejects oversized system prompts", async () => {
  const provider=createMockProvider();
  const expanded={...request,system:"r".repeat(8000)};
  assert.equal((await provider.generateText(expanded)).text,"mock response");
  await assert.rejects(provider.generateText({...request,system:"r".repeat(8001)}),/INVALID_SYSTEM_PROMPT/);
});


test("Cloudflare adapter refuses JSON mode unless the selected model capability is explicitly enabled", async () => {
  const provider=createCloudflareAiProvider({AI:{async run(){return {response:"ok"};}}},{model:"candidate-model"});
  await assert.rejects(provider.generateText({...request,responseFormat:{type:"json_object"}}),/JSON_MODE_NOT_ENABLED/);
});

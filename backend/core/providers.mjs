const MAX_PROMPT_CHARS = 12000;
const MAX_OUTPUT_TOKENS = 1200;
const MAX_MESSAGES = 12;
const MAX_MESSAGE_CHARS = 4000;
const MODEL_REQUEST_TIMEOUT_MS = 15000;
const MAX_MODEL_RESPONSE_BYTES = 65536;

function validateRequest(request) {
  if (!request || typeof request !== "object") throw new TypeError("INVALID_PROVIDER_REQUEST");
  if (typeof request.system !== "string" || !request.system.trim() || request.system.length > 8000) throw new TypeError("INVALID_SYSTEM_PROMPT");
  if (typeof request.prompt !== "string" || !request.prompt.trim() || request.prompt.length > MAX_PROMPT_CHARS) throw new TypeError("INVALID_PROVIDER_PROMPT");
  const maxTokens = request.maxTokens ?? 700;
  if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > MAX_OUTPUT_TOKENS) throw new RangeError("INVALID_MAX_TOKENS");
  const temperature = request.temperature ?? 0.2;
  if (typeof temperature !== "number" || !Number.isFinite(temperature) || temperature < 0 || temperature > 1) throw new RangeError("INVALID_TEMPERATURE");
  const responseFormat = request.responseFormat;
  if (responseFormat !== undefined && (!responseFormat || typeof responseFormat !== "object" || Array.isArray(responseFormat) ||
      Object.keys(responseFormat).length !== 1 || responseFormat.type !== "json_object")) throw new TypeError("INVALID_RESPONSE_FORMAT");
  let messages;
  if (request.messages !== undefined) {
    if (!Array.isArray(request.messages) || request.messages.length < 1 || request.messages.length > MAX_MESSAGES) throw new TypeError("INVALID_PROVIDER_MESSAGES");
    messages = request.messages.map(message => {
      if (!message || typeof message !== "object" || Array.isArray(message) ||
          !["system", "user", "assistant"].includes(message.role) ||
          typeof message.content !== "string" || !message.content.trim() ||
          message.content.length > MAX_MESSAGE_CHARS) throw new TypeError("INVALID_PROVIDER_MESSAGE");
      return { role: message.role, content: message.content.trim() };
    });
    if (messages[0].role !== "system") throw new TypeError("PROVIDER_SYSTEM_MESSAGE_REQUIRED");
  } else {
    messages = [{ role: "system", content: request.system.trim() }, { role: "user", content: request.prompt.trim() }];
  }
  return { messages, maxTokens, temperature, ...(responseFormat ? { responseFormat: { type: "json_object" } } : {}) };
}
function normalizeText(value) {
  if (typeof value !== "string" || !value.trim()) throw new Error("PROVIDER_EMPTY_RESPONSE");
  if (new TextEncoder().encode(value).byteLength > MAX_MODEL_RESPONSE_BYTES) {
    throw new Error("MODEL_PROVIDER_RESPONSE_TOO_LARGE");
  }
  return value.trim();
}
export function createMockProvider({ response = "mock response", model = "mock-v1" } = {}) {
  return Object.freeze({ id:"mock", model, supportsJsonMode:true, async generateText(request) {
    validateRequest(request);
    return { text:normalizeText(response), provider:"mock", model };
  }});
}
export function createCloudflareAiProvider(env, { model, jsonMode = false } = {}) {
  if (!env?.AI || typeof env.AI.run !== "function") throw new TypeError("CLOUDFLARE_AI_BINDING_REQUIRED");
  if (typeof model !== "string" || !model.trim() || model.length > 160) throw new TypeError("INVALID_MODEL");
  if (typeof jsonMode !== "boolean") throw new TypeError("INVALID_JSON_MODE_SETTING");
  return Object.freeze({ id:"cloudflare-ai", model, supportsJsonMode:jsonMode, async generateText(request) {
    const input=validateRequest(request);
    if(input.responseFormat&&!jsonMode)throw new TypeError("JSON_MODE_NOT_ENABLED");
    const result=await env.AI.run(model,{messages:input.messages,max_tokens:input.maxTokens,temperature:input.temperature,...(input.responseFormat?{response_format:input.responseFormat}:{})});
    const text=result?.response??result?.choices?.[0]?.message?.content;
    return {text:normalizeText(text),provider:"cloudflare-ai",model};
  }});
}
/** OpenAI-compatible transport for an independently hosted model; this does not imply model ownership. */
export function createOpenAiCompatibleProvider({baseUrl,model,apiKey,fetchImpl=fetch,jsonMode=false}={}) {
  if(typeof baseUrl!=="string"||!baseUrl.trim())throw new TypeError("MODEL_BASE_URL_REQUIRED");
  let endpoint;
  try{endpoint=new URL(baseUrl);}catch{throw new TypeError("INVALID_MODEL_BASE_URL");}
  if(endpoint.protocol!=="https:"||endpoint.username||endpoint.password||endpoint.search||endpoint.hash)throw new TypeError("MODEL_BASE_URL_MUST_BE_HTTPS");
  if(typeof model!=="string"||!model.trim()||model.length>160)throw new TypeError("INVALID_MODEL");
  if(apiKey!==undefined&&(typeof apiKey!=="string"||apiKey.length>4096))throw new TypeError("INVALID_MODEL_API_KEY");
  if(typeof fetchImpl!=="function")throw new TypeError("INVALID_MODEL_FETCH");
  if(typeof jsonMode!=="boolean")throw new TypeError("INVALID_JSON_MODE_SETTING");
  const url=new URL("chat/completions",endpoint.href.endsWith("/")?endpoint.href:endpoint.href+"/").href;
  return Object.freeze({id:"openai-compatible",model,supportsJsonMode:jsonMode,async generateText(request){
    const input=validateRequest(request),headers={"Content-Type":"application/json"};
    if(input.responseFormat&&!jsonMode)throw new TypeError("JSON_MODE_NOT_ENABLED");
    if(apiKey)headers.Authorization="Bearer "+apiKey;
    const response=await fetchImpl(url,{method:"POST",headers,body:JSON.stringify({model,messages:input.messages,max_tokens:input.maxTokens,temperature:input.temperature,...(input.responseFormat?{response_format:input.responseFormat}:{})}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(MODEL_REQUEST_TIMEOUT_MS)});
    if(!response?.ok)throw new Error("MODEL_PROVIDER_HTTP_"+(response?.status||"ERROR"));
    const declaredLength=Number(response.headers?.get?.("content-length"));
    if(Number.isFinite(declaredLength)&&declaredLength>MAX_MODEL_RESPONSE_BYTES)throw new Error("MODEL_PROVIDER_RESPONSE_TOO_LARGE");
    let result;
    if(typeof response.text==="function"){
      const body=await response.text();
      if(typeof body!=="string"||new TextEncoder().encode(body).byteLength>MAX_MODEL_RESPONSE_BYTES)throw new Error("MODEL_PROVIDER_RESPONSE_TOO_LARGE");
      try{result=JSON.parse(body);}catch{throw new Error("MODEL_PROVIDER_INVALID_JSON");}
    }else{
      // Require a byte-bounded text body; response.json() bypasses the size cap.
      throw new Error("MODEL_PROVIDER_INVALID_RESPONSE");
    }
    return {text:normalizeText(result?.choices?.[0]?.message?.content),provider:"openai-compatible",model};
  }});
}
/** A provider is activated only after explicit provider and model selection. */
export function createConfiguredTextProvider(env) {
  // A binding alone must never activate a model. Provider and model selection
  // are explicit deployment decisions, kept separate from the provider contract.
  const configured=typeof env?.MODEL_PROVIDER==="string"?env.MODEL_PROVIDER.trim().toLowerCase():"";
  if(!configured)return null;
  // Provider/model variables alone are insufficient: activation also requires
  // a separate, explicit deployment approval after the zero-cost gate is met.
  if(env.MODEL_ACTIVATION_APPROVED!=="true")return null;
  if(configured!=="cloudflare-ai"&&configured!=="openai-compatible") {
    throw new TypeError("UNSUPPORTED_MODEL_PROVIDER");
  }
  if(typeof env.MODEL_NAME!=="string"||!env.MODEL_NAME.trim()||env.MODEL_NAME.length>160) {
    throw new TypeError("MODEL_NAME_REQUIRED");
  }
  if(env.MODEL_JSON_MODE!==undefined&&env.MODEL_JSON_MODE!=="true"&&env.MODEL_JSON_MODE!=="false")throw new TypeError("INVALID_JSON_MODE_SETTING");
  const jsonMode=env.MODEL_JSON_MODE==="true";
  if(configured==="cloudflare-ai")return createCloudflareAiProvider(env,{model:env.MODEL_NAME,jsonMode});
  return createOpenAiCompatibleProvider({baseUrl:env.MODEL_BASE_URL,model:env.MODEL_NAME,apiKey:env.MODEL_API_KEY,jsonMode});
}

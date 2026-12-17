import {
  modelBase,
  modelFetch,
  providerError,
  timeoutError,
} from "./model-transport";
import type { LLMConfig } from "@/types/work";

export interface LLMChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LLMCallOptions {
  config: LLMConfig;
  messages: LLMChatMessage[];
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  timeoutMs?: number;
}

export interface LLMCallResponse {
  content: string;
  model: string;
  usage?: { promptTokens?: number; completionTokens?: number };
}

/**
 * Server-side stateless proxy to user-supplied OpenAI-compatible or Anthropic-native APIs.
 * API Key is passed per-request ONLY, never read from server env, never persisted or logged.
 */
export async function callUserLLM(
  options: LLMCallOptions,
): Promise<LLMCallResponse> {
  const {
    config,
    messages,
    temperature = 0.5,
    maxTokens = 8192,
    jsonMode = false,
    timeoutMs = 120000,
  } = options;

  if (!config?.apiKey?.trim()) {
    throw new Error("未配置模型 API Key，请先在右上角「模型设置」中填写。");
  }
  if (!config?.baseUrl?.trim()) {
    throw new Error("未配置模型 Base URL，请检查「模型设置」。");
  }
  if (!config?.model?.trim()) {
    throw new Error("未配置模型名称（Model Name），请检查「模型设置」。");
  }

  const baseUrl = modelBase(config.baseUrl);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    if (config.provider === "anthropic") {
      return await callAnthropic({
        baseUrl,
        apiKey: config.apiKey.trim(),
        model: config.model.trim(),
        messages,
        maxTokens,
        signal: controller.signal,
      });
    }

    return await callOpenAICompatible({
      baseUrl,
      apiKey: config.apiKey.trim(),
      model: config.model.trim(),
      messages,
      temperature,
      maxTokens,
      jsonMode,
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw timeoutError(timeoutMs);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function flattenContentField(raw: unknown): string {
  if (typeof raw === "string") return raw;
  if (Array.isArray(raw)) {
    return raw
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object") {
          const obj = part as Record<string, unknown>;
          if (typeof obj.text === "string") return obj.text;
          if (typeof obj.content === "string") return obj.content;
        }
        return "";
      })
      .filter(Boolean)
      .join("\n");
  }
  return "";
}

async function callOpenAICompatible(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  messages: LLMChatMessage[];
  temperature: number;
  maxTokens: number;
  jsonMode: boolean;
  signal: AbortSignal;
}): Promise<LLMCallResponse> {
  const endpoint = params.baseUrl.endsWith("/chat/completions")
    ? params.baseUrl
    : params.baseUrl.endsWith("/v1")
      ? `${params.baseUrl}/chat/completions`
      : `${params.baseUrl}/chat/completions`;

  const buildBody = (withJsonFormat: boolean) => ({
    model: params.model,
    messages: params.messages,
    temperature: params.temperature,
    max_tokens: params.maxTokens,
    ...(withJsonFormat ? { response_format: { type: "json_object" } } : {}),
  });

  const doFetch = async (url: string, withJsonFormat: boolean) => {
    let lastErr: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await modelFetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${params.apiKey}`,
          },
          body: JSON.stringify(buildBody(withJsonFormat)),
          signal: params.signal,
        });
      } catch (err) {
        lastErr = err;
        if (err instanceof Error && err.name === "AbortError") throw err;
        if (attempt === 0) await new Promise((r) => setTimeout(r, 450));
      }
    }
    throw lastErr;
  };

  let res = await doFetch(endpoint, params.jsonMode);

  // Fallback 1: Some relays reject response_format: json_object (e.g. reasoning models / Claude relays)
  if (
    !res.ok &&
    params.jsonMode &&
    (res.status === 400 || res.status === 422 || res.status === 500)
  ) {
    res = await doFetch(endpoint, false);
  }

  // Fallback 2: If baseUrl omitted /v1 and got 404/405, try /v1/chat/completions
  const canTryV1 =
    !params.baseUrl.endsWith("/v1") &&
    !params.baseUrl.endsWith("/chat/completions");
  if (!res.ok && (res.status === 404 || res.status === 405) && canTryV1) {
    res = await doFetch(`${params.baseUrl}/v1/chat/completions`, false);
  }

  if (!res.ok) throw providerError(res.status);

  type OpenAIChatPayload = {
    choices?: Array<{
      message?: {
        content?: unknown;
        reasoning_content?: unknown;
      };
      text?: string;
    }>;
    model?: string;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };

  let data = (await res.json().catch(() => null)) as OpenAIChatPayload | null;
  // Some relays (e.g. One-API / New-API) serve SPA HTML 200 on non-/v1 paths
  if ((!data || typeof data !== "object") && canTryV1) {
    res = await doFetch(`${params.baseUrl}/v1/chat/completions`, false);
    if (!res.ok) throw providerError(res.status);
    data = (await res.json().catch(() => null)) as OpenAIChatPayload | null;
  }
  if (!data || typeof data !== "object") {
    throw new Error("模型服务返回了无法解析的响应，请检查中转站接口地址。");
  }

  const msg = data.choices?.[0]?.message;
  let content = flattenContentField(msg?.content);
  if (!content && typeof data.choices?.[0]?.text === "string") {
    content = data.choices[0].text;
  }
  // Some reasoning models put final JSON inside reasoning_content if content was truncated
  if (!content && typeof msg?.reasoning_content === "string") {
    content = msg.reasoning_content;
  }

  return {
    content,
    model: data.model || params.model,
    usage: {
      promptTokens: data.usage?.prompt_tokens,
      completionTokens: data.usage?.completion_tokens,
    },
  };
}

export function normalizeAnthropicMessages(messages: LLMChatMessage[]): {
  system?: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
} {
  const systemParts = messages
    .filter((m) => m.role === "system")
    .map((m) => m.content.trim())
    .filter(Boolean);

  const normalized: Array<{ role: "user" | "assistant"; content: string }> = [];
  for (const m of messages) {
    if (m.role !== "user" && m.role !== "assistant") continue;
    const content = m.content.trim();
    if (!content) continue;
    const prev = normalized[normalized.length - 1];
    if (prev && prev.role === m.role) {
      prev.content = `${prev.content}\n\n${content}`;
    } else {
      normalized.push({ role: m.role, content });
    }
  }

  if (normalized.length === 0) {
    normalized.push({ role: "user", content: "请开始。" });
  } else {
    if (normalized[0].role === "assistant") {
      normalized.unshift({ role: "user", content: "（故事开场）" });
    }
    if (normalized[normalized.length - 1].role === "assistant") {
      normalized.push({ role: "user", content: "请继续。" });
    }
  }

  return {
    ...(systemParts.length > 0 ? { system: systemParts.join("\n\n") } : {}),
    messages: normalized,
  };
}

function resolveAnthropicMaxTokens(model: string, requested: number): number {
  const lower = model.toLowerCase();
  if (/^claude-3-(?:haiku|sonnet|opus)(?:$|-)/.test(lower)) {
    return Math.min(requested, 4096);
  }
  if (/^claude-3-5-/.test(lower)) {
    return Math.min(requested >= 2048 ? Math.max(requested, 4096) : requested, 8192);
  }
  return requested >= 2048 ? Math.max(requested, 4096) : requested;
}

async function callAnthropic(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  messages: LLMChatMessage[];
  maxTokens: number;
  signal: AbortSignal;
}): Promise<LLMCallResponse> {
  const endpoint = params.baseUrl.endsWith("/messages")
    ? params.baseUrl
    : params.baseUrl.endsWith("/v1")
      ? `${params.baseUrl}/messages`
      : `${params.baseUrl}/v1/messages`;

  const { system, messages } = normalizeAnthropicMessages(params.messages);
  const maxTokens = resolveAnthropicMaxTokens(params.model, params.maxTokens);

  const body = JSON.stringify({
    // Anthropic Messages rejects sampling controls on newer Claude models.
    model: params.model,
    max_tokens: maxTokens,
    ...(system ? { system } : {}),
    messages,
  });

  const doAnthropicFetch = async (
    url: string,
    authMode: "x-api-key" | "bearer",
  ) => {
    let lastErr: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await modelFetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(authMode === "bearer"
              ? { Authorization: `Bearer ${params.apiKey}` }
              : { "x-api-key": params.apiKey }),
            "anthropic-version": "2023-06-01",
          },
          body,
          signal: params.signal,
        });
      } catch (err) {
        lastErr = err;
        if (err instanceof Error && err.name === "AbortError") throw err;
        if (attempt === 0) await new Promise((r) => setTimeout(r, 450));
      }
    }
    throw lastErr;
  };

  const isOfficialAnthropic = params.baseUrl.startsWith(
    "https://api.anthropic.com",
  );
  let res = await doAnthropicFetch(endpoint, "x-api-key");

  // Some custom Anthropic relays expect Authorization: Bearer instead of x-api-key
  if (
    !res.ok &&
    (res.status === 401 || res.status === 403) &&
    !isOfficialAnthropic
  ) {
    const bearerRes = await doAnthropicFetch(endpoint, "bearer");
    if (bearerRes.ok) res = bearerRes;
  }

  // Some custom Anthropic relays expose /messages directly without /v1
  if (
    !res.ok &&
    (res.status === 404 || res.status === 405) &&
    !isOfficialAnthropic &&
    !params.baseUrl.endsWith("/v1") &&
    !params.baseUrl.endsWith("/messages")
  ) {
    res = await doAnthropicFetch(`${params.baseUrl}/messages`, "x-api-key");
    if (!res.ok && (res.status === 401 || res.status === 403)) {
      const bearerRes = await doAnthropicFetch(
        `${params.baseUrl}/messages`,
        "bearer",
      );
      if (bearerRes.ok) res = bearerRes;
    }
  }

  if (!res.ok) throw providerError(res.status);

  const data = (await res.json()) as {
    content?: Array<{ type?: string; text?: string }>;
    model?: string;
    usage?: { input_tokens?: number; output_tokens?: number };
  };

  const text = (data.content || [])
    .filter((c) => c.type === "text" && typeof c.text === "string")
    .map((c) => c.text)
    .join("\n");

  return {
    content: text,
    model: data.model || params.model,
    usage: {
      promptTokens: data.usage?.input_tokens,
      completionTokens: data.usage?.output_tokens,
    },
  };
}

// ============================================================================
// Bulletproof JSON Extractor (Handles <think> blocks, fences, trailing commas,
// smart quotes, multiple JSON blocks, and balanced brace scanning)
// ============================================================================

function stripThinkingAndNoise(raw: string): string {
  return (
    (raw || "")
      .replace(/^\uFEFF/, "")
      // Strip closed <think>...</think> or <reasoning>...</reasoning> blocks
      .replace(/<think>[\s\S]*?<\/think>/gi, "")
      .replace(/<reasoning>[\s\S]*?<\/reasoning>/gi, "")
      // If an unclosed <think> sits before a ```json block, strip up to the fence
      .replace(/<think>[\s\S]*?(?=```(?:json)?)/gi, "")
      .trim()
  );
}

function repairCommonJsonQuirks(text: string): string {
  return (
    text
      // Remove // line comments outside strings (only at start of line)
      .replace(/^\s*\/\/.*$/gm, "")
      // Remove trailing commas before } or ]
      .replace(/,\s*([}\]])/g, "$1")
      // NEVER replace Chinese curly quotes “” globally — they legitimately appear inside Chinese JSON strings!
      .trim()
  );
}

/**
 * Scans balanced top-level `{...}` or `[...]` substrings while properly skipping string literals.
 */
function findBalancedJsonCandidates(text: string): string[] {
  const results: string[] = [];
  let inString = false;
  let escape = false;
  const stack: string[] = [];
  let startIdx = -1;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inString) {
      if (escape) {
        escape = false;
      } else if (ch === "\\") {
        escape = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }

    if (ch === "{" || ch === "[") {
      if (stack.length === 0) startIdx = i;
      stack.push(ch === "{" ? "}" : "]");
    } else if (ch === "}" || ch === "]") {
      if (stack.length > 0 && stack[stack.length - 1] === ch) {
        stack.pop();
        if (stack.length === 0 && startIdx !== -1) {
          results.push(text.slice(startIdx, i + 1));
          startIdx = -1;
        }
      }
    }
  }

  return results;
}

export function extractJsonFromLLMText<T>(raw: string): T {
  const cleaned = stripThinkingAndNoise(raw);
  const candidates: string[] = [];

  // 1) All fenced code blocks (prefer last fenced block if multiple, as reasoning models put final JSON last)
  const fenceMatches = Array.from(
    cleaned.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi),
  );
  for (let i = fenceMatches.length - 1; i >= 0; i--) {
    if (fenceMatches[i]?.[1]) candidates.push(fenceMatches[i][1].trim());
  }

  // 2) Full cleaned text
  if (cleaned) candidates.push(cleaned);

  // 3) Balanced top-level JSON objects/arrays (largest first)
  const balanced = findBalancedJsonCandidates(cleaned).sort(
    (a, b) => b.length - a.length,
  );
  candidates.push(...balanced);

  // 4) Also scan original raw text in case <think> stripping clipped something
  if (raw && raw !== cleaned) {
    const rawBalanced = findBalancedJsonCandidates(raw).sort(
      (a, b) => b.length - a.length,
    );
    candidates.push(...rawBalanced);
  }

  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      return JSON.parse(candidate) as T;
    } catch {
      try {
        return JSON.parse(repairCommonJsonQuirks(candidate)) as T;
      } catch {
        // try next candidate
      }
    }
  }

  throw new Error("模型回复格式不完整，请重试。");
}

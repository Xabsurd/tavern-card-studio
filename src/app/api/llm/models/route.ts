import {
  modelBase,
  modelFetch,
  providerError,
  publicError,
} from "@/lib/agent/model-transport";
import { NextResponse } from "next/server";
import type { LLMProviderMode } from "@/types/work";

export interface FetchedModelItem {
  id: string;
  ownedBy?: string;
  displayName?: string;
}

/**
 * Fetches live available models from user-supplied OpenAI-compatible or Anthropic endpoint.
 * API Key is passed per-request only, never stored or logged.
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      provider?: LLMProviderMode;
      baseUrl?: string;
      apiKey?: string;
    };

    const provider: LLMProviderMode =
      body.provider === "anthropic" ? "anthropic" : "openai";
    const apiKey = (body.apiKey || "").trim();
    const rawBaseUrl = (body.baseUrl || "").trim().replace(/\/+$/, "");

    if (!rawBaseUrl) {
      return NextResponse.json(
        { ok: false, error: "请先填写 Base URL" },
        { status: 400 },
      );
    }
    if (!apiKey) {
      return NextResponse.json(
        { ok: false, error: "请先填写 API Key" },
        { status: 400 },
      );
    }

    // Normalize common pasted endpoints (e.g. /chat/completions or /messages)
    const normalizedBase = modelBase(rawBaseUrl);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 120000);

    try {
      let models: FetchedModelItem[] = [];

      if (provider === "anthropic") {
        const endpoint = normalizedBase.endsWith("/v1")
          ? `${normalizedBase}/models`
          : `${normalizedBase}/v1/models`;

        let res: Response | null = null;
        let netErr: Error | null = null;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            res = await modelFetch(endpoint, {
              method: "GET",
              headers: {
                "x-api-key": apiKey,
                "anthropic-version": "2023-06-01",
              },
              signal: controller.signal,
            });
            netErr = null;
            break;
          } catch (e) {
            if (e instanceof Error && e.name === "AbortError") throw e;
            netErr = new Error("模型服务暂时无法连接。");
            if (attempt === 0) await new Promise((r) => setTimeout(r, 450));
          }
        }
        if (netErr || !res) {
          throw netErr ?? new Error("模型服务暂时无法连接。");
        }

        const primaryData = res.ok
          ? ((await res.json().catch(() => null)) as Record<
              string,
              unknown
            > | null)
          : null;

        if (!res.ok || !primaryData || typeof primaryData !== "object") {
          const isOfficialAnthropic = normalizedBase.startsWith(
            "https://api.anthropic.com",
          );
          let fallbackData: Record<string, unknown> | null = null;
          if (!isOfficialAnthropic) {
            // Some Anthropic relays (e.g. One-API / New-API) expose /v1/models or /models with Bearer auth
            const fallbackUrls = Array.from(
              new Set([endpoint, `${normalizedBase}/models`]),
            );
            for (const fbUrl of fallbackUrls) {
              const fallbackRes = await modelFetch(fbUrl, {
                method: "GET",
                headers: {
                  Authorization: `Bearer ${apiKey}`,
                },
                signal: controller.signal,
              }).catch(() => null);
              if (fallbackRes && fallbackRes.ok) {
                const parsed = (await fallbackRes
                  .json()
                  .catch(() => null)) as Record<string, unknown> | null;
                if (parsed && typeof parsed === "object") {
                  fallbackData = parsed;
                  break;
                }
              }
            }
          }

          if (!fallbackData) {
            throw providerError(res.ok ? 502 : res.status);
          }

          models = parseModelArray(fallbackData);
        } else {
          models = parseModelArray(primaryData);
        }
      } else {
        // OpenAI-compatible: try `${normalizedBase}/models`, fallback to `${normalizedBase}/v1/models` if /v1 was omitted
        const candidates =
          normalizedBase.endsWith("/v1") || normalizedBase.includes("/openai")
            ? [`${normalizedBase}/models`]
            : [`${normalizedBase}/models`, `${normalizedBase}/v1/models`];

        let lastError: Error | null = null;
        for (const endpoint of candidates) {
          let res: Response | null = null;
          for (let attempt = 0; attempt < 2; attempt++) {
            try {
              res = await modelFetch(endpoint, {
                method: "GET",
                headers: {
                  Authorization: `Bearer ${apiKey}`,
                },
                signal: controller.signal,
              });
              break;
            } catch (e) {
              if (e instanceof Error && e.name === "AbortError") throw e;
              lastError = new Error("模型服务暂时无法连接。");
              if (attempt === 0) await new Promise((r) => setTimeout(r, 450));
            }
          }

          if (res && res.ok) {
            const data = (await res.json().catch(() => null)) as Record<
              string,
              unknown
            > | null;
            if (data && typeof data === "object") {
              models = parseModelArray(data);
              lastError = null;
              break;
            }
            lastError = providerError(502);
          } else if (res) {
            lastError = providerError(res.status);
          }
        }

        if (lastError && models.length === 0) {
          throw lastError;
        }
      }

      // Deduplicate & sort nicely (chat/popular models first, alphabetical within)
      const uniqueMap = new Map<string, FetchedModelItem>();
      for (const m of models) {
        if (m.id && !uniqueMap.has(m.id)) {
          uniqueMap.set(m.id, m);
        }
      }

      const sorted = Array.from(uniqueMap.values()).sort((a, b) => {
        const score = (id: string) => {
          const l = id.toLowerCase();
          if (
            /embedding|whisper|tts|dall-e|moderation|realtime|audio|transcribe/.test(
              l,
            )
          )
            return 3;
          if (
            /gpt-4o|gpt-4\.1|gpt-5|claude-(?:3|4|5|sonnet|haiku|opus|fable)|deepseek-chat|deepseek-r1|gemini-2|gemini-3|qwen/.test(
              l,
            )
          )
            return 0;
          return 1;
        };
        const diff = score(a.id) - score(b.id);
        return diff !== 0 ? diff : a.id.localeCompare(b.id);
      });

      return NextResponse.json({
        ok: true,
        count: sorted.length,
        models: sorted,
      });
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    const msg = publicError(err, "获取模型列表失败，请检查接口地址和密钥。");
    return NextResponse.json({ ok: false, error: msg }, { status: 400 });
  }
}

function parseModelArray(payload: Record<string, unknown>): FetchedModelItem[] {
  const rawList = Array.isArray(payload.data)
    ? payload.data
    : Array.isArray(payload.models)
      ? payload.models
      : Array.isArray(payload)
        ? (payload as unknown[])
        : [];

  const out: FetchedModelItem[] = [];
  for (const item of rawList) {
    if (typeof item === "string") {
      const cleanId = item.trim().replace(/^models\//, "");
      if (cleanId) out.push({ id: cleanId });
    } else if (item && typeof item === "object") {
      const obj = item as Record<string, unknown>;
      const id = String(obj.id ?? obj.name ?? "")
        .trim()
        .replace(/^models\//, "");
      if (!id) continue;
      out.push({
        id,
        ownedBy: typeof obj.owned_by === "string" ? obj.owned_by : undefined,
        displayName:
          typeof obj.display_name === "string" ? obj.display_name : undefined,
      });
    }
  }
  return out;
}

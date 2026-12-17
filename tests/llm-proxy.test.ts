import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as testConnection } from "@/app/api/llm/test/route";
import {
  callUserLLM,
  extractJsonFromLLMText,
  normalizeAnthropicMessages,
} from "@/lib/agent/llm-proxy";

const anthropicConfig = {
  provider: "anthropic",
  baseUrl: "https://api.anthropic.com",
  apiKey: "test-key",
  model: "claude-haiku-5-5",
} as const;

function connectionRequest() {
  return new Request("http://localhost/api/llm/test", {
    method: "POST",
    body: JSON.stringify({ config: anthropicConfig }),
  });
}

afterEach(() => vi.unstubAllGlobals());

describe("LLM provider requests", () => {
  it("tests Claude Haiku 5.5 without sampling controls and reads its text response", async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      if (["temperature", "top_p", "top_k"].some((key) => key in body))
        return new Response(null, { status: 400 });

      return Response.json({
        model: anthropicConfig.model,
        content: [
          { type: "thinking", thinking: "" },
          { type: "text", text: "OK" },
        ],
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await testConnection(connectionRequest());

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      ok: true,
      model: anthropicConfig.model,
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect(JSON.parse(String(init.body))).toMatchObject({
      model: anthropicConfig.model,
      messages: [{ role: "user", content: "Reply with OK" }],
    });
  });

  it("rejects a connection test that returns thinking blocks only", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          model: anthropicConfig.model,
          content: [{ type: "thinking", thinking: "" }],
        }),
      ),
    );

    const res = await testConnection(connectionRequest());

    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ ok: false });
  });

  it("continues to send the temperature for OpenAI-compatible requests", async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) =>
      Response.json({ choices: [{ message: { content: "OK" } }] }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await callUserLLM({
      config: {
        ...anthropicConfig,
        provider: "openai",
        baseUrl: "https://api.openai.com/v1",
        model: "gpt-4o-mini",
      },
      messages: [{ role: "user", content: "Reply with OK" }],
      temperature: 0.25,
    });

    expect(JSON.parse(String(fetchMock.mock.calls[0]![1].body))).toMatchObject({
      temperature: 0.25,
    });
  });

  it("normalizes Anthropic message history for assistant-first openings, consecutive roles, empty content, and no trailing prefill", () => {
    expect(
      normalizeAnthropicMessages([
        { role: "system", content: "  系统设定  " },
        { role: "system", content: "   " },
        { role: "assistant", content: "开场白第一段" },
        { role: "assistant", content: "开场白第二段" },
        { role: "user", content: "   " },
        { role: "user", content: "玩家行动一" },
        { role: "user", content: "玩家行动二" },
        { role: "assistant", content: "角色回应" },
      ]),
    ).toEqual({
      system: "系统设定",
      messages: [
        { role: "user", content: "（故事开场）" },
        { role: "assistant", content: "开场白第一段\n\n开场白第二段" },
        { role: "user", content: "玩家行动一\n\n玩家行动二" },
        { role: "assistant", content: "角色回应" },
        { role: "user", content: "请继续。" },
      ],
    });
  });

  it("caps max_tokens to 4096 for Claude 3.0 models and grants headroom for Claude 5.x generation calls", async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) =>
      Response.json({
        model: "claude-3-haiku-20240307",
        content: [{ type: "text", text: "OK" }],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await callUserLLM({
      config: { ...anthropicConfig, model: "claude-3-haiku-20240307" },
      messages: [
        { role: "assistant", content: "开场白" },
        { role: "user", content: "你好" },
      ],
      maxTokens: 8192,
    });

    const firstBody = JSON.parse(String(fetchMock.mock.calls[0]![1].body));
    expect(firstBody.max_tokens).toBe(4096);
    expect(firstBody.messages[0].role).toBe("user");
    expect(firstBody.messages[firstBody.messages.length - 1].role).toBe("user");

    await callUserLLM({
      config: anthropicConfig,
      messages: [{ role: "user", content: "新增状态" }],
      maxTokens: 2048,
    });

    const secondBody = JSON.parse(String(fetchMock.mock.calls[1]![1].body));
    expect(secondBody.max_tokens).toBe(4096);
  });

  it("falls back to Bearer auth for custom Anthropic relays and /v1 for SPA-HTML OpenAI relays", async () => {
    const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
      const headers = (init.headers || {}) as Record<string, string>;
      if (url === "https://relay.example.org/v1/messages") {
        if (headers["Authorization"] === "Bearer relay-key") {
          return Response.json({
            model: "claude-haiku-5-5",
            content: [{ type: "text", text: "OK" }],
          });
        }
        return new Response(null, { status: 401 });
      }
      if (url === "https://oneapi.example.org/chat/completions") {
        return new Response("<!doctype html><html></html>", {
          status: 200,
          headers: { "Content-Type": "text/html" },
        });
      }
      if (url === "https://oneapi.example.org/v1/chat/completions") {
        return Response.json({
          model: "gpt-4o-mini",
          choices: [{ message: { content: "OK" } }],
        });
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const anthropicRes = await callUserLLM({
      config: {
        provider: "anthropic",
        baseUrl: "https://relay.example.org",
        apiKey: "relay-key",
        model: "claude-haiku-5-5",
      },
      messages: [{ role: "user", content: "Reply with OK" }],
    });
    expect(anthropicRes.content).toBe("OK");

    const openaiRes = await callUserLLM({
      config: {
        provider: "openai",
        baseUrl: "https://oneapi.example.org",
        apiKey: "relay-key",
        model: "gpt-4o-mini",
      },
      messages: [{ role: "user", content: "Reply with OK" }],
    });
    expect(openaiRes.content).toBe("OK");
  });
});

describe("llm-proxy: extractJsonFromLLMText resilience", () => {
  it("strips <think> reasoning blocks containing braces before extracting JSON", () => {
    const raw = `<think>
Let me plan the JSON structure { "draft": true } and make sure colors are good.
</think>
Here is the output:
\`\`\`json
{
  "directions": [
    { "id": "ink", "name": "宣纸水墨", },
  ],
}
\`\`\``;

    const parsed = extractJsonFromLLMText<{ directions: Array<{ id: string; name: string }> }>(raw);
    expect(parsed.directions).toHaveLength(1);
    expect(parsed.directions[0].id).toBe("ink");
  });

  it("extracts JSON surrounded by prose with trailing commas", () => {
    const raw = `好的，这是为您设计的方案：
{"worldview":{"genre":"奇幻",},"proposals":[{"key":"hp","label":"生命",}]}
希望您喜欢！`;
    const parsed = extractJsonFromLLMText<{ worldview: { genre: string } }>(raw);
    expect(parsed.worldview.genre).toBe("奇幻");
  });

  it("preserves Chinese curly quotes inside JSON string values cleanly", () => {
    const raw = `{"worldview":{"summary":"万年前一场“天倾之变”，登天梯断裂。",}}`;
    const parsed = extractJsonFromLLMText<{ worldview: { summary: string } }>(raw);
    expect(parsed.worldview.summary).toContain("“天倾之变”");
  });
});

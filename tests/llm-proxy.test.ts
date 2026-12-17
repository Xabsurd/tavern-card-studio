import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as testConnection } from "@/app/api/llm/test/route";
import { callUserLLM, extractJsonFromLLMText } from "@/lib/agent/llm-proxy";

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

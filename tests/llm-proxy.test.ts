import { describe, it, expect } from "vitest";
import { extractJsonFromLLMText } from "@/lib/agent/llm-proxy";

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

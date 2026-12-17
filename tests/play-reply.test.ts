import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/llm/play/route";
import { callUserLLM } from "@/lib/agent/llm-proxy";

vi.mock("@/lib/agent/llm-proxy", () => ({ callUserLLM: vi.fn() }));
const model = vi.mocked(callUserLLM);
afterEach(() => model.mockReset());

function play() {
  const request = new Request("http://localhost/api/llm/play", {
    method: "POST",
    body: JSON.stringify({
      config: { apiKey: "example" },
      title: "夜雨诊所",
      personaContext: "室内可以离线检查芯片。",
      stateDefinitions: {},
      currentValues: {},
      worldBookContext: [],
      recentMessages: [],
      userInput: "看看笔记。",
      earlierMessages: [{ turn: 1, role: "user", content: "杯底刻着 417。" }],
    }),
  });
  return POST(request);
}

describe("play reply recovery", () => {
  it("makes one fresh attempt if parsing fails, with the same confirmed history", async () => {
    model
      .mockResolvedValueOnce({ content: "未完成的回复", model: "test" })
      .mockResolvedValueOnce({
        content: JSON.stringify({
          narrative: "林彻翻开了笔记。",
          stateOps: [],
        }),
        model: "test",
      });
    const response = await play();
    expect(await response.json()).toMatchObject({
      narrative: "林彻翻开了笔记。",
      parseFallback: false,
    });
    expect(model).toHaveBeenCalledTimes(2);
    const [first, retry] = model.mock.calls.map(([arg]) => arg.messages);
    expect(first[0].content).toContain("杯底刻着 417。");
    expect(retry[0].content).toContain(first[0].content);
    expect(retry[0].content).not.toContain("未完成的回复");
    expect(retry.slice(1)).toEqual(first.slice(1));
  });

  it("keeps the existing fallback after a second unparseable reply", async () => {
    model.mockResolvedValue({ content: "碎片", model: "test" });
    const response = await play();
    expect(await response.json()).toMatchObject({
      stateOps: [],
      parseFallback: true,
    });
    expect(model).toHaveBeenCalledTimes(2);
  });
});

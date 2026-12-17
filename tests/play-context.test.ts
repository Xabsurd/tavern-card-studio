import { describe, expect, it } from "vitest";
import { parseCardOrWork } from "@/lib/core/card-parser";
import {
  buildPlayContext,
  EARLIER_PLAY_CHARACTERS,
  RECENT_PLAY_MESSAGES,
} from "@/lib/core/play-context";
import type { ChatMessage } from "@/types/work";

function message(
  turn: number,
  role: ChatMessage["role"],
  content: string,
): ChatMessage {
  return { id: turn + "-" + role, turn, role, content, timestamp: turn };
}

const parsed = parseCardOrWork({
  spec: "chara_card_v2",
  data: {
    name: "归舟",
    description: "渡船的守夜人。",
    personality: "寡言守信。",
    first_mes: "潮水涨起来了。<status>精力：60/100</status>",
    mes_example:
      "<START>\n{{user}}: 船停在哪？\n{{char}}: 在灯下。\n<status>不能露出的面板</status><think>不能露出的分析</think>",
    post_history_instructions: "从不替客人决定去哪。",
  },
});
if (parsed.kind !== "card") throw new Error("Card fixture required.");

describe("play context", () => {
  it("uses dialogue samples as separate clean reference material even for saved older archives", () => {
    const result = buildPlayContext(
      parsed.archive,
      [message(0, "assistant", "实际开场。")],
      "晚上好",
    );
    expect(result.opening).toBe("实际开场。");
    expect(result.personaContext).toContain("寡言守信");
    expect(result.voiceExamples).toContain("角色: 在灯下。");
    expect(result.voiceExamples).not.toMatch(/START|status|不能露出/);
    expect(result.characterNotes).toBe("从不替客人决定去哪。");
    expect(result.recentMessages).toEqual([]);
  });

  it("keeps the player's original clue outside the rolling window under the history budget", () => {
    const history = [
      message(1, "user", "记忆里有蓝瓷杯，底下刻着 417。"),
      message(2, "assistant", "那或许是柜子编号。"),
      message(3, "user", "我看见蓝纹邮票贴在信封左下角。"),
      ...Array.from({ length: 70 }, (_, index) =>
        message(
          index + 4,
          index % 2 ? "assistant" : "user",
          "雨落在瓦片上。".repeat(90),
        ),
      ),
    ];
    const result = buildPlayContext(
      parsed.archive,
      history,
      "蓝纹邮票贴在哪里？",
    );
    expect(result.openingCallback).toBeUndefined();
    expect(
      buildPlayContext(
        parsed.archive,
        history,
        "最早那条关于容器的线索是什么？",
      ).openingCallback,
    ).toBe(history[0].content);
    expect(result.recentMessages).toHaveLength(RECENT_PLAY_MESSAGES);
    expect(result.recentMessages.map((m) => m.content).join()).not.toContain(
      "417",
    );
    expect(result.earlierMessages).toContainEqual({
      turn: 1,
      role: "user",
      content: history[0].content,
    });
    expect(result.earlierMessages).toContainEqual({
      turn: 3,
      role: "user",
      content: history[2].content,
    });
    const length = result.earlierMessages.reduce(
      (sum, entry) => sum + entry.content.length + 48,
      0,
    );
    expect(length).toBeLessThanOrEqual(EARLIER_PLAY_CHARACTERS);
    expect(result.earlierMessages.map((entry) => entry.turn)).toEqual(
      result.earlierMessages
        .map((entry) => entry.turn)
        .toSorted((a, b) => a - b),
    );
  });
});

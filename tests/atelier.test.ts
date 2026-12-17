import { describe, it, expect } from "vitest";
import { composeDirection, readPalette } from "@/lib/agent/art-direction";
import { outline, parseCharacter, toV3 } from "@/lib/agent/create-card";
import {
  normalizeDirectionsFromLLM,
  buildHeuristicAnalysis,
} from "@/lib/agent/heuristics";
import {
  selectTailoredStyleDirections,
  buildPanelStructureFromState,
} from "@/lib/agent/design-skills";
import { parseCardOrWork } from "@/lib/core/card-parser";
import { buildStateLayerFromProposals } from "@/lib/core/state-engine";
import { storyText } from "@/lib/core/story-text";

const draft = outline("一位叫迟夏的记忆取证师，擅长追查丢失的时间。");
const card = parseCardOrWork(toV3(draft));
if (card.kind !== "card") throw new Error();
const summary = card.archive.summary;
const analysis = buildHeuristicAnalysis(summary);
const directions = selectTailoredStyleDirections(
  analysis.worldview,
  ["赛博朋克"],
  draft.name,
);

describe("character creation", () => {
  it("round trips a V3 draft with world book and numeric initial values", () => {
    expect(summary.sourceFormat).toBe("chara_card_v3");
    expect(summary.title).toBe("迟夏");
    expect(summary.worldBook[0].keywords).toContain("加密芯片");
    expect(
      analysis.proposals.find((p) => p.label === "信任度")?.initialValue,
    ).toBe(20);
    expect(storyText(summary.openingContent)).not.toContain("20/100");
  });
  it("accepts only the requested field and discards reasoning", () => {
    expect(
      parseCharacter(
        { opening: "<think>备注</think>雨停了。", name: "另一个人" },
        "opening",
      ),
    ).toEqual({ opening: "雨停了。" });
    expect(() =>
      parseCharacter({ opening: "<think>备注</think>" }, "opening"),
    ).toThrow();
  });
});
describe("design decisions", () => {
  it("offers the cyberpunk story three different structures with a real console", () => {
    expect(directions.map((d) => d.skin.finish)).toEqual([
      "console",
      "ledger",
      "timeline",
    ]);
    expect(new Set(directions.map((d) => d.suggestedDesktopMode)).size).toBe(3);
    const repeated = normalizeDirectionsFromLLM(
      Array(3).fill({ archetype: "ink-scroll" }),
      analysis.worldview,
      ["赛博朋克"],
      draft.name,
    );
    expect(repeated[0].suggestedMessageStyle).toBe("terminal-log");
    expect(repeated[0].skin.illustration).toBe("none");
  });
  it("combines a brief with safe values without changing the original choice or runtime", () => {
    const state = buildStateLayerFromProposals(analysis.proposals);
    const initial = structuredClone({ state, directions });
    const custom = composeDirection(
      directions[2],
      { layout: "top-hud", fontSize: 17, density: "spacious", panelWidth: 300 },
      "琥珀色 CRT 终端，右侧，不要发光",
      true,
    );
    const panel = buildPanelStructureFromState(state, custom);
    expect(panel.layout).toMatchObject({
      desktopMode: "right-panel",
      density: "spacious",
      panelWidth: 300,
    });
    expect(panel.chatChrome.messageStyle).toBe("terminal-log");
    expect(custom.skin).toMatchObject({
      directionId: custom.id,
      glow: false,
      illustration: "none",
      typography: { baseSizePx: 17 },
    });
    expect(custom.skin.palette.accent).not.toBe(
      directions[0].skin.palette.accent,
    );
    expect({ state, directions }).toEqual(initial);
  });
  it("ignores arbitrary layout and CSS strings, unsafe palettes and self-talk", () => {
    const custom = composeDirection(
      directions[1],
      {
        layout: "float",
        font: "url(data)",
        fontSize: 400,
        texture: "custom",
        name: "<i>",
        rationale: "我将输出 JSON",
        color: "url(data)",
      },
      "",
      true,
    );
    expect(custom.suggestedDesktopMode).toBe("top-hud");
    expect(custom.skin.typography.baseSizePx).toBe(20);
    expect(JSON.stringify(custom)).not.toMatch(/url\(|<i>|JSON/);
    expect(
      readPalette({
        palette: {
          ...custom.skin.palette,
          textPrimary: custom.skin.palette.canvasBg,
        },
      }),
    ).toBeUndefined();
  });
});

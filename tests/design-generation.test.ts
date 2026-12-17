import { describe, it, expect } from "vitest";
import { composeDirection, modelDirection } from "@/lib/agent/art-direction";
import { readComposition, compositionCSS } from "@/lib/agent/composition";
import {
  buildPanelStructureFromState,
  selectTailoredStyleDirections,
} from "@/lib/agent/design-skills";
import { normalizeDirectionsFromLLM } from "@/lib/agent/heuristics";
import { buildStateLayerFromProposals } from "@/lib/core/state-engine";
import type { WorldviewSummary } from "@/types/work";

const world: WorldviewSummary = {
  genre: "赛博朋克",
  era: "未来",
  tone: "调查",
  mainCharacters: [],
  playerIdentity: "",
  coreConflict: "",
  summary: "记忆取证师",
};
const original = {
  name: "灯塔航记",
  layout: "right-panel",
  format: "novel-card",
  font: "serif",
  skin: { palette: { canvasBg: "#faf2e7", accent: "#844523" } },
  views: [
    { label: "电量", display: "battery" },
    { label: "心情", display: "hearts" },
  ],
  composition: {
    header: ["turn", "space", "title", "emblem"],
    paths: ["M8 8H30L20 45Z"],
    byline: "index",
    panel: "split",
    input: "docked",
    styles: {
      title: { letterSpacing: 3 },
      widget: { borderStyle: "double" },
      text: { lineHeight: 2.1 },
    },
    mobile: { title: { fontSize: 18 } },
  },
};

describe("model-authored layouts", () => {
  it("keeps original graphics and layouts without an archetype or forced cyber theme", () => {
    const results = normalizeDirectionsFromLLM(
      [
        original,
        {
          ...original,
          name: "另一个色号",
          skin: { palette: { canvasBg: "#0e0d12", accent: "#ff8045" } },
        },
        { ...original, name: "声波频段", format: "bubble" },
      ],
      world,
      [],
      "林彻",
    );
    expect(results.map((d) => d.name)).toEqual(["灯塔航记", "声波频段"]);
    expect(results[0].source).toBe("model");
    expect(results[0].skin.palette.accent).toBe("#844523");
    expect(results[0].skin.composition).toEqual(original.composition);
    expect(results[0].id).not.toEqual(results[1].id);
    expect(results.every((d) => d.suggestedDesktopMode === "right-panel")).toBe(
      true,
    );
  });
  it("distinguishes a command line from a cyber brief and from an airy conversation offline", () => {
    const [base] = selectTailoredStyleDirections(world, [], "林彻");
    const choose = (text: string) => composeDirection(base, {}, text, true);
    expect(choose("命令行终端，黑底").skin.composition).toMatchObject({
      panel: "drawer",
      input: "inline",
      byline: "none",
    });
    expect(choose("赛博义眼，不要终端").skin.composition).toMatchObject({
      input: "docked",
      byline: "index",
    });
    expect(choose("夏日清新").suggestedMessageStyle).toBe("bubble");
    expect(
      modelDirection({ ...original, format: "terminal-log" })?.skin.composition
        ?.input,
    ).toBe("inline");
  });
  it("validates imported compositions at the point of rendering", () => {
    const c = readComposition({
      ...original.composition,
      header: ["title", "title", "script"],
      paths: ["url(https://bad)", "<script>"],
      styles: {
        title: {
          color: "url(bad)",
          fontSize: 1000,
          position: "fixed",
          letterSpacing: 2,
        },
        ".studio": { color: "accent" },
      },
    })!;
    expect(c.paths).toEqual([]);
    expect(c.header).toEqual(["title"]);
    const rules = compositionCSS("work-1", JSON.parse(JSON.stringify(c)));
    expect(rules).toContain("#work-1 .story-title h2");
    expect(rules).toContain("font-size:38px");
    expect(rules).toContain("@container work");
    expect(rules).not.toMatch(/script|studio|fixed|url/);
    expect(compositionCSS("work</style>", c)).toBe("");
    expect(
      modelDirection({ name: "半套设计", archetype: "ink-scroll" }),
    ).toBeUndefined();
  });
  it("preserves send button styling and keeps its icon centered at both widths", () => {
    const composition = readComposition(original.composition)!;
    const rules = compositionCSS("work-1", {
      ...composition,
      styles: {
        send: { justifyContent: "flex-end", borderRadius: 6 },
      },
      mobile: {
        send: { alignItems: "flex-start", backgroundColor: "accent" },
      },
    });

    expect(rules).toContain("border-radius:6px");
    expect(rules).toContain("background-color:var(--work-accent)");
    expect(rules).not.toMatch(/align-items|justify-content/);
  });
  it("binds displays only to compatible states and preserves manual edits", () => {
    const state = buildStateLayerFromProposals([
      {
        key: "energy",
        label: "电量",
        type: { kind: "number", min: 0, max: 100 },
        initialValue: 80,
        recommendedDisplay: "progress-bar",
        slot: "top-bar",
        rationale: "",
        accepted: true,
        inheritedFromCard: false,
      },
      {
        key: "mood",
        label: "心情",
        type: { kind: "string" },
        initialValue: "平静",
        recommendedDisplay: "tag",
        slot: "sidebar",
        rationale: "",
        accepted: true,
        inheritedFromCard: false,
      },
    ]);
    const first = modelDirection(original)!;
    const panel = buildPanelStructureFromState(state, first);
    expect(panel.widgets.map((w) => w.displayType)).toEqual(["battery", "tag"]);
    const next = modelDirection({
      ...original,
      views: [{ label: "电量", display: "hearts" }],
    })!;
    expect(
      buildPanelStructureFromState(state, next, { state, panel }).widgets[0]
        .displayType,
    ).toBe("hearts");
    panel.widgets[0].displayType = "number-badge";
    expect(
      buildPanelStructureFromState(state, next, { state, panel }).widgets[0]
        .displayType,
    ).toBe("number-badge");
    expect(state.runtime.values.energy).toBe(80);
  });
});

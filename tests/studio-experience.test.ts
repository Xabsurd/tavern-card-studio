import { afterEach, describe, it, expect, vi } from "vitest";
import { parseCardOrWork } from "@/lib/core/card-parser";
import {
  parsePlaytestResponse,
  buildStateLayerFromProposals,
  buildPreviewState,
} from "@/lib/core/state-engine";
import {
  buildHeuristicAnalysis,
  reconcileNativeFields,
  normalizeDirectionsFromLLM,
} from "@/lib/agent/heuristics";
import {
  buildPanelStructureFromState,
  selectTailoredStyleDirections,
} from "@/lib/agent/design-skills";
import { canOpen, resumePath } from "@/lib/studio-routes";
import { useStudioStore } from "@/store/studio-store";
import { storyText, readingTitle } from "@/lib/core/story-text";
import * as storage from "@/lib/core/storage";

const raw = {
  name: "学院都市",
  scenario: "教室里的人都知道这条规则。",
  first_mes: "清晨。<status>信任度: 20/100</status>",
  system_prompt:
    "<COT><details>[一：核查指令] 执行以下子项。</details></COT><details><summary>资源</summary><d><b>体力：</b>40/80</d><d><b>精力：</b>20/30</d></details>",
};
const parsed = parseCardOrWork(raw);
if (parsed.kind !== "card") throw new Error("card required");
const analysis = buildHeuristicAnalysis(parsed.archive.summary);
const state = buildStateLayerFromProposals(analysis.proposals);
const directions = selectTailoredStyleDirections(
  analysis.worldview,
  [],
  raw.name,
);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  useStudioStore.setState(useStudioStore.getInitialState(), true);
});
describe("studio experience", () => {
  it("keeps model settings saved while the workspace is loading", async () => {
    vi.spyOn(storage, "loadActiveWorkFromDb").mockImplementation(
      async () => null,
    );
    const current = useStudioStore.getState;
    const hydration = current().hydrate();
    const config = {
      ...current().llmConfig,
      model: "test-model",
      apiKey: "test-key",
    };
    current().setLLMConfig(config);

    await hydration;

    expect(current().hydrated).toBe(true);
    expect(current().llmConfig).toEqual(config);
  });
  it("keeps home accessible at every stage and gates unfinished routes", async () => {
    const current = useStudioStore.getState;
    expect(resumePath(current())).toBe("/");
    expect(canOpen("/review", current())).toBe(false);
    expect(canOpen("/design", current())).toBe(false);
    expect(canOpen("/play", current())).toBe(false);
    await current().importRawJsonOrWork(raw, "new.json");
    expect(resumePath(current())).toBe("/review");
    expect(canOpen("/", current())).toBe(true);
    expect(await current().generateStyleDirections()).toEqual([]);
    expect(current().designDirections).toEqual([]);
    expect(current().llmModalOpen).toBe(true);
    expect(canOpen("/design", current())).toBe(true);
    expect(canOpen("/play", current())).toBe(false);
    await current().selectDirectionAndBuild(directions[0].id);
    expect(resumePath(current())).toBe("/play");
    expect(canOpen("/", current())).toBe(true);
    expect(canOpen("/review", current())).toBe(true);
    expect(canOpen("/design", current())).toBe(true);
    for (const p of current().analysis!.proposals)
      current().updateProposal(p.key, { accepted: false });
    expect(canOpen("/design", current())).toBe(false);
    expect(canOpen("/play", current())).toBe(true);
    expect(canOpen("/", current())).toBe(true);
  });
  it("prepends novel recommendations and keeps the selected work after a duplicate or failure", async () => {
    const store = useStudioStore;
    const first = directions[0];
    const custom = { ...directions[1], custom: true };
    const fresh = {
      ...directions[2],
      id: "new-design",
      name: first.name,
      source: "model" as const,
    };
    const clone = {
      ...first,
      id: "different-id",
      name: "重复排版",
      source: "model" as const,
      skin: {
        ...first.skin,
        palette: Object.fromEntries(
          Object.entries(first.skin.palette).reverse(),
        ) as typeof first.skin.palette,
      },
    };
    store.setState({
      originalCard: parsed.archive,
      analysis,
      stateLayer: state,
      designDirections: [first, custom],
      selectedDirectionId: first.id,
      llmConfig: {
        ...store.getState().llmConfig,
        apiKey: "example",
        demoMode: false,
      },
    });
    const request = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ directions: [clone, fresh] }))
      .mockResolvedValueOnce(Response.json({ directions: [clone] }))
      .mockResolvedValueOnce(
        Response.json({ error: "offline" }, { status: 500 }),
      );
    vi.stubGlobal("fetch", request);

    expect(await store.getState().generateStyleDirections()).toEqual([
      "new-design",
    ]);
    expect(
      JSON.parse(request.mock.calls[0][1].body).previousDirections,
    ).toHaveLength(2);
    const added = store.getState().designDirections;
    expect(added.map((d) => d.id)).toEqual([fresh.id, first.id, custom.id]);
    expect(added[0]?.name).toBe(first.name + " 2");
    expect(store.getState().stateLayer).toBe(state);
    expect(store.getState().selectedDirectionId).toBe(first.id);

    expect(await store.getState().generateStyleDirections()).toEqual([]);
    expect(await store.getState().generateStyleDirections()).toEqual([]);
    expect(store.getState().designDirections).toBe(added);
    expect(store.getState().designLoading).toBe(false);
  });
  it("never navigates after an invalid import", async () => {
    expect(
      await useStudioStore
        .getState()
        .importRawJsonOrWork("broken", "broken.json"),
    ).toBeUndefined();
    expect(resumePath(useStudioStore.getState())).toBe("/");
  });
  it("keeps the full archival title while abbreviating tag lists in the reader", () => {
    expect(readingTitle("【山间旅店】")).toBe("山间旅店");
    expect(readingTitle("山间旅店 【动作/冒险/探索】")).toBe("山间旅店");
    expect(readingTitle("山间旅店 【18+/悬疑/冒险】")).toContain("18+");
    expect(readingTitle("【第二章】风起")).toBe("【第二章】风起");
  });
  it("recognises count fields without duplicating combined gauges", () => {
    const archive = parseCardOrWork({
      ...raw,
      first_mes: "天亮了",
      system_prompt:
        "<details><summary>资源</summary><d>法力 (MP)：{当前MP}/{最大MP}</d><d>生命 (HP)：{当前HP}/{最大HP}</d><d>HP/MP：{当前HP} | {当前MP}</d><d>物品总数：{N}（种类{n}）</d></details>",
    });
    if (archive.kind !== "card") throw new Error();
    const fields = archive.archive.summary.detectedStatusFields;
    expect(fields.map((f) => f.label)).not.toContain("HP/MP");
    expect(fields.find((f) => f.label === "物品总数")?.inferredKind).toBe(
      "number",
    );
  });
  it("keeps explicit original values and bounds when a model changes or omits fields", () => {
    const original = analysis.proposals.find((p) => p.label === "信任度")!;
    const proposed = {
      ...original,
      key: "other",
      type: { kind: "number" as const, min: 0, max: 999 },
      initialValue: 888,
    };
    const merged = reconcileNativeFields(
      parsed.archive.summary.detectedStatusFields,
      [proposed, proposed],
    );
    expect(merged.filter((p) => p.label === "信任度")).toHaveLength(1);
    expect(merged.find((p) => p.label === "信任度")).toMatchObject({
      initialValue: 20,
      type: { max: 100 },
      inheritedFromCard: true,
    });
    expect(merged.find((p) => p.label === "体力")?.initialValue).toBe(40);
  });
  it("analyses a fresh import without blocking on a key or contacting a service", async () => {
    const fetchStub = vi.fn();
    vi.stubGlobal("fetch", fetchStub);
    const destination = await useStudioStore
      .getState()
      .importRawJsonOrWork(JSON.stringify(raw), "new.json");
    expect(destination).toBe("/review");
    expect(useStudioStore.getState().analysis?.sourceMode).toBe("heuristic");
    expect(fetchStub).not.toHaveBeenCalled();
  });
  it("reads actual fields from adjacent cells and excludes instructions without losing source material", () => {
    expect(analysis.worldview.genre).toContain("校园");
    expect(parsed.archive.raw).toEqual(raw);
    expect(parsed.archive.summary.analysisDigest).not.toContain("核查指令");
    const labels = analysis.proposals.map((p) => p.label);
    expect(labels).toEqual(expect.arrayContaining(["精力", "体力", "信任度"]));
    expect(labels).not.toContain("[一");
    expect(storyText(raw.first_mes)).toBe("清晨。");
  });
  it("strips notes while retaining the actual scene, and never shows a truncated payload", () => {
    const content =
      "<think>分析用户</think><mc><COT>不要展示</COT><txt>雨停了。</txt><details>资料</details></mc>";
    expect(
      parsePlaytestResponse(
        JSON.stringify({ narrative: content, stateOps: [] }),
      ).narrative,
    ).toBe("雨停了。");
    for (const reply of [
      '{"narrative":"坏数据',
      JSON.stringify({ narrative: "<think>碎片</think>" }),
      "以下是格式说明",
    ]) {
      const result = parsePlaytestResponse(reply);
      expect(result.parseFallback).toBe(true);
      expect(result.narrative).not.toMatch(/碎片|坏数据|格式说明|json/i);
    }
  });
  it("strips a plain status appendix from valid JSON while keeping real state ops", () => {
    const stateOps = [{ op: "add", definition: "trust", value: 3 }];
    const got = parsePlaytestResponse(
      JSON.stringify({
        narrative:
          "林彻把杯子推到灯下。\n\n---\n【当前状态】\n- 时间：23:42\n- 信任度：28\n- 行动建议：\n1. 查杯底",
        stateOps,
      }),
    );
    expect(got.narrative).toBe("林彻把杯子推到灯下。");
    expect(got.stateOps).toEqual(stateOps);
    expect(storyText("他指着记录说：当前状态还不明朗。")).toBe(
      "他指着记录说：当前状态还不明朗。",
    );
  });

  it("prioritizes confirmed fields and ignores invented recommendations", () => {
    const panel = buildPanelStructureFromState(state, {
      ...directions[0],
      featuredLabels: ["不存在", "精力"],
    });
    expect(panel.widgets.find((w) => w.order === 0)?.title).toBe("精力");
    expect(panel.widgets.map((w) => w.stateKey).sort()).toEqual(
      Object.keys(state.state.definitions).sort(),
    );
  });
  it("recovers three distinct layouts when the model repeats one palette or returns invalid choices", () => {
    for (const rows of [
      [],
      [null, {}],
      Array(3).fill({
        name: "同一套",
        archetype: "tactical-dossier",
        skin: { palette: { textPrimary: "#ffffff" } },
        rationale: "我将输出 JSON",
      }),
    ]) {
      const choices = normalizeDirectionsFromLLM(
        rows,
        analysis.worldview,
        [],
        raw.name,
      );
      expect(new Set(choices.map((d) => d.id)).size).toBe(3);
      expect(new Set(choices.map((d) => d.suggestedDesktopMode)).size).toBe(3);
      expect(
        new Set(choices.map((d) => d.suggestedMessageStyle)).size,
      ).toBeGreaterThan(1);
      expect(choices.map((d) => d.rationale).join("")).not.toContain("JSON");
    }
  });
  it("preserves current values and widget edits when choosing a different style", () => {
    const panel = buildPanelStructureFromState(state, directions[0]);
    panel.widgets[0].displayType = "hearts";
    panel.widgets[0].config.maxIcons = 10;
    const next = buildPanelStructureFromState(state, directions[1], {
      state,
      panel,
    });
    expect(next.widgets).toEqual(panel.widgets);
    expect(next.layout.desktopMode).not.toEqual(panel.layout.desktopMode);
    expect(buildPreviewState(analysis.proposals, state).reset).toBe(false);
    expect(buildPreviewState(analysis.proposals.slice(1), state).reset).toBe(
      true,
    );
  });
  it("retries an incomplete model reply without duplicating a turn or changing a value", async () => {
    const store = useStudioStore;
    store.setState({
      originalCard: parsed.archive,
      analysis,
      stateLayer: state,
      llmConfig: { ...store.getState().llmConfig, apiKey: "mock" },
    });
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          Response.json({
            parseFallback: true,
            narrative: "碎片",
            stateOps: [{ op: "add", definition: "trust", value: 5 }],
          }),
        )
        .mockResolvedValueOnce(
          Response.json({
            narrative: "一声轻响。",
            stateOps: [{ op: "add", definition: "trust", value: 5 }],
          }),
        ),
    );
    await store.getState().sendPlaytestMessage("敲门");
    expect(store.getState().stateLayer).toEqual(state);
    expect(store.getState().messages).toHaveLength(0);
    await store.getState().sendPlaytestMessage(store.getState().retryMessage);
    expect(store.getState().messages.map((m) => m.content)).toEqual([
      "敲门",
      "一声轻响。",
    ]);
    expect(store.getState().stateLayer?.runtime.values.trust).toBe(25);
  });
});

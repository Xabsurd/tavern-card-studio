import { describe, it, expect } from "vitest";
import { buildStateLayerFromProposals, applyStateOps } from "@/lib/core/state-engine";
import {
  applyConfirmedPatch,
  buildPatchProposal,
  createInitialVersionSnapshot,
  normalizeHexColor,
  normalizePatchOperation,
  rollbackToVersionSnapshot,
} from "@/lib/core/patch-engine";
import { buildHeuristicPatchOperation } from "@/lib/agent/heuristics";
import { buildPanelStructureFromState, DESIGN_ARCHETYPES } from "@/lib/agent/design-skills";
import type { StateProposalItem, StyleDirectionOption } from "@/types/work";

function createTestFixture() {
  const proposals: StateProposalItem[] = [
    {
      key: "affection",
      label: "好感度",
      type: { kind: "number", min: 0, max: 100 },
      initialValue: 30,
      recommendedDisplay: "progress-bar",
      slot: "sidebar",
      rationale: "好感变化",
      inheritedFromCard: true,
      accepted: true,
    },
    {
      key: "hp",
      label: "生命值",
      type: { kind: "number", min: 0, max: 100 },
      initialValue: 85,
      recommendedDisplay: "progress-bar",
      slot: "sidebar",
      rationale: "生命状态",
      inheritedFromCard: true,
      accepted: true,
    },
    {
      key: "inventory",
      label: "持有物品",
      type: { kind: "list", itemKind: "string", maxItems: 20 },
      initialValue: ["玉简", "灵符"],
      recommendedDisplay: "inventory-grid",
      slot: "sidebar",
      rationale: "物品栏",
      inheritedFromCard: false,
      accepted: true,
    },
  ];

  let stateLayer = buildStateLayerFromProposals(proposals);
  // Simulate mid-game playtest progress!
  stateLayer = applyStateOps(
    stateLayer,
    [
      { op: "add", definition: "affection", value: 18 },
      { op: "add", definition: "hp", value: -12 },
      { op: "push", definition: "inventory", value: "古铜钥匙" },
    ],
    { incrementTurn: true }
  ).nextStateLayer;

  const arch = DESIGN_ARCHETYPES[0];
  const dir: StyleDirectionOption = {
    id: arch.id,
    name: arch.name,
    tagline: arch.tagline,
    rationale: arch.skin.rationale,
    archetype: arch.id,
    skin: JSON.parse(JSON.stringify(arch.skin)),
    suggestedDesktopMode: arch.suggestedDesktopMode,
    suggestedMessageStyle: arch.suggestedMessageStyle,
  };

  const panelLayer = buildPanelStructureFromState(stateLayer, dir);
  const skinLayer = JSON.parse(JSON.stringify(dir.skin));
  const v1 = createInitialVersionSnapshot(stateLayer, panelLayer, skinLayer, "v1 初始生成");

  return { stateLayer, panelLayer, skinLayer, v1 };
}

describe("patch-engine: Zero-side-effect atomic patching & rollback", () => {
  it("modifies ONLY target widget while leaving all other widgets, skin, and live runtime values 100% identical", () => {
    const { stateLayer, panelLayer, skinLayer } = createTestFixture();

    const otherWidgetsBefore = JSON.stringify(
      panelLayer.widgets.filter((w) => w.id !== "w_affection")
    );
    const runtimeBefore = JSON.stringify(stateLayer.runtime);
    const skinBefore = JSON.stringify(skinLayer);

    const proposal = buildPatchProposal({
      instruction: "把好感度换成心形，满 10 颗",
      summary: "将「好感度」切换为 10 颗心形",
      operation: {
        layer: "panel",
        targetWidgetId: "w_affection",
        changes: {
          displayType: "hearts",
          config: { maxIcons: 10 },
        },
      },
      stateLayer,
      panelLayer,
      skinLayer,
    });

    expect(proposal.diffs.length).toBeGreaterThanOrEqual(2);
    expect(proposal.zeroSideEffectNote).toContain("100%");

    const applied = applyConfirmedPatch({
      proposal,
      stateLayer,
      panelLayer,
      skinLayer,
      nextVersionNumber: 2,
    });

    const updatedWidget = applied.nextPanelLayer.widgets.find((w) => w.id === "w_affection");
    expect(updatedWidget?.displayType).toBe("hearts");
    expect(updatedWidget?.config.maxIcons).toBe(10);

    // Strict zero-side-effect verification
    const otherWidgetsAfter = JSON.stringify(
      applied.nextPanelLayer.widgets.filter((w) => w.id !== "w_affection")
    );
    expect(otherWidgetsAfter).toBe(otherWidgetsBefore);
    expect(JSON.stringify(applied.nextStateLayer.runtime)).toBe(runtimeBefore);
    expect(JSON.stringify(applied.nextSkinLayer)).toBe(skinBefore);
  });

  it("rolls back to v1 cleanly while preserving live runtime values accumulated AFTER v1", () => {
    const { stateLayer, panelLayer, skinLayer, v1 } = createTestFixture();

    const proposal = buildPatchProposal({
      instruction: "把背景换暗一点",
      summary: "切换深色皮肤",
      operation: {
        layer: "skin",
        changes: {
          palette: { canvasBg: "#121417", textPrimary: "#EFECE6" },
        },
      },
      stateLayer,
      panelLayer,
      skinLayer,
    });

    const v2Res = applyConfirmedPatch({
      proposal,
      stateLayer,
      panelLayer,
      skinLayer,
      nextVersionNumber: 2,
    });

    expect(v2Res.nextSkinLayer.palette.canvasBg).toBe("#121417");

    // Advance playtest state even further during v2
    const advancedState = applyStateOps(
      v2Res.nextStateLayer,
      [{ op: "add", definition: "affection", value: 12 }],
      { incrementTurn: true }
    ).nextStateLayer;
    expect(advancedState.runtime.values.affection).toBe(60);

    // Rollback to v1
    const restored = rollbackToVersionSnapshot({
      snapshot: v1,
      currentStateLayer: advancedState,
    });

    expect(restored.nextSkinLayer.palette.canvasBg).toBe(v1.skinLayer.palette.canvasBg);
    expect(JSON.stringify(restored.nextPanelLayer)).toBe(JSON.stringify(v1.panelLayer));
    // Live playtest progress MUST survive rollback!
    expect(restored.nextStateLayer.runtime.turn).toBe(2);
    expect(restored.nextStateLayer.runtime.values.affection).toBe(60);
    expect(restored.nextStateLayer.runtime.values.inventory).toContain("古铜钥匙");
  });

  it("normalizes LLM widget color aliases, short/named colors, stateKey targets, and locked skin redirections", () => {
    const { stateLayer, panelLayer, skinLayer } = createTestFixture();

    expect(normalizeHexColor("#fc0")).toBe("#FFCC00");
    expect(normalizeHexColor("rgb(234, 179, 8)")).toBe("#EAB308");
    expect(normalizeHexColor("yellow")).toBe("#EAB308");
    expect(normalizeHexColor("黄色")).toBe("#EAB308");

    // Typical LLM output for "改为进度条，颜色为黄色" using alias keys & stateKey as targetWidgetId
    const proposal = buildPatchProposal({
      instruction: "改为进度条，颜色为黄色",
      summary: "将好感度改为黄色进度条",
      operation: {
        layer: "panel",
        targetWidgetId: "affection",
        changes: {
          displayType: "progress",
          config: {
            barColor: "yellow",
            unusedExtra: "ignored",
          },
        },
      },
      stateLayer,
      panelLayer,
      skinLayer,
    });

    expect(proposal.targetWidgetId).toBe("w_affection");
    expect(proposal.operation.changes).toEqual({
      displayType: "progress-bar",
      config: { accentOverride: "#EAB308" },
    });

    // If user locked a widget and LLM returned layer="skin" for a color change, redirect to the widget
    const redirected = normalizePatchOperation(
      {
        layer: "skin",
        changes: { palette: { accent: "#FACC15" } },
      },
      {
        panelLayer,
        stateDefinitions: stateLayer.state.definitions,
        selectedWidgetId: "w_hp",
      },
    );
    expect(redirected).toEqual({
      layer: "panel",
      targetWidgetId: "w_hp",
      changes: { config: { accentOverride: "#FACC15" } },
    });

    // Heuristic mode also handles "改为进度条，颜色为黄色"
    const heuristic = buildHeuristicPatchOperation({
      instruction: "改为进度条，颜色为黄色",
      selectedWidgetId: "w_hp",
      panelLayer,
      skinLayer,
      stateLayer,
    });
    expect(heuristic.operation).toEqual({
      layer: "panel",
      targetWidgetId: "w_hp",
      changes: {
        displayType: "progress-bar",
        config: { accentOverride: "#EAB308" },
      },
    });
  });
});

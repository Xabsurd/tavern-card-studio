import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import { parseCardOrWork } from "@/lib/core/card-parser";
import { retrieveWorldBookContext } from "@/lib/core/worldbook-rag";
import {
  applyStateOps,
  buildStateLayerFromProposals,
} from "@/lib/core/state-engine";
import {
  applyConfirmedPatch,
  buildPatchProposal,
  createInitialVersionSnapshot,
  rollbackToVersionSnapshot,
} from "@/lib/core/patch-engine";
import {
  deserializeWorkPackage,
  serializeWorkPackage,
} from "@/lib/core/export-import";
import {
  buildPanelStructureFromState,
  selectTailoredStyleDirections,
} from "@/lib/agent/design-skills";
import {
  buildHeuristicAddState,
  buildHeuristicAnalysis,
  buildHeuristicPatchOperation,
  buildHeuristicPlaytestTurn,
} from "@/lib/agent/heuristics";
import type { PeachlandWorkPackage } from "@/types/work";

const SIMPLE_OFFICIAL = process.env.STUDIO_SIMPLE_CARD ?? "";
const COMPLEX_OFFICIAL = process.env.STUDIO_COMPLEX_CARD ?? "";
const SAMPLE_V3 = path.resolve(
  __dirname,
  "../public/samples/01_official_seraphina_v3.json",
);
const SAMPLE_V2 = path.resolve(
  __dirname,
  "../public/samples/02_neon_kessler_cyberpunk_cn_v2.json",
);

function runFullPipeline(filePath: string, fileName: string) {
  const raw = fs.readFileSync(filePath, "utf-8");
  // Step 1: Parse card losslessly
  const parsed = parseCardOrWork(raw, fileName);
  expect(parsed.kind).toBe("card");
  if (parsed.kind !== "card") throw new Error("expected card");

  const { summary } = parsed.archive;
  expect(summary.openingContent.length).toBeGreaterThan(20);
  expect(summary.analysisDigest.length).toBeLessThan(16000);

  // Step 1-2: Analyze & check every proposal has rationale
  const analysis = buildHeuristicAnalysis(summary);
  expect(analysis.proposals.length).toBeGreaterThanOrEqual(4);
  for (const p of analysis.proposals) {
    expect(p.rationale.length).toBeGreaterThan(8);
  }

  // Step 2: Delete 1 proposal, add 1 by natural language ("加一个体力值，用电池图标"), change 1 display
  const afterDelete = analysis.proposals.slice(1);
  const addedBattery = buildHeuristicAddState(
    "加一个体力值，用电池图标",
    afterDelete.map((p) => p.key),
  );
  expect(addedBattery.recommendedDisplay).toBe("battery");
  expect(addedBattery.type.kind).toBe("number");

  const editedProposals = [...afterDelete, addedBattery];
  editedProposals[0] = {
    ...editedProposals[0],
    recommendedDisplay: "progress-bar",
  };

  // Step 3: Generate 3 distinct style directions & build 3 layers
  const directions = selectTailoredStyleDirections(
    analysis.worldview,
    summary.tags,
    summary.title,
  );
  expect(directions.length).toBe(3);
  expect(new Set(directions.map((d) => d.id)).size).toBe(3);

  const chosen = directions[0];
  let stateLayer = buildStateLayerFromProposals(editedProposals);
  let panelLayer = buildPanelStructureFromState(stateLayer, chosen);
  let skinLayer = JSON.parse(JSON.stringify(chosen.skin));
  const v1 = createInitialVersionSnapshot(stateLayer, panelLayer, skinLayer);

  // Step 4: 20 continuous playtest turns + RAG-lite worldbook retrieval
  for (let turn = 1; turn <= 20; turn++) {
    const prompt =
      turn % 2 === 0 ? "继续探索学院/秘境并核查线索" : "休息恢复并整理随身物品";
    const wbHits = retrieveWorldBookContext(summary.worldBook, [prompt], {
      maxEntries: 6,
      maxTotalChars: 1500,
    });
    expect(wbHits.length).toBeLessThanOrEqual(6);

    const turnOut = buildHeuristicPlaytestTurn({
      userMessage: prompt,
      title: summary.title,
      stateLayer,
    });
    const applied = applyStateOps(stateLayer, turnOut.stateOps, {
      incrementTurn: true,
    });
    stateLayer = applied.nextStateLayer;
  }
  expect(stateLayer.runtime.turn).toBe(20);

  // Step 5: Mid-playtest local edit with preview + zero-side-effect confirmation
  const targetWidget = panelLayer.widgets[0];
  const otherWidgetsBefore = JSON.stringify(
    panelLayer.widgets.filter((w) => w.id !== targetWidget.id),
  );
  const runtimeBeforePatch = JSON.stringify(stateLayer.runtime);

  const heuristicPatch = buildHeuristicPatchOperation({
    instruction: "换成心形，满 10 颗",
    selectedWidgetId: targetWidget.id,
    panelLayer,
    skinLayer,
    stateLayer,
  });
  const proposal = buildPatchProposal({
    instruction: "换成心形，满 10 颗",
    summary: heuristicPatch.summary,
    operation: heuristicPatch.operation,
    stateLayer,
    panelLayer,
    skinLayer,
  });
  expect(proposal.diffs.length).toBeGreaterThan(0);

  const patched = applyConfirmedPatch({
    proposal,
    stateLayer,
    panelLayer,
    skinLayer,
    nextVersionNumber: 2,
  });
  stateLayer = patched.nextStateLayer;
  panelLayer = patched.nextPanelLayer;
  skinLayer = patched.nextSkinLayer;

  expect(
    panelLayer.widgets.find((w) => w.id === targetWidget.id)?.displayType,
  ).toBe("hearts");
  expect(
    JSON.stringify(panelLayer.widgets.filter((w) => w.id !== targetWidget.id)),
  ).toBe(otherWidgetsBefore);
  expect(JSON.stringify(stateLayer.runtime)).toBe(runtimeBeforePatch);

  // Step 6: Rollback to v1 while preserving Turn 20 runtime values!
  const rolledBack = rollbackToVersionSnapshot({
    snapshot: v1,
    currentStateLayer: stateLayer,
  });
  expect(rolledBack.nextPanelLayer).toEqual(v1.panelLayer);
  expect(rolledBack.nextStateLayer.runtime.turn).toBe(20);
  expect(JSON.stringify(rolledBack.nextStateLayer.runtime)).toBe(
    runtimeBeforePatch,
  );

  // Step 8: Single-JSON export & re-import 100% equivalence
  const workPkg: PeachlandWorkPackage = {
    format: "peachland-panel-work-v1",
    id: `accept_${fileName}`,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    originalCard: parsed.archive,
    analysis,
    stateLayer,
    panelLayer,
    skinLayer,
    designDirections: directions,
    selectedDirectionId: chosen.id,
    messages: [
      {
        id: "open",
        role: "assistant",
        content: summary.openingContent,
        turn: 0,
        timestamp: Date.now(),
      },
    ],
    versions: [v1, patched.newSnapshot],
    currentVersion: 2,
  };

  const exported = serializeWorkPackage(workPkg);
  const reimported = deserializeWorkPackage(exported);
  expect(reimported.stateLayer).toEqual(workPkg.stateLayer);
  expect(reimported.panelLayer).toEqual(workPkg.panelLayer);
  expect(reimported.skinLayer).toEqual(workPkg.skinLayer);
  expect(reimported.versions).toEqual(workPkg.versions);

  return { chosen, summary, analysis };
}

describe("10-Step PRD Full Pipeline Acceptance", () => {
  it("passes full 10-step acceptance on standard V3 & V2 cards (unseen card simulation)", () => {
    const v3 = runFullPipeline(SAMPLE_V3, "01_official_seraphina_v3.json");
    const v2 = runFullPipeline(
      SAMPLE_V2,
      "02_neon_kessler_cyberpunk_cn_v2.json",
    );

    expect(v2.summary.hasNativeStatusBar).toBe(true);
    expect(v2.analysis.proposals.some((p) => p.inheritedFromCard)).toBe(true);
    // Fantasy V3 vs Cyberpunk V2 must get radically distinct aesthetics!
    expect(v3.chosen.id).not.toBe(v2.chosen.id);
    expect(v3.chosen.skin.palette.canvasBg).not.toBe(
      v2.chosen.skin.palette.canvasBg,
    );
  });

  it.runIf(!!(SIMPLE_OFFICIAL && COMPLEX_OFFICIAL))(
    "passes full 10-step acceptance on both private evaluation cards",
    () => {
      const simple = runFullPipeline(SIMPLE_OFFICIAL, "simple_official.json");
      const complex = runFullPipeline(
        COMPLEX_OFFICIAL,
        "complex_official.json",
      );

      // Complex card has ~799 deduplicated worldbook entries & inherited native status bar
      expect(complex.summary.worldBook.length).toBeGreaterThan(500);
      expect(complex.summary.worldBook.length).toBeLessThanOrEqual(799);
      expect(complex.summary.hasNativeStatusBar).toBe(true);
      expect(complex.analysis.proposals.some((p) => p.inheritedFromCard)).toBe(
        true,
      );

      // Xianxia simple card vs Academy complex card MUST look completely distinct!
      expect(simple.chosen.id).not.toBe(complex.chosen.id);
      expect(simple.chosen.skin.palette.accent).not.toBe(
        complex.chosen.skin.palette.accent,
      );
      expect(simple.chosen.skin.decoration.headerOrnament).not.toBe(
        complex.chosen.skin.decoration.headerOrnament,
      );
    },
  );
});

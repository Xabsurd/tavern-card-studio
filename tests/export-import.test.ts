import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import { parseCardOrWork } from "@/lib/core/card-parser";
import { buildHeuristicAnalysis } from "@/lib/agent/heuristics";
import {
  buildPanelStructureFromState,
  selectTailoredStyleDirections,
} from "@/lib/agent/design-skills";
import { applyStateOps, buildStateLayerFromProposals } from "@/lib/core/state-engine";
import { createInitialVersionSnapshot } from "@/lib/core/patch-engine";
import { deserializeWorkPackage, serializeWorkPackage } from "@/lib/core/export-import";
import type { PeachlandWorkPackage } from "@/types/work";

describe("export-import: Single-JSON work package lossless round-trip", () => {
  it("exports a full 3-layer work package and re-imports with 100% equivalence", () => {
    const samplePath = path.resolve(
      __dirname,
      "../public/samples/02_neon_kessler_cyberpunk_cn_v2.json"
    );
    const raw = fs.readFileSync(samplePath, "utf-8");
    const parsed = parseCardOrWork(raw, "02_neon_kessler_cyberpunk_cn_v2.json");
    if (parsed.kind !== "card") throw new Error("Expected card");

    const analysis = buildHeuristicAnalysis(parsed.archive.summary);
    const directions = selectTailoredStyleDirections(
      analysis.worldview,
      parsed.archive.summary.tags,
      parsed.archive.summary.title
    );
    const chosen = directions[0];

    let stateLayer = buildStateLayerFromProposals(analysis.proposals);
    stateLayer = applyStateOps(
      stateLayer,
      [{ op: "add", definition: "hp", value: -10, reason: "轻微擦伤" }],
      { incrementTurn: true }
    ).nextStateLayer;

    const panelLayer = buildPanelStructureFromState(stateLayer, chosen);
    const skinLayer = JSON.parse(JSON.stringify(chosen.skin));
    const v1 = createInitialVersionSnapshot(stateLayer, panelLayer, skinLayer);

    const work: PeachlandWorkPackage = {
      format: "peachland-panel-work-v1",
      id: "work_roundtrip_01",
      createdAt: "2026-12-14T10:00:00.000Z",
      updatedAt: "2026-12-14T10:05:00.000Z",
      originalCard: parsed.archive,
      analysis,
      stateLayer,
      panelLayer,
      skinLayer,
      designDirections: directions,
      selectedDirectionId: chosen.id,
      messages: [
        {
          id: "m1",
          role: "assistant",
          content: parsed.archive.summary.openingContent,
          turn: 0,
          timestamp: 1700000000000,
        },
        {
          id: "m2",
          role: "user",
          content: "我把芯片推过去，同时扫视终端屏幕。",
          turn: 1,
          timestamp: 1700000010000,
        },
      ],
      versions: [v1],
      currentVersion: 1,
    };

    const jsonStr = serializeWorkPackage(work);

    // 1) Direct deserializeWorkPackage check
    const restored1 = deserializeWorkPackage(jsonStr);
    expect(restored1.format).toBe("peachland-panel-work-v1");
    expect(restored1.stateLayer).toEqual(work.stateLayer);
    expect(restored1.panelLayer).toEqual(work.panelLayer);
    expect(restored1.skinLayer).toEqual(work.skinLayer);
    expect(restored1.messages).toEqual(work.messages);
    expect(restored1.versions).toEqual(work.versions);
    expect(restored1.originalCard.raw).toEqual(work.originalCard.raw);

    // 2) Auto-detection via unified parseCardOrWork (same dropzone!)
    const reParsed = parseCardOrWork(jsonStr, "exported_work.json");
    expect(reParsed.kind).toBe("work");
    if (reParsed.kind === "work") {
      expect(reParsed.work.stateLayer.runtime.values.hp).toBe(75);
      expect(reParsed.work.skinLayer.palette).toEqual(work.skinLayer.palette);
    }
  });
});

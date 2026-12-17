import { describe, it, expect } from "vitest";
import {
  applyStateOps,
  buildStateLayerFromProposals,
  parsePlaytestResponse,
} from "@/lib/core/state-engine";
import type { StateProposalItem } from "@/types/work";

function createTestStateLayer() {
  const proposals: StateProposalItem[] = [
    {
      key: "logChecked",
      label: "已核对交班簿",
      type: { kind: "boolean" },
      initialValue: false,
      recommendedDisplay: "boolean-pill",
      slot: "top-bar",
      rationale: "记录是否核对关键线索",
      inheritedFromCard: false,
      accepted: true,
    },
    {
      key: "affection",
      label: "好感度",
      type: { kind: "number", min: 0, max: 100, unit: "" },
      initialValue: 25,
      recommendedDisplay: "hearts",
      slot: "sidebar",
      rationale: "角色关系变化",
      inheritedFromCard: true,
      accepted: true,
    },
    {
      key: "timeSlot",
      label: "时间段",
      type: { kind: "enum", options: ["清晨", "上午", "午后", "黄昏", "深夜"] },
      initialValue: "深夜",
      recommendedDisplay: "timeline",
      slot: "sidebar",
      rationale: "时间流逝",
      inheritedFromCard: false,
      accepted: true,
    },
    {
      key: "inventory",
      label: "持有物品",
      type: { kind: "list", itemKind: "string", maxItems: 5 },
      initialValue: ["三级加密数据片"],
      recommendedDisplay: "inventory-grid",
      slot: "sidebar",
      rationale: "关键道具",
      inheritedFromCard: true,
      accepted: true,
    },
  ];

  return buildStateLayerFromProposals(proposals);
}

describe("state-engine: Official Schema 0.8 validation & resilience", () => {
  it("applies valid set / add / push / remove ops accurately", () => {
    const initial = createTestStateLayer();
    expect(initial.schemaVersion).toBe("0.8");

    const res = applyStateOps(
      initial,
      [
        { op: "set", definition: "logChecked", value: true, reason: "查验日志" },
        { op: "add", definition: "affection", value: 15, reason: "取得信任" },
        { op: "set", definition: "timeSlot", value: "清晨", reason: "天色微亮" },
        { op: "push", definition: "inventory", value: "离线便携终端", reason: "拾取装备" },
      ],
      { incrementTurn: true }
    );

    expect(res.accepted.length).toBe(4);
    expect(res.rejected.length).toBe(0);
    expect(res.nextStateLayer.runtime.turn).toBe(1);
    expect(res.nextStateLayer.runtime.values.logChecked).toBe(true);
    expect(res.nextStateLayer.runtime.values.affection).toBe(40);
    expect(res.nextStateLayer.runtime.values.timeSlot).toBe("清晨");
    expect(res.nextStateLayer.runtime.values.inventory).toEqual([
      "三级加密数据片",
      "离线便携终端",
    ]);
    expect(res.deltas.length).toBe(4);

    // Remove item from list
    const res2 = applyStateOps(
      res.nextStateLayer,
      [{ op: "remove", definition: "inventory", value: "三级加密数据片" }],
      { incrementTurn: true }
    );
    expect(res2.nextStateLayer.runtime.values.inventory).toEqual(["离线便携终端"]);
  });

  it("strictly REJECTS unknown keys, out-of-bounds numbers, wrong types, and invalid enums without altering values", () => {
    const initial = createTestStateLayer();

    const res = applyStateOps(
      initial,
      [
        { op: "set", definition: "nonExistentKey", value: 999 },
        { op: "set", definition: "affection", value: 150 }, // exceeds max 100 -> MUST REJECT
        { op: "add", definition: "affection", value: -50 }, // 25 - 50 = -25 < 0 -> MUST REJECT
        { op: "set", definition: "logChecked", value: "yes" }, // wrong type
        { op: "set", definition: "timeSlot", value: "黎明破晓" }, // invalid enum option
        { op: "add", definition: "timeSlot", value: 5 }, // add on non-number
        { op: "eval", definition: "affection", value: 10 }, // non-whitelisted op
      ],
      { incrementTurn: true }
    );

    expect(res.accepted.length).toBe(0);
    expect(res.rejected.length).toBe(7);
    expect(res.nextStateLayer.runtime.values).toEqual(initial.runtime.values);
  });

  it("handles 25 continuous turns without drift or corruption", () => {
    let layer = createTestStateLayer();
    for (let i = 1; i <= 25; i++) {
      const delta = i % 2 === 0 ? 3 : -1;
      const res = applyStateOps(
        layer,
        [{ op: "add", definition: "affection", value: delta }],
        { incrementTurn: true }
      );
      layer = res.nextStateLayer;
    }
    expect(layer.runtime.turn).toBe(25);
    // 12 * (+3) + 13 * (-1) = 36 - 13 = +23 => 25 + 23 = 48
    expect(layer.runtime.values.affection).toBe(48);
  });

  it("gracefully recovers from broken JSON or empty LLM response without mutating state", () => {
    const broken = parsePlaytestResponse("这不是合法的 JSON { narrative: broken...");
    expect(broken.parseFallback).toBe(true);
    expect(broken.stateOps).toEqual([]);
    expect(broken.narrative.length).toBeGreaterThan(0);

    const empty = parsePlaytestResponse("   ");
    expect(empty.parseFallback).toBe(true);
    expect(empty.stateOps).toEqual([]);

    const fenced = parsePlaytestResponse(
      '```json\n{"narrative":"雨声渐歇。","stateOps":[{"op":"add","definition":"affection","value":5}]}\n```'
    );
    expect(fenced.parseFallback).toBe(false);
    expect(fenced.narrative).toBe("雨声渐歇。");
    expect(fenced.stateOps.length).toBe(1);
  });
});

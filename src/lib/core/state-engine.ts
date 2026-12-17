import { storyText } from "./story-text";
import type {
  Schema08Action,
  Schema08StateDefinition,
  StateAuditEntry,
  StateDelta,
  StateLayer,
  StateOp,
  StateProposalItem,
  StateValue,
} from "@/types/work";

// ============================================================================
// Build Official Schema 0.8 StateLayer from Confirmed Proposals
// ============================================================================

export function buildStateLayerFromProposals(
  proposals: StateProposalItem[],
): StateLayer {
  const definitions: Record<string, Schema08StateDefinition> = {};
  const actions: Record<string, Schema08Action> = {};
  const values: Record<string, StateValue> = {};

  for (const item of proposals.filter((p) => p.accepted)) {
    const safeInitial = coerceInitialValue(item);

    definitions[item.key] = {
      label: item.label,
      type: item.type,
      ownerKind: "run",
      write: "engine",
      access: { player: true, model: "all" },
      initial: { literal: safeInitial },
      rationale: item.rationale,
      inheritedFromCard: item.inheritedFromCard,
      recommendedDisplay: item.recommendedDisplay,
    };

    values[item.key] = cloneValue(safeInitial);

    // Generate standard Schema 0.8 action templates
    const capKey = item.key.charAt(0).toUpperCase() + item.key.slice(1);
    if (item.type.kind === "number") {
      actions[`adjust${capKey}`] = {
        label: `调整${item.label}`,
        params: { delta: { kind: "number", min: -50, max: 50 } },
        effects: [
          {
            op: "add",
            target: {
              definition: item.key,
              owner: { literal: { kind: "run" } },
            },
            value: { param: "delta" },
          },
        ],
      };
    } else if (item.type.kind === "list") {
      actions[`add${capKey}Item`] = {
        label: `新增${item.label}条目`,
        params: { item: { kind: "string" } },
        effects: [
          {
            op: "push",
            target: {
              definition: item.key,
              owner: { literal: { kind: "run" } },
            },
            value: { param: "item" },
          },
        ],
      };
    } else {
      actions[`set${capKey}`] = {
        label: `更新${item.label}`,
        params: {
          nextValue: {
            kind: item.type.kind,
            options: item.type.kind === "enum" ? item.type.options : undefined,
          },
        },
        effects: [
          {
            op: "set",
            target: {
              definition: item.key,
              owner: { literal: { kind: "run" } },
            },
            value: { param: "nextValue" },
          },
        ],
      };
    }
  }

  return {
    schemaVersion: "0.8",
    state: { definitions },
    actions,
    runtime: {
      turn: 0,
      values,
      lastDeltas: {},
      auditLog: [],
    },
  };
}

// Changing presentation alone must never reset the current run.
export function buildPreviewState(
  proposals: StateProposalItem[],
  current: StateLayer | null,
) {
  const state = buildStateLayerFromProposals(proposals);
  const shape = (layer: StateLayer) =>
    Object.entries(layer.state.definitions).map(([key, d]) => [
      key,
      d.type,
      d.initial,
    ]);
  const reset =
    !!current &&
    JSON.stringify(shape(current)) !== JSON.stringify(shape(state));
  if (current && !reset) state.runtime = current.runtime;
  return { state, reset };
}

function coerceInitialValue(item: StateProposalItem): StateValue {
  switch (item.type.kind) {
    case "boolean":
      return Boolean(item.initialValue);
    case "number": {
      const n = Number(item.initialValue);
      const base = Number.isFinite(n) ? n : (item.type.min ?? 0);
      const min = item.type.min ?? -Infinity;
      const max = item.type.max ?? Infinity;
      return Math.min(Math.max(base, min), max);
    }
    case "enum": {
      const s = String(item.initialValue ?? "");
      if (item.type.options.includes(s)) return s;
      return item.type.options[0] ?? "";
    }
    case "list":
      return Array.isArray(item.initialValue)
        ? item.initialValue.map(String)
        : typeof item.initialValue === "string" && item.initialValue.trim()
          ? item.initialValue
              .split(/[、,，]/)
              .map((s) => s.trim())
              .filter(Boolean)
          : [];
    case "string":
    default:
      return String(item.initialValue ?? "");
  }
}

function cloneValue(val: StateValue): StateValue {
  return Array.isArray(val) ? [...val] : val;
}

// ============================================================================
// Strict Schema 0.8 Runtime Engine (Whitelist Ops + Zero Dirty Data)
// ============================================================================

const ALLOWED_OPS = new Set(["set", "add", "push", "remove"]);

export interface ApplyOpsResult {
  nextStateLayer: StateLayer;
  accepted: Array<{ op: StateOp; before: StateValue; after: StateValue }>;
  rejected: Array<{ op: unknown; reason: string }>;
  deltas: StateDelta[];
}

/**
 * Validates and applies atomic stateOps against Schema 0.8 definitions.
 * - Unknown definitions -> REJECTED (panel & existing values untouched)
 * - Out-of-bounds numbers (set or add) -> REJECTED (original value preserved, never silently clamped!)
 * - Type mismatches / invalid enum options -> REJECTED
 */
export function applyStateOps(
  stateLayer: StateLayer,
  rawOps: unknown[],
  options: {
    incrementTurn?: boolean;
    parseFallback?: boolean;
    parseWarning?: string;
  } = {},
): ApplyOpsResult {
  const nextTurn = options.incrementTurn
    ? stateLayer.runtime.turn + 1
    : stateLayer.runtime.turn;
  const nextValues: Record<string, StateValue> = {};
  for (const [k, v] of Object.entries(stateLayer.runtime.values)) {
    nextValues[k] = cloneValue(v);
  }

  const accepted: Array<{
    op: StateOp;
    before: StateValue;
    after: StateValue;
  }> = [];
  const rejected: Array<{ op: unknown; reason: string }> = [];
  const deltas: StateDelta[] = [];
  const now = Date.now();

  if (Array.isArray(rawOps)) {
    for (const candidate of rawOps) {
      if (!candidate || typeof candidate !== "object") {
        rejected.push({ op: candidate, reason: "变更指令不是有效对象" });
        continue;
      }

      const raw = candidate as Record<string, unknown>;
      const op = String(raw.op ?? "");
      const defKey = String(raw.definition ?? "");
      const val = raw.value;
      const reason = typeof raw.reason === "string" ? raw.reason : undefined;

      if (!ALLOWED_OPS.has(op)) {
        rejected.push({ op: candidate, reason: `非法操作类型: ${op}` });
        continue;
      }

      const def = stateLayer.state.definitions[defKey];
      if (!def || !Object.hasOwn(stateLayer.state.definitions, defKey)) {
        rejected.push({ op: candidate, reason: `不存在的状态项: ${defKey}` });
        continue;
      }

      const currentVal =
        defKey in nextValues
          ? nextValues[defKey]
          : cloneValue(def.initial.literal);

      const validated = validateAndComputeOp(
        def,
        op as StateOp["op"],
        currentVal,
        val,
      );
      if (!validated.ok) {
        rejected.push({ op: candidate, reason: validated.reason });
        continue;
      }

      const before = cloneValue(currentVal);
      const after = cloneValue(validated.nextValue);
      nextValues[defKey] = after;

      const typedOp: StateOp = {
        op: op as StateOp["op"],
        definition: defKey,
        value: val as StateValue,
        reason,
      };
      accepted.push({ op: typedOp, before, after });

      if (JSON.stringify(before) !== JSON.stringify(after)) {
        deltas.push(
          buildDelta(defKey, def, typedOp, before, after, nextTurn, now),
        );
      }
    }
  }

  const nextLastDeltas: Record<string, StateDelta> = {};
  for (const d of deltas) {
    nextLastDeltas[d.definition] = d;
  }

  const auditEntry: StateAuditEntry = {
    turn: nextTurn,
    timestamp: now,
    accepted,
    rejected,
    parseFallback: options.parseFallback,
    parseWarning: options.parseWarning,
  };

  const nextStateLayer: StateLayer = {
    ...stateLayer,
    runtime: {
      turn: nextTurn,
      values: nextValues,
      lastDeltas: nextLastDeltas,
      auditLog: [...stateLayer.runtime.auditLog.slice(-49), auditEntry],
    },
  };

  return { nextStateLayer, accepted, rejected, deltas };
}

function validateAndComputeOp(
  def: Schema08StateDefinition,
  op: StateOp["op"],
  currentVal: StateValue,
  val: unknown,
): { ok: true; nextValue: StateValue } | { ok: false; reason: string } {
  const spec = def.type;

  if (op === "add") {
    if (spec.kind !== "number") {
      return {
        ok: false,
        reason: `操作 add 仅支持 number 类型，当前为 ${spec.kind}`,
      };
    }
    if (typeof val !== "number" || !Number.isFinite(val)) {
      return { ok: false, reason: `add 的增量必须为有限数字` };
    }
    const base =
      typeof currentVal === "number"
        ? currentVal
        : Number(def.initial.literal) || 0;
    const result = Number((base + val).toFixed(4));
    if (spec.min !== undefined && result < spec.min) {
      return {
        ok: false,
        reason: `数值 ${result} 低于下限 ${spec.min}，已拒绝以保护数据`,
      };
    }
    if (spec.max !== undefined && result > spec.max) {
      return {
        ok: false,
        reason: `数值 ${result} 超出上限 ${spec.max}，已拒绝以保护数据`,
      };
    }
    return { ok: true, nextValue: result };
  }

  if (op === "push" || op === "remove") {
    if (spec.kind !== "list") {
      return {
        ok: false,
        reason: `操作 ${op} 仅支持 list 类型，当前为 ${spec.kind}`,
      };
    }
    if (typeof val !== "string" || !val.trim()) {
      return { ok: false, reason: `${op} 的值必须为非空字符串` };
    }
    const list = Array.isArray(currentVal) ? [...currentVal] : [];
    const item = val.trim();

    if (op === "push") {
      if (list.includes(item)) {
        return { ok: true, nextValue: list };
      }
      const maxItems = spec.maxItems ?? 30;
      if (list.length >= maxItems) {
        return { ok: false, reason: `列表已达上限 ${maxItems} 项` };
      }
      return { ok: true, nextValue: [...list, item] };
    } else {
      return { ok: true, nextValue: list.filter((x) => x !== item) };
    }
  }

  // op === "set"
  switch (spec.kind) {
    case "boolean":
      if (typeof val !== "boolean") {
        return { ok: false, reason: `期望 boolean 类型，收到 ${typeof val}` };
      }
      return { ok: true, nextValue: val };

    case "number":
      if (typeof val !== "number" || !Number.isFinite(val)) {
        return { ok: false, reason: `期望 number 类型，收到 ${typeof val}` };
      }
      if (spec.min !== undefined && val < spec.min) {
        return { ok: false, reason: `数值 ${val} 低于下限 ${spec.min}` };
      }
      if (spec.max !== undefined && val > spec.max) {
        return { ok: false, reason: `数值 ${val} 超出上限 ${spec.max}` };
      }
      return { ok: true, nextValue: val };

    case "string":
      if (typeof val !== "string") {
        return { ok: false, reason: `期望 string 类型，收到 ${typeof val}` };
      }
      if (spec.maxLength !== undefined && val.length > spec.maxLength) {
        return {
          ok: false,
          reason: `文本长度 ${val.length} 超出上限 ${spec.maxLength}`,
        };
      }
      return { ok: true, nextValue: val };

    case "enum":
      if (typeof val !== "string" || !spec.options.includes(val)) {
        return {
          ok: false,
          reason: `枚举值 "${String(val)}" 不在允许集合 [${spec.options.join(", ")}] 中`,
        };
      }
      return { ok: true, nextValue: val };

    case "list":
      if (!Array.isArray(val) || !val.every((x) => typeof x === "string")) {
        return { ok: false, reason: `期望 string[] 列表类型` };
      }
      if (spec.maxItems !== undefined && val.length > spec.maxItems) {
        return {
          ok: false,
          reason: `列表长度 ${val.length} 超出上限 ${spec.maxItems}`,
        };
      }
      return { ok: true, nextValue: [...val] };
  }
}

function buildDelta(
  defKey: string,
  def: Schema08StateDefinition,
  op: StateOp,
  before: StateValue,
  after: StateValue,
  turn: number,
  timestamp: number,
): StateDelta {
  let deltaText = "已更新";
  let direction: StateDelta["direction"] = "neutral";

  if (
    def.type.kind === "number" &&
    typeof before === "number" &&
    typeof after === "number"
  ) {
    const diff = Number((after - before).toFixed(2));
    const unit = def.type.unit ? ` ${def.type.unit}` : "";
    deltaText = diff > 0 ? `+${diff}${unit}` : `${diff}${unit}`;
    direction = diff > 0 ? "up" : diff < 0 ? "down" : "neutral";
  } else if (op.op === "push") {
    deltaText = `+ ${String(op.value)}`;
    direction = "up";
  } else if (op.op === "remove") {
    deltaText = `- ${String(op.value)}`;
    direction = "down";
  } else if (def.type.kind === "boolean") {
    deltaText = after ? "已达成" : "已重置";
    direction = after ? "up" : "neutral";
  } else {
    deltaText = `→ ${String(after).slice(0, 14)}`;
    direction = "neutral";
  }

  return {
    definition: defKey,
    label: def.label,
    op: op.op,
    before,
    after,
    deltaText,
    direction,
    turn,
    timestamp,
    reason: op.reason,
  };
}

// ============================================================================
// Robust LLM Playtest Response Parser (Never Crashes on Malformed Output)
// ============================================================================

export interface ParsedPlaytestTurn {
  narrative: string;
  stateOps: unknown[];
  parseFallback: boolean;
  parseWarning?: string;
}

export function parsePlaytestResponse(rawText: string): ParsedPlaytestTurn {
  const trimmed = (rawText || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<reasoning>[\s\S]*?<\/reasoning>/gi, "")
    .trim();
  const failed = {
    narrative: "没有收到完整回复，请重试。",
    stateOps: [],
    parseFallback: true,
    parseWarning: "回复不完整",
  };
  if (!trimmed) return failed;

  // Try direct JSON parse, fenced JSON block, or balanced {...} extraction
  const candidates: string[] = [];

  const fenceMatches = Array.from(
    trimmed.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi),
  );
  for (let i = fenceMatches.length - 1; i >= 0; i--) {
    if (fenceMatches[i]?.[1]) candidates.push(fenceMatches[i][1].trim());
  }
  candidates.push(trimmed);

  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    const attemptList = [candidate, candidate.replace(/,\s*([}\]])/g, "$1")];
    for (const attempt of attemptList) {
      try {
        const parsed = JSON.parse(attempt) as Record<string, unknown>;
        if (
          parsed &&
          typeof parsed === "object" &&
          typeof parsed.narrative === "string"
        ) {
          const cleanNarrative = storyText(parsed.narrative);
          if (!cleanNarrative || /^[\[{]\s*"/.test(cleanNarrative))
            return failed;
          return {
            narrative: cleanNarrative,
            stateOps: Array.isArray(parsed.stateOps) ? parsed.stateOps : [],
            parseFallback: false,
          };
        }
      } catch {
        // Try next candidate
      }
    }
  }

  return failed;
}

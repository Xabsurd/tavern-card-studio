import { z } from "zod";
import type { PeachlandWorkPackage } from "@/types/work";

const WorkPackageEnvelopeSchema = z.object({
  format: z.literal("peachland-panel-work-v1"),
  id: z.string().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
  originalCard: z.object({
    fileName: z.string(),
    importedAt: z.string(),
    sourceFormat: z.string(),
    raw: z.record(z.string(), z.unknown()),
    summary: z.record(z.string(), z.unknown()),
  }),
  analysis: z.object({
    worldview: z.record(z.string(), z.unknown()),
    proposals: z.array(z.record(z.string(), z.unknown())),
    analyzedAt: z.string(),
    sourceMode: z.enum(["llm", "heuristic"]),
  }),
  stateLayer: z.object({
    schemaVersion: z.literal("0.8"),
    state: z.object({
      definitions: z.record(z.string(), z.unknown()),
    }),
    actions: z.record(z.string(), z.unknown()),
    runtime: z.object({
      turn: z.number(),
      values: z.record(z.string(), z.unknown()),
      lastDeltas: z.record(z.string(), z.unknown()).optional(),
      auditLog: z.array(z.unknown()).optional(),
    }),
  }),
  panelLayer: z.object({
    layout: z.record(z.string(), z.unknown()),
    chatChrome: z.record(z.string(), z.unknown()),
    widgets: z.array(z.record(z.string(), z.unknown())),
  }),
  skinLayer: z.object({
    presetId: z.string(),
    name: z.string(),
    rationale: z.string(),
    palette: z.record(z.string(), z.string()),
    typography: z.record(z.string(), z.unknown()),
    shape: z.record(z.string(), z.string()),
    decoration: z.record(z.string(), z.string()),
    motion: z.record(z.string(), z.unknown()),
  }),
  designDirections: z.array(z.record(z.string(), z.unknown())),
  selectedDirectionId: z.string().optional(),
  messages: z.array(z.record(z.string(), z.unknown())),
  versions: z.array(z.record(z.string(), z.unknown())),
  currentVersion: z.number(),
});

/**
 * Serializes the complete 3-layer work package (+ lossless original card,
 * live playtest dialogue, runtime values, and version history) into a single JSON string.
 */
export function serializeWorkPackage(work: PeachlandWorkPackage): string {
  const normalized: PeachlandWorkPackage = {
    ...work,
    format: "peachland-panel-work-v1",
    updatedAt: new Date().toISOString(),
  };
  return JSON.stringify(normalized, null, 2);
}

/**
 * Deserializes and validates an exported single-JSON work package with 100% fidelity.
 */
export function deserializeWorkPackage(
  jsonInput: string | Record<string, unknown>,
): PeachlandWorkPackage {
  const parsedObj =
    typeof jsonInput === "string"
      ? (JSON.parse(jsonInput) as Record<string, unknown>)
      : jsonInput;

  const validated = WorkPackageEnvelopeSchema.safeParse(parsedObj);
  if (!validated.success) {
    const firstIssue = validated.error.issues[0];
    throw new Error(
      `作品 JSON 格式校验失败 (${firstIssue?.path.join(".") || "root"}: ${
        firstIssue?.message || "结构不完整"
      })`,
    );
  }

  const work = parsedObj as unknown as PeachlandWorkPackage;
  // Ensure optional runtime fields always exist cleanly
  if (!work.stateLayer.runtime.lastDeltas) {
    work.stateLayer.runtime.lastDeltas = {};
  }
  if (!work.stateLayer.runtime.auditLog) {
    work.stateLayer.runtime.auditLog = [];
  }

  return work;
}

export function triggerWorkJsonDownload(work: PeachlandWorkPackage): void {
  const jsonStr = serializeWorkPackage(work);
  const blob = new Blob([jsonStr], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const safeTitle = (work.originalCard.summary.title || "peachland-work")
    .replace(/[\\/:*?"<>|\s]+/g, "_")
    .slice(0, 48);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${safeTitle}_panel_work.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

import type { StateProposalItem } from "@/types/work";
import type { useStudioStore } from "@/store/studio-store";

export const steps = [
  { path: "/", label: "导入角色卡" },
  { path: "/review", label: "确认状态" },
  { path: "/design", label: "选择风格" },
  { path: "/play", label: "试玩编辑" },
] as const;

type Workspace = ReturnType<typeof useStudioStore.getState>;

export const invalidProposal = ({
  type: t,
  label,
  initialValue: v,
}: StateProposalItem) =>
  !label.trim() ||
  (t.kind === "enum" && !t.options.length) ||
  (t.kind === "number" &&
    (typeof v !== "number" ||
      v < (t.min ?? -Infinity) ||
      v > (t.max ?? Infinity)));

export function canOpen(path: string, s: Workspace) {
  if (path === "/") return true;
  if (!s.originalCard || !s.analysis) return false;
  if (path === "/review") return true;
  if (path === "/design") {
    const selected = s.analysis.proposals.filter((p) => p.accepted);
    return selected.length > 0 && !selected.some(invalidProposal);
  }
  return path === "/play" && !!(s.panelLayer && s.skinLayer && s.stateLayer);
}

export function resumePath(s: Workspace) {
  if (canOpen("/play", s)) return "/play";
  if (!canOpen("/review", s)) return "/";
  return s.designDirections.length && canOpen("/design", s)
    ? "/design"
    : "/review";
}

"use client";
import { LOCAL_PREVIEW_ENABLED } from "@/lib/core/preview-mode";
import { invalidProposal } from "@/lib/studio-routes";
import { useRouter } from "next/navigation";

import { useState, useRef } from "react";
import Image from "next/image";
import { sampleCover } from "./Artwork";
import {
  ArrowRight,
  ChevronDown,
  Plus,
  Trash2,
  Loader2,
  PencilLine,
  Check,
} from "lucide-react";
import { useStudioStore } from "@/store/studio-store";
import { DISPLAY_BY_KIND as options } from "@/lib/agent/design-skills";
import { displayLabel, displayReason } from "@/lib/agent/heuristics";
import { editorialText, readingTitle } from "@/lib/core/story-text";
import type {
  StateProposalItem,
  StateValueKind,
  WidgetDisplayType,
  WorldviewSummary,
} from "@/types/work";

const types = {
  number: "数值",
  string: "文本",
  enum: "选项",
  boolean: "是非",
  list: "列表",
};
const defaults: Record<
  StateValueKind,
  Pick<StateProposalItem, "type" | "initialValue">
> = {
  number: { type: { kind: "number", min: 0, max: 100 }, initialValue: 0 },
  boolean: { type: { kind: "boolean" }, initialValue: false },
  string: { type: { kind: "string", maxLength: 100 }, initialValue: "" },
  list: {
    type: { kind: "list", itemKind: "string", maxItems: 20 },
    initialValue: [],
  },
  enum: {
    type: { kind: "enum", options: ["初始", "进行中", "完成"] },
    initialValue: "初始",
  },
};
function Proposal({
  item: p,
  reasons,
}: {
  item: StateProposalItem;
  reasons: boolean;
}) {
  const { updateProposal, deleteProposal, originalCard } = useStudioStore();
  const [open, setOpen] = useState(false);
  const edit = (patch: Partial<StateProposalItem>) =>
    updateProposal(p.key, patch);
  const t = p.type,
    v = p.initialValue;
  const field = originalCard?.summary.detectedStatusFields.find(
    (f) => f.key === p.key || f.label === p.label,
  );
  const suggested =
    !!field &&
    (field.rawSample?.includes("{") ||
      field.source === "system_prompt" ||
      field.source === "mc_block");
  const value = Array.isArray(v)
    ? v.join("、")
    : typeof v === "boolean"
      ? v
        ? "是"
        : "否"
      : String(v);
  const changeType = (kind: StateValueKind) =>
    edit({
      ...defaults[kind],
      rationale: displayReason(p.label, options[kind][0]),
      recommendedDisplay: options[kind][0],
    });
  return (
    <div className="proposal" data-accepted={p.accepted}>
      <div className="row-top">
        <input
          type="checkbox"
          aria-label={"保留" + p.label}
          checked={p.accepted}
          onChange={(e) => edit({ accepted: e.target.checked })}
        />
        <button
          className="row-name"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <b>{p.label || "未命名"}</b>
          <span className="start-value" title={value}>
            {value || "空"}
            {t.kind === "number" && t.unit}
            {t.kind === "number" &&
              t.max !== undefined &&
              p.recommendedDisplay !== "number-badge" &&
              " / " + t.max}
          </span>
          <small title={suggested ? "来自原卡模板，请确认初始值" : undefined}>
            {p.inheritedFromCard ? (suggested ? "原卡模板" : "原卡") : "新增"}
          </small>
        </button>
        <select
          aria-label={p.label + "展示方式"}
          value={p.recommendedDisplay}
          onChange={(e) =>
            edit({
              recommendedDisplay: e.target.value as WidgetDisplayType,
              rationale: displayReason(
                p.label,
                e.target.value as WidgetDisplayType,
              ),
            })
          }
        >
          {options[t.kind].map((opt) => (
            <option key={opt} value={opt}>
              {displayLabel(opt)}
            </option>
          ))}
        </select>
        <button
          className="tool"
          title={"编辑" + p.label}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? <Check /> : <PencilLine />}
        </button>
        <button
          className="tool delete"
          title={"删除" + p.label}
          onClick={() => deleteProposal(p.key)}
        >
          <Trash2 />
        </button>
      </div>
      {(open || reasons) && (
        <p className="why">
          {editorialText(
            p.rationale,
            displayReason(p.label, p.recommendedDisplay),
          )}
        </p>
      )}
      {open && (
        <div className="row-fields enter">
          <label>
            名称
            <input
              value={p.label}
              onChange={(e) => edit({ label: e.target.value })}
            />
          </label>
          <label>
            类型
            <select
              value={t.kind}
              onChange={(e) => changeType(e.target.value as StateValueKind)}
            >
              {Object.entries(types).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {t.kind === "number" && (
            <>
              <label>
                最小值
                <input
                  type="number"
                  value={t.min ?? ""}
                  onChange={(e) =>
                    edit({
                      type: {
                        ...t,
                        min:
                          e.target.value === ""
                            ? undefined
                            : Number(e.target.value),
                      },
                    })
                  }
                />
              </label>
              <label>
                最大值
                <input
                  type="number"
                  value={t.max ?? ""}
                  onChange={(e) =>
                    edit({
                      type: {
                        ...t,
                        max:
                          e.target.value === ""
                            ? undefined
                            : Number(e.target.value),
                      },
                    })
                  }
                />
              </label>
              <label>
                单位
                <input
                  value={t.unit || ""}
                  onChange={(e) =>
                    edit({ type: { ...t, unit: e.target.value } })
                  }
                />
              </label>
            </>
          )}
          {t.kind === "enum" && (
            <label className="col-span-2">
              选项（用顿号分隔）
              <input
                defaultValue={t.options.join("、")}
                onChange={(e) => {
                  const items = e.target.value
                    .split(/[、，,]/)
                    .map((a) => a.trim())
                    .filter(Boolean);
                  edit({
                    type: { ...t, options: items },
                    initialValue: items.includes(value)
                      ? value
                      : items[0] || "",
                  });
                }}
              />
            </label>
          )}
          <label
            className={
              t.kind === "string" || t.kind === "list" ? "col-span-2" : ""
            }
          >
            初始值{t.kind === "list" && "（用顿号分隔）"}
            {t.kind === "boolean" ? (
              <select
                value={String(v)}
                onChange={(e) =>
                  edit({ initialValue: e.target.value === "true" })
                }
              >
                <option value="true">是</option>
                <option value="false">否</option>
              </select>
            ) : t.kind === "enum" ? (
              <select
                value={value}
                onChange={(e) => edit({ initialValue: e.target.value })}
              >
                {t.options.map((a, i) => (
                  <option key={i}>{a}</option>
                ))}
              </select>
            ) : t.kind === "list" ? (
              <input
                defaultValue={value}
                onChange={(e) =>
                  edit({
                    initialValue: e.target.value
                      .split(/[、，,]/)
                      .map((a) => a.trim())
                      .filter(Boolean),
                  })
                }
              />
            ) : (
              <input
                type={t.kind === "number" ? "number" : "text"}
                value={value}
                onChange={(e) =>
                  edit({
                    initialValue:
                      t.kind === "number"
                        ? Number(e.target.value)
                        : e.target.value,
                  })
                }
              />
            )}
          </label>
        </div>
      )}
    </div>
  );
}

const fields: [keyof WorldviewSummary, string][] = [
  ["genre", "题材"],
  ["era", "时代"],
  ["tone", "基调"],
  ["mainCharacters", "主要角色"],
  ["playerIdentity", "玩家身份"],
  ["coreConflict", "核心冲突"],
  ["summary", "故事梗概"],
];
export function Step2Review() {
  const router = useRouter();
  const s = useStudioStore();
  const newField = useRef<HTMLInputElement>(null);
  const [reasons, setReasons] = useState(true);
  const [prompt, setPrompt] = useState("");
  const [editing, setEditing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  if (!s.originalCard || !s.analysis) return null;
  const cover = !s.minimal && sampleCover(s.originalCard.fileName);
  const { worldview, proposals } = s.analysis;
  const selected = proposals.filter((p) => p.accepted);
  const invalid = selected.find(invalidProposal);
  return (
    <section className="review-page">
      <div className="page-title">
        <h1 title={s.originalCard.summary.title}>
          {readingTitle(s.originalCard.summary.title)}
        </h1>
        <button
          className="btn primary"
          disabled={
            !selected.length ||
            !!invalid ||
            s.designLoading ||
            s.playLoading ||
            s.addStateLoading ||
            s.analyzeProgress.active
          }
          onClick={() => router.push("/design")}
        >
          选择风格
          <ArrowRight />
        </button>
      </div>
      {s.analyzeProgress.active && (
        <div className="rechecking" role="status">
          <Loader2 className="animate-spin" size={16} />
          正在重新分析原卡…
        </div>
      )}
      <div className="review-grid" inert={s.analyzeProgress.active}>
        <aside data-expanded={expanded || editing}>
          <h2>
            <span>故事设定</span>
            <button
              className="world-toggle"
              aria-expanded={expanded || editing}
              aria-controls="world"
              disabled={editing}
              onClick={() => setExpanded(!expanded)}
            >
              故事设定
              <ChevronDown size={16} />
            </button>
            <button className="tool" onClick={() => setEditing(!editing)}>
              <PencilLine />
              {editing ? "完成" : "编辑"}
            </button>
          </h2>
          <div className="world" id="world">
            {cover && !editing && (
              <Image
                unoptimized
                className="world-art"
                src={cover}
                alt=""
                width={420}
                height={168}
              />
            )}
            {!editing && (
              <div className="metadata">
                {[worldview.genre, worldview.era, worldview.tone]
                  .map((v) => editorialText(v, ""))
                  .filter(Boolean)
                  .join("　·　")}
              </div>
            )}
            {fields.map(([key, name]) => {
              const raw = worldview[key];
              const val = Array.isArray(raw) ? raw.join("、") : raw;
              if (
                !editing &&
                (!val ||
                  ["genre", "era", "tone"].includes(key) ||
                  (key === "coreConflict" && worldview.summary?.includes(val)))
              )
                return null;
              return (
                <label key={key}>
                  <span>{name}</span>
                  {editing ? (
                    <textarea
                      rows={key === "summary" ? 5 : 2}
                      defaultValue={val}
                      onChange={(e) =>
                        s.updateWorldview({
                          [key]:
                            key === "mainCharacters"
                              ? e.target.value.split(/[、，,]/)
                              : e.target.value,
                        })
                      }
                    />
                  ) : (
                    <div>{editorialText(val, "未注明")}</div>
                  )}
                </label>
              );
            })}
          </div>
          {s.analysis.sourceMode === "heuristic" && (
            <div className="analysis-source">
              {LOCAL_PREVIEW_ENABLED && s.llmConfig.demoMode ? (
                <>
                  本地分析，试玩使用预设回复。
                  <button onClick={() => s.setLLMModalOpen(true)}>
                    连接模型
                  </button>
                </>
              ) : (
                <button
                  disabled={s.addStateLoading || s.analyzeProgress.active}
                  onClick={() => {
                    if (
                      window.confirm(
                        "重新分析会替换当前的故事设定和状态方案。继续吗？",
                      )
                    )
                      void s.retryAnalyze();
                  }}
                >
                  {s.analyzeProgress.active ? "正在分析…" : "用模型重新分析"}
                </button>
              )}
            </div>
          )}
        </aside>
        <div className="review-list">
          <h2>
            状态面板
            <small className="selection-count">
              已选 {selected.length} / {proposals.length}
            </small>
            <button
              className="tool add-jump"
              type="button"
              onClick={() => {
                newField.current?.focus({ preventScroll: true });
                newField.current?.scrollIntoView({
                  block: "center",
                  behavior: matchMedia("(prefers-reduced-motion: reduce)")
                    .matches
                    ? "instant"
                    : "smooth",
                });
              }}
            >
              <Plus />
              添加状态
            </button>
            <button
              className="tool show-reasons"
              aria-expanded={reasons}
              onClick={() => setReasons(!reasons)}
            >
              {reasons ? "收起理由" : "查看理由"}
              <ChevronDown />
            </button>
          </h2>
          {!selected.length && (
            <p role="alert">请至少选择一项状态，或添加一项新状态。</p>
          )}
          {invalid && (
            <p role="alert">
              请检查「{invalid.label || "未命名"}」的名称、选项或初始值范围。
            </p>
          )}
          <div className="rows">
            <div className="column-labels">
              <input
                type="checkbox"
                aria-label="全选状态"
                title="全选或取消全选"
                disabled={!proposals.length}
                checked={
                  !!proposals.length && proposals.length === selected.length
                }
                ref={(el) => {
                  if (el)
                    el.indeterminate =
                      selected.length > 0 && selected.length < proposals.length;
                }}
                onChange={(e) => {
                  const accepted = e.currentTarget.checked;
                  for (const p of proposals)
                    if (p.accepted !== accepted)
                      s.updateProposal(p.key, { accepted });
                }}
              />
              <div>
                <span>状态</span>
                <span>初始值</span>
                <span>来源</span>
              </div>
              <span>展示方式</span>
            </div>
            {proposals.map((p) => (
              <Proposal key={p.key} item={p} reasons={reasons} />
            ))}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (s.addStateLoading || !prompt.trim()) return;
                await s.addStateByNaturalLanguage(prompt);
                if (
                  (useStudioStore.getState().analysis?.proposals.length ?? 0) >
                  proposals.length
                ) {
                  setPrompt("");
                  requestAnimationFrame(() =>
                    newField.current?.form?.previousElementSibling?.scrollIntoView(
                      { block: "nearest" },
                    ),
                  );
                }
              }}
            >
              <input
                ref={newField}
                placeholder="添加状态，例如「体力，用电池格显示」"
                aria-label="描述新状态"
                readOnly={s.addStateLoading}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
              />
              <button
                className="btn"
                disabled={s.addStateLoading || !prompt.trim()}
              >
                {s.addStateLoading ? (
                  <Loader2 className="animate-spin" />
                ) : (
                  <Plus />
                )}
                添加
              </button>
            </form>
          </div>
          {s.errorBanner && <p role="alert">{s.errorBanner}</p>}
        </div>
      </div>
    </section>
  );
}

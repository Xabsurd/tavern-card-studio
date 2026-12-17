"use client";

import React, { useMemo, useState } from "react";
import {
  BookOpen,
  ChevronDown,
  FileText,
  Search,
  Shield,
  X,
} from "lucide-react";
import { useStudioStore } from "@/store/studio-store";
import { stripHtmlToPlainText } from "@/lib/core/card-parser";

type ArchiveTab = "overview" | "prompt" | "worldbook" | "status" | "raw";

const PAGE_SIZE = 25;

export function OriginalCardDrawer() {
  const { archiveDrawerOpen, setArchiveDrawerOpen, originalCard } =
    useStudioStore();
  const [tab, setTab] = useState<ArchiveTab>("overview");
  const [wbQuery, setWbQuery] = useState("");
  const [wbPage, setWbPage] = useState(0);
  const [openedEntryId, setOpenedEntryId] = useState<string | null>(null);

  const summary = originalCard?.summary;

  const filteredWorldBook = useMemo(() => {
    if (!summary) return [];
    const q = wbQuery.trim().toLowerCase();
    if (!q) return summary.worldBook;
    return summary.worldBook.filter(
      (entry) =>
        (entry.title || "").toLowerCase().includes(q) ||
        entry.keywords.some((k) => k.toLowerCase().includes(q)) ||
        entry.content.toLowerCase().includes(q),
    );
  }, [summary, wbQuery]);

  if (!archiveDrawerOpen || !originalCard || !summary) return null;

  const totalPages = Math.max(
    1,
    Math.ceil(filteredWorldBook.length / PAGE_SIZE),
  );
  const safePage = Math.min(wbPage, totalPages - 1);
  const pageEntries = filteredWorldBook.slice(
    safePage * PAGE_SIZE,
    (safePage + 1) * PAGE_SIZE,
  );

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30 backdrop-blur-[1px]">
      <div
        className="fixed inset-0"
        onClick={() => setArchiveDrawerOpen(false)}
      />
      <aside
        role="dialog"
        aria-label="原卡资料"
        onKeyDown={(e) => {
          if (e.key === "Escape") setArchiveDrawerOpen(false);
        }}
        className="enter relative z-10 flex h-full w-full max-w-2xl flex-col border-l border-studio-border bg-studio-surface shadow-xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-studio-border px-5 py-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FileText
                className="h-4 w-4 text-studio-accent shrink-0"
                strokeWidth={1.7}
              />
              <h2 className="truncate text-sm font-semibold text-studio-ink">
                原卡资料 · {summary.title}
              </h2>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] font-mono text-studio-inkFaint">
              <span>
                {summary.sourceFormat === "peach_work_export"
                  ? "桃花岛"
                  : "SillyTavern"}
              </span>
              <span>·</span>
              <span>{(summary.rawByteLength / 1024).toFixed(1)} KB</span>
              <span>·</span>
              <span>世界书 {summary.worldBook.length} 条</span>
              <span>·</span>
              <span>状态 {summary.detectedStatusFields.length} 项</span>
            </div>
          </div>
          <button
            type="button"
            autoFocus
            aria-label="关闭原卡资料"
            onClick={() => setArchiveDrawerOpen(false)}
            className="rounded-[4px] p-1.5 text-studio-inkFaint hover:bg-studio-subtle hover:text-studio-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 border-b border-studio-border bg-studio-canvas/60 px-4 py-1.5 overflow-x-auto">
          {(
            [
              { id: "overview", label: "基础与开场白" },
              { id: "prompt", label: "核心提示词" },
              {
                id: "worldbook",
                label: `世界书 (${summary.worldBook.length})`,
              },
              {
                id: "status",
                label: `状态栏/正则 (${summary.detectedStatusFields.length})`,
              },
              { id: "raw", label: "原始文件" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={[
                "shrink-0 rounded-[4px] px-2.5 py-1 text-xs font-medium transition-colors",
                tab === t.id
                  ? "bg-studio-ink text-white"
                  : "text-studio-inkMuted hover:bg-studio-subtle hover:text-studio-ink",
              ].join(" ")}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 studio-scroll space-y-4 text-xs leading-relaxed">
          {tab === "overview" && (
            <>
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-studio-inkFaint mb-1">
                  标签
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {summary.tags.length > 0 ? (
                    summary.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-[3px] border border-studio-border bg-studio-canvas px-2 py-0.5 text-[11px] text-studio-inkMuted"
                      >
                        {tag}
                      </span>
                    ))
                  ) : (
                    <span className="text-studio-inkFaint">无标签</span>
                  )}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-studio-inkFaint mb-1">
                  简介
                </div>
                <div className="whitespace-pre-wrap rounded-[4px] border border-studio-border bg-studio-canvas/50 p-3 text-studio-ink">
                  {summary.shortIntro ||
                    summary.description ||
                    "（原卡未提供简介）"}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-studio-inkFaint">
                    开场白
                  </span>
                  {summary.openingWasSynthesized && (
                    <span className="rounded-[3px] bg-studio-warnSoft px-1.5 py-0.5 text-[10px] text-studio-warn">
                      未设置开场白，以下为故事背景
                    </span>
                  )}
                </div>
                <div className="whitespace-pre-wrap rounded-[4px] border border-studio-border bg-studio-canvas/50 p-3 text-studio-ink">
                  {summary.openingContent}
                </div>
              </div>

              {[
                [
                  "人物描述",
                  summary.description !== summary.shortIntro
                    ? summary.description
                    : "",
                ],
                ["性格", summary.personality],
                ["场景", summary.scenario],
                ["其他开场白", summary.alternateGreetings?.join("\n\n")],
              ].map(([name, value]) =>
                value ? (
                  <details key={name}>
                    <summary className="cursor-pointer">{name}</summary>
                    <p className="whitespace-pre-wrap break-words mt-2">
                      {value}
                    </p>
                  </details>
                ) : null,
              )}
              {summary.detailIntroPlain && (
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-studio-inkFaint mb-1">
                    详情（共 {summary.detailIntroPlain.length} 字）
                  </div>
                  <div className="max-h-64 overflow-y-auto studio-scroll whitespace-pre-wrap rounded-[4px] border border-studio-border bg-studio-canvas/50 p-3 text-studio-inkMuted">
                    {summary.detailIntroPlain}
                  </div>
                </div>
              )}
            </>
          )}

          {tab === "prompt" && (
            <div className="space-y-4">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-studio-inkFaint mb-1">
                  系统提示词（{summary.systemPrompt.length} 字符）
                </div>
                <pre className="max-h-[420px] overflow-auto studio-scroll whitespace-pre-wrap rounded-[4px] border border-studio-border bg-studio-canvas/60 p-3 font-mono text-[11px] text-studio-ink">
                  {summary.systemPrompt || "（无）"}
                </pre>
              </div>
              {summary.prefixPrompt && (
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-studio-inkFaint mb-1">
                    前置提示词
                  </div>
                  <pre className="max-h-48 overflow-auto studio-scroll whitespace-pre-wrap rounded-[4px] border border-studio-border bg-studio-canvas/60 p-3 font-mono text-[11px] text-studio-inkMuted">
                    {summary.prefixPrompt}
                  </pre>
                </div>
              )}
              {summary.customCssSummary && (
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-studio-inkFaint mb-1">
                    原卡配色和字体
                  </div>
                  <div className="whitespace-pre-wrap rounded-[4px] border border-studio-border bg-studio-canvas/60 p-3 font-mono text-[11px] text-studio-ink">
                    {summary.customCssSummary}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === "worldbook" && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-studio-inkFaint" />
                  <input
                    type="text"
                    value={wbQuery}
                    onChange={(e) => {
                      setWbQuery(e.target.value);
                      setWbPage(0);
                    }}
                    placeholder="搜索世界书关键词、标题或内容..."
                    className="w-full rounded-[4px] border border-studio-border bg-studio-surface py-1.5 pl-8 pr-3 text-xs focus:border-studio-ink focus:outline-none"
                  />
                </div>
                <span className="shrink-0 font-mono text-[11px] text-studio-inkFaint">
                  {filteredWorldBook.length} 条
                </span>
              </div>

              {pageEntries.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-[4px] border border-dashed border-studio-border py-12 text-studio-inkFaint">
                  <BookOpen className="h-5 w-5 mb-2" />
                  <span>
                    {summary.worldBook.length === 0
                      ? "原卡不包含世界书词条"
                      : "无匹配词条"}
                  </span>
                </div>
              ) : (
                <div className="space-y-2">
                  {pageEntries.map((entry) => {
                    const expanded = openedEntryId === entry.id;
                    return (
                      <div
                        key={entry.id}
                        className="rounded-[4px] border border-studio-border bg-studio-canvas/40 p-3"
                      >
                        <button
                          type="button"
                          className="flex min-h-8 w-full items-center justify-between gap-2 mb-1 text-left"
                          aria-expanded={expanded}
                          onClick={() =>
                            setOpenedEntryId(expanded ? null : entry.id)
                          }
                        >
                          <span className="font-semibold text-studio-ink truncate">
                            {entry.title || "未命名词条"}
                          </span>
                          <span className="flex items-center gap-1.5 shrink-0">
                            {entry.alwaysActive && (
                              <span className="rounded-[2px] bg-studio-okSoft px-1.5 py-0.5 text-[10px] text-studio-ok">
                                常驻
                              </span>
                            )}
                            <span className="font-mono text-[10px] text-studio-inkFaint">
                              #{entry.insertOrder}
                            </span>
                            <ChevronDown
                              className={
                                expanded
                                  ? "h-3.5 w-3.5 rotate-180"
                                  : "h-3.5 w-3.5"
                              }
                              aria-hidden
                            />
                          </span>
                        </button>
                        {entry.keywords.length > 0 && (
                          <div className="flex flex-wrap gap-1 mb-1.5">
                            {(expanded
                              ? entry.keywords
                              : entry.keywords.slice(0, 8)
                            ).map((kw, i) => (
                              <span
                                key={i}
                                className="rounded-[2px] bg-studio-subtle px-1.5 py-0.5 font-mono text-[10px] text-studio-inkMuted"
                              >
                                {kw}
                              </span>
                            ))}
                          </div>
                        )}
                        <p
                          className={
                            "text-studio-inkMuted whitespace-pre-wrap break-words" +
                            (expanded ? "" : " line-clamp-4")
                          }
                        >
                          {stripHtmlToPlainText(entry.content)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}

              {totalPages > 1 && (
                <div className="flex items-center justify-between pt-2 border-t border-studio-border">
                  <button
                    type="button"
                    disabled={safePage === 0}
                    onClick={() => setWbPage((p) => Math.max(0, p - 1))}
                    className="rounded-[4px] border border-studio-border px-2.5 py-1 text-xs disabled:opacity-40"
                  >
                    上一页
                  </button>
                  <span className="font-mono text-[11px] text-studio-inkFaint">
                    第 {safePage + 1} / {totalPages} 页
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages - 1}
                    onClick={() =>
                      setWbPage((p) => Math.min(totalPages - 1, p + 1))
                    }
                    className="rounded-[4px] border border-studio-border px-2.5 py-1 text-xs disabled:opacity-40"
                  >
                    下一页
                  </button>
                </div>
              )}
            </div>
          )}

          {tab === "status" && (
            <div className="space-y-4">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-studio-inkFaint mb-2">
                  原卡已有状态
                </div>
                {summary.detectedStatusFields.length === 0 ? (
                  <p className="text-studio-inkFaint">未找到原有状态。</p>
                ) : (
                  <div className="space-y-1.5">
                    {summary.detectedStatusFields.map((f) => (
                      <div
                        key={f.key}
                        className="flex items-center justify-between rounded-[4px] border border-studio-border bg-studio-canvas/50 px-3 py-2"
                      >
                        <div>
                          <span className="font-medium text-studio-ink">
                            {f.label}
                          </span>
                          <span className="ml-2 font-mono text-[11px] text-studio-inkFaint">
                            {
                              {
                                number: "数值",
                                enum: "选项",
                                boolean: "是非",
                                string: "文本",
                                list: "列表",
                              }[f.inferredKind]
                            }
                          </span>
                        </div>
                        <span className="rounded-[2px] bg-studio-subtle px-1.5 py-0.5 font-mono text-[10px] text-studio-inkMuted">
                          {
                            {
                              status_tag: "状态栏",
                              html_details: "面板",
                              system_prompt: "提示词",
                              mc_block: "状态模板",
                              schema_08: "状态定义",
                              regex_script: "正则脚本",
                            }[f.source]
                          }
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {summary.regexScripts.length > 0 && (
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-studio-inkFaint mb-2">
                    正则脚本 ({summary.regexScripts.length})
                  </div>
                  {summary.regexScripts.map((rs) => (
                    <div
                      key={rs.id}
                      className="rounded-[4px] border border-studio-border bg-studio-canvas/50 p-3 mb-2 font-mono text-[11px]"
                    >
                      <div className="font-sans font-medium text-studio-ink mb-1">
                        {rs.scriptName}
                      </div>
                      <div className="text-studio-inkMuted break-all">
                        匹配表达式　{rs.findRegex}
                      </div>
                      {rs.replaceString && (
                        <details className="mt-2">
                          <summary className="cursor-pointer">替换模板</summary>
                          <pre className="mt-1.5 max-h-48 overflow-auto whitespace-pre-wrap break-all">
                            {rs.replaceString}
                          </pre>
                        </details>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === "raw" && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-studio-inkFaint">
                  <Shield className="h-3.5 w-3.5 text-studio-ok" />
                  {originalCard.fileName}
                </div>
              </div>
              <pre className="whitespace-pre-wrap rounded-[4px] border border-studio-border bg-studio-canvas/60 p-3 font-mono text-[11px] text-studio-ink">
                {JSON.stringify(originalCard.raw, null, 2)}
              </pre>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}

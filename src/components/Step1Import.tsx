"use client";
import { LOCAL_PREVIEW_ENABLED } from "@/lib/core/preview-mode";
import { useRef, useState, useTransition } from "react";
import { PenLine, ArrowUpRight } from "lucide-react";
import { CreateCard } from "./CreateCard";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { resumePath } from "@/lib/studio-routes";
import { readingTitle } from "@/lib/core/story-text";
import { ArrowRight, FolderOpen, Loader2, History } from "lucide-react";
import { useStudioStore } from "@/store/studio-store";
import { extractJsonFromPngBytes } from "@/lib/core/card-parser";
import Image from "next/image";

import { samples } from "./Artwork";

export function Step1Import() {
  const s = useStudioStore();
  const router = useRouter();
  const picker = useRef<HTMLInputElement>(null);
  const [creating, setCreating] = useState(false);
  const [drag, setDrag] = useState(false);
  const [loading, setLoading] = useState(false);
  const [navigating, startNavigation] = useTransition();
  const [issue, setIssue] = useState("");
  const needsModel = !s.llmConfig.apiKey.trim() && !s.llmConfig.demoMode;
  const pendingTitle = !s.analysis ? s.originalCard?.summary.title : undefined;
  const currentNote = {
    resume: resumePath(s),
    title:
      s.originalCard &&
      (samples.find((row) => row[3] === s.originalCard?.fileName)?.[0] ??
        readingTitle(s.originalCard.summary.title)),
    pendingTitle: issue ? undefined : pendingTitle,
    issue: issue || s.errorBanner,
    turn: s.stateLayer?.runtime.turn ?? 0,
  };
  const [sampleRequest, setSampleRequest] = useState<{
    file: string;
    note: typeof currentNote;
  } | null>(null);

  const busy = loading || s.analyzeProgress.active || navigating;
  const openingSample = busy ? sampleRequest : null;
  const sampleProgress = navigating
    ? "打开方案…"
    : s.analyzeProgress.stage >= 3
      ? "分析故事…"
      : s.analyzeProgress.stage === 2
        ? "整理原卡…"
        : "读取角色卡…";
  const note = openingSample?.note ?? currentNote;
  const disabled =
    !s.hydrated ||
    busy ||
    s.playLoading ||
    s.addStateLoading ||
    s.designLoading;

  async function open(result: ReturnType<typeof s.importRawJsonOrWork>) {
    const path = await result;
    if (path && picker.current) startNavigation(() => router.push(path));
    return !!path;
  }

  async function load(source: File | string) {
    if (disabled) return;
    setSampleRequest(
      typeof source === "string" ? { file: source, note: currentNote } : null,
    );
    setDrag(false);
    setIssue("");
    s.clearError();
    setLoading(true);
    try {
      if (typeof source === "string") {
        const res = await fetch("/samples/" + source);
        if (!res.ok) throw new Error();
        if (LOCAL_PREVIEW_ENABLED && needsModel)
          s.setLLMConfig({ ...s.llmConfig, demoMode: true });
        const raw = await res.text();
        if (picker.current) await open(s.importRawJsonOrWork(raw, source));
      } else {
        if (!/\.(json|png)$/i.test(source.name)) {
          setIssue("请选择 JSON 文件或带角色资料的 PNG 图片。");
          return;
        }
        const raw = /\.png$/i.test(source.name)
          ? extractJsonFromPngBytes(new Uint8Array(await source.arrayBuffer()))
          : await source.text();
        if (picker.current) await open(s.importRawJsonOrWork(raw, source.name));
      }
    } catch {
      setIssue(
        typeof source === "string"
          ? "示例暂时无法打开，请重试。"
          : "文件读取失败，请检查是否为完整的角色卡。",
      );
    } finally {
      setLoading(false);
    }
  }
  return (
    <section
      className="import-page enter"
      data-drag={drag}
      data-opening-sample={!!openingSample}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        if (!disabled) setDrag(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setDrag(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        const file = e.dataTransfer.files[0];
        if (file) void load(file);
      }}
    >
      <input
        hidden
        type="file"
        ref={picker}
        accept=".json,.png"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void load(file);
        }}
      />
      <div className="drop-zone">
        {!s.minimal && s.hydrated && (
          <div className="island" aria-hidden>
            <Image src="/studio/island.webp" alt="" fill priority unoptimized />
            <i />
            <i />
            <i />
          </div>
        )}
        <div className="opening">
          <h1>角色卡工坊</h1>
          <p className="subtitle">为你的角色卡制作可互动的状态面板。</p>
          <div className="import-action">
            <button
              className="btn primary"
              disabled={disabled}
              onClick={() => picker.current?.click()}
            >
              {busy && !openingSample ? (
                <Loader2 className="animate-spin" />
              ) : (
                <FolderOpen />
              )}
              <span aria-live="polite">
                {busy && !openingSample
                  ? s.analyzeProgress.stage === 3
                    ? "正在分析故事…"
                    : "正在读取…"
                  : drag
                    ? "松开即可导入"
                    : "导入角色卡"}
              </span>
            </button>
            <button
              className="btn create-action"
              disabled={disabled}
              onClick={() => {
                setSampleRequest(null);
                setCreating(true);
              }}
            >
              <PenLine />
              创作角色卡
            </button>
          </div>
          {busy && !openingSample ? (
            <div className="analysis-steps" role="status">
              <span>
                {s.analyzeProgress.stage >= 2
                  ? "已读取角色资料"
                  : "读取角色资料"}
              </span>
              <ArrowRight size={13} />
              <span>
                {s.analyzeProgress.stage >= 3 ? "已整理原卡" : "整理原卡"}
              </span>
              <ArrowRight size={13} />
              <span>生成状态方案</span>
            </div>
          ) : (
            <p className="formats">可拖入 JSON、PNG 角色卡或已导出的作品</p>
          )}
          {(!busy || openingSample) && (
            <div className="import-note" inert={!!openingSample}>
              {note.issue && <p role="alert">{note.issue}</p>}
              {note.pendingTitle ? (
                <>
                  <span className="truncate max-w-[45%]">
                    {note.pendingTitle}
                  </span>
                  <button
                    onClick={() => {
                      setSampleRequest(null);
                      void open(s.retryAnalyze());
                    }}
                  >
                    {note.issue ? "重试分析" : "继续分析"}
                  </button>
                  <button onClick={() => s.setLLMModalOpen(true)}>
                    模型设置
                  </button>
                  {LOCAL_PREVIEW_ENABLED && needsModel && (
                    <button
                      onClick={() => {
                        setSampleRequest(null);
                        s.setLLMConfig({ ...s.llmConfig, demoMode: true });
                        void open(s.retryAnalyze());
                      }}
                    >
                      本地体验
                    </button>
                  )}
                </>
              ) : note.resume !== "/" ? (
                <Link
                  className="resume-work"
                  href={note.resume}
                  title={note.title || undefined}
                >
                  <History size={16} />
                  <span>
                    {note.resume === "/play" ? "继续试玩" : "继续编辑"}
                  </span>
                  <b>{note.title}</b>
                  {note.turn > 0 && <small>第 {note.turn} 回合</small>}
                  <ArrowRight size={15} />
                </Link>
              ) : null}
            </div>
          )}
        </div>
      </div>
      <div className="shelf-heading">
        <h2>示例角色卡</h2>
        <span>
          {LOCAL_PREVIEW_ENABLED && (needsModel || s.llmConfig.demoMode)
            ? "本地试玩使用预设剧情"
            : needsModel
              ? "连接模型后分析"
              : "将使用已连接的模型"}
        </span>
      </div>
      {openingSample && (
        <span role="status" className="sr-only">
          {sampleProgress}{" "}
          {samples.find((row) => row[3] === openingSample.file)?.[0]}
        </span>
      )}
      <div className="sample-grid">
        {samples.map(([title, desc, cover, file], i) => (
          <button
            key={file}
            disabled={disabled}
            data-sample-loading={openingSample?.file === file}
            onClick={() => load(file)}
          >
            {s.minimal ? (
              <span className="index-no">0{i + 1}</span>
            ) : (
              s.hydrated && (
                <Image
                  alt=""
                  src={"/studio/" + cover + ".webp"}
                  fill
                  unoptimized
                  priority
                />
              )
            )}
            <span className="cover-info">
              <b>{title}</b>
              <small>
                {s.minimal && openingSample?.file === file
                  ? sampleProgress
                  : desc}
              </small>
              <span className="cover-open">
                {openingSample?.file === file ? (
                  <>
                    {!s.minimal && sampleProgress}
                    <Loader2
                      size={s.minimal ? 26 : 17}
                      className="animate-spin"
                      aria-hidden
                    />
                  </>
                ) : s.minimal ? (
                  <ArrowUpRight size={26} />
                ) : (
                  <>
                    打开示例 <ArrowRight size={17} />
                  </>
                )}
              </span>
            </span>
          </button>
        ))}
      </div>
      {creating && (
        <CreateCard
          close={() => setCreating(false)}
          useCard={(card, file) => open(s.importRawJsonOrWork(card, file))}
        />
      )}
    </section>
  );
}

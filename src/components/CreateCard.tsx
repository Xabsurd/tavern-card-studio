"use client";
import { LOCAL_PREVIEW_ENABLED } from "@/lib/core/preview-mode";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Download, RefreshCw, X, Loader2 } from "lucide-react";
import { useStudioStore } from "@/store/studio-store";
import {
  characterFields,
  fields,
  outline,
  toV3,
  type Character,
  type Field,
} from "@/lib/agent/create-card";

export function CreateCard({
  close,
  useCard,
}: {
  close: () => void;
  useCard: (card: ReturnType<typeof toV3>, file: string) => Promise<boolean>;
}) {
  const s = useStudioStore();
  const needsModel = !s.llmConfig.apiKey.trim();
  const local = LOCAL_PREVIEW_ENABLED && (s.llmConfig.demoMode || needsModel);
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [idea, setIdea] = useState("");
  const [draft, setDraft] = useState<Character>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<Field | "all" | "use" | null>(null);
  const [writing, setWriting] = useState(true);
  const revision = useRef(0);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => {
      pending.current?.abort();
      el.close();
    };
  }, []);
  useEffect(() => {
    if (!s.llmModalOpen) dialog.current?.showModal();
  }, [s.llmModalOpen]);
  const fileName =
    (draft?.name.trim().replace(/[\\/:*?"<>|]/g, "_") || "角色卡") + ".json";
  function download() {
    if (!draft) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(toV3(draft), null, 2)], {
        type: "application/json",
      }),
    );
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function openModelSettings() {
    dialog.current?.close();
    s.setLLMModalOpen(true);
  }
  async function generate(only?: Field) {
    if (!idea.trim() || busy) return;
    if (needsModel && !local) {
      openModelSettings();
      return;
    }
    if (!only && draft && !window.confirm("重新生成会替换这份草稿。继续吗？"))
      return;
    const controller = new AbortController();
    pending.current = controller;
    setError("");
    setBusy(only ?? "all");
    try {
      let result: Character;
      if (local) result = outline(idea.trim(), revision.current++);
      else {
        const response = await fetch("/api/llm/create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            idea,
            only,
            current: only ? draft : undefined,
            config: s.llmConfig,
          }),
        });
        const data = await response.json();
        if (!response.ok || !data.character) throw new Error(data.error);
        result = data.character;
      }
      if (only && draft) setDraft({ ...draft, [only]: result[only] });
      else {
        setDraft(result);
        setWriting(false);
      }
    } catch (e) {
      if (!controller.signal.aborted)
        setError(
          e instanceof Error && /[\u4e00-\u9fff]/.test(e.message)
            ? e.message
            : "生成失败，请检查网络和模型设置。",
        );
    } finally {
      setBusy(null);
    }
  }
  const valid = !!draft?.name.trim() && !!draft.opening.trim();
  function exit() {
    if (busy === "use") return;
    if (draft && !window.confirm("关闭会丢弃未导出的角色卡草稿。确定关闭吗？"))
      return;
    close();
  }
  return (
    <dialog
      className="creator"
      ref={dialog}
      aria-labelledby="draft-title"
      onCancel={(e) => {
        e.preventDefault();
        exit();
      }}
    >
      <header>
        <h2 id="draft-title">{writing ? "创作角色卡" : "编辑角色卡"}</h2>
        <button
          className="tool"
          aria-label="关闭创作"
          disabled={busy === "use"}
          onClick={exit}
        >
          <X />
        </button>
      </header>
      {writing || !draft ? (
        <div className="idea">
          <label htmlFor="new-idea">你想遇见一个怎样的人？</label>
          <textarea
            autoFocus
            id="new-idea"
            rows={6}
            maxLength={1800}
            value={idea}
            onChange={(e) => setIdea(e.target.value)}
            disabled={!!busy}
            placeholder="例如，一位能读取记忆的情报商。每次替客人找回一段往事，她都会忘记一个熟人的名字。"
          />
          <div>
            <span>
              {local
                ? "本地按模板起草，可逐项编辑。"
                : needsModel
                  ? "连接模型后即可生成角色卡。"
                  : "构想将发送至已连接的模型。"}
            </span>
            <button disabled={!!busy} onClick={openModelSettings}>
              {local || needsModel ? "连接模型" : "模型设置"}
            </button>
          </div>
        </div>
      ) : (
        <div className="draft-fields studio-scroll">
          {fields.map((key) => (
            <div key={key}>
              <div>
                <label htmlFor={"draft-" + key}>{characterFields[key]}</label>
                {!local && (
                  <button
                    className="tool"
                    title={"重写" + characterFields[key]}
                    disabled={!!busy}
                    onClick={() => generate(key)}
                  >
                    {busy === key ? (
                      <Loader2 className="animate-spin" />
                    ) : (
                      <RefreshCw />
                    )}
                    重写
                  </button>
                )}
              </div>
              <textarea
                id={"draft-" + key}
                rows={
                  key === "name"
                    ? 1
                    : key === "opening"
                      ? 5
                      : key === "lore"
                        ? 4
                        : 2
                }
                value={draft[key]}
                maxLength={key === "name" ? 60 : 3200}
                disabled={!!busy}
                onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
              />
              {key === "lore" && (
                <small>每行一条，用「｜」分隔关键词和设定。</small>
              )}
              {key === "status" && (
                <small>每行一项，例如「信任度: 20/100」。</small>
              )}
            </div>
          ))}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <footer>
        {busy && busy !== "use" ? (
          <button className="tool" onClick={() => pending.current?.abort()}>
            取消生成
          </button>
        ) : (
          <button
            className="tool"
            disabled={!!busy}
            onClick={() => {
              setError("");
              if (draft) setWriting(!writing);
              else close();
            }}
          >
            {!draft ? "取消" : writing ? "返回草稿" : "修改构想"}
          </button>
        )}
        {writing || !draft ? (
          <button
            className="btn primary"
            disabled={!!busy || !idea.trim()}
            onClick={() => generate()}
          >
            {busy ? <Loader2 className="animate-spin" /> : null}
            {busy ? "正在创作…" : local ? "按模板起草" : "生成角色卡"}
            <ArrowRight />
          </button>
        ) : (
          <>
            <button
              className="btn"
              title="导出 V3 角色卡"
              disabled={!!busy || !valid}
              onClick={download}
            >
              <Download />
              导出角色卡
            </button>
            <button
              className="btn primary"
              disabled={!!busy || !valid}
              onClick={async () => {
                setBusy("use");
                setError("");
                if (!(await useCard(toV3(draft), fileName))) {
                  setError(
                    useStudioStore.getState().errorBanner ||
                      "未能分析，请重试。",
                  );
                  setBusy(null);
                }
              }}
            >
              {busy === "use" ? "正在分析…" : "制作面板"}
              <ArrowRight />
            </button>
          </>
        )}
      </footer>
    </dialog>
  );
}

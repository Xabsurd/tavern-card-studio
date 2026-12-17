"use client";
import { canOpen } from "@/lib/studio-routes";
import { useRouter } from "next/navigation";

import { useState, useEffect, useLayoutEffect, useRef } from "react";
import {
  Monitor,
  Maximize2,
  ChevronDown,
  Smartphone,
  Undo2,
  History,
  SlidersHorizontal,
  X,
  Crosshair,
  ArrowRight,
  Loader2,
  Check,
  RefreshCw,
  ListChecks,
} from "lucide-react";
import { useStudioStore } from "@/store/studio-store";
import { editorialText } from "@/lib/core/story-text";
import { PreviewFrame } from "./PreviewFrame";
import { WidgetRenderer } from "./WidgetRenderer";
import { previewWidget } from "@/lib/core/patch-engine";
import { WorkSandbox } from "./WorkSandbox";

export function Step4PlayAndEdit() {
  const router = useRouter();
  const s = useStudioStore();
  const [drawer, setDrawer] = useState<"edit" | "history" | "log" | null>(null);
  const [prompt, setPrompt] = useState("");
  const [reading, setReading] = useState(false);
  const readToggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!reading) return;
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) setReading(false);
    };
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("keydown", escape);
      readToggle.current?.focus({ preventScroll: true });
    };
  }, [reading]);
  const [picking, setPicking] = useState(false);
  const mobile = s.viewportMode === "mobile";
  const stage = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!drawer || mobile) return;
    const host = stage.current;
    const reader = host?.querySelector<HTMLElement>(".story-reader");
    if (!host || !reader) return;
    // Anchor the editor alongside the text, below the masthead and any top panel.
    const sync = () =>
      host.style.setProperty("--reader-height", reader.offsetHeight + "px");
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(reader);
    return () => observer.disconnect();
  }, [drawer, mobile]);
  const {
    stateLayer,
    panelLayer,
    skinLayer,
    originalCard,
    pendingPatch: patch,
  } = s;
  if (!stateLayer || !panelLayer || !skinLayer || !originalCard) return null;
  const selected = panelLayer.widgets.find((w) => w.id === s.selectedWidgetId);
  const target = panelLayer.widgets.find((w) => w.id === patch?.targetWidgetId);
  const busy = s.patchLoading || s.playLoading;
  const history = s.versions.slice().reverse();
  const close = () => {
    if (s.patchLoading) return;
    setDrawer(null);
    setPicking(false);
    s.setInspectMode(false);
    s.cancelPendingPatch();
    if (!s.retryMessage) s.clearError();
  };
  const choose = (id: string) => {
    s.selectWidget(id);
    setPicking(false);
    setDrawer("edit");
    setPrompt("");
  };
  const sample =
    target && patch ? previewWidget(target, patch.operation.changes) : null;
  const diffTitle =
    target?.title ||
    (patch?.layer === "skin"
      ? "作品外观"
      : patch?.layer === "panel"
        ? "界面布局"
        : stateLayer.state.definitions[patch?.targetStateKey || ""]?.label ||
          "状态");
  const examples = selected
    ? stateLayer.state.definitions[selected.stateKey]?.type.kind === "number"
      ? ["改成心形，满 10 颗", "改成进度条", "换成电池格"]
      : selected.displayType === "inventory-grid"
        ? ["改成三列", "改成单列"]
        : ["设为高亮", "隐藏这一项"]
    : ["把面板移到右侧", "背景暗一点", "背景亮一点"];
  return (
    <section
      className="play-page"
      data-reading={reading}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !reading && !e.defaultPrevented) close();
      }}
    >
      <div className="play-tools">
        <div className="device-picker">
          <button
            className="tool"
            title="桌面预览"
            aria-pressed={!mobile}
            onClick={() => s.setViewportMode("desktop")}
          >
            <Monitor />
            桌面
          </button>
          <button
            className="tool"
            title="手机预览 390 × 844"
            aria-pressed={mobile}
            onClick={() => s.setViewportMode("mobile")}
          >
            <Smartphone />
            手机
          </button>
        </div>
        <button
          className="tool theme-name"
          onClick={() => router.push("/design")}
          disabled={busy || !!patch || !canOpen("/design", s)}
        >
          {skinLayer.name}
          <ChevronDown />
        </button>
        <div className="flex-1" />
        <button
          ref={readToggle}
          className="tool"
          title="沉浸阅读"
          aria-label="沉浸阅读"
          disabled={!!drawer || picking || !!patch}
          onClick={() => setReading(true)}
        >
          <Maximize2 />
          <span className="hidden lg:inline">沉浸阅读</span>
        </button>

        <button
          className="tool"
          disabled={busy}
          title="回合记录"
          onClick={() => {
            close();
            setDrawer("log");
          }}
        >
          <ListChecks />
        </button>
        <button
          className="tool"
          disabled={busy || s.currentVersion <= 1}
          title="撤回"
          onClick={() => {
            close();
            void s.undoLastVersion();
          }}
        >
          <Undo2 />
          <span className="hidden sm:inline">撤回</span>
        </button>
        <button
          className="tool"
          disabled={busy}
          title="版本记录"
          onClick={() => {
            close();
            setDrawer("history");
          }}
        >
          <History />
          <span className="hidden sm:inline">版本</span>
        </button>
        <button
          className="btn"
          aria-pressed={picking}
          disabled={busy}
          onClick={() => {
            if (picking) close();
            else {
              s.setInspectMode(true);
              setDrawer("edit");
            }
          }}
        >
          <SlidersHorizontal />
          {picking ? "取消点选" : "修改"}
        </button>
      </div>
      {picking && (
        <div role="status" className="pick-note">
          点选面板中的状态，或打开「全部状态」选择
        </div>
      )}
      <div
        className="play-stage"
        ref={stage}
        data-panel={panelLayer.layout.desktopMode}
      >
        <PreviewFrame mobile={!reading && mobile}>
          <WorkSandbox
            originalCard={originalCard}
            stateLayer={stateLayer}
            panelLayer={panelLayer}
            skinLayer={skinLayer}
            messages={s.messages}
            playLoading={s.playLoading}
            readOnly={!!patch || s.patchLoading}
            picking={picking}
            inspectMode={
              !reading && !busy && !patch && (!drawer || drawer === "edit")
            }
            selectedWidgetId={s.selectedWidgetId}
            onSelectWidget={choose}
            onSendMessage={s.sendPlaytestMessage}
            exitReading={reading ? () => setReading(false) : undefined}
          />
        </PreviewFrame>
        {drawer && (
          <>
            <button
              className="drawer-shade"
              aria-label="关闭侧栏"
              onClick={close}
            />
            <aside
              className="edit-drawer studio-scroll"
              aria-label="编辑与记录"
            >
              <h2>
                {drawer === "history"
                  ? "版本记录"
                  : drawer === "log"
                    ? "回合记录"
                    : patch
                      ? "确认修改"
                      : "修改界面"}
                <button
                  className="tool"
                  title="关闭"
                  disabled={s.patchLoading}
                  onClick={close}
                >
                  <X />
                </button>
              </h2>
              {drawer === "history" ? (
                <>
                  <p>恢复界面时会保留当前对话和数值。</p>
                  {history.map((v) => (
                    <button
                      className="version"
                      key={v.id}
                      disabled={v.version === s.currentVersion || busy}
                      onClick={async () => {
                        await s.rollbackToVersion(v.version);
                        close();
                      }}
                    >
                      <span>
                        版本 {v.version}{" "}
                        {v.version === s.currentVersion ? "· 当前" : ""}
                      </span>
                      <b>{editorialText(v.summary, "界面修改")}</b>
                    </button>
                  ))}
                </>
              ) : drawer === "log" ? (
                <>
                  {!stateLayer.runtime.auditLog.length && (
                    <p>发送第一条消息后，可在这里查看状态变化。</p>
                  )}
                  {stateLayer.runtime.auditLog
                    .slice()
                    .reverse()
                    .map((a) => (
                      <div key={a.turn} className="version">
                        <b>第 {a.turn} 回合</b>
                        {a.accepted.map(({ op, before, after }, i) => (
                          <p key={i}>
                            {stateLayer.state.definitions[op.definition]?.label}{" "}
                            · {String(before)} → {String(after)}
                          </p>
                        ))}
                        {!a.accepted.length && <p>本回合没有变化</p>}
                        {!!a.rejected.length && (
                          <p>
                            有 {a.rejected.length}{" "}
                            项更新不符合状态规则，已忽略。
                          </p>
                        )}
                      </div>
                    ))}
                </>
              ) : patch ? (
                <>
                  {sample?.visible ? (
                    <div
                      className="patch-sample"
                      style={{
                        backgroundColor: skinLayer.palette.canvasBg,
                        color: skinLayer.palette.textPrimary,
                        fontFamily: skinLayer.typography.bodyFont,
                      }}
                    >
                      <WidgetRenderer
                        widget={sample}
                        definition={
                          stateLayer.state.definitions[sample.stateKey]
                        }
                        value={stateLayer.runtime.values[sample.stateKey]}
                        skin={skinLayer}
                        selected={false}
                        inspectMode={false}
                        onSelect={() => {}}
                      />
                    </div>
                  ) : (
                    <b>{diffTitle}</b>
                  )}
                  <div className="changes">
                    {patch.diffs.map((d) => (
                      <div key={d.path} className="diff">
                        <small>
                          {d.path === "config.maxIcons"
                            ? "满格时显示"
                            : d.label}
                        </small>
                        <div>
                          {d.before !== "未设置" && (
                            <>
                              <span>{d.before}</span>
                              <ArrowRight size={14} />
                            </>
                          )}
                          <b className="inline-flex items-center gap-1.5">
                            {/^#[a-f0-9]{6}$/i.test(d.after) && (
                              <span
                                className="inline-block h-3 w-3 rounded-full border border-black/15 shrink-0"
                                style={{ backgroundColor: d.after }}
                                aria-hidden="true"
                              />
                            )}
                            {d.after}
                            {d.path === "config.maxIcons"
                              ? sample?.displayType === "hearts"
                                ? " 颗心"
                                : " 格"
                              : ""}
                          </b>
                        </div>
                      </div>
                    ))}
                  </div>
                  <p>保留对话和当前数值。</p>
                  <div className="flex justify-end gap-2">
                    <button className="btn" onClick={s.cancelPendingPatch}>
                      取消
                    </button>
                    <button
                      className="btn primary"
                      disabled={busy}
                      onClick={async () => {
                        await s.confirmPendingPatch();
                        setPrompt("");
                        close();
                      }}
                    >
                      <Check />
                      确认应用
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <button
                    className="btn w-full"
                    onClick={() => {
                      if (selected) s.selectWidget(null);
                      else {
                        setDrawer(null);
                        setPicking(true);
                      }
                    }}
                    disabled={s.patchLoading}
                  >
                    {selected ? (
                      <>
                        {selected.title}
                        <X />
                      </>
                    ) : (
                      <>
                        <Crosshair />
                        点选状态
                      </>
                    )}
                  </button>
                  <textarea
                    autoFocus
                    rows={4}
                    aria-label="修改要求"
                    value={prompt}
                    disabled={s.patchLoading}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder={
                      selected ? "描述你想要的样式…" : "描述想修改的地方…"
                    }
                  />
                  <div className="examples">
                    {examples.map((t) => (
                      <button
                        key={t}
                        disabled={busy}
                        onClick={() => setPrompt(t)}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                  {s.errorBanner && !s.retryMessage && (
                    <p role="alert">{s.errorBanner}</p>
                  )}
                  <button
                    className="btn primary w-full"
                    disabled={!prompt.trim() || busy}
                    onClick={() => s.requestLocalPatch(prompt)}
                  >
                    {s.patchLoading ? (
                      <>
                        <Loader2 className="animate-spin" />
                        正在准备预览
                      </>
                    ) : (
                      <>
                        预览修改
                        <ArrowRight />
                      </>
                    )}
                  </button>
                </>
              )}
            </aside>
          </>
        )}
      </div>
      {s.retryMessage && !s.playLoading && (
        <div className="retry-bar">
          <span role="alert">{s.errorBanner || "上一条消息未发送。"}</span>
          <button
            className="tool"
            onClick={() => s.sendPlaytestMessage(s.retryMessage)}
          >
            <RefreshCw />
            重试
          </button>
          <button
            className="tool"
            aria-label="关闭"
            onClick={() =>
              useStudioStore.setState({ retryMessage: "", errorBanner: null })
            }
          >
            <X />
          </button>
        </div>
      )}
    </section>
  );
}

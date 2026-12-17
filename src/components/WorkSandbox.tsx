"use client";
import { useStudioStore } from "@/store/studio-store";
import {
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  useMemo,
  useId,
  type CSSProperties,
} from "react";
import {
  ArrowUp,
  Minimize2,
  ChevronUp,
  X,
  Leaf,
  MoonStar,
  Newspaper,
  Radio,
  Film,
  Stamp,
  Feather,
  NotebookPen,
} from "lucide-react";
import type {
  ChatMessage,
  OriginalCardArchive,
  PanelStructureLayer,
  SkinLayer,
  StateLayer,
} from "@/types/work";
import { readingTitle, storyText } from "@/lib/core/story-text";
import { sampleCover } from "./Artwork";
import { compositionCSS, readComposition } from "@/lib/agent/composition";
import { WidgetRenderer } from "./WidgetRenderer";

interface Props {
  originalCard: OriginalCardArchive;
  stateLayer: StateLayer;
  panelLayer: PanelStructureLayer;
  skinLayer: SkinLayer;
  messages: ChatMessage[];
  preview?: boolean;
  exitReading?: () => void;
  readOnly?: boolean;
  inspectMode?: boolean;
  picking?: boolean;
  selectedWidgetId?: string | null;
  playLoading?: boolean;
  onSelectWidget?: (id: string) => void;
  onSendMessage?: (text: string) => Promise<void>;
}

const illustrations: Record<string, string> = {
  "ink-scroll": "ridge",
  "celadon-jade": "ridge",
  "botanical-parchment": "woods",
  "swiss-academy": "academy",
  "campus-zine": "academy",
  "tactical-dossier": "city",
  "amber-archive": "city",
};

const marks: Record<string, typeof Leaf> = {
  "ink-scroll": Stamp,
  "celadon-jade": Feather,
  "cinnabar-night": MoonStar,
  "swiss-academy": Newspaper,
  "tactical-dossier": Radio,
  "botanical-parchment": Leaf,
  "campus-zine": NotebookPen,
  "amber-archive": Film,
};

function Ornament({ theme }: { theme: string }) {
  if (theme === "cinnabar-night")
    return (
      <svg
        className="scene rosette"
        viewBox="-120 -120 240 240"
        fill="none"
        stroke="currentColor"
        strokeWidth=".65"
        aria-hidden
      >
        <circle r="106" />
        <circle r="99" />
        <circle r="60" />
        {Array.from({ length: 12 }, (_, i) => (
          <g key={i} transform={`rotate(${i * 30})`}>
            <path d="M0 0Q-36 -38 0 -95Q36 -38 0 0M0 -25V-82" />
            <circle cy="-91" r="2" />
          </g>
        ))}
      </svg>
    );
  return null;
}

function Prose({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g)
        .map((part, i) =>
          i % 2 === 0 ? (
            part
          ) : part.startsWith("**") ? (
            <strong key={i}>{part.slice(2, -2)}</strong>
          ) : (
            <em key={i}>{part.slice(1, -1)}</em>
          ),
        )}
    </>
  );
}

function showLatestReply(scroll: HTMLElement, reply: HTMLElement | null) {
  const top = reply
    ? Math.min(scroll.scrollHeight - scroll.clientHeight, reply.offsetTop - 15)
    : scroll.scrollHeight;
  scroll.scrollTo({ top, behavior: "instant" });
  return scroll.scrollTop;
}

// Keep unsent text while browsing other steps in this tab. A new game has a
// new opening message and never inherits a previous conversation's draft.
const drafts = new WeakMap<ChatMessage, string>();

export function WorkSandbox({
  originalCard,
  stateLayer,
  panelLayer,
  skinLayer: skin,
  messages,
  preview = false,
  exitReading,
  readOnly = false,
  inspectMode = false,
  picking = false,
  selectedWidgetId,
  playLoading,
  onSelectWidget,
  onSendMessage,
}: Props) {
  const opening = preview ? undefined : messages[0];
  const [input, setInput] = useState(
    () => (opening && drafts.get(opening)) || "",
  );
  function updateInput(value: string) {
    setInput(value);
    if (opening) {
      if (value) drafts.set(opening, value);
      else drafts.delete(opening);
    }
  }
  const [sheet, setSheet] = useState(false);
  const chat = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const last = useRef(0);
  const automaticScrollTop = useRef<number | null>(null);
  const runtime = stateLayer.runtime;
  const { layout, chatChrome } = panelLayer;
  const title = readingTitle(originalCard.summary.title);
  const terminal = chatChrome.messageStyle === "terminal-log";
  const composition = useMemo(
    () => readComposition(skin.composition),
    [skin.composition],
  );
  const scope = "work-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const css = useMemo(
    () => (composition ? compositionCSS(scope, composition) : ""),
    [composition, scope],
  );
  const inline = terminal || composition?.input === "inline";
  const [expanded, setExpanded] = useState(false);
  const drawer = composition?.panel === "drawer";
  const showPanel = !drawer || expanded || picking;
  const prompt = "C:\\Story>";
  const minimal = useStudioStore((s) => s.minimal);
  const history = useRef({ index: 0, draft: "" });
  const hideImages = minimal || terminal || skin.illustration === "none";
  const theme = skin.presetId;
  const cover = !hideImages && sampleCover(originalCard.fileName);
  const Icon = marks[theme] || Feather;
  const panel = [...panelLayer.widgets]
    .filter((w) => w.visible)
    .sort(
      (a, b) =>
        Number(b.slot === "top-bar") - Number(a.slot === "top-bar") ||
        a.order - b.order,
    );
  const colors = skin.palette;
  const vars = {
    "--work-canvas": colors.canvasBg,
    "--work-surface": colors.surfaceBg,
    "--work-elevated": colors.elevatedBg,
    "--work-border": colors.border,
    "--work-text-primary": colors.textPrimary,
    "--work-text-secondary": colors.textSecondary,
    "--work-accent": colors.accent,
    "--work-accent-soft": colors.accentSoft,
    "--work-body-font": skin.typography.bodyFont,
    "--work-display-font": skin.typography.displayFont,
    "--work-mono-font": skin.typography.monoFont,
    "--work-base-size": skin.typography.baseSizePx + "px",
    "--work-transition-ms": skin.motion.valueTransitionMs + "ms",
    "--radius": skin.shape.cardRadius,
    "--panel-width": Math.max(235, Math.min(layout.panelWidth, 410)) + "px",
    "--gap":
      { compact: 7, comfortable: 12, spacious: 18 }[layout.density] + "px",
  } as CSSProperties;
  useLayoutEffect(() => {
    const el = chat.current;
    if (!el) return;
    const item = el.querySelector<HTMLElement>("article:last-of-type");
    if (messages.length > 1) {
      automaticScrollTop.current = showLatestReply(
        el,
        playLoading ? null : item,
      );
    }
    if (
      terminal &&
      item &&
      !playLoading &&
      messages.length > last.current &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      const el = item.querySelector<HTMLElement>(".prose");
      if (el) {
        const lines = Math.max(
          1,
          Math.round(
            el.offsetHeight / parseFloat(getComputedStyle(el).lineHeight),
          ),
        );
        el.animate(
          [{ clipPath: "inset(0 0 100% 0)" }, { clipPath: "inset(0 0 0% 0)" }],
          {
            duration: Math.min(640, lines * 72),
            easing: "steps(" + lines + ",end)",
          },
        );
      }
    }
    last.current = messages.length;
  }, [messages.length, playLoading, terminal]);

  useEffect(() => {
    const el = chat.current;
    if (!el) return;
    // Preserve the passage being read when the toolbar or inspector changes size.
    let anchor: HTMLElement | null = null;
    let offset = 0;
    let width = el.clientWidth;
    let height = el.clientHeight;
    const remember = () => {
      if (width !== el.clientWidth || height !== el.clientHeight) return;
      if (Math.abs(el.scrollTop - (automaticScrollTop.current ?? -2)) <= 1)
        return;
      automaticScrollTop.current = null;
      if (el.scrollHeight - height - el.scrollTop < 4) {
        anchor = null;
        return;
      }
      const items = el.querySelectorAll<HTMLElement>("article");
      let left = 0,
        right = items.length;
      while (left < right) {
        const mid = (left + right) >>> 1;
        if (items[mid].offsetTop <= el.scrollTop + 24) left = mid + 1;
        else right = mid;
      }
      anchor = items[Math.max(0, left - 1)] ?? null;
      if (anchor) offset = el.scrollTop - anchor.offsetTop;
    };
    remember();
    el.addEventListener("scroll", remember, { passive: true });
    const observer = new ResizeObserver(() => {
      if (width === el.clientWidth && height === el.clientHeight) return;
      width = el.clientWidth;
      height = el.clientHeight;
      if (automaticScrollTop.current !== null) {
        automaticScrollTop.current = showLatestReply(
          el,
          el.querySelector("article:last-of-type"),
        );
      } else if (anchor && el.contains(anchor)) {
        el.scrollTop = anchor.offsetTop + offset;
      } else if (el.querySelector("article + article")) {
        el.scrollTop = el.scrollHeight;
      }
      remember();
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", remember);
    };
  }, []);
  function select(id: string) {
    setSheet(false);
    onSelectWidget?.(id);
  }
  const widgets = panel.map((w) => (
    <WidgetRenderer
      key={w.id}
      widget={w}
      definition={stateLayer.state.definitions[w.stateKey]}
      value={runtime.values[w.stateKey]}
      delta={runtime.lastDeltas[w.stateKey]}
      skin={skin}
      inspectMode={inspectMode}
      selected={selectedWidgetId === w.id}
      onSelect={select}
    />
  ));

  const composer = (
    <div className="story-input">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (readOnly || !input.trim() || playLoading || !onSendMessage)
            return;
          const sent = input;
          history.current.index = 0;
          updateInput("");
          field.current?.focus();
          await onSendMessage(sent);
        }}
      >
        {terminal && (
          <span className="prompt-mark" aria-hidden>
            {prompt}
            {!input && <i />}
          </span>
        )}
        <input
          ref={field}
          value={input}
          disabled={preview || readOnly}
          onKeyDown={(e) => {
            if (
              !terminal ||
              e.nativeEvent.isComposing ||
              !["ArrowUp", "ArrowDown"].includes(e.key)
            )
              return;
            const commands = messages
              .filter((m) => m.role === "user")
              .reverse();
            if (!commands.length) return;
            e.preventDefault();
            const h = history.current;
            if (!h.index) h.draft = input;
            h.index = Math.max(
              0,
              Math.min(
                commands.length,
                h.index + (e.key === "ArrowUp" ? 1 : -1),
              ),
            );
            updateInput(h.index ? commands[h.index - 1].content : h.draft);
          }}
          onChange={(e) => {
            history.current.index = 0;
            updateInput(e.target.value);
          }}
          aria-label="行动或对白"
          placeholder={terminal ? "输入行动或对白" : "写下你的行动或对白…"}
        />
        <button
          aria-label="发送"
          disabled={preview || readOnly || playLoading || !input.trim()}
        >
          {terminal ? "↵" : <ArrowUp size={19} aria-hidden="true" />}
        </button>
      </form>
    </div>
  );
  const header = composition?.header.map((part) => {
    if (part === "title")
      return (
        <h2 key={part} title={originalCard.summary.title}>
          {title}
        </h2>
      );
    if (part === "space") return <span key={part} className="design-spacer" />;
    if (part === "emblem")
      return composition.paths.length ? (
        <svg
          className="design-emblem"
          key={part}
          width="32"
          height="32"
          viewBox="0 0 64 64"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          {composition.paths.map((d, i) => (
            <path d={d} key={i} />
          ))}
        </svg>
      ) : null;
    if (part === "turn")
      return chatChrome.showTurnCounter ? (
        <span key={part} className="design-turn">
          {runtime.turn ? "第 " + runtime.turn + " 回合" : "序幕"}
        </span>
      ) : null;
    const w = panel[part === "first" ? 0 : 1];
    if (!w) return null;
    const val = runtime.values[w.stateKey];
    return (
      <span key={part} className="design-fact">
        {w.title}{" "}
        <b className="readout" key={JSON.stringify(val)}>
          {Array.isArray(val)
            ? val.length + " 项"
            : typeof val === "boolean"
              ? val
                ? "是"
                : "否"
              : val}
        </b>
      </span>
    );
  });

  return (
    <div
      className={"work-sandbox-root work-pattern-" + skin.decoration.pattern}
      style={vars}
      id={scope}
      data-composed={composition ? true : undefined}
      data-inline={inline}
      data-collapsed={!showPanel}
      data-byline={composition?.byline}
      data-theme={
        composition
          ? "composition"
          : skin.finish === "timeline" || skin.finish === "plain"
            ? skin.finish
            : theme
      }
      data-illustration={
        hideImages
          ? undefined
          : skin.illustration && skin.illustration !== "auto"
            ? skin.illustration
            : illustrations[theme]
      }
      data-finish={terminal ? "console" : skin.finish}
      data-glow={skin.glow !== false}
      data-density={layout.density}
      data-custom={!!skin.directionId}
      data-mode={layout.desktopMode}
      data-chat={chatChrome.messageStyle}
      onKeyDown={(e) => {
        if (e.key === "Escape" && sheet) {
          e.preventDefault();
          setSheet(false);
        }
      }}
    >
      {css && <style>{css}</style>}
      <div className="story-title">
        {header || (
          <>
            {terminal ? (
              <span aria-hidden className="term-mark">
                &gt;_
              </span>
            ) : (
              <Icon aria-hidden size={21} strokeWidth={1.6} />
            )}
            <div className="work-name">
              <h2 title={originalCard.summary.title}>{title}</h2>
              {chatChrome.showTurnCounter && runtime.turn > 0 && !terminal && (
                <span className="turn-index">第 {runtime.turn} 回合</span>
              )}
            </div>
            {terminal && (
              <span className="term-counter">
                TURN <b>{String(runtime.turn).padStart(3, "0")}</b>
              </span>
            )}
          </>
        )}
        {drawer && !!panel.length && (
          <button
            type="button"
            className="design-toggle"
            aria-expanded={showPanel}
            disabled={picking}
            onClick={() => setExpanded(!expanded)}
          >
            {showPanel ? "收起状态" : "全部状态"} <ChevronUp size={14} />
          </button>
        )}
        {exitReading && (
          <button
            className="leave-reader"
            autoFocus
            title="退出沉浸阅读 (Esc)"
            aria-label="退出沉浸阅读"
            onClick={exitReading}
          >
            <Minimize2 size={17} />
          </button>
        )}
      </div>
      <button
        className="status-strip"
        hidden={!panel.length}
        aria-expanded={sheet}
        onClick={() => setSheet(true)}
      >
        <span>
          {panel.slice(0, 2).map((w) => {
            const v = runtime.values[w.stateKey];
            return (
              <span key={w.id}>
                <span className="status-label">
                  {w.title.replace(/\s*[(（][a-z]+[）)]$/i, "")}
                </span>
                <b key={JSON.stringify(v)} className="readout">
                  {Array.isArray(v)
                    ? v.length + " 项"
                    : typeof v === "boolean"
                      ? v
                        ? "是"
                        : "否"
                      : v}
                </b>
              </span>
            );
          })}
        </span>
        <strong>
          全部状态
          <ChevronUp size={14} />
        </strong>
      </button>
      <div className="story-split">
        {panel.length > 0 && (
          <aside
            className="story-panel studio-scroll"
            aria-label="状态面板"
            data-count={panel.length}
          >
            {terminal && layout.desktopMode !== "top-hud" && (
              <div className="term-caption">
                状态监测{" "}
                <span>[ {String(panel.length).padStart(2, "0")} ]</span>
              </div>
            )}
            {widgets}
          </aside>
        )}
        <div className="story-reader">
          {!hideImages && !skin.finish && <Ornament theme={theme} />}
          <div
            ref={chat}
            className="story-scroll studio-scroll"
            role="log"
            aria-label="剧情"
          >
            {messages
              .filter((m) => m.role !== "system")
              .map((m) => {
                const player = m.role === "user";
                const content = player
                  ? m.content
                  : storyText(m.content, title) || "你想先做什么？";
                return (
                  <article
                    key={m.id}
                    className={player ? "player" : "story"}
                    data-opening={!m.turn}
                  >
                    {!terminal &&
                      composition?.byline !== "none" &&
                      (composition?.byline === "index" ? (
                        <header>
                          <span>{String(m.turn).padStart(3, "0")}</span>
                          {player
                            ? "你"
                            : !m.turn
                              ? "序幕"
                              : title.split(" · ")[0]}
                        </header>
                      ) : (
                        <header>
                          {chatChrome.showAvatar &&
                            !player &&
                            (cover ? (
                              <i
                                className="portrait"
                                aria-hidden
                                style={{
                                  backgroundImage: "url(" + cover + ")",
                                }}
                              />
                            ) : (
                              <i>{Array.from(title)[0]}</i>
                            ))}

                          {player
                            ? "你"
                            : !m.turn
                              ? originalCard.summary.openingWasSynthesized
                                ? "故事背景"
                                : "序幕"
                              : chatChrome.showAvatar
                                ? title.split(" · ")[0]
                                : "第 " + m.turn + " 回合"}
                        </header>
                      ))}
                    <div className="prose">
                      {player ? (
                        <>
                          {terminal && (
                            <span className="echo-path">{prompt} </span>
                          )}
                          {content}
                        </>
                      ) : (
                        <Prose text={content} />
                      )}
                    </div>
                    {!!m.deltas?.length && (
                      <footer>
                        {m.deltas.map((d, i) => (
                          <span key={i}>
                            {d.label} <b>{d.deltaText}</b>
                          </span>
                        ))}
                      </footer>
                    )}
                  </article>
                );
              })}
            {playLoading && (
              <div className="story-wait" role="status">
                正在回复
                <i />
                <i />
                <i />
              </div>
            )}
            {inline && composer}
          </div>
          {!inline && composer}
        </div>
      </div>
      {sheet && (
        <div className="story-sheet">
          <button aria-label="收起面板" onClick={() => setSheet(false)} />
          <section role="dialog" aria-label="全部状态">
            <div>
              全部状态
              <button
                autoFocus
                aria-label="关闭"
                onClick={() => setSheet(false)}
              >
                <X size={18} />
              </button>
            </div>
            <aside className="story-panel studio-scroll">{widgets}</aside>
          </section>
        </div>
      )}
    </div>
  );
}

"use client";
import { readComposition } from "@/lib/agent/composition";
import { useRouter } from "next/navigation";
import { designFingerprint } from "@/lib/agent/art-direction";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  Loader2,
  Monitor,
  PencilLine,
  Smartphone,
  RefreshCw,
} from "lucide-react";
import { useStudioStore } from "@/store/studio-store";
import {
  buildPanelStructureFromState,
  DESIGN_ARCHETYPES,
  asDirection,
} from "@/lib/agent/design-skills";
import { buildPreviewState } from "@/lib/core/state-engine";
import type { StyleDirectionOption } from "@/types/work";
import { PreviewFrame } from "./PreviewFrame";
import { WorkSandbox } from "./WorkSandbox";

function MiniLayout({ dir }: { dir: StyleDirectionOption }) {
  const c = dir.skin.palette;
  const comp = readComposition(dir.skin.composition);
  const theme = comp ? "composed" : dir.skin.presetId;
  const mode = dir.suggestedDesktopMode;
  const compact = comp?.panel === "drawer";
  const right = mode === "right-panel",
    top = mode === "top-hud";
  const film = theme === "amber-archive",
    note =
      theme === "campus-zine" ||
      (!!comp && dir.suggestedMessageStyle === "bubble"),
    jade = theme === "celadon-jade",
    ink = theme === "ink-scroll",
    leaf = theme === "botanical-parchment",
    terminal = dir.suggestedMessageStyle === "terminal-log",
    stars = theme === "cinnabar-night",
    press = theme === "swiss-academy";
  const accent = c.accent,
    text = c.textPrimary;
  return (
    <svg
      viewBox="0 0 132 80"
      aria-hidden
      className="mini"
      style={{ backgroundColor: c.canvasBg, borderColor: c.border }}
    >
      <path
        d="M0 13H132"
        stroke={press ? text : c.border}
        strokeWidth={press ? 2 : 1}
      />
      <g transform={stars ? "translate(48 0)" : "translate(5 0)"}>
        {comp?.header.includes("emblem") && comp.paths.length ? (
          <g
            transform="translate(0 2) scale(.14)"
            fill="none"
            stroke={accent}
            strokeWidth="6"
          >
            {comp.paths.map((d, i) => (
              <path d={d} key={i} />
            ))}
          </g>
        ) : (
          <rect
            x="0"
            y="3"
            width="7"
            height="7"
            rx={ink || press ? 0 : 4}
            fill={accent}
          />
        )}
        <path
          d="M11 6.5H35"
          stroke={stars ? accent : text}
          strokeWidth={press ? 4 : 2.8}
        />
      </g>
      {terminal && (
        <path
          d="M111 9l3-5m1 5 3-5m1 5 3-5m1 5 3-5"
          stroke={accent}
          strokeWidth="2"
        />
      )}
      {compact && (
        <g fill="none" strokeWidth="2">
          <path
            stroke={text}
            d="M6 22H107M6 28H120M6 34H73M6 45H95M6 51H108"
            opacity=".8"
          />
          <path
            stroke={accent}
            d={terminal ? "M6 61L10 64L6 67M12 67H18" : "M6 68H124"}
          />
        </g>
      )}
      {!compact && !top && (
        <g transform={right ? "translate(88 14)" : "translate(0 14)"}>
          <rect
            width="44"
            height="67"
            fill={jade ? c.accentSoft : c.surfaceBg}
          />
          {[0, 1, 2].map((n) => (
            <g key={n} transform={"translate(5 " + (6 + 20 * n) + ")"}>
              {right && (
                <rect
                  width="34"
                  height="15"
                  rx={note ? 2 : 0}
                  fill={c.elevatedBg}
                  stroke={c.border}
                />
              )}
              {jade && <path d="M0 0V15" stroke={accent} strokeWidth={2} />}
              {note && (
                <path
                  d="M11 1L23 -1"
                  stroke={accent}
                  opacity=".45"
                  strokeWidth="4"
                />
              )}
              <path d="M4 5H15" stroke={text} opacity=".65" strokeWidth={2} />
              <path d="M4 10H30" stroke={c.border} strokeWidth={3} />
              <path
                d={"M4 10H" + [25, 17, 30][n]}
                stroke={terminal && n === 1 ? c.warning : accent}
                strokeWidth={3}
                strokeDasharray={terminal ? "3 1" : undefined}
              />
            </g>
          ))}
        </g>
      )}
      {!compact &&
        top &&
        [0, 1, 2, 3].map((n) => (
          <g key={n} transform={"translate(" + n * 33 + " 14)"}>
            <rect
              x={stars ? 2 : 0}
              y={stars ? 3 : 0}
              width={stars ? 29 : 33}
              height={stars ? 15 : 21}
              stroke={c.border}
              fill={c.surfaceBg}
            />
            <path d="M6 7H16" stroke={text} strokeWidth="2" />
            <path
              d={"M6 13H" + [25, 18, 28, 24][n]}
              stroke={accent}
              strokeWidth="3"
            />
          </g>
        ))}
      {!compact && (
        <g
          transform={
            right
              ? "translate(0 14)"
              : top
                ? "translate(22 32)"
                : "translate(44 14)"
          }
        >
          {ink && (
            <path
              d="M0 61L24 46L35 53L60 28L71 36L88 24V66H0"
              fill={text}
              opacity=".12"
            />
          )}
          {leaf && (
            <path
              d="M65 69Q48 39 75 47Q74 30 83 23Q86 45 75 47Q95 33 85 57M59 49L82 68"
              fill={accent}
              opacity=".24"
            />
          )}
          {film && (
            <g stroke={accent} strokeDasharray="4 3">
              <rect
                x="7"
                y="8"
                width="74"
                height="31"
                stroke="none"
                fill={c.surfaceBg}
              />
              <path d="M9 10H80M9 37H80" strokeWidth="2" opacity=".6" />
            </g>
          )}
          {stars && (
            <g stroke={accent} fill="none">
              <circle cx="44" cy="35" r="22" opacity=".18" />
              <path d="M-15 15L-8 21L-1 7M92 30L103 11L102 24" opacity=".5" />
            </g>
          )}
          {press && <path d="M-14 11H100" stroke={text} strokeWidth="2" />}
          {terminal && (
            <g stroke={accent}>
              <path d="M10 12V54" opacity=".4" />
              <path d="M8 12H12M8 39H12" strokeWidth="4" />
            </g>
          )}
          {note || jade ? (
            <g>
              <rect
                x="8"
                y="8"
                width="59"
                height="22"
                rx={note ? 9 : 4}
                fill={c.elevatedBg}
                stroke={c.border}
              />
              <path
                d="M15 16H58M15 22H47"
                stroke={text}
                strokeWidth="2"
                opacity=".65"
              />
              <rect
                x="39"
                y="35"
                width="41"
                height="16"
                rx={note ? 8 : 4}
                fill={c.accentSoft}
                stroke={c.border}
              />
              <path d="M46 43H72" stroke={accent} strokeWidth="2" />
            </g>
          ) : (
            <g
              transform={
                press
                  ? "translate(-13 7)"
                  : terminal
                    ? "translate(7 1)"
                    : film
                      ? "translate(3 5)"
                      : "translate(0 1)"
              }
            >
              <path
                d={press || terminal || film ? "M10 11H25" : "M35 11H53"}
                stroke={accent}
                strokeWidth="3"
              />
              <path
                d="M10 18H72M10 23H68M10 28H53"
                stroke={text}
                opacity=".6"
                strokeWidth="1.8"
              />
              {!top && (
                <path
                  d={terminal ? "M10 39H38" : "M49 43H72"}
                  stroke={accent}
                  strokeWidth="3"
                />
              )}
            </g>
          )}
        </g>
      )}
    </svg>
  );
}

export function Step3Design() {
  const router = useRouter();
  const s = useStudioStore();
  const [brief, setBrief] = useState("");
  const [compose, setCompose] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [problem, setProblem] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const [id, setId] = useState("");
  const needsModel = !s.llmConfig.apiKey.trim() || s.llmConfig.demoMode;
  const mobile = s.viewportMode === "mobile";
  const list = useRef<HTMLDivElement>(null);
  const [revealId, setRevealId] = useState("");
  useLayoutEffect(() => {
    if (!revealId) return;
    list.current?.scrollTo({ top: 0, behavior: "instant" });
    list.current?.querySelector(".generated-styles")?.scrollTo({
      left: 0,
      behavior: "instant",
    });
  }, [revealId]);

  if (!s.originalCard || !s.analysis) return null;
  const generated = s.designDirections.filter((d) => d.source === "model");
  const saved = s.designDirections.filter(
    (d) =>
      d.source !== "model" &&
      !DESIGN_ARCHETYPES.some((preset) => preset.id === d.id),
  );
  const gallery = DESIGN_ARCHETYPES.map(asDirection);
  const options = [...generated, ...saved, ...gallery];
  const chosen =
    options.find((d) => d.id === id) ||
    options.find((d) => d.id === s.selectedDirectionId) ||
    options[0];

  function select(next: StyleDirectionOption) {
    setId(next.id);
    setProblem("");
  }

  function styleCard(dir: StyleDirectionOption) {
    return (
      <button
        key={dir.id}
        data-direction-id={dir.id}
        aria-pressed={chosen.id === dir.id}
        disabled={generating}
        onClick={() => select(dir)}
      >
        <MiniLayout dir={dir} />
        <span className="min-w-0">
          <b>{dir.name}</b>
          {dir.tagline && <small>{dir.tagline}</small>}
        </span>
        {chosen.id === dir.id && <Check size={16} />}
      </button>
    );
  }

  async function refine() {
    if (
      !brief.trim() ||
      generating ||
      s.designLoading ||
      !s.analysis ||
      !s.originalCard
    )
      return;
    if (needsModel) {
      s.setLLMModalOpen(true);
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setGenerating(true);
    setProblem("");
    try {
      const response = await fetch("/api/llm/design", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          config: s.llmConfig,
          brief,
          current: {
            name: chosen.name,
            layout: chosen.suggestedDesktopMode,
            format: chosen.suggestedMessageStyle,
            panelWidth: chosen.panelWidth,
            density: chosen.density,
            featuredLabels: chosen.featuredLabels,
            views: chosen.views,
            skin: { palette: chosen.skin.palette },
            composition: chosen.skin.composition,
            finish: chosen.skin.finish,
            texture: chosen.skin.decoration.pattern,
            fontSize: chosen.skin.typography.baseSizePx,
            font: /mono|consolas/i.test(chosen.skin.typography.bodyFont)
              ? "mono"
              : /georgia|songti|island reading/i.test(
                    chosen.skin.typography.bodyFont,
                  )
                ? "serif"
                : "sans",
            radius: parseFloat(chosen.skin.shape.cardRadius),
            glow: chosen.skin.glow,
          },
          title: s.originalCard.summary.title,
          tags: s.originalCard.summary.tags,
          worldview: s.analysis.worldview,
          stateKinds: s.analysis.proposals
            .filter((p) => p.accepted)
            .map((p) => p.type.kind),
          stateLabels: s.analysis.proposals
            .filter((p) => p.accepted)
            .map((p) => p.label),
        }),
      });
      const data = await response.json();
      if (!response.ok || data.direction?.source !== "model")
        throw new Error(data.error || "未得到可用的方案，请重试。");
      const next: StyleDirectionOption = data.direction;
      if (
        options.some((d) => designFingerprint(d) === designFingerprint(next))
      ) {
        setProblem("这次的设计与已有风格相同，试试更具体的描述。");
        return;
      }
      if (controller.signal.aborted) return;
      const name = next.name;
      let n = 2;
      while (options.some((o) => o.name === next.name))
        next.name = next.skin.name = name + " " + n++;
      s.saveDirection(next);
      select(next);
      setRevealId(next.id);
      setBrief("");
      setCompose(false);
    } catch (e) {
      if (!controller.signal.aborted)
        setProblem(
          e instanceof Error && /[\u4e00-\u9fff]/.test(e.message)
            ? e.message
            : "设计未完成，请检查网络后重试。",
        );
    } finally {
      setGenerating(false);
    }
  }
  const { state, reset } = buildPreviewState(
    s.analysis.proposals,
    s.stateLayer,
  );
  const messages =
    !reset && s.messages.length
      ? s.messages
      : [
          {
            role: "assistant" as const,
            turn: 0,
            id: "intro",
            timestamp: 0,
            content: s.originalCard.summary.openingContent,
          },
        ];
  return (
    <section className="design-page enter">
      <div className="page-title">
        <h1>选择风格</h1>
        <div className="device-picker">
          <button
            className="tool"
            aria-pressed={!mobile}
            onClick={() => s.setViewportMode("desktop")}
          >
            <Monitor />
            桌面
          </button>
          <button
            className="tool"
            aria-pressed={mobile}
            onClick={() => s.setViewportMode("mobile")}
          >
            <Smartphone />
            手机
          </button>
        </div>
        <button
          className="btn primary"
          disabled={
            generating ||
            s.playLoading ||
            s.addStateLoading ||
            s.analyzeProgress.active
          }
          onClick={() => {
            if (
              !reset ||
              window.confirm("重新开局会替换本局对话和版本。确定继续吗？")
            ) {
              void s.selectDirectionAndBuild(chosen.id);
              router.push("/play");
            }
          }}
        >
          {reset ? "重新开局" : s.panelLayer ? "应用风格" : "开始试玩"}
          <ArrowRight />
        </button>
      </div>
      {reset && (
        <p role="alert">
          状态定义已更改。重新开局会替换本局对话和版本，请先导出需要保留的作品。
        </p>
      )}
      <div className="design-grid">
        <aside>
          <div className="design-actions">
            <button
              type="button"
              className="tool"
              disabled={s.designLoading || generating}
              onClick={async () => {
                if (needsModel) {
                  s.setLLMModalOpen(true);
                  return;
                }
                setId(chosen.id);
                const added = await s.generateStyleDirections();
                if (added.length) setRevealId(added[0]);
              }}
            >
              {s.designLoading ? (
                <Loader2 className="animate-spin" />
              ) : (
                <RefreshCw />
              )}
              <span>{s.designLoading ? "生成中…" : "添加风格"}</span>
            </button>
            <button
              type="button"
              className="tool"
              aria-expanded={compose}
              disabled={generating}
              onClick={() => {
                setCompose(!compose);
                setProblem("");
              }}
            >
              <PencilLine />
              自定风格
            </button>
          </div>
          {compose && (
            <form
              className="brief-box"
              onSubmit={(e) => {
                e.preventDefault();
                void refine();
              }}
            >
              <textarea
                autoFocus
                aria-label="风格要求"
                maxLength={600}
                rows={3}
                disabled={generating}
                placeholder="描述你想要的界面，或在当前方案上微调…"
                value={brief}
                onChange={(e) => setBrief(e.target.value)}
              />
              <div>
                {[
                  "命令行终端，黑底，连续回显",
                  "赛博义眼，顶部实时状态",
                  "夏日清新，轻盈对话",
                ].map((text) => (
                  <button
                    type="button"
                    key={text}
                    disabled={generating}
                    onClick={() => setBrief(text)}
                  >
                    {text.split("，")[0]}
                  </button>
                ))}
              </div>
              {problem && <span role="alert">{problem}</span>}
              <footer>
                {generating ? (
                  <button
                    type="button"
                    onClick={() => request.current?.abort()}
                  >
                    取消
                  </button>
                ) : null}
                <button
                  className="btn primary"
                  disabled={!brief.trim() || generating || s.designLoading}
                >
                  {generating ? "设计中…" : "生成预览"}
                  <ArrowRight />
                </button>
              </footer>
            </form>
          )}
          <div ref={list} className="style-library studio-scroll">
            <section aria-labelledby="generated-styles-title">
              <h2 id="generated-styles-title">模型生成</h2>
              {s.errorBanner && <p role="alert">{s.errorBanner}</p>}
              {s.designLoading && <p role="status">正在为故事设计新风格…</p>}
              {needsModel && !s.errorBanner && (
                <p>
                  在右上角连接模型后即可生成风格。刷新页面后需重新填写 API Key。
                </p>
              )}
              {generated.length ? (
                <div className="directions generated-styles studio-scroll">
                  {generated.map(styleCard)}
                </div>
              ) : !needsModel && !s.designLoading && !s.errorBanner ? (
                <p>添加推荐风格，或描述你想要的界面。</p>
              ) : null}
            </section>
            <section aria-labelledby="built-in-styles-title">
              <h2 id="built-in-styles-title">内置风格</h2>
              <div className="directions built-in-styles">
                {gallery.map(styleCard)}
              </div>
            </section>
            {saved.length > 0 && (
              <section aria-labelledby="saved-styles-title">
                <h2 id="saved-styles-title">已保存的风格</h2>
                <div className="directions">{saved.map(styleCard)}</div>
              </section>
            )}
          </div>
        </aside>
        <div className="style-preview">
          {chosen.rationale && (
            <p className="style-rationale">{chosen.rationale}</p>
          )}
          <PreviewFrame key={chosen.id} preview mobile={mobile}>
            <WorkSandbox
              originalCard={s.originalCard}
              stateLayer={state}
              messages={messages}
              panelLayer={buildPanelStructureFromState(
                state,
                chosen,
                !reset && s.stateLayer && s.panelLayer
                  ? { state: s.stateLayer, panel: s.panelLayer }
                  : undefined,
              )}
              skinLayer={chosen.skin}
              preview
            />
          </PreviewFrame>
        </div>
      </div>
    </section>
  );
}

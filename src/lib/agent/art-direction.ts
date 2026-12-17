import { applyLocalLook, localLook } from "./local-compositions";
import { compositionContract, readComposition } from "./composition";
import type { StyleDirectionOption, SkinLayer } from "@/types/work";
import {
  DESIGN_ARCHETYPES,
  asDirection,
  DISPLAY_BY_KIND,
} from "./design-skills";
import { editorialText } from "../core/story-text";

const fonts = {
  mono: "Consolas, 'SFMono-Regular', 'Microsoft YaHei UI', monospace",
  serif: "Georgia, 'Songti SC', 'Island Reading', serif",
  sans: "'Inter', 'PingFang SC', 'Microsoft YaHei UI', sans-serif",
};
const layouts = {
  "left-panel": "左栏",
  "right-panel": "右栏",
  "top-hud": "顶栏",
};
const formats = {
  "terminal-log": "指令行",
  "novel-card": "章回",
  bubble: "对话",
};
const pick = <T extends string>(value: unknown, values: readonly T[]) =>
  values.find((v) => v === value);
const palette = (id: string) =>
  structuredClone(DESIGN_ARCHETYPES.find((a) => a.id === id)!.skin.palette);

export const designContract = [
  "独立创作可直接渲染的方案。没有模板名或原型列表。每套都必须给出完整 composition 和 skin.palette。不要输出任何代码、标签、URL 或设计说明。",
  "layout: left-panel/right-panel/top-hud, format: terminal-log/novel-card/bubble, density: compact/comfortable/spacious, panelWidth: 238 到 380。",
  "可选 finish: console(真实命令行交互)/timeline(时间线)/ledger(矩阵)/plain(极简)，普通自创排版省略。font: mono/serif/sans, fontSize: 14 到 20。",
  "texture: none/crt-scanline/grid-tech/ink-wash/parchment-grain/halftone-dots, glow: 布尔值, radius: 0 到 16。illustration 默认 none。",
  "skin.palette 字段 canvasBg,surfaceBg,elevatedBg,border,textPrimary,textSecondary,accent,accentSoft,positive,warning,danger。使用六位十六进制颜色。保证文字在所有背景上的对比度，避免喧宾夺主的装饰。",
  'views 是数组，按每项数据含义和设计风格为状态指定表现，例如 [{"label":"体力","display":"battery"}]。label 必须是已有状态原名，不可新增。允许的显示方式 ' +
    JSON.stringify(DISPLAY_BY_KIND),
  compositionContract,
].join("\n");

// Local-only editing for offline mode. The model path below never matches keywords.
export function composeDirection(
  base: StyleDirectionOption,
  input: unknown,
  brief = "",
  custom = false,
) {
  const obj = (input && typeof input === "object" ? input : {}) as Record<
    string,
    unknown
  >;
  const look = localLook(brief);
  const explicitTerminal = look === "command";
  const preferPlain = /极简|纯排版|纯设计|瑞士|无印/.test(brief);
  const selected = explicitTerminal
    ? "tactical-dossier"
    : /山水|水墨|古风/.test(brief)
      ? "ink-scroll"
      : /羊皮|中世纪/.test(brief)
        ? "botanical-parchment"
        : preferPlain
          ? "swiss-academy"
          : obj.archetype;
  const arch = DESIGN_ARCHETYPES.find((a) => a.id === selected);
  const d =
    custom && arch && arch.id !== base.archetype
      ? asDirection(arch)
      : structuredClone(base);
  if (look) {
    applyLocalLook(d, look);
    delete d.views;
    delete d.featuredLabels;
  }
  const skin = d.skin;
  const bounded = (value: unknown, min: number, max: number) =>
    typeof value === "number" && Number.isFinite(value)
      ? Math.max(min, Math.min(max, Math.round(value)))
      : undefined;
  const layout = /右[侧栏边]|靠右/.test(brief)
    ? "right-panel"
    : /左[侧栏边]|靠左/.test(brief)
      ? "left-panel"
      : /顶部|上方|顶栏|横排/.test(brief)
        ? "top-hud"
        : pick(obj.layout, ["left-panel", "right-panel", "top-hud"] as const);
  const format = explicitTerminal
    ? "terminal-log"
    : /气泡|聊天框/.test(brief)
      ? "bubble"
      : /小说|章回|长文/.test(brief)
        ? "novel-card"
        : pick(obj.format, ["novel-card", "bubble", "terminal-log"] as const);
  const finish = explicitTerminal
    ? "console"
    : !look && /取消终端|不要终端|去掉终端/.test(brief)
      ? "plain"
      : /时间轴|时间线|情报网/.test(brief)
        ? "timeline"
        : /仪表|矩阵|操作系统/.test(brief)
          ? "ledger"
          : preferPlain
            ? "plain"
            : pick(obj.finish, [
                "console",
                "ledger",
                "timeline",
                "plain",
              ] as const);
  if (custom && layout) {
    d.suggestedDesktopMode = layout;
    if (skin.composition) skin.composition.panel = "split";
  }
  if (format) d.suggestedMessageStyle = format;
  if (finish) skin.finish = finish;
  if (finish === "console") d.suggestedMessageStyle = "terminal-log";
  if (
    (format && format !== "terminal-log" && !finish) ||
    (finish && finish !== "console")
  ) {
    if (skin.finish === "console") skin.finish = "plain";
    if (skin.decoration.pattern === "crt-scanline")
      skin.decoration.pattern = "none";
    if (d.suggestedMessageStyle === "terminal-log")
      d.suggestedMessageStyle = "novel-card";
  }
  const terminal = d.suggestedMessageStyle === "terminal-log";
  if (terminal) skin.finish = "console";
  if (!terminal && base.suggestedMessageStyle === "terminal-log" && !look)
    delete skin.composition;
  d.density = /紧凑|密集|压缩/.test(brief)
    ? "compact"
    : /宽松|留白|疏朗/.test(brief)
      ? "spacious"
      : (pick(obj.density, ["comfortable", "compact", "spacious"] as const) ??
        d.density);
  d.panelWidth = bounded(obj.panelWidth, 238, 380) ?? d.panelWidth;
  const art =
    /无图|不要.{0,3}图|去掉.{0,3}图|纯文字/.test(brief) ||
    terminal ||
    preferPlain
      ? "none"
      : pick(obj.illustration, [
          "none",
          "ridge",
          "city",
          "academy",
          "woods",
        ] as const);
  if (art) skin.illustration = art;
  const texture =
    /去掉扫描|关闭扫描|不要扫描|无纹理|纯色/.test(brief) || preferPlain
      ? "none"
      : /扫描线|crt/i.test(brief)
        ? "crt-scanline"
        : pick(obj.texture, [
            "none",
            "crt-scanline",
            "grid-tech",
            "ink-wash",
            "parchment-grain",
            "halftone-dots",
          ] as const);
  if (texture) skin.decoration.pattern = texture;
  if (
    /不.{0,2}发光|不要光晕|关闭辉光|无光晕|取消发光|减少发光|去掉发光/.test(
      brief,
    )
  )
    skin.glow = false;
  else if (typeof obj.glow === "boolean") skin.glow = obj.glow;
  const radius =
    /直角|方角|不要圆角/.test(brief) || terminal
      ? 0
      : /圆角/.test(brief)
        ? 10
        : bounded(obj.radius, 0, 16);
  if (radius !== undefined) skin.shape.cardRadius = radius + "px";
  const type = /黑体|无衬线/.test(brief)
    ? "sans"
    : /宋体|衬线体/.test(brief)
      ? "serif"
      : /等宽/.test(brief) || explicitTerminal
        ? "mono"
        : pick(obj.font, ["serif", "sans", "mono"] as const);
  if (type)
    skin.typography.bodyFont = skin.typography.displayFont = fonts[type];
  skin.typography.baseSizePx = /大字|字大|字放大|加大字号/.test(brief)
    ? 18
    : (bounded(obj.fontSize, 14, 20) ?? skin.typography.baseSizePx);
  if (skin.composition && /大字|字大|字放大|加大字号/.test(brief)) {
    for (const map of [skin.composition.styles, skin.composition.mobile]) {
      (map.text ??= {}).fontSize = 18;
    }
  }
  const color = /琥珀|橙色|橘色/.test(brief)
    ? "amber"
    : /荧光绿|绿色|磷绿/.test(brief)
      ? "green"
      : /冰蓝|蓝色|冷蓝/.test(brief)
        ? "ice"
        : /朱红|红色|红黑/.test(brief)
          ? "red"
          : /白底|浅色/.test(brief)
            ? "paper"
            : !explicitTerminal && /黑底|深色|暗色/.test(brief)
              ? "ink"
              : obj.color;
  if (color === "amber")
    skin.palette = {
      ...palette("amber-archive"),
      canvasBg: "#110e08",
      surfaceBg: "#19140b",
      elevatedBg: "#241c10",
      textPrimary: "#ffe1a4",
      textSecondary: "#dab476",
      border: "#5b4422",
      accent: "#ffb749",
    };
  if (color === "green") skin.palette = palette("tactical-dossier");
  if (color === "ink") skin.palette = palette("cinnabar-night");
  if (color === "paper") skin.palette = palette("swiss-academy");
  if (color === "ice")
    skin.palette = {
      ...palette("tactical-dossier"),
      canvasBg: "#07111f",
      surfaceBg: "#0c1c30",
      elevatedBg: "#132c46",
      accent: "#6bcdff",
      accentSoft: "#183754",
      textPrimary: "#deefff",
      textSecondary: "#97bdd6",
      border: "#294969",
    };
  if (color === "red")
    skin.palette = {
      ...palette("cinnabar-night"),
      accent: "#ff806b",
      textSecondary: "#c8afa6",
    };
  if (custom) {
    const colors = readPalette(obj.skin);
    if (colors && !color) skin.palette = colors;
    const fallback = terminal
      ? color === "amber"
        ? "琥珀终端"
        : color === "ice"
          ? "冰蓝终端"
          : "夜光终端"
      : skin.finish === "timeline"
        ? "线索年表"
        : skin.finish === "ledger"
          ? "矩阵手册"
          : preferPlain
            ? "极简排版"
            : d.name + " · 改";
    const name = editorialText(obj.name, look && !color ? d.name : "");
    d.name = skin.name = /^[\p{Script=Han}· ]{2,9}$/u.test(name)
      ? name
      : fallback;
    d.rationale = skin.rationale =
      editorialText(obj.rationale, look && !layout ? d.rationale : "").slice(
        0,
        70,
      ) ||
      [
        layouts[d.suggestedDesktopMode] + "呈现状态",
        formats[d.suggestedMessageStyle] + "记录剧情",
        skin.illustration === "none" ? "隐藏插画" : "",
      ]
        .filter(Boolean)
        .join("，") + "。";
    d.source = "local";
    d.custom = true;
    d.id = skin.directionId =
      "custom-" +
      (crypto.randomUUID?.() ??
        crypto.getRandomValues(new Uint32Array(4)).join("-"));
  }
  if (custom || layout || format || finish)
    d.tagline =
      (skin.composition?.panel === "drawer"
        ? "状态抽屉"
        : layouts[d.suggestedDesktopMode]) +
      " · " +
      (skin.finish === "timeline"
        ? "时间轴"
        : skin.finish === "ledger"
          ? "仪表矩阵"
          : formats[d.suggestedMessageStyle]);
  return d;
}

export function contrast(a: string, b: string) {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const x = luminance(a),
    y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export function readPalette(raw: unknown) {
  const value = (raw as Partial<SkinLayer> | null)?.palette;
  if (!value) return;
  const result = palette("ink-scroll");
  for (const key of Object.keys(result) as (keyof typeof result)[]) {
    if (typeof value[key] !== "string" || !/^#[a-f\d]{6}$/i.test(value[key]))
      return;
    result[key] = value[key];
  }
  if (
    [
      result.canvasBg,
      result.surfaceBg,
      result.elevatedBg,
      result.accentSoft,
    ].every(
      (bg) =>
        contrast(bg, result.textPrimary) >= 4.5 &&
        contrast(bg, result.textSecondary) >= 4.5 &&
        contrast(bg, result.accent) >= 3,
    )
  )
    return result;
}
// A generated design starts from the model's layout and drawing, never a gallery entry.
function generatedPalette(raw: unknown): SkinLayer["palette"] | undefined {
  const exact = readPalette(raw);
  if (exact) return exact;
  const input = (raw as { palette?: Record<string, unknown> } | null)?.palette;
  const hex = (value: unknown): value is string =>
    typeof value === "string" && /^#[a-f\d]{6}$/i.test(value);
  if (!input || !hex(input.canvasBg) || !hex(input.accent)) return;
  const bg = input.canvasBg;
  const light = contrast(bg, "#000000") > contrast(bg, "#ffffff");
  const mix = (target: string, n: number) =>
    "#" +
    [1, 3, 5]
      .map((i) =>
        Math.round(
          parseInt(bg.slice(i, i + 2), 16) * (1 - n) +
            parseInt(target.slice(i, i + 2), 16) * n,
        )
          .toString(16)
          .padStart(2, "0"),
      )
      .join("");
  const ink = light ? "#000000" : "#ffffff";
  const textPrimary =
    hex(input.textPrimary) && contrast(bg, input.textPrimary) >= 4.5
      ? input.textPrimary
      : ink;
  const surface = (color: unknown) =>
    hex(color) && contrast(color, textPrimary) >= 4.5 ? color : bg;
  const surfaceBg = surface(input.surfaceBg),
    elevatedBg = surface(input.elevatedBg),
    accentSoft = surface(input.accentSoft ?? mix(input.accent, 0.08));
  const readable = (color: unknown, min = 4.5) =>
    hex(color) &&
    [bg, surfaceBg, elevatedBg, accentSoft].every(
      (b) => contrast(b, color) >= min,
    )
      ? color
      : textPrimary;
  return {
    canvasBg: bg,
    surfaceBg,
    elevatedBg,
    accentSoft,
    textPrimary,
    border: hex(input.border) ? input.border : mix(ink, 0.2),
    accent: readable(input.accent, 3),
    textSecondary: readable(input.textSecondary ?? mix(ink, 0.7)),
    positive: readable(input.positive ?? input.accent, 3),
    danger: readable(input.danger ?? (light ? "#b93340" : "#ff9090"), 3),
    warning: readable(input.warning ?? (light ? "#886000" : "#ffcd7e"), 3),
  };
}

export function modelDirection(
  raw: unknown,
  custom = false,
): StyleDirectionOption | undefined {
  if (!raw || typeof raw !== "object") return;
  const row = raw as Record<string, unknown>;
  const composition = readComposition(row.composition);
  const palette = generatedPalette(row.skin);
  const layout = pick(row.layout, [
    "left-panel",
    "right-panel",
    "top-hud",
  ] as const);
  const name = editorialText(row.name, "");
  if (
    !composition ||
    Object.keys(composition.styles).length < 3 ||
    !layout ||
    !palette ||
    !/^[\p{Script=Han}A-Za-z0-9· ]{2,16}$/u.test(name)
  )
    return;
  const terminal = row.format === "terminal-log" || row.finish === "console";
  const format = terminal
    ? "terminal-log"
    : row.format === "bubble"
      ? "bubble"
      : "novel-card";
  const finish = terminal
    ? "console"
    : pick(row.finish, ["plain", "timeline", "ledger"] as const);
  if (terminal) {
    composition.input = "inline";
    composition.byline = "none";
  }
  const rationale = editorialText(row.rationale, "").slice(0, 76);
  const description =
    (!/我会|我将|输出|模型|设计师|schema/i.test(rationale) && rationale) || "";
  const body =
    fonts[
      terminal
        ? "mono"
        : (pick(row.font, ["sans", "serif", "mono"] as const) ?? "sans")
    ];
  const clamp = (v: unknown, min: number, max: number, def: number) =>
    typeof v === "number" && Number.isFinite(v)
      ? Math.min(max, Math.max(min, Math.round(v)))
      : def;
  const id =
    "design-" +
    (crypto.randomUUID?.() ??
      crypto.getRandomValues(new Uint32Array(4)).join("-"));
  const pattern =
    pick(row.texture, [
      "ink-wash",
      "grid-tech",
      "parchment-grain",
      "halftone-dots",
      "crt-scanline",
    ] as const) ?? "none";
  const allowed = Object.values(DISPLAY_BY_KIND).flat();
  const views = Array.isArray(row.views)
    ? row.views.slice(0, 32).flatMap((v) => {
        if (
          typeof v?.label !== "string" ||
          v.label.length > 40 ||
          !allowed.includes(v.display)
        )
          return [];
        return [{ label: v.label, display: v.display }];
      })
    : [];
  const labels = Array.isArray(row.featuredLabels)
    ? row.featuredLabels
        .filter((s): s is string => typeof s === "string" && s.length <= 40)
        .slice(0, 2)
    : [];
  return {
    id,
    name,
    custom,
    source: "model",
    archetype: "generated",
    featuredLabels: labels,
    views,
    suggestedDesktopMode: layout,
    suggestedMessageStyle: format,
    tagline:
      (composition.panel === "drawer" ? "状态抽屉" : layouts[layout]) +
      " · " +
      (finish === "timeline"
        ? "时间轴"
        : finish === "ledger"
          ? "矩阵"
          : formats[format]),
    rationale: description,
    density:
      pick(row.density, ["compact", "comfortable", "spacious"] as const) ??
      "comfortable",
    panelWidth: clamp(row.panelWidth, 238, 380, 298),
    skin: {
      name,
      presetId: "generated",
      directionId: id,
      rationale: description,
      composition,
      palette,
      finish,
      illustration: "none",
      glow: row.glow === true,
      typography: {
        bodyFont: body,
        displayFont: body,
        monoFont: fonts.mono,
        baseSizePx: clamp(row.fontSize, 14, 20, 16),
      },
      shape: {
        cardRadius: clamp(row.radius, 0, 20, 4) + "px",
        pillRadius: "4px",
        borderWidth: "1px",
      },
      decoration: { pattern, shadowStyle: "flat", headerOrnament: "none" },
      motion: { valueTransitionMs: 340, highlightFlash: true },
    },
  };
}

export function designFingerprint(d: StyleDirectionOption) {
  return JSON.stringify(
    [
      d.suggestedDesktopMode,
      d.suggestedMessageStyle,
      d.density,
      d.panelWidth,
      d.featuredLabels,
      d.views,
      d.skin.finish,
      d.skin.palette,
      d.skin.composition,
      d.skin.typography,
      d.skin.shape,
      d.skin.decoration,
      d.skin.glow,
      d.skin.illustration,
    ],
    (_, value) =>
      value && typeof value === "object" && !Array.isArray(value)
        ? Object.fromEntries(
            Object.entries(value).sort(([a], [b]) => a.localeCompare(b)),
          )
        : value,
  );
}

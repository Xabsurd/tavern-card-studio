import type { Composition, DesignRules } from "@/types/work";

// Only these components can be styled. No selectors, URLs, CSS functions or
// element markup are taken from the model (or from an imported work).
const regions = {
  masthead: ".story-title",
  title: ".story-title h2",
  emblem: ".design-emblem",
  turn: ".design-turn",
  fact: ".design-fact",
  panel: ".story-panel",
  widget: ".story-panel > .group",
  label: ".value-heading > div > span:last-child",
  value: ".value-heading .readout",
  meter: ".value-body .relative.h-2",
  page: ".story-scroll",
  passage: ".story-reader article.story",
  reply: ".story-reader article.player",
  byline: ".story-reader article header",
  text: ".story-reader article .prose",
  form: ".story-input form",
  send: ".story-input button",
};
const colors: Record<string, string> = {
  canvas: "--work-canvas",
  surface: "--work-surface",
  elevated: "--work-elevated",
  ink: "--work-text-primary",
  muted: "--work-text-secondary",
  accent: "--work-accent",
  soft: "--work-accent-soft",
  line: "--work-border",
};
const choices: Record<string, string[]> = {
  alignItems: ["center", "flex-start", "flex-end", "baseline"],
  justifyContent: ["flex-start", "center", "flex-end", "space-between"],
  flexDirection: ["row", "column", "row-reverse"],
  textAlign: ["left", "center", "right"],
  borderStyle: ["solid", "dashed", "dotted", "double", "none"],
  fontWeight: ["400", "500", "600", "700", "800"],
  fontFamily: ["mono", "serif", "sans"],
  fontStyle: ["italic", "normal"],
};
const ranges: Record<string, number[]> = {
  padding: [0, 32],
  paddingInline: [0, 42],
  paddingBlock: [0, 32],
  gap: [0, 28],
  borderWidth: [0, 5],
  borderLeftWidth: [0, 6],
  borderRightWidth: [0, 6],
  borderTopWidth: [0, 6],
  borderBottomWidth: [0, 6],
  borderRadius: [0, 40],
  letterSpacing: [-0.5, 4],
  lineHeight: [1.25, 2.4],
  fontSize: [12, 38],
  marginTop: [0, 40],
  marginBottom: [0, 40],
};
const record = (val: unknown): Record<string, unknown> =>
  val && typeof val === "object" && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {};

function rules(raw: unknown) {
  const out: DesignRules = {};
  for (const area of Object.keys(regions)) {
    const target: DesignRules[string] = {};
    for (const [key, v] of Object.entries(record(record(raw)[area]))) {
      if (typeof v === "string") {
        if (
          ["backgroundColor", "borderColor", "color"].includes(key) &&
          (Object.hasOwn(colors, v) || (v === "transparent" && key !== "color"))
        )
          target[key] = v;
        if (Object.hasOwn(choices, key) && choices[key].includes(v))
          target[key] = v;
        continue;
      }
      if (typeof v !== "number" || !Number.isFinite(v)) continue;
      if (key === "fontWeight" && choices.fontWeight.includes(String(v)))
        target[key] = v;
      if (key === "maxWidth" && ["passage", "reply", "form"].includes(area))
        target[key] = Math.min(1200, Math.max(300, v));
      if (key === "height" && area === "meter")
        target[key] = Math.min(18, Math.max(2, v));
      if (Object.hasOwn(ranges, key)) {
        const [min, max] = ranges[key];
        const text = area === "text" || area === "passage" || area === "reply";
        target[key] = Math.max(
          key === "fontSize" && text ? 15 : min,
          Math.min(key === "fontSize" && area !== "title" ? 21 : max, v),
        );
      }
    }
    // Keep paragraph and control contrast even if a model reverses the
    // semantic colour roles. Only the submit button is an inverted surface.
    if (area !== "send") {
      if (!["ink", "muted", "accent"].includes(String(target.color)))
        delete target.color;
      if (
        !["canvas", "surface", "soft", "elevated", "transparent"].includes(
          String(target.backgroundColor),
        )
      )
        delete target.backgroundColor;
    } else if (target.backgroundColor === "accent" || !target.backgroundColor) {
      if (target.color) target.color = "canvas";
    } else if (
      !["ink", "accent", "muted"].includes(String(target.backgroundColor))
    ) {
      target.color = "ink";
    } else {
      target.color = "canvas";
    }
    if (area === "form" || area === "panel") delete target.flexDirection;
    if (area === "send") {
      delete target.alignItems;
      delete target.justifyContent;
    }
    if (Object.keys(target).length) out[area] = target;
  }
  return out;
}
export function readComposition(input: unknown): Composition | undefined {
  const raw = record(input);
  const parts = Array.isArray(raw.header)
    ? raw.header
        .slice(0, 7)
        .filter(
          (s): s is string =>
            typeof s === "string" &&
            ["title", "turn", "first", "second", "emblem", "space"].includes(s),
        )
    : [];
  const paths = Array.isArray(raw.paths)
    ? raw.paths
        .slice(0, 6)
        .filter(
          (d): d is string =>
            typeof d === "string" &&
            d.length <= 480 &&
            /^[Mm][MmZzLlHhVvCcSsQqTtAa0-9., +\-]+$/.test(d),
        )
    : [];
  const styles = rules(raw.styles),
    mobile = rules(raw.mobile);
  if (
    !parts.length &&
    !Object.keys(styles).length &&
    !paths.length &&
    raw.input !== "inline" &&
    raw.input !== "docked"
  )
    return;
  if (!parts.includes("title")) parts.unshift("title");
  return {
    header: [...new Set(parts)],
    paths,
    styles,
    mobile,
    input: raw.input === "inline" ? "inline" : "docked",
    panel: raw.panel === "drawer" ? "drawer" : "split",
    byline:
      raw.byline === "none" || raw.byline === "index" ? raw.byline : "speaker",
  };
}

// Revalidate before rendering, even if the source is a saved local file.
export function compositionCSS(id: string, input: Composition) {
  const c = readComposition(input);
  if (!c || !/^[a-zA-Z0-9_-]+$/.test(id)) return "";
  const compile = (map: DesignRules) =>
    Object.entries(map)
      .map(([area, props]) => {
        const body = Object.entries(props)
          .map(([key, value]) => {
            const prop = key.replace(/[A-Z]/g, (v) => "-" + v.toLowerCase());
            const css =
              typeof value === "number"
                ? String(value) +
                  (["fontWeight", "lineHeight"].includes(key) ? "" : "px")
                : Object.hasOwn(colors, value)
                  ? "var(" + colors[value] + ")"
                  : key === "fontFamily"
                    ? value === "mono"
                      ? "var(--work-mono-font)"
                      : value === "serif"
                        ? "Georgia,'Island Reading',serif"
                        : "system-ui,sans-serif"
                    : value;
            return prop + ":" + css + "!important";
          })
          .join(";");
        return (
          "#" +
          id +
          " " +
          regions[area as keyof typeof regions] +
          "{" +
          body +
          "}"
        );
      })
      .join("");
  return (
    compile(c.styles) +
    "@container work (max-width:680px){" +
    compile(c.mobile) +
    "}"
  );
}

export const compositionContract = [
  "composition 是你为本次作品独立创作的界面，必须提供。header 是按显示次序排列的数组，元素只能是 title(必须)、emblem、space(弹性空白)、turn、first、second(前两项状态实时值)。",
  "panel: split(常驻) 或 drawer(按需展开)。input: inline(跟随最后一句) 或 docked(固定底部)。byline: speaker/index/none。paths 是你创作的线稿标志，0-6 条 SVG 路径 d，坐标 0 到 64，线宽 2，无填充，不含标签。",
  "styles 是对象，每个区域对应一组独立的样式属性。mobile 同格式，仅写窄屏差异。可用区域 " +
    Object.keys(regions).join("、") +
    "。",
  "属性为 camelCase，数值直接写数字不写单位。color/backgroundColor/borderColor 使用 " +
    Object.keys(colors).join("/") +
    "。其他属性与范围 " +
    JSON.stringify(ranges) +
    "，另有 meter.height(2-18)、passage/reply/form.maxWidth(300-1200)。枚举 " +
    JSON.stringify(choices) +
    "。正文至少15，文字用 ink/muted/accent，背景用 canvas/surface/elevated/soft，不要同色。",
  "格式示意 " +
    JSON.stringify({
      header: ["emblem", "title", "space", "turn"],
      panel: "split",
      input: "docked",
      byline: "speaker",
      paths: [],
      styles: {
        title: { fontSize: 22 },
        widget: { borderWidth: 0, borderBottomWidth: 1 },
      },
      mobile: { title: { fontSize: 17 } },
    }),
].join("\n");

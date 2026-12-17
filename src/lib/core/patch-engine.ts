import type {
  PanelStructureLayer,
  PanelWidget,
  PatchDiffEntry,
  PatchOperation,
  PatchProposal,
  Schema08StateDefinition,
  SkinLayer,
  StateLayer,
  WorkVersionSnapshot,
} from "@/types/work";

function deepClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

const NAMED_HEX_COLORS: Record<string, string> = {
  yellow: "#EAB308",
  gold: "#EAB308",
  amber: "#D97706",
  lemon: "#FACC15",
  red: "#DC2626",
  crimson: "#B91C1C",
  scarlet: "#DC2626",
  orange: "#EA580C",
  green: "#16A34A",
  emerald: "#10B981",
  lime: "#65A30D",
  teal: "#0D9488",
  cyan: "#0891B2",
  aqua: "#06B6D4",
  blue: "#2563EB",
  sky: "#0284C7",
  navy: "#1D4ED8",
  indigo: "#4F46E5",
  purple: "#9333EA",
  violet: "#7C3AED",
  magenta: "#C026D3",
  pink: "#DB2777",
  rose: "#E11D48",
  white: "#F8FAFC",
  black: "#111827",
  gray: "#6B7280",
  grey: "#6B7280",
  silver: "#9CA3AF",
  brown: "#92400E",
  黄色: "#EAB308",
  金黄: "#EAB308",
  金色: "#D97706",
  明黄: "#FACC15",
  淡黄: "#FDE047",
  琥珀色: "#D97706",
  红色: "#DC2626",
  朱红: "#B91C1C",
  深红: "#991B1B",
  橙色: "#EA580C",
  橘色: "#EA580C",
  绿色: "#16A34A",
  翠绿: "#10B981",
  青色: "#0D9488",
  蓝色: "#2563EB",
  天蓝: "#0284C7",
  深蓝: "#1D4ED8",
  靛蓝: "#4F46E5",
  紫色: "#9333EA",
  粉色: "#DB2777",
  玫红: "#E11D48",
  白色: "#F8FAFC",
  黑色: "#111827",
  灰色: "#6B7280",
  棕色: "#92400E",
};

export function normalizeHexColor(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (!s) return null;

  if (/^#[a-f0-9]{6}$/i.test(s)) return s.toUpperCase();
  if (/^#[a-f0-9]{3}$/i.test(s)) {
    const [, r, g, b] = s;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  if (/^#[a-f0-9]{8}$/i.test(s)) {
    return s.slice(0, 7).toUpperCase();
  }
  const rgb = s.match(
    /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*[\d.]+)?\s*\)$/i,
  );
  if (rgb) {
    const parts = [rgb[1], rgb[2], rgb[3]].map((n) =>
      Math.min(255, Math.max(0, Number(n)))
        .toString(16)
        .padStart(2, "0"),
    );
    return `#${parts.join("")}`.toUpperCase();
  }

  const lower = s.toLowerCase();
  if (Object.hasOwn(NAMED_HEX_COLORS, lower)) return NAMED_HEX_COLORS[lower];
  if (Object.hasOwn(NAMED_HEX_COLORS, s)) return NAMED_HEX_COLORS[s];
  for (const [k, hex] of Object.entries(NAMED_HEX_COLORS)) {
    if (k.length >= 2 && (lower === k || s.includes(k))) return hex;
  }
  return null;
}

const VALID_DISPLAY_TYPES = new Set([
  "progress-bar",
  "hearts",
  "battery",
  "number-badge",
  "tag",
  "boolean-pill",
  "inventory-grid",
  "timeline",
  "stat-card",
]);

const DISPLAY_TYPE_ALIASES: Record<string, string> = {
  progress: "progress-bar",
  progressbar: "progress-bar",
  progress_bar: "progress-bar",
  bar: "progress-bar",
  进度条: "progress-bar",
  heart: "hearts",
  心形: "hearts",
  batteries: "battery",
  电池: "battery",
  电池格: "battery",
  badge: "number-badge",
  number: "number-badge",
  number_badge: "number-badge",
  pill: "boolean-pill",
  boolean: "boolean-pill",
  boolean_pill: "boolean-pill",
  grid: "inventory-grid",
  inventory: "inventory-grid",
  inventory_grid: "inventory-grid",
  card: "stat-card",
  stat_card: "stat-card",
};

const COLOR_ALIAS_KEYS = new Set([
  "accentOverride",
  "color",
  "barColor",
  "fillColor",
  "progressColor",
  "accentColor",
  "accent",
  "themeColor",
  "primaryColor",
  "foreground",
  "stroke",
  "tint",
]);

const WIDGET_CONFIG_KEYS = new Set([
  "maxIcons",
  "showNumericValue",
  "columns",
  "emphasis",
  "accentOverride",
  "icon",
]);

const LAYOUT_KEYS = new Set([
  "desktopMode",
  "mobileMode",
  "panelWidth",
  "density",
]);

const CHAT_CHROME_KEYS = new Set([
  "messageStyle",
  "showAvatar",
  "showTurnCounter",
  "showQuickHints",
]);

function coerceNumber(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string") {
    const m = raw.trim().match(/^-?\d+(?:\.\d+)?/);
    if (m) {
      const n = Number(m[0]);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

function normalizeDisplayType(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().toLowerCase();
  if (VALID_DISPLAY_TYPES.has(s)) return s;
  if (Object.hasOwn(DISPLAY_TYPE_ALIASES, s)) return DISPLAY_TYPE_ALIASES[s];
  if (Object.hasOwn(DISPLAY_TYPE_ALIASES, raw.trim()))
    return DISPLAY_TYPE_ALIASES[raw.trim()];
  return null;
}

export function normalizePatchOperation(
  rawOperation: PatchOperation,
  context: {
    panelLayer: PanelStructureLayer;
    stateDefinitions?: Record<string, Schema08StateDefinition>;
    selectedWidgetId?: string;
  },
): PatchOperation {
  const op: PatchOperation = deepClone(rawOperation);
  if (!op.changes || typeof op.changes !== "object" || Array.isArray(op.changes)) {
    return op;
  }

  const resolveWidgetId = (candidate?: string): string | undefined => {
    if (!candidate) return undefined;
    const exact = context.panelLayer.widgets.find((w) => w.id === candidate);
    if (exact) return exact.id;
    const byKeyOrTitle = context.panelLayer.widgets.find(
      (w) => w.stateKey === candidate || w.title === candidate,
    );
    return byKeyOrTitle?.id ?? candidate;
  };

  if (op.targetWidgetId) {
    op.targetWidgetId = resolveWidgetId(op.targetWidgetId);
  }

  // If the user explicitly locked a widget, redirect accidental skin/palette color patches to that widget.
  if (context.selectedWidgetId) {
    const lockedId = resolveWidgetId(context.selectedWidgetId);
    if (op.layer === "skin") {
      const palette =
        op.changes.palette &&
        typeof op.changes.palette === "object" &&
        !Array.isArray(op.changes.palette)
          ? (op.changes.palette as Record<string, unknown>)
          : undefined;
      const candidateColor =
        palette?.accent ??
        palette?.warning ??
        palette?.positive ??
        palette?.danger ??
        op.changes.accent ??
        op.changes.color;
      const hex = normalizeHexColor(candidateColor);
      if (hex) {
        const dt = normalizeDisplayType(op.changes.displayType);
        op.layer = "panel";
        op.targetWidgetId = lockedId;
        op.changes = {
          ...(dt ? { displayType: dt } : {}),
          config: { accentOverride: hex },
        };
      }
    } else if (
      op.layer === "panel" &&
      !op.targetWidgetId &&
      !op.changes.layout &&
      !op.changes.chatChrome
    ) {
      op.targetWidgetId = lockedId;
    }
  }

  if (op.layer === "panel" && op.targetWidgetId) {
    const nextChanges: Record<string, unknown> = {};
    const nextConfig: Record<string, unknown> = {};

    const absorbConfigEntry = (k: string, v: unknown) => {
      if (v === undefined || v === null) return;
      if (COLOR_ALIAS_KEYS.has(k)) {
        const hex = normalizeHexColor(v);
        if (hex) nextConfig.accentOverride = hex;
        return;
      }
      if (k === "maxIcons") {
        const n = coerceNumber(v);
        if (n !== null) nextConfig.maxIcons = Math.min(Math.max(Math.round(n), 3), 12);
        return;
      }
      if (k === "columns") {
        const n = coerceNumber(v);
        if (n !== null) nextConfig.columns = Math.min(Math.max(Math.round(n), 1), 3);
        return;
      }
      if (k === "showNumericValue") {
        if (typeof v === "boolean") nextConfig.showNumericValue = v;
        else if (v === "true" || v === "false") nextConfig.showNumericValue = v === "true";
        return;
      }
      if (k === "emphasis" && typeof v === "string") {
        const e = v.trim().toLowerCase();
        if (["normal", "highlight", "subtle"].includes(e)) nextConfig.emphasis = e;
        else if (["highlighted", "strong", "bold", "high"].includes(e))
          nextConfig.emphasis = "highlight";
        else if (["muted", "dim", "low", "soft"].includes(e))
          nextConfig.emphasis = "subtle";
        else if (["default", "medium"].includes(e)) nextConfig.emphasis = "normal";
        return;
      }
      if (k === "icon" && typeof v === "string" && v.trim()) {
        nextConfig.icon = v.trim();
      }
    };

    for (const [k, v] of Object.entries(op.changes)) {
      if (v === undefined || v === null) continue;
      if (k === "id" || k === "stateKey" || k === "designedDisplay") continue;
      if (k === "config" && typeof v === "object" && !Array.isArray(v)) {
        for (const [ck, cv] of Object.entries(v as Record<string, unknown>)) {
          absorbConfigEntry(ck, cv);
        }
        continue;
      }
      if (WIDGET_CONFIG_KEYS.has(k) || COLOR_ALIAS_KEYS.has(k)) {
        absorbConfigEntry(k, v);
        continue;
      }
      if (k === "displayType") {
        const dt = normalizeDisplayType(v);
        nextChanges.displayType = dt ?? v;
        continue;
      }
      if (k === "slot" && typeof v === "string") {
        const sl = v.trim().toLowerCase();
        nextChanges.slot =
          sl === "top" || sl === "topbar" || sl === "header"
            ? "top-bar"
            : sl === "side"
              ? "sidebar"
              : sl;
        continue;
      }
      if (k === "visible") {
        if (typeof v === "boolean") nextChanges.visible = v;
        else if (v === "true" || v === "false") nextChanges.visible = v === "true";
        continue;
      }
      if (k === "order") {
        const n = coerceNumber(v);
        if (n !== null) nextChanges.order = Math.round(n);
        continue;
      }
      if (k === "title" && typeof v === "string") {
        nextChanges.title = v.trim();
      }
    }

    if (Object.keys(nextConfig).length > 0) {
      nextChanges.config = nextConfig;
    }
    if (Object.keys(nextChanges).length > 0) {
      op.changes = nextChanges;
    }
    return op;
  }

  if (op.layer === "panel" && !op.targetWidgetId) {
    const nextChanges: Record<string, unknown> = {};
    const layoutObj: Record<string, unknown> = {};
    const chromeObj: Record<string, unknown> = {};

    const absorbLayout = (k: string, v: unknown) => {
      if (v === undefined || v === null || !LAYOUT_KEYS.has(k)) return;
      if (k === "panelWidth") {
        const n = coerceNumber(v);
        if (n !== null) layoutObj.panelWidth = Math.min(Math.max(Math.round(n), 220), 440);
      } else if (typeof v === "string") {
        layoutObj[k] = v.trim();
      }
    };
    const absorbChrome = (k: string, v: unknown) => {
      if (v === undefined || v === null || !CHAT_CHROME_KEYS.has(k)) return;
      if (k === "messageStyle" && typeof v === "string") {
        chromeObj.messageStyle = v.trim();
      } else if (typeof v === "boolean") {
        chromeObj[k] = v;
      }
    };

    for (const [k, v] of Object.entries(op.changes)) {
      if (k === "layout" && v && typeof v === "object" && !Array.isArray(v)) {
        for (const [lk, lv] of Object.entries(v as Record<string, unknown>))
          absorbLayout(lk, lv);
      } else if (
        k === "chatChrome" &&
        v &&
        typeof v === "object" &&
        !Array.isArray(v)
      ) {
        for (const [ck, cv] of Object.entries(v as Record<string, unknown>))
          absorbChrome(ck, cv);
      } else if (LAYOUT_KEYS.has(k)) {
        absorbLayout(k, v);
      } else if (CHAT_CHROME_KEYS.has(k)) {
        absorbChrome(k, v);
      }
    }
    if (Object.keys(layoutObj).length > 0) nextChanges.layout = layoutObj;
    if (Object.keys(chromeObj).length > 0) nextChanges.chatChrome = chromeObj;
    if (Object.keys(nextChanges).length > 0) op.changes = nextChanges;
    return op;
  }

  if (op.layer === "skin") {
    const nextChanges: Record<string, unknown> = {};
    for (const [group, val] of Object.entries(op.changes)) {
      if (!val || typeof val !== "object" || Array.isArray(val)) continue;
      if (!["palette", "typography", "shape", "decoration", "motion"].includes(group))
        continue;
      const cleanGroup: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        if (v === undefined || v === null) continue;
        const path = `${group}.${k}`;
        if (!Object.hasOwn(FIELD_LABELS, path)) continue;
        if (group === "palette") {
          const hex = normalizeHexColor(v);
          if (hex) cleanGroup[k] = hex;
        } else if (path === "typography.baseSizePx" || path === "motion.valueTransitionMs") {
          const n = coerceNumber(v);
          if (n !== null) cleanGroup[k] = Math.round(n);
        } else if (group === "shape") {
          cleanGroup[k] = typeof v === "number" ? `${v}px` : String(v).trim();
        } else if (path === "motion.highlightFlash") {
          if (typeof v === "boolean") cleanGroup[k] = v;
        } else if (typeof v === "string") {
          cleanGroup[k] = v.trim();
        }
      }
      if (Object.keys(cleanGroup).length > 0) nextChanges[group] = cleanGroup;
    }
    if (Object.keys(nextChanges).length > 0) op.changes = nextChanges;
    return op;
  }

  if (op.layer === "state-definition" && op.targetStateKey && context.stateDefinitions) {
    if (!Object.hasOwn(context.stateDefinitions, op.targetStateKey)) {
      const matched = Object.entries(context.stateDefinitions).find(
        ([, def]) => def.label === op.targetStateKey,
      );
      if (matched) op.targetStateKey = matched[0];
    }
  }

  return op;
}

const FIELD_LABELS: Record<string, string> = {
  title: "组件标题",
  displayType: "展示形式",
  slot: "所在区域",
  visible: "是否显示",
  order: "排序位置",
  "config.maxIcons": "图标上限数量",
  "config.showNumericValue": "显示数值文本",
  "config.columns": "网格列数",
  "config.emphasis": "视觉强调级别",
  "config.accentOverride": "局部强调色",
  "config.icon": "组件图标",
  "layout.desktopMode": "桌面端布局",
  "layout.mobileMode": "手机端布局",
  "layout.panelWidth": "面板宽度",
  "layout.density": "排版密度",
  "chatChrome.messageStyle": "对话卡片样式",
  "chatChrome.showAvatar": "显示角色头像",
  "chatChrome.showTurnCounter": "显示回合计数",
  "chatChrome.showQuickHints": "显示快捷提示",
  "palette.canvasBg": "画布背景色",
  "palette.surfaceBg": "面板卡片底色",
  "palette.elevatedBg": "浮层背景色",
  "palette.border": "边框线条色",
  "palette.textPrimary": "主文字色",
  "palette.textSecondary": "次级文字色",
  "palette.accent": "主强调色",
  "palette.positive": "增长提示色",
  "palette.warning": "提醒色",
  "palette.danger": "下降提示色",
  "typography.monoFont": "数字字体",
  "palette.accentSoft": "强调浅底色",
  "shape.cardRadius": "卡片圆角",
  "shape.pillRadius": "胶囊圆角",
  "shape.borderWidth": "边框线宽",
  "decoration.pattern": "纸面/底纹材质",
  "decoration.shadowStyle": "阴影风格",
  "decoration.headerOrnament": "标题装饰元素",
  "typography.displayFont": "标题字体",
  "typography.bodyFont": "正文字体",
  "typography.baseSizePx": "基础字号",
  "motion.valueTransitionMs": "数值过渡时长(ms)",
  "motion.highlightFlash": "变动高亮提示",
  label: "状态项名称",
};

const displayNames: Record<string, string> = {
  "progress-bar": "进度条",
  "number-badge": "数字徽章",
  hearts: "心形计数",
  battery: "电池格",
  tag: "标签",
  "boolean-pill": "是非标记",
  "inventory-grid": "物品网格",
  timeline: "时间轴",
  "stat-card": "文本卡",
  "left-panel": "左侧",
  "right-panel": "右侧",
  "top-hud": "顶部",
  "top-bar": "顶栏",
  sidebar: "侧栏",
  drawer: "抽屉",
  "novel-card": "章节",
  bubble: "对话气泡",
  "terminal-log": "通讯记录",
  normal: "普通",
  highlight: "突出",
  subtle: "淡化",
  compact: "紧凑",
  comfortable: "适中",
  spacious: "宽松",
  none: "无",
  "parchment-grain": "羊皮纸",
  "ink-wash": "水墨",
  "crt-scanline": "扫描线",
  "grid-tech": "网格",
  "halftone-dots": "印刷网点",
  soft: "柔和",
  crisp: "硬边",
  glow: "发光",
  flat: "无阴影",
  "gold-rule": "金线",
  "seal-stamp": "印章",
  "cyber-brackets": "角标",
  "tape-strip": "胶带",
};
function formatDiffVal(v: unknown, path: string): string {
  if (
    typeof v === "string" &&
    !["label", "title"].includes(path) &&
    Object.hasOwn(displayNames, v)
  )
    return displayNames[v];
  if (v === undefined) return "未设置";
  if (v === null) return "空";
  if (typeof v === "boolean") return v ? "开启" : "关闭";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

function collectDiffs(
  beforeObj: Record<string, unknown>,
  changes: Record<string, unknown>,
  prefix = "",
): PatchDiffEntry[] {
  const diffs: PatchDiffEntry[] = [];

  for (const [k, nextVal] of Object.entries(changes)) {
    const path = prefix ? `${prefix}.${k}` : k;
    const prevVal = beforeObj?.[k];

    if (
      nextVal &&
      typeof nextVal === "object" &&
      !Array.isArray(nextVal) &&
      prevVal &&
      typeof prevVal === "object" &&
      !Array.isArray(prevVal)
    ) {
      diffs.push(
        ...collectDiffs(
          prevVal as Record<string, unknown>,
          nextVal as Record<string, unknown>,
          path,
        ),
      );
    } else if (JSON.stringify(prevVal) !== JSON.stringify(nextVal)) {
      diffs.push({
        path,
        label: FIELD_LABELS[path] ?? "外观",
        before: formatDiffVal(prevVal, path),
        after: formatDiffVal(nextVal, path),
      });
    }
  }

  return diffs;
}

function mergeNested(
  base: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const out = deepClone(base);
  for (const [k, v] of Object.entries(patch)) {
    if (
      v &&
      typeof v === "object" &&
      !Array.isArray(v) &&
      out[k] &&
      typeof out[k] === "object" &&
      !Array.isArray(out[k])
    ) {
      out[k] = mergeNested(
        out[k] as Record<string, unknown>,
        v as Record<string, unknown>,
      );
    } else {
      out[k] = deepClone(v);
    }
  }
  return out;
}

// ============================================================================
// Build Atomic Patch Proposal (Preview BEFORE Applying)
// ============================================================================

export function buildPatchProposal(params: {
  instruction: string;
  summary: string;
  operation: PatchOperation;
  stateLayer: StateLayer;
  panelLayer: PanelStructureLayer;
  skinLayer: SkinLayer;
}): PatchProposal {
  const { instruction, summary, stateLayer, panelLayer, skinLayer } = params;
  const operation = normalizePatchOperation(params.operation, {
    panelLayer,
    stateDefinitions: stateLayer.state.definitions,
  });
  const totalWidgets = panelLayer.widgets.length;
  const fields =
    operation.layer === "panel"
      ? operation.targetWidgetId
        ? ["title", "visible", "order", "slot", "config", "displayType"]
        : ["layout", "chatChrome"]
      : operation.layer === "skin"
        ? ["palette", "typography", "decoration", "motion", "shape"]
        : ["label"];
  if (!Object.keys(operation.changes).every((key) => fields.includes(key)))
    throw new Error("修改中包含无关内容。");
  if (
    operation.layer === "state-definition" &&
    (!operation.targetStateKey ||
      !Object.hasOwn(stateLayer.state.definitions, operation.targetStateKey))
  )
    throw new Error("找不到此状态。");
  // Validate the data used by both the preview and the final renderer.
  const validateFields = (changes: Record<string, unknown>, prefix = "") => {
    for (const [key, value] of Object.entries(changes)) {
      const path = prefix ? prefix + "." + key : key;
      if (
        !prefix &&
        [
          "config",
          "layout",
          "chatChrome",
          "palette",
          "typography",
          "shape",
          "decoration",
          "motion",
        ].includes(key) &&
        value &&
        typeof value === "object" &&
        !Array.isArray(value)
      ) {
        validateFields(value as Record<string, unknown>, key);
        continue;
      }
      if (
        !Object.hasOwn(FIELD_LABELS, path) ||
        !["string", "number", "boolean"].includes(typeof value)
      )
        throw new Error("修改格式不正确。");
      if (
        (path === "title" || path === "label") &&
        (typeof value !== "string" ||
          !value.trim() ||
          /schema|agent|json|[<>{}]/i.test(value))
      )
        throw new Error("请输入名称。");
      if (
        path === "displayType" &&
        ![
          "progress-bar",
          "hearts",
          "battery",
          "number-badge",
          "tag",
          "boolean-pill",
          "inventory-grid",
          "timeline",
          "stat-card",
        ].includes(String(value))
      )
        throw new Error("展示形式不可用。");
      if (
        path === "layout.desktopMode" &&
        !["top-hud", "left-panel", "right-panel"].includes(String(value))
      )
        throw new Error("布局不可用。");
      if (
        (prefix === "palette" || path === "config.accentOverride") &&
        !/^#[a-f0-9]{6}$/i.test(String(value))
      )
        throw new Error("颜色不可用。");
    }
  };
  validateFields(operation.changes);
  let diffs: PatchDiffEntry[] = [];
  let targetDescription = "";
  let zeroSideEffectNote = "";

  if (operation.layer === "panel") {
    if (operation.targetWidgetId) {
      const widget = panelLayer.widgets.find(
        (w) => w.id === operation.targetWidgetId,
      );
      if (!widget) {
        throw new Error(`找不到目标组件: ${operation.targetWidgetId}`);
      }
      diffs = collectDiffs(
        widget as unknown as Record<string, unknown>,
        operation.changes,
      );
      targetDescription = `仅修改组件 [${widget.title} · #${widget.id}]`;
      zeroSideEffectNote = `其余 ${Math.max(
        0,
        totalWidgets - 1,
      )} 个组件、全局皮肤、当前对话记录及全部运行时数值 100% 保持不变`;
    } else {
      diffs = collectDiffs(
        {
          layout: panelLayer.layout,
          chatChrome: panelLayer.chatChrome,
        } as Record<string, unknown>,
        operation.changes,
      );
      targetDescription = "面板布局 / 对话栏结构";
      zeroSideEffectNote = `全部 ${totalWidgets} 个状态组件配置、皮肤配色与当前游玩数值 100% 保持不变`;
    }
  } else if (operation.layer === "skin") {
    diffs = collectDiffs(
      skinLayer as unknown as Record<string, unknown>,
      operation.changes,
    );
    targetDescription = `作品皮肤层 [${skinLayer.name}]`;
    zeroSideEffectNote = `面板结构、全部 ${totalWidgets} 个状态组件绑定、当前对话记录与运行时数值 100% 保持不变（且不污染工具界面）`;
  } else if (operation.layer === "state-definition") {
    const key = operation.targetStateKey;
    if (!key) {
      throw new Error("状态定义层修改缺少 targetStateKey");
    }
    const existing = stateLayer.state.definitions[key];
    if (existing) {
      diffs = collectDiffs(
        existing as unknown as Record<string, unknown>,
        operation.changes,
      );
      targetDescription = `状态定义 [${existing.label} · ${key}]`;
    } else {
      diffs = [
        {
          path: `definitions.${key}`,
          label: `新增状态定义 ${key}`,
          before: "无",
          after: String((operation.changes.label as string) || key),
        },
      ];
      targetDescription = `新增状态定义 [${key}]`;
    }
    zeroSideEffectNote =
      "已有状态项的当前运行时数值与全部对话记录 100% 保持不变";
  }

  return {
    id: `patch_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    instruction,
    summary: diffs.length
      ? (panelLayer.widgets.find((w) => w.id === operation.targetWidgetId)
          ?.title || (operation.layer === "skin" ? "外观" : "面板")) +
        " · " +
        diffs.map((d) => d.label + "改为" + d.after).join("，")
      : summary,
    layer: operation.layer,
    targetDescription,
    targetWidgetId: operation.targetWidgetId,
    targetStateKey: operation.targetStateKey,
    operation,
    diffs,
    zeroSideEffectNote,
    createdAt: Date.now(),
  };
}

// ============================================================================
// Apply Confirmed Patch with Strict Zero-Side-Effect Isolation
// ============================================================================

export function previewWidget(
  widget: PanelWidget,
  changes: PatchOperation["changes"],
): PanelWidget {
  const { id, stateKey, ...visual } = changes;
  return mergeNested(
    widget as unknown as Record<string, unknown>,
    visual,
  ) as unknown as PanelWidget;
}

export interface ApplyPatchResult {
  nextStateLayer: StateLayer;
  nextPanelLayer: PanelStructureLayer;
  nextSkinLayer: SkinLayer;
  newSnapshot: WorkVersionSnapshot;
}

export function applyConfirmedPatch(params: {
  proposal: PatchProposal;
  stateLayer: StateLayer;
  panelLayer: PanelStructureLayer;
  skinLayer: SkinLayer;
  nextVersionNumber: number;
}): ApplyPatchResult {
  const { proposal, stateLayer, panelLayer, skinLayer, nextVersionNumber } =
    params;
  const op = proposal.operation;

  // CRITICAL: Runtime values & auditLog are preserved verbatim!
  const preservedRuntime = deepClone(stateLayer.runtime);

  let nextStateLayer: StateLayer = deepClone(stateLayer);
  let nextPanelLayer: PanelStructureLayer = deepClone(panelLayer);
  let nextSkinLayer: SkinLayer = deepClone(skinLayer);

  if (op.layer === "panel") {
    if (op.targetWidgetId) {
      let found = false;
      nextPanelLayer.widgets = nextPanelLayer.widgets.map(
        (widget): PanelWidget => {
          if (widget.id !== op.targetWidgetId) {
            return widget; // Untouched
          }
          found = true;
          return previewWidget(widget, op.changes);
        },
      );
      if (!found) {
        throw new Error(`应用修改失败：未找到组件 ${op.targetWidgetId}`);
      }
    } else {
      if (op.changes.layout && typeof op.changes.layout === "object") {
        nextPanelLayer.layout = mergeNested(
          nextPanelLayer.layout as unknown as Record<string, unknown>,
          op.changes.layout as Record<string, unknown>,
        ) as unknown as PanelStructureLayer["layout"];
      }
      if (op.changes.chatChrome && typeof op.changes.chatChrome === "object") {
        nextPanelLayer.chatChrome = mergeNested(
          nextPanelLayer.chatChrome as unknown as Record<string, unknown>,
          op.changes.chatChrome as Record<string, unknown>,
        ) as unknown as PanelStructureLayer["chatChrome"];
      }
    }
  } else if (op.layer === "skin") {
    const allowedSkinKeys = new Set([
      "name",
      "rationale",
      "palette",
      "typography",
      "shape",
      "decoration",
      "motion",
    ]);
    const filtered: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(op.changes)) {
      if (allowedSkinKeys.has(k)) filtered[k] = v;
    }
    nextSkinLayer = mergeNested(
      nextSkinLayer as unknown as Record<string, unknown>,
      filtered,
    ) as unknown as SkinLayer;
  } else if (op.layer === "state-definition" && op.targetStateKey) {
    const key = op.targetStateKey;
    const existing = nextStateLayer.state.definitions[key];
    if (existing) {
      nextStateLayer.state.definitions[key] = mergeNested(
        existing as unknown as Record<string, unknown>,
        op.changes,
      ) as unknown as Schema08StateDefinition;
    } else {
      const created = op.changes as unknown as Schema08StateDefinition;
      nextStateLayer.state.definitions[key] = created;
      if (!(key in preservedRuntime.values) && created.initial) {
        preservedRuntime.values[key] = deepClone(created.initial.literal);
      }
    }
  }

  // Re-assert runtime values untouched
  nextStateLayer.runtime = preservedRuntime;

  const newSnapshot: WorkVersionSnapshot = {
    version: nextVersionNumber,
    id: `v${nextVersionNumber}_${Date.now()}`,
    summary: proposal.summary || proposal.instruction.slice(0, 28),
    createdAt: Date.now(),
    stateDefinitions: deepClone(nextStateLayer.state.definitions),
    actions: deepClone(nextStateLayer.actions),
    panelLayer: deepClone(nextPanelLayer),
    skinLayer: deepClone(nextSkinLayer),
  };

  return {
    nextStateLayer,
    nextPanelLayer,
    nextSkinLayer,
    newSnapshot,
  };
}

// ============================================================================
// Rollback to Any Historical Version (Strictly Preserving Runtime Values!)
// ============================================================================

export function rollbackToVersionSnapshot(params: {
  snapshot: WorkVersionSnapshot;
  currentStateLayer: StateLayer;
}): {
  nextStateLayer: StateLayer;
  nextPanelLayer: PanelStructureLayer;
  nextSkinLayer: SkinLayer;
} {
  const { snapshot, currentStateLayer } = params;

  const nextStateLayer: StateLayer = {
    schemaVersion: "0.8",
    state: {
      definitions: deepClone(snapshot.stateDefinitions),
    },
    actions: deepClone(snapshot.actions),
    // CRITICAL: Preserve current live playtest values, turn counter, and audit log!
    runtime: deepClone(currentStateLayer.runtime),
  };

  // Ensure any definition restored by rollback that was missing in runtime has its initial fallback
  for (const [k, def] of Object.entries(nextStateLayer.state.definitions)) {
    if (!(k in nextStateLayer.runtime.values)) {
      nextStateLayer.runtime.values[k] = deepClone(def.initial.literal);
    }
  }

  return {
    nextStateLayer,
    nextPanelLayer: deepClone(snapshot.panelLayer),
    nextSkinLayer: deepClone(snapshot.skinLayer),
  };
}

export function createInitialVersionSnapshot(
  stateLayer: StateLayer,
  panelLayer: PanelStructureLayer,
  skinLayer: SkinLayer,
  summary = "初始生成",
): WorkVersionSnapshot {
  return {
    version: 1,
    id: `v1_${Date.now()}`,
    summary,
    createdAt: Date.now(),
    stateDefinitions: deepClone(stateLayer.state.definitions),
    actions: deepClone(stateLayer.actions),
    panelLayer: deepClone(panelLayer),
    skinLayer: deepClone(skinLayer),
  };
}

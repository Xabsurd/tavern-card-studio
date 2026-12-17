import { applyLocalLook } from "./local-compositions";
import type {
  PanelStructureLayer,
  PanelWidget,
  SkinLayer,
  StateLayer,
  StyleDirectionOption,
  WidgetDisplayType,
  WorldviewSummary,
} from "@/types/work";

// ============================================================================
// Anti-AI-Slop Design Skill Knowledge Module (Architectural, NOT hardcoded to 2 cards)
// Injected into Style Direction Agent & Local Patch Agent prompts
// ============================================================================

export const ANTI_AI_SLOP_DESIGN_SKILL_PROMPT = `
你是一位拥有出版物、独立游戏 UI 与瑞士平面设计背景的界面艺术总监。你必须严格遵守以下「反 AI 味」设计纪律：

1. 【严禁廉价 AI Slop 黑名单】
   - 绝对禁止紫蓝/粉紫霓虹渐变背景、廉价发光毛玻璃 (glassmorphism + shadow-lg + purple glow)。
   - 绝对禁止所有卡片千篇一律使用超大圆角 (rounded-2xl) 与厚重模糊阴影。
   - 绝对禁止用五颜六色的彩虹胶囊标签堆满面板。

2. 【色板 60-30-10 纪律与 WCAG AA+ 可读性】
   - 60% 主画布底色 (canvasBg)：沉静耐看，低饱和度（如宣纸暖白 #F4EFE4、深炭墨黑 #121417、旧羊皮纸 #EFE8D8、冷雾灰 #F2F4F6、深夜藏青 #11151C）。
   - 30% 层级表面与 1px 精细分割线 (surfaceBg / elevatedBg / border)：通过极微妙的明度差和 1px hairline 边框建立层级，而不是重阴影。
   - 10% 唯一核心强调色 (accent)：全站只选 1 个克制、高辨识度的主强调色（如朱砂 #A93226、青瓷玉 #2C6E63、琥珀金 #B3822B、战术青 #2E8B99、信号红 #C93B2B、学院靛 #274C77），配合极浅的 accentSoft 底色。
   - 文字主色 textPrimary 与 surfaceBg 的对比度必须达到 WCAG AA+ 以上（深底配浅暖白，浅底配深墨灰）。

3. 【5 维差异化美学协同（确保不同题材作品判若两人）】
   - 东方古风/仙侠/武侠：宋体/楷体衬线标题 + 宣纸/水墨底纹 (ink-wash / parchment-grain) + 朱砂印章装饰 (seal-stamp) + 细线方角 (2px~6px) + 典籍留白。
   - 现代学院/都市智斗/轻科幻：瑞士编辑网格 (Swiss Editorial) + 冷静无衬线/等宽编号索引 + 精密坐标底纹 (grid-tech) + 锐利微圆角 (2px~4px) + 高密度情报面板。
   - 赛博朋克/硬科幻/悬疑调查：深石墨或暗磁带底色 + 等宽终端字体 + CRT 微扫描线 (crt-scanline) + 战术角标 (cyber-brackets) + 高对比信号色。
   - 西式奇幻/中世纪/典籍冒险：羊皮纸纹理 (parchment-grain) + 典籍衬线字体 + 细金双线分隔 (gold-rule) + 温润暗金强调色。
   - 校园日常/青春手账/都市温情：手账暖纸 + 网点纹理 (halftone-dots) + 胶带标签 (tape-strip) + 柔和圆角。

4. 【动效与排版克制】
   - 数值进度条与计数采用 320ms–420ms 平滑缓动过渡，变动时启用 highlightFlash，让玩家一眼捕捉变化但不刺眼。
   - 桌面端与 390×844 手机端保持同等高级的呼吸感与信息层级。
`.trim();

// ============================================================================
// Curated Architectural Archetypes (Dynamically selected & customized for ANY card)
// ============================================================================

export interface DesignArchetype {
  id: string;
  name: string;
  tagline: string;
  keywords: RegExp;
  suggestedDesktopMode: PanelStructureLayer["layout"]["desktopMode"];
  suggestedMessageStyle: PanelStructureLayer["chatChrome"]["messageStyle"];
  skin: SkinLayer;
}

export const DESIGN_ARCHETYPES: DesignArchetype[] = [
  {
    id: "ink-scroll",
    name: "山水长卷",
    tagline: "左栏 · 宋体章回",
    keywords: /修仙|仙侠|武侠|古风|玄幻|江湖|宗门|朝堂|剑|仙|灵气|王朝/,
    suggestedDesktopMode: "left-panel",
    suggestedMessageStyle: "novel-card",
    skin: {
      presetId: "ink-scroll",
      name: "山水长卷",
      rationale: "山水留白配上宋体正文，适合长篇叙事。",
      palette: {
        canvasBg: "#F3EFE4",
        surfaceBg: "#FAF7F0",
        elevatedBg: "#FFFFFF",
        border: "#DDD4C1",
        textPrimary: "#1E1B18",
        textSecondary: "#615A4F",
        accent: "#9E2A22",
        accentSoft: "#F3E3DF",
        positive: "#2E6A52",
        warning: "#A66E1E",
        danger: "#A82820",
      },
      typography: {
        displayFont:
          "Georgia, 'Songti SC', 'Island Reading', 'Noto Serif SC', serif",
        bodyFont:
          "Georgia, 'Songti SC', 'Island Reading', 'Noto Serif SC', serif",
        monoFont: "'Cascadia Code', 'SF Mono', Consolas, monospace",
        baseSizePx: 15,
      },
      shape: {
        cardRadius: "4px",
        pillRadius: "3px",
        borderWidth: "1px",
      },
      decoration: {
        pattern: "ink-wash",
        shadowStyle: "flat",
        headerOrnament: "seal-stamp",
      },
      motion: {
        valueTransitionMs: 380,
        highlightFlash: true,
      },
    },
  },
  {
    id: "celadon-jade",
    name: "青瓷小笺",
    tagline: "右栏 · 往来书信",
    keywords: /修仙|仙侠|古风|书院|医|药|山海|幽冥|志怪|山水/,
    suggestedDesktopMode: "right-panel",
    suggestedMessageStyle: "bubble",
    skin: {
      presetId: "celadon-jade",
      name: "青瓷小笺",
      rationale: "对白分列两侧，像翻阅两人往来的书信。",
      palette: {
        canvasBg: "#ECF1EE",
        surfaceBg: "#F6FAF8",
        elevatedBg: "#FFFFFF",
        border: "#CBD7D1",
        textPrimary: "#16211D",
        textSecondary: "#4F625B",
        accent: "#236257",
        accentSoft: "#DFEFEA",
        positive: "#256D4E",
        warning: "#9C6D1E",
        danger: "#A3362B",
      },
      typography: {
        displayFont:
          "Georgia, 'Songti SC', 'Island Reading', 'Noto Serif SC', serif",
        bodyFont:
          "Georgia, 'Songti SC', 'Island Reading', 'Noto Serif SC', serif",
        monoFont: "'Cascadia Code', 'SF Mono', Consolas, monospace",
        baseSizePx: 15,
      },
      shape: {
        cardRadius: "6px",
        pillRadius: "4px",
        borderWidth: "1px",
      },
      decoration: {
        pattern: "parchment-grain",
        shadowStyle: "crisp",
        headerOrnament: "gold-rule",
      },
      motion: {
        valueTransitionMs: 360,
        highlightFlash: true,
      },
    },
  },
  {
    id: "cinnabar-night",
    name: "玄金星盘",
    tagline: "顶栏 · 星图纪事",
    keywords: /修仙|魔道|玄幻|暗黑|诡秘|宫廷|帝国|克苏鲁/,
    suggestedDesktopMode: "top-hud",
    suggestedMessageStyle: "novel-card",
    skin: {
      presetId: "cinnabar-night",
      name: "玄金星盘",
      rationale: "属性并排悬于篇首，正文居中，适合追踪多项变化。",
      palette: {
        canvasBg: "#141311",
        surfaceBg: "#1C1A17",
        elevatedBg: "#24211D",
        border: "#342F28",
        textPrimary: "#EFEAE0",
        textSecondary: "#A2998A",
        accent: "#C89B4B",
        accentSoft: "#2C2418",
        positive: "#5FA37D",
        warning: "#D49B3E",
        danger: "#C95246",
      },
      typography: {
        displayFont:
          "Georgia, 'Songti SC', 'Island Reading', 'Noto Serif SC', serif",
        bodyFont:
          "Georgia, 'Songti SC', 'Island Reading', 'Noto Serif SC', serif",
        monoFont: "'Cascadia Code', 'SF Mono', Consolas, monospace",
        baseSizePx: 15,
      },
      shape: {
        cardRadius: "4px",
        pillRadius: "3px",
        borderWidth: "1px",
      },
      decoration: {
        pattern: "ink-wash",
        shadowStyle: "flat",
        headerOrnament: "gold-rule",
      },
      motion: {
        valueTransitionMs: 360,
        highlightFlash: true,
      },
    },
  },
  {
    id: "swiss-academy",
    name: "学院公报",
    tagline: "顶栏 · 分栏排版",
    keywords: /学院|都市|校园|实力|阶级|考试|现代|推理|智斗|社团|财阀|机构/,
    suggestedDesktopMode: "top-hud",
    suggestedMessageStyle: "novel-card",
    skin: {
      presetId: "swiss-academy",
      name: "学院公报",
      rationale: "重要状态并排放在报头，方便对照每回合的变化。",
      palette: {
        canvasBg: "#EFEFEF",
        surfaceBg: "#FAFAFA",
        elevatedBg: "#FFFFFF",
        border: "#D5D7DB",
        textPrimary: "#12151A",
        textSecondary: "#545B66",
        accent: "#C62E2E",
        accentSoft: "#FBEAEA",
        positive: "#1F7350",
        warning: "#B26B13",
        danger: "#C62E2E",
      },
      typography: {
        displayFont:
          "'Inter', 'Helvetica Neue', 'PingFang SC', 'Microsoft YaHei UI', sans-serif",
        bodyFont: "'Inter', 'PingFang SC', 'Microsoft YaHei UI', sans-serif",
        monoFont: "'JetBrains Mono', 'SFMono-Regular', monospace",
        baseSizePx: 14,
      },
      shape: {
        cardRadius: "2px",
        pillRadius: "2px",
        borderWidth: "1px",
      },
      decoration: {
        pattern: "grid-tech",
        shadowStyle: "crisp",
        headerOrnament: "cyber-brackets",
      },
      motion: {
        valueTransitionMs: 300,
        highlightFlash: true,
      },
    },
  },
  {
    id: "tactical-dossier",
    name: "取证终端",
    tagline: "指令行 · 逐回合日志",
    keywords:
      /学院|科幻|星际|太空|赛博|终端|系统|监控|都市|特工|档案|调查|机密|未来|芯片/,
    suggestedDesktopMode: "left-panel",
    suggestedMessageStyle: "terminal-log",
    skin: {
      presetId: "tactical-dossier",
      finish: "console",
      illustration: "none",
      glow: true,
      name: "取证终端",
      rationale: "分段仪表追踪状态，按回合查阅输入与回传记录。",
      palette: {
        canvasBg: "#07110F",
        surfaceBg: "#0A1815",
        elevatedBg: "#10231E",
        border: "#254C40",
        textPrimary: "#D6F9E5",
        textSecondary: "#8DBCAA",
        accent: "#58F6AA",
        accentSoft: "#103628",
        positive: "#75FFC1",
        warning: "#FBC963",
        danger: "#FA897B",
      },
      typography: {
        displayFont: "'JetBrains Mono', 'Inter', 'PingFang SC', monospace",
        bodyFont: "Consolas, 'Microsoft YaHei UI', monospace",
        monoFont: "'JetBrains Mono', 'SFMono-Regular', monospace",
        baseSizePx: 14,
      },
      shape: {
        cardRadius: "0px",
        pillRadius: "0px",
        borderWidth: "1px",
      },
      decoration: {
        pattern: "crt-scanline",
        shadowStyle: "flat",
        headerOrnament: "cyber-brackets",
      },
      motion: {
        valueTransitionMs: 280,
        highlightFlash: true,
      },
    },
  },
  {
    id: "botanical-parchment",
    name: "森林手札",
    tagline: "左栏 · 典籍排版",
    keywords:
      /奇幻|魔法|精灵|冒险|中世纪|骑士|森林|异世界|forest|elf|fantasy|magic|地牢|旅途/i,
    suggestedDesktopMode: "left-panel",
    suggestedMessageStyle: "novel-card",
    skin: {
      presetId: "botanical-parchment",
      name: "森林手札",
      rationale: "暖色纸页与植物纹饰，像一本随身携带的旅行札记。",
      palette: {
        canvasBg: "#EFE9DA",
        surfaceBg: "#F8F4EA",
        elevatedBg: "#FFFDF8",
        border: "#D8CEB8",
        textPrimary: "#231F1A",
        textSecondary: "#665E52",
        accent: "#2D5F43",
        accentSoft: "#E3EFE7",
        positive: "#2E6F49",
        warning: "#A9711B",
        danger: "#A6342A",
      },
      typography: {
        displayFont:
          "Georgia, 'Songti SC', 'Island Reading', 'Noto Serif SC', serif",
        bodyFont:
          "Georgia, 'Songti SC', 'Island Reading', 'Noto Serif SC', serif",
        monoFont: "'Cascadia Code', Consolas, monospace",
        baseSizePx: 15,
      },
      shape: {
        cardRadius: "6px",
        pillRadius: "4px",
        borderWidth: "1px",
      },
      decoration: {
        pattern: "parchment-grain",
        shadowStyle: "soft",
        headerOrnament: "gold-rule",
      },
      motion: {
        valueTransitionMs: 360,
        highlightFlash: true,
      },
    },
  },
  {
    id: "campus-zine",
    name: "蓝墨手账",
    tagline: "右栏 · 气泡对话",
    keywords: /校园|恋爱|日常|轻小说|都市|治愈|社团|青春|现代|学院/,
    suggestedDesktopMode: "right-panel",
    suggestedMessageStyle: "bubble",
    skin: {
      presetId: "campus-zine",
      name: "蓝墨手账",
      rationale: "便签记录人物近况，交错排列的气泡适合短句对话。",
      palette: {
        canvasBg: "#F6F3EC",
        surfaceBg: "#FFFEFA",
        elevatedBg: "#FFFFFF",
        border: "#E1DACD",
        textPrimary: "#1D2026",
        textSecondary: "#5E636E",
        accent: "#254E8A",
        accentSoft: "#E6EEF9",
        positive: "#287354",
        warning: "#B5731D",
        danger: "#B83B32",
      },
      typography: {
        displayFont: "'Noto Serif SC', 'Inter', sans-serif",
        bodyFont: "'PingFang SC', 'Microsoft YaHei UI', sans-serif",
        monoFont: "'JetBrains Mono', monospace",
        baseSizePx: 15,
      },
      shape: {
        cardRadius: "8px",
        pillRadius: "6px",
        borderWidth: "1px",
      },
      decoration: {
        pattern: "halftone-dots",
        shadowStyle: "crisp",
        headerOrnament: "tape-strip",
      },
      motion: {
        valueTransitionMs: 340,
        highlightFlash: true,
      },
    },
  },
  {
    id: "amber-archive",
    name: "琥珀胶片",
    tagline: "右栏 · 分镜记录",
    keywords:
      /赛博|悬疑|侦探|档案|黑帮|克苏鲁|末日|废土|推理|诊所|酸雨|neon|cyber/i,
    suggestedDesktopMode: "right-panel",
    suggestedMessageStyle: "bubble",
    skin: {
      presetId: "amber-archive",
      name: "琥珀胶片",
      rationale: "每段交谈都用胶片分隔，方便回看前面的线索。",
      palette: {
        canvasBg: "#151412",
        surfaceBg: "#1D1B18",
        elevatedBg: "#26231E",
        border: "#383229",
        textPrimary: "#EDE8DF",
        textSecondary: "#9E9586",
        accent: "#D18D2F",
        accentSoft: "#2D2315",
        positive: "#529B72",
        warning: "#D99532",
        danger: "#CC4B3E",
      },
      typography: {
        displayFont: "'JetBrains Mono', 'Noto Serif SC', monospace",
        bodyFont: "'PingFang SC', 'Inter', sans-serif",
        monoFont: "'JetBrains Mono', monospace",
        baseSizePx: 14,
      },
      shape: {
        cardRadius: "2px",
        pillRadius: "2px",
        borderWidth: "1px",
      },
      decoration: {
        pattern: "crt-scanline",
        shadowStyle: "flat",
        headerOrnament: "cyber-brackets",
      },
      motion: {
        valueTransitionMs: 300,
        highlightFlash: true,
      },
    },
  },
];

/**
 * Selects 3 genuinely distinct design directions tailored to ANY card's worldview & tags.
 */
export function selectTailoredStyleDirections(
  worldview: WorldviewSummary,
  tags: string[],
  title: string,
): StyleDirectionOption[] {
  const corpus = `${title} ${tags.join(" ")} ${worldview.genre} ${worldview.era} ${worldview.tone} ${worldview.summary}`;

  const scored = DESIGN_ARCHETYPES.map((arch) => {
    const matches = corpus.match(new RegExp(arch.keywords.source, "gi"));
    return {
      arch,
      score: matches ? matches.length : 0,
    };
  }).sort((a, b) => b.score - a.score);

  const cyber = /赛博|cyberpunk|记忆取证|义体|脑机接口/i.test(corpus);
  const best = cyber
    ? "tactical-dossier"
    : scored[0].score
      ? scored[0].arch.id
      : "campus-zine";
  const companions: Record<string, string[]> = {
    "ink-scroll": ["celadon-jade", "cinnabar-night"],
    "celadon-jade": ["ink-scroll", "cinnabar-night"],
    "cinnabar-night": ["botanical-parchment", "celadon-jade"],
    "botanical-parchment": ["cinnabar-night", "celadon-jade"],
    "swiss-academy": ["tactical-dossier", "campus-zine"],
    "campus-zine": ["swiss-academy", "tactical-dossier"],
    "tactical-dossier": ["swiss-academy", "amber-archive"],
    "amber-archive": ["swiss-academy", "tactical-dossier"],
  };
  const result = [best, ...companions[best]].map((id) =>
    asDirection(DESIGN_ARCHETYPES.find((a) => a.id === id)!),
  );
  for (const option of result) option.source = "local";
  if (cyber) {
    const [command, hud, net] = result;
    applyLocalLook(command, "command");
    applyLocalLook(hud, "cyber");
    net.name = net.skin.name = "夜线档案";
    net.skin.finish = "timeline";
    net.tagline = "右栏 · 线索时间轴";
    net.skin.rationale = net.rationale =
      "沿时间轴回看每次交谈，对照右侧的线索变化。";
    net.suggestedMessageStyle = "novel-card";
  }
  return result;
}

export function asDirection(arch: DesignArchetype): StyleDirectionOption {
  const {
    id,
    name,
    tagline,
    skin,
    suggestedDesktopMode,
    suggestedMessageStyle,
  } = arch;
  return {
    id,
    name,
    tagline,
    rationale: skin.rationale,
    archetype: id,
    skin: structuredClone(skin),
    suggestedDesktopMode,
    suggestedMessageStyle,
  };
}

/**
 * Deterministically builds a clean, balanced PanelStructureLayer from confirmed Schema 0.8 StateLayer.
 */
export function buildPanelStructureFromState(
  stateLayer: StateLayer,
  direction: StyleDirectionOption,
  current?: { panel: PanelStructureLayer; state: StateLayer },
): PanelStructureLayer {
  const widgets: PanelWidget[] = [];
  const entries = Object.entries(stateLayer.state.definitions);

  // Match by label, then bind to actual keys. Never invent fields for decoration.
  const priority = (key: string) => {
    const def = stateLayer.state.definitions[key];
    const requested = direction.featuredLabels?.indexOf(def.label) ?? -1;
    if (requested >= 0) return 20 - requested;
    const label = def.label;
    const theme = direction.archetype;
    if (theme === "ink-scroll" && /境界|修为/.test(label)) return 10;
    if (theme === "swiss-academy" && /积分|点数|排名|信用/.test(label))
      return 10;
    if (
      direction.suggestedMessageStyle === "bubble" &&
      /关系|信任|好感|亲密|心情/.test(label)
    )
      return 10;
    if (
      direction.suggestedMessageStyle === "terminal-log" &&
      /体力|生命|负载|能量|电量/.test(label)
    )
      return 10;
    if (def.type.kind === "number") return 5;
    return def.type.kind === "string" && String(def.initial.literal).length > 6
      ? 0
      : 2;
  };
  const featured = entries
    .map(([key]) => key)
    .sort((a, b) => priority(b) - priority(a))
    .slice(0, 2);
  entries.forEach(([key, def], idx) => {
    const chosen = Array.isArray(direction.views)
      ? direction.views.find((v) => v?.label === def.label)?.display
      : undefined;
    const displayType: WidgetDisplayType =
      chosen && DISPLAY_BY_KIND[def.type.kind].includes(chosen)
        ? chosen
        : (def.recommendedDisplay ??
          inferDefaultDisplayType(key, def.label, def.type.kind));

    const prior = current?.panel.widgets.find((w) => w.stateKey === key);
    const priorDef = current?.state.state.definitions[key];
    if (prior && priorDef) {
      // A hand-edited display survives skin changes. A generated choice can
      // follow the next design, without touching the actual state values.
      const edited =
        prior.displayType !==
        (prior.designedDisplay ?? priorDef.recommendedDisplay);
      const preserve =
        edited && priorDef.recommendedDisplay === def.recommendedDisplay;
      const next = {
        ...prior,
        title: priorDef.label === def.label ? prior.title : def.label,
      };
      if (!preserve) {
        next.displayType = displayType;
        if (displayType !== def.recommendedDisplay)
          next.designedDisplay = displayType;
        else delete next.designedDisplay;
      }
      widgets.push(next);
      return;
    }
    const position = featured.indexOf(key);
    const slot: PanelWidget["slot"] = position >= 0 ? "top-bar" : "sidebar";

    widgets.push({
      id: `w_${key}`,
      stateKey: key,
      title: def.label,
      displayType,
      ...(displayType !== def.recommendedDisplay
        ? { designedDisplay: displayType }
        : {}),
      slot,
      order: position >= 0 ? position : idx + 2,
      visible: true,
      config: {
        maxIcons:
          displayType === "hearts"
            ? 5
            : displayType === "battery"
              ? 5
              : undefined,
        showNumericValue: true,
        columns: displayType === "inventory-grid" ? 2 : 1,
        emphasis: position >= 0 ? "highlight" : "normal",
      },
    });
  });

  return {
    layout: {
      desktopMode: direction.suggestedDesktopMode,
      mobileMode: "collapsible-top-bar",
      panelWidth:
        direction.panelWidth ??
        (direction.suggestedMessageStyle === "terminal-log" ? 296 : 312),
      density:
        direction.density ??
        (direction.suggestedMessageStyle === "terminal-log"
          ? "compact"
          : "comfortable"),
    },
    chatChrome: {
      showAvatar: direction.suggestedMessageStyle === "bubble",
      messageStyle: direction.suggestedMessageStyle,
      showTurnCounter: true,
      showQuickHints: true,
    },
    widgets,
  };
}

export const DISPLAY_BY_KIND: Record<
  "number" | "enum" | "list" | "boolean" | "string",
  WidgetDisplayType[]
> = {
  number: ["progress-bar", "hearts", "battery", "number-badge", "tag"],
  boolean: ["boolean-pill", "tag"],
  string: ["tag", "stat-card"],
  enum: ["timeline", "tag", "stat-card"],
  list: ["inventory-grid"],
};

export function inferDefaultDisplayType(
  key: string,
  label: string,
  kind: "boolean" | "number" | "string" | "enum" | "list",
): WidgetDisplayType {
  const combined = `${key} ${label}`.toLowerCase();
  if (kind === "boolean") return "boolean-pill";
  if (kind === "list") return "inventory-grid";
  if (kind === "enum") {
    if (/阶段|进度|时期|境界|章节|时间段|stage|phase|tier/.test(combined))
      return "timeline";
    return "tag";
  }
  if (kind === "number") {
    if (/好感|亲密|喜爱|心动|affection|love|favor/.test(combined))
      return "hearts";
    if (/体力|电量|精力|能量|负荷|stamina|energy|battery/.test(combined))
      return "battery";
    if (
      /总数|数量|次数|资产|债务|金币|信用|灵石|点数|积分|钱|pp|cp|gold|credit|stone|point/.test(
        combined,
      )
    )
      return "number-badge";
    return "progress-bar";
  }
  // string
  if (/任务|目标|摘要|备注|心声|quest|mission|objective|note/.test(combined))
    return "stat-card";
  return "tag";
}

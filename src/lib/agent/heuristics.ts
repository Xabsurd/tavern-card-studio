import { modelDirection } from "./art-direction";
import { storyText } from "@/lib/core/story-text";
import type {
  CardAnalysisResult,
  DetectedStatusField,
  PanelStructureLayer,
  ParsedCardSummary,
  PatchOperation,
  Schema08TypeSpec,
  SkinLayer,
  StateLayer,
  StateOp,
  StateProposalItem,
  StateValue,
  StyleDirectionOption,
  WidgetDisplayType,
  WorldviewSummary,
} from "@/types/work";
import {
  inferDefaultDisplayType,
  selectTailoredStyleDirections,
} from "./design-skills";

// ============================================================================
// Card-Agnostic Structural Analyzer & Normalizers (Works on ANY unseen card)
// ============================================================================

function nativeProposal(field: DetectedStatusField): StateProposalItem {
  const typeSpec: Schema08TypeSpec =
    field.inferredKind === "number"
      ? {
          kind: "number",
          min: field.min ?? 0,
          max: field.max ?? 100,
          unit: field.unit ?? "",
        }
      : field.inferredKind === "boolean"
        ? { kind: "boolean" }
        : field.inferredKind === "enum"
          ? {
              kind: "enum",
              options: field.options?.length
                ? field.options
                : ["初始", "推进", "高潮"],
            }
          : field.inferredKind === "list"
            ? { kind: "list", itemKind: "string", maxItems: 20 }
            : { kind: "string", maxLength: 80 };

  const display = inferDefaultDisplayType(
    field.key,
    field.label,
    typeSpec.kind,
  );
  return {
    key: field.key,
    label: field.label,
    type: typeSpec,
    initialValue: field.initialValue,
    recommendedDisplay: display,
    slot:
      display === "tag" || display === "number-badge" ? "top-bar" : "sidebar",
    rationale: displayReason(field.label, display),
    inheritedFromCard: true,
    accepted: true,
    maxIcons: display === "hearts" || display === "battery" ? 5 : undefined,
    columns: display === "inventory-grid" ? 2 : undefined,
  };
}

// Concrete values belong to the card. A placeholder can receive an initial suggestion.
export function reconcileNativeFields(
  fields: DetectedStatusField[],
  suggestions: StateProposalItem[],
) {
  const canonical = (name: string) =>
    name
      .toLowerCase()
      .replace(/\s*[（(][a-z]+[)）]/g, "")
      .replace(/^当前/, "")
      .trim();
  const remaining = new Set(suggestions);
  const result: StateProposalItem[] = [];
  const explicit = (field: DetectedStatusField) =>
    field.source === "schema_08" ||
    ((field.source === "status_tag" ||
      field.source === "html_details" ||
      field.source === "regex_script") &&
      !field.rawSample?.includes("{"));
  for (const field of fields) {
    const match =
      suggestions.find((p) => canonical(p.label) === canonical(field.label)) ||
      suggestions.find((p) => p.key === field.key);
    if (!match && !explicit(field)) continue;
    if (match && !remaining.delete(match)) continue;
    const native = nativeProposal(field);
    if (!match || native.type.kind !== match.type.kind) {
      result.push(native);
      continue;
    }
    const templateLimit =
      match.type.kind === "number" &&
      typeof match.initialValue === "number" &&
      field.max !== undefined &&
      /^\{[^}]+\}\s*\/\s*\d/.test(field.rawSample ?? "")
        ? {
            type: { ...match.type, min: field.min ?? 0, max: field.max },
            initialValue: Math.min(
              field.max,
              Math.max(field.min ?? 0, match.initialValue),
            ),
          }
        : {};
    result.push({
      ...match,
      ...(explicit(field)
        ? { type: native.type, initialValue: native.initialValue }
        : templateLimit),
      key: field.key,
      label: field.label,
      inheritedFromCard: true,
    });
  }
  if (!result.length && fields.length)
    result.push(...fields.slice(0, 4).map(nativeProposal));
  for (const suggestion of remaining) {
    if (
      result.some(
        (item) =>
          item.key === suggestion.key ||
          canonical(item.label) === canonical(suggestion.label),
      )
    )
      continue;
    result.push({ ...suggestion, inheritedFromCard: false });
  }
  return result;
}

export function buildHeuristicAnalysis(
  summary: ParsedCardSummary,
): CardAnalysisResult {
  const intro = storyText(
    summary.sourceFormat === "peach_work_export"
      ? summary.openingContent
      : summary.scenario || summary.openingContent,
    summary.title,
  )
    .replace(/\*+/g, "")
    .replace(/\s+/g, " ");
  const text = [
    summary.title,
    ...summary.tags,
    intro,
    summary.description.slice(0, 1200),
  ].join(" ");
  const match = [
    [/修仙|仙侠|灵气|宗门|筑基|金丹|飞升/, "仙侠冒险", "古风", "探索"],
    [/学院|班级点数|特别考试|校园|学生会/, "校园故事", "", "校园"],
    [
      /赛博|义眼|芯片|信用点|酸雨|黑客|cyber|neon/i,
      "赛博朋克",
      "近未来",
      "悬疑",
    ],
    [/魔法|精灵|骑士|地牢|fantasy|dragon|magic|elf/i, "奇幻冒险", "", "探索"],
    [/悬疑|侦探|推理|调查|克苏鲁/, "悬疑推理", "", "悬疑"],
    [/星际|科幻|飞船|太空|space/i, "科幻", "", "探索"],
  ] as const;
  const setting = match.find(([re]) => re.test(text));
  const role = intro.match(
    /(?:你是|你的身份是|你——)(?:一个|一名)?([^。？！、，\n]{2,22})/,
  );
  const conflict = intro
    .split(/(?<=[。！？])/)
    .find((line) => /记忆|真相|断裂|考验|争夺|危机|生存|困境|失踪/.test(line));
  const worldview: WorldviewSummary = {
    genre: setting?.[1] || "互动故事",
    era:
      setting?.[2] ||
      intro.match(/(?:1|2)\d{3}年|近未来|现代都市|古代/)?.[0] ||
      "",
    tone: /博弈|策略/.test(text) ? "策略博弈" : setting?.[3] || "",
    mainCharacters: summary.sourceFormat.startsWith("chara_card")
      ? [summary.title.split(/\s+·\s+/)[0]]
      : [],
    playerIdentity: role?.[1] || "",
    coreConflict: conflict?.trim().slice(0, 100) || "",
    summary: intro.slice(0, 165) + (intro.length > 165 ? "…" : ""),
  };

  const proposals: StateProposalItem[] = [];
  const usedKeys = new Set<string>();

  // 1) First, strictly inherit any detected native status fields from the card!
  for (const field of summary.detectedStatusFields) {
    if (usedKeys.has(field.key)) continue;
    usedKeys.add(field.key);

    proposals.push(nativeProposal(field));
  }

  // 2) Ensure a balanced baseline (4~7 meaningful items, never bloated)
  const fallbackPool: Array<Omit<StateProposalItem, "accepted">> = [
    {
      key: "location",
      label: "当前地点",
      type: { kind: "string", maxLength: 60 },
      initialValue:
        intro.match(
          /(?:躺在|身处|抵达|来到)(?:一座|一间)?([^，。！？]{2,12})/,
        )?.[1] || "未确定",
      recommendedDisplay: "tag",
      slot: "top-bar",
      rationale: "切换场景时，用标签记录当前所在的位置。",
      inheritedFromCard: false,
    },
    {
      key: "timeSlot",
      label: "当前时段",
      type: { kind: "enum", options: ["清晨", "上午", "午后", "黄昏", "深夜"] },
      initialValue: /深夜|夜雨|夜晚/.test(text) ? "深夜" : "上午",
      recommendedDisplay: "timeline",
      slot: "sidebar",
      rationale: "时间轴能显示一天里已经过去了哪些时段。",
      inheritedFromCard: false,
    },
    {
      key: "affection",
      label: "好感度",
      type: { kind: "number", min: 0, max: 100, unit: "" },
      initialValue: 25,
      recommendedDisplay: "hearts",
      slot: "sidebar",
      rationale: "看心形亮起的数量，就知道彼此有多亲近。",
      inheritedFromCard: false,
      maxIcons: 5,
    },
    {
      key: "stamina",
      label: "精力",
      type: { kind: "number", min: 0, max: 100, unit: "" },
      initialValue: 85,
      recommendedDisplay: "progress-bar",
      slot: "sidebar",
      rationale: "用进度条估计还剩多少精力可以行动。",
      inheritedFromCard: false,
    },
    {
      key: "inventory",
      label: "随身物品",
      type: { kind: "list", itemKind: "string", maxItems: 20 },
      initialValue: [],
      recommendedDisplay: "inventory-grid",
      slot: "sidebar",
      rationale: "分格列出道具，查找和清点更方便。",
      inheritedFromCard: false,
      columns: 2,
    },
    {
      key: "currentObjective",
      label: "当前目标",
      type: { kind: "string", maxLength: 80 },
      initialValue: "观察周围环境",
      recommendedDisplay: "stat-card",
      slot: "sidebar",
      rationale: "把眼下要做的事单独列出，方便随时回看。",
      inheritedFromCard: false,
    },
  ];

  for (const item of fallbackPool) {
    if (proposals.length >= 7) break;
    if (
      usedKeys.has(item.key) ||
      (item.key === "affection" && usedKeys.has("trust")) ||
      (item.key === "stamina" && usedKeys.has("energy")) ||
      (item.key === "timeSlot" && usedKeys.has("time")) ||
      (item.key === "currentObjective" && usedKeys.has("currentQuest"))
    )
      continue;
    usedKeys.add(item.key);
    proposals.push({ ...item, accepted: true });
  }

  return {
    worldview,
    proposals: proposals.slice(0, 8),
    analyzedAt: new Date().toISOString(),
    sourceMode: "heuristic",
  };
}

export function displayReason(label: string, display: WidgetDisplayType) {
  const reason: Record<WidgetDisplayType, string> = {
    "progress-bar": "用进度条对照「" + label + "」和上限，便于判断还能用多少。",
    hearts: "用点亮的心形表示关系的亲疏。",
    battery: "用剩余格数判断还能活动多久。",
    "number-badge": "直接显示「" + label + "」的数值，方便比较回合间的变化。",
    tag: "用短标签常驻显示「" + label + "」，方便对照剧情。",
    "boolean-pill": "用是或否标明条件是否已经达成。",
    "inventory-grid": "分格列出物品，便于逐件查找。",
    timeline: "按顺序列出各阶段，并标出当前位置。",
    "stat-card": "单独显示完整内容，方便回看细节。",
  };
  if (/数量|次数|总数/.test(label) && display === "number-badge")
    return "直接显示总数，方便清点变化。";
  if (/境界|等级/.test(label) && display === "tag")
    return "用标签标记当前阶段，晋升时一眼可见。";
  if (/任务|目标/.test(label) && display === "stat-card")
    return "保留目标全文，方便中途回来接着行动。";
  if (/储备|法力|能量/.test(label) && display === "progress-bar")
    return "从余量判断能否继续消耗资源。";
  if (/时间|时段/.test(label) && display === "tag")
    return "标出故事里的时间，方便核对事件的先后。";
  if (/地点|位置/.test(label) && display === "tag")
    return "切换场景后，可以直接从标签看出身在何处。";
  if (/负载|侵蚀|疲惫|暴露/.test(label) && display === "progress-bar")
    return "进度条越接近上限，越需要注意风险。";
  if (/生命|体力/.test(label) && display === "progress-bar")
    return "用剩余长度衡量身体状况，决定是否休整。";
  if (/理智|心境/.test(label) && display === "progress-bar")
    return "用进度条追踪压力带来的消耗。";
  if (/修为/.test(label) && display === "progress-bar")
    return "从进度条看出距离下一次突破还有多远。";
  if (/信任|关系|好感/.test(label) && display === "progress-bar")
    return "用进度条比较每次交谈前后的关系变化。";
  return reason[display] || "可在试玩时查看这一项的变化。";
}

export function displayLabel(display: WidgetDisplayType): string {
  const map: Record<WidgetDisplayType, string> = {
    "progress-bar": "进度条",
    hearts: "心形计数",
    battery: "电池格",
    "number-badge": "数字徽章",
    tag: "状态标签",
    "boolean-pill": "是非标记",
    "inventory-grid": "物品网格",
    timeline: "阶段时间轴",
    "stat-card": "文本卡",
  };
  return map[display] || display;
}

// ============================================================================
// Heuristic Single-Sentence Add State Item (Demo / Fallback)
// ============================================================================

export function buildHeuristicAddState(
  instruction: string,
  existingKeys: string[],
): StateProposalItem {
  const text = instruction.trim();
  const wantsBattery = /电池|电量|体力|能量|精力/.test(text);
  const wantsHearts = /心形|爱心|好感|亲密/.test(text);
  const wantsList = /背包|物品|道具|列表|线索|技能|装备/.test(text);
  const wantsBool = /开关|是否|已|标记|布尔|核对|解锁/.test(text);
  const wantsBadge = /金币|信用|灵石|点数|钱|计数|徽章/.test(text);
  const wantsTimeline = /时间轴|阶段|章节|进度段/.test(text);

  const nameMatch = text.match(
    /(?:加一个|新增|添加|加上|来个)(?:一个)?\s*([^，,。、用改换\s]{1,10})/,
  );
  const label =
    nameMatch?.[1] ||
    (wantsBattery ? "体力值" : wantsHearts ? "好感度" : "自定义状态");

  const baseKey = wantsBattery
    ? "stamina"
    : wantsHearts
      ? "affection"
      : wantsList
        ? "items"
        : wantsBool
          ? "flag"
          : `custom_${Date.now().toString(36).slice(-4)}`;

  let key = baseKey;
  let suffix = 2;
  while (existingKeys.includes(key)) {
    key = `${baseKey}_${suffix++}`;
  }

  if (wantsList && !wantsBool) {
    return {
      key,
      label,
      type: { kind: "list", itemKind: "string", maxItems: 20 },
      initialValue: [],
      recommendedDisplay: "inventory-grid",
      slot: "sidebar",
      rationale: "分格列出物品，便于逐件查找。",
      inheritedFromCard: false,
      accepted: true,
      columns: 2,
    };
  }

  if (wantsBool) {
    return {
      key,
      label,
      type: { kind: "boolean" },
      initialValue: false,
      recommendedDisplay: "boolean-pill",
      slot: "top-bar",
      rationale: "用是或否标明条件是否已经达成。",
      inheritedFromCard: false,
      accepted: true,
    };
  }

  const display: WidgetDisplayType = wantsBattery
    ? "battery"
    : wantsHearts
      ? "hearts"
      : wantsBadge
        ? "number-badge"
        : wantsTimeline
          ? "timeline"
          : "progress-bar";

  if (display === "timeline") {
    return {
      key,
      label,
      type: { kind: "enum", options: ["序幕", "调查", "对峙", "尾声"] },
      initialValue: "序幕",
      recommendedDisplay: "timeline",
      slot: "sidebar",
      rationale: "沿时间轴查看当前阶段与后续进度。",
      inheritedFromCard: false,
      accepted: true,
    };
  }

  return {
    key,
    label,
    type: { kind: "number", min: 0, max: 100, unit: "" },
    initialValue: wantsBattery ? 80 : 50,
    recommendedDisplay: display,
    slot: display === "number-badge" ? "top-bar" : "sidebar",
    rationale: displayReason(label, display),
    inheritedFromCard: false,
    accepted: true,
    maxIcons: display === "battery" || display === "hearts" ? 5 : undefined,
  };
}

// ============================================================================
// Heuristic Local Patch Parser (Demo Mode / Offline Preview)
// ============================================================================

export function buildHeuristicPatchOperation(params: {
  instruction: string;
  selectedWidgetId?: string;
  panelLayer: PanelStructureLayer;
  skinLayer: SkinLayer;
  stateLayer: StateLayer;
}): { summary: string; operation: PatchOperation } {
  const { instruction, selectedWidgetId, panelLayer } = params;
  const text = instruction.trim();

  // Try matching target widget from selection or by title in text
  const targetWidget =
    (selectedWidgetId
      ? panelLayer.widgets.find((w) => w.id === selectedWidgetId)
      : undefined) ||
    panelLayer.widgets.find(
      (w) => text.includes(w.title) || text.includes(w.stateKey),
    );

  // Skin-level intent
  if (
    !targetWidget &&
    /背景|暗一点|深色|浅色|亮一点|圆角|字号|字体|强调色|主色|颜色|皮肤|扫描线|纹理/.test(
      text,
    )
  ) {
    const changes: Record<string, unknown> = {};
    if (/暗一点|深色|暗色|夜/.test(text)) {
      changes.palette = {
        canvasBg: "#131518",
        surfaceBg: "#1B1E23",
        elevatedBg: "#242830",
        border: "#323844",
        textPrimary: "#ECEAE4",
        textSecondary: "#B2B8C3",
        accent: "#91D4C8",
        accentSoft: "#253E3A",
      };
      return {
        summary: "调暗作品画布与面板配色（深色模式）",
        operation: { layer: "skin", changes },
      };
    }
    if (/浅色|亮一点|暖白|纸/.test(text)) {
      changes.palette = {
        canvasBg: "#F5F2EB",
        surfaceBg: "#FCFBF7",
        elevatedBg: "#FFFFFF",
        border: "#DFD9CC",
        textPrimary: "#1D1B18",
        textSecondary: "#615B50",
        accent: "#285E55",
        accentSoft: "#E5EEE9",
      };
      return {
        summary: "切换作品画布为柔和暖纸浅色基调",
        operation: { layer: "skin", changes },
      };
    }
    if (/圆角/.test(text)) {
      const sharp = /方|锐|小|0/.test(text);
      changes.shape = {
        cardRadius: sharp ? "2px" : "10px",
        pillRadius: sharp ? "2px" : "8px",
      };
      return {
        summary: sharp ? "收紧组件圆角为利落微方角" : "柔化组件圆角半径",
        operation: { layer: "skin", changes },
      };
    }
    const accentMatch = text.match(/#[0-9a-fA-F]{6}/);
    if (accentMatch) {
      changes.palette = { accent: accentMatch[0] };
      return {
        summary: `将主强调色调整为 ${accentMatch[0]}`,
        operation: { layer: "skin", changes },
      };
    }
    if (/红|朱砂/.test(text)) {
      changes.palette = { accent: "#A93226", accentSoft: "#F5E4E1" };
      return {
        summary: "将强调色调整为克制朱砂红",
        operation: { layer: "skin", changes },
      };
    }
    if (/绿|青|翠/.test(text)) {
      changes.palette = { accent: "#266B56", accentSoft: "#E1F0EB" };
      return {
        summary: "将强调色调整为青瓷松绿",
        operation: { layer: "skin", changes },
      };
    }
    if (/蓝|靛/.test(text)) {
      changes.palette = { accent: "#285284", accentSoft: "#E4EDF8" };
      return {
        summary: "将强调色调整为沉稳靛蓝",
        operation: { layer: "skin", changes },
      };
    }
    throw new Error("请输入具体的颜色或样式。");
  }

  // Layout-level intent
  if (
    !targetWidget &&
    /右侧|左侧|顶栏|宽度|紧凑|宽松|对话样式|气泡|终端/.test(text)
  ) {
    const layoutChanges: Record<string, unknown> = {};
    if (/右侧|右边/.test(text)) layoutChanges.desktopMode = "right-panel";
    if (/左侧|左边/.test(text)) layoutChanges.desktopMode = "left-panel";
    if (/顶栏/.test(text)) layoutChanges.desktopMode = "top-hud";
    if (/紧凑/.test(text)) layoutChanges.density = "compact";
    if (/宽松/.test(text)) layoutChanges.density = "spacious";
    return {
      summary: "调整面板布局结构",
      operation: {
        layer: "panel",
        changes: /气泡|终端/.test(text)
          ? {
              chatChrome: {
                messageStyle: /气泡/.test(text) ? "bubble" : "terminal-log",
              },
            }
          : { layout: layoutChanges },
      },
    };
  }

  // Widget-level atomic patch
  const w = targetWidget;
  if (!w) {
    throw new Error("请选择要修改的状态。");
  }

  const changes: Record<string, unknown> = {};
  const configChanges: Record<string, unknown> = {};
  const summaryParts: string[] = [];

  if (/心形|爱心|hearts/i.test(text)) {
    changes.displayType = "hearts";
    summaryParts.push("切换为心形计数");
  } else if (/电池|battery/i.test(text)) {
    changes.displayType = "battery";
    summaryParts.push("切换为电池格");
  } else if (/进度条|progress/i.test(text)) {
    changes.displayType = "progress-bar";
    summaryParts.push("切换为进度条");
  } else if (/徽章|数字|badge/i.test(text)) {
    changes.displayType = "number-badge";
    summaryParts.push("切换为数字徽章");
  } else if (/标签|tag/i.test(text)) {
    changes.displayType = "tag";
    summaryParts.push("切换为紧凑标签");
  } else if (/物品|网格|grid/i.test(text)) {
    changes.displayType = "inventory-grid";
    summaryParts.push("切换为网格列表");
  } else if (/时间轴|timeline/i.test(text)) {
    changes.displayType = "timeline";
    summaryParts.push("切换为时间轴");
  } else if (/卡片|stat-card/i.test(text)) {
    changes.displayType = "stat-card";
    summaryParts.push("切换为信息卡");
  }

  const countMatch = text.match(
    /(?:满|共|设为|改成)\s*(\d+)\s*(?:颗|格|个|心)/,
  );
  if (countMatch) {
    const n = Math.min(Math.max(Number(countMatch[1]), 3), 12);
    configChanges.maxIcons = n;
    summaryParts.push(`上限设为 ${n}`);
  }

  if (/两列|2列|双列/.test(text)) {
    configChanges.columns = 2;
    summaryParts.push("改为两列布局");
  } else if (/三列|3列/.test(text)) {
    configChanges.columns = 3;
    summaryParts.push("改为三列布局");
  } else if (/单列|一列|1列/.test(text)) {
    configChanges.columns = 1;
    summaryParts.push("改为单列布局");
  }

  if (/隐藏|不显示/.test(text)) {
    changes.visible = false;
    summaryParts.push("设为隐藏");
  } else if (/显示|展示/.test(text) && !w.visible) {
    changes.visible = true;
    summaryParts.push("恢复显示");
  }

  if (/置顶|顶栏|顶部/.test(text)) {
    changes.slot = "top-bar";
    summaryParts.push("移至顶部状态栏");
  } else if (/侧栏|侧边/.test(text)) {
    changes.slot = "sidebar";
    summaryParts.push("移至侧边状态栏");
  }

  if (/高亮|突出|重点/.test(text)) {
    configChanges.emphasis = "highlight";
    summaryParts.push("设为视觉突出");
  }

  const widgetHexMatch = text.match(/#[0-9a-fA-F]{6}\b/);
  if (widgetHexMatch) {
    configChanges.accentOverride = widgetHexMatch[0].toUpperCase();
    summaryParts.push(`颜色改为 ${widgetHexMatch[0].toUpperCase()}`);
  } else if (/黄|金/.test(text)) {
    configChanges.accentOverride = "#EAB308";
    summaryParts.push("颜色改为黄色");
  } else if (/红|朱/.test(text)) {
    configChanges.accentOverride = "#DC2626";
    summaryParts.push("颜色改为红色");
  } else if (/橙|橘/.test(text)) {
    configChanges.accentOverride = "#EA580C";
    summaryParts.push("颜色改为橙色");
  } else if (/绿|翠/.test(text)) {
    configChanges.accentOverride = "#16A34A";
    summaryParts.push("颜色改为绿色");
  } else if (/青/.test(text)) {
    configChanges.accentOverride = "#0D9488";
    summaryParts.push("颜色改为青色");
  } else if (/蓝|靛/.test(text)) {
    configChanges.accentOverride = "#2563EB";
    summaryParts.push("颜色改为蓝色");
  } else if (/紫/.test(text)) {
    configChanges.accentOverride = "#9333EA";
    summaryParts.push("颜色改为紫色");
  } else if (/粉|玫/.test(text)) {
    configChanges.accentOverride = "#DB2777";
    summaryParts.push("颜色改为粉色");
  }

  const renameMatch = text.match(
    /(?:改名为|重命名为|标题改成|标题改为)\s*[「"']?([^」"'\s，,。]{1,14})[」"']?/,
  );
  if (renameMatch?.[1]) {
    changes.title = renameMatch[1];
    summaryParts.push(`标题改为「${renameMatch[1]}」`);
  }

  if (Object.keys(configChanges).length > 0) {
    changes.config = configChanges;
  }

  if (Object.keys(changes).length === 0) {
    throw new Error("请描述要改成的样式。");
  }

  return {
    summary: `${w.title}：${summaryParts.join("，")}`,
    operation: {
      layer: "panel",
      targetWidgetId: w.id,
      changes,
    },
  };
}

// ============================================================================
// Heuristic Playtest Turn (ONLY when user explicitly enables Demo Mode)
// ============================================================================

export function buildHeuristicPlaytestTurn(params: {
  userMessage: string;
  title: string;
  stateLayer: StateLayer;
}): { narrative: string; stateOps: StateOp[] } {
  const { userMessage, stateLayer } = params;
  const ops: StateOp[] = [];
  const defs = stateLayer.state.definitions;
  const vals = stateLayer.runtime.values;

  // Apply 1~2 sensible, bounded Schema 0.8 updates to demonstrate motion & stability
  for (const [key, def] of Object.entries(defs)) {
    if (ops.length >= 2) break;
    const cur = vals[key];
    if (def.type.kind === "number" && typeof cur === "number") {
      const min = def.type.min ?? 0;
      const max = def.type.max ?? 100;
      const label = def.label;
      const rest = /休息|恢复|疗伤|睡/.test(userMessage);
      const friendly = /夸|赞|帮|赠|称赞|感谢|喜欢/.test(userMessage);
      const action = /探索|查|战|试|走|跑|赶路/.test(userMessage);
      let step = 0;
      if (/生命|精力|体力|储备|理智/.test(label))
        step = rest ? 5 : action ? -3 : 0;
      if (/信任|关系|好感|亲密/.test(label)) step = friendly ? 5 : 0;
      if (/负载|疲惫|疲劳|侵蚀/.test(label)) step = rest ? -5 : action ? 3 : 0;
      if (/进度|修为/.test(label) && /修炼|打坐|练习/.test(userMessage))
        step = 3;
      const next = cur + step;
      if (next >= min && next <= max && next !== cur) {
        ops.push({
          op: "add",
          definition: key,
          value: step,
          reason: step > 0 ? "行动带来正向进展" : "行动消耗了部分状态",
        });
      }
    } else if (
      def.type.kind === "enum" &&
      /时段|时间/.test(def.label) &&
      def.type.options.length > 1
    ) {
      const idx = def.type.options.indexOf(String(cur));
      const nextOpt = def.type.options[(idx + 1) % def.type.options.length];
      ops.push({
        op: "set",
        definition: key,
        value: nextOpt,
        reason: "随剧情推进进入下一阶段",
      });
    } else if (
      def.type.kind === "boolean" &&
      cur === false &&
      userMessage.includes(def.label)
    ) {
      ops.push({
        op: "set",
        definition: key,
        value: true,
        reason: "触发关键线索节点",
      });
    }
  }

  const replies = [
    "对方顿了顿，压低声音问：“你也注意到了？”",
    "远处传来一阵急促的脚步声。有人在门外停了下来。",
    "“先等等。”一张对折的纸条被推到你面前，纸上只有一个日期。",
    "窗外忽然安静下来。对方看了看你，似乎还在等你的决定。",
  ];
  const narrative = replies[stateLayer.runtime.turn % replies.length];
  return { narrative, stateOps: ops };
}

export function normalizeDirectionsFromLLM(
  rawDirections: unknown,
  fallbackWorldview: WorldviewSummary,
  tags: string[],
  title: string,
  allowLocalFallback = true,
): StyleDirectionOption[] {
  const result: StyleDirectionOption[] = [];
  for (const raw of Array.isArray(rawDirections)
    ? rawDirections.slice(0, 6)
    : []) {
    const d = modelDirection(raw);
    if (!d || result.some((prev) => prev.name === d.name)) continue;
    // Reject colour-only duplicates, without forcing every story into a
    // prescribed trio of positions, genres, or light/dark variants.
    const structure = (item: StyleDirectionOption) =>
      JSON.stringify([
        item.suggestedDesktopMode,
        item.suggestedMessageStyle,
        item.skin.finish,
        item.skin.composition?.header,
        item.skin.composition?.input,
        item.skin.composition?.panel,
        item.skin.composition?.byline,
      ]);
    if (!result.some((prev) => structure(prev) === structure(d)))
      result.push(d);
    if (result.length === 3) break;
  }
  if (result.length >= 2 || !allowLocalFallback) return result;
  const local = selectTailoredStyleDirections(fallbackWorldview, tags, title);
  return [...result, ...local.slice(0, 3 - result.length)];
}

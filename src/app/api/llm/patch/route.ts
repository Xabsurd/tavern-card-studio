import { publicError } from "@/lib/agent/model-transport";
import { NextResponse } from "next/server";
import type {
  LLMConfig,
  PanelStructureLayer,
  PatchOperation,
  SkinLayer,
  StateLayer,
} from "@/types/work";
import { ANTI_AI_SLOP_DESIGN_SKILL_PROMPT } from "@/lib/agent/design-skills";
import { callUserLLM, extractJsonFromLLMText } from "@/lib/agent/llm-proxy";
import { normalizePatchOperation } from "@/lib/core/patch-engine";

interface PatchRequestBody {
  config: LLMConfig;
  instruction: string;
  selectedWidgetId?: string;
  panelLayer: PanelStructureLayer;
  skinLayer: SkinLayer;
  stateDefinitions: StateLayer["state"]["definitions"];
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as PatchRequestBody;
    if (!body?.config?.apiKey) {
      return NextResponse.json({ error: "未提供 API Key" }, { status: 400 });
    }

    const widgetsDigest = body.panelLayer.widgets.map((w) => ({
      id: w.id,
      stateKey: w.stateKey,
      title: w.title,
      displayType: w.displayType,
      slot: w.slot,
      visible: w.visible,
      config: w.config,
    }));

    const systemPrompt = `${ANTI_AI_SLOP_DESIGN_SKILL_PROMPT}

你是一个**零副作用原子级局部修改 Agent**。
你的任务是将创作者的自然语言修改需求，翻译为精准、最小范围的 PatchOperation JSON（绝不重写整页、绝不修改无关组件、绝不触碰运行时数值！）。

合法的 PatchOperation 结构（严格输出此 JSON，不要输出额外文本）：
{
  "summary": "一句简明清晰的修改摘要（例如：将「好感度」切换为 10 颗心形计数）",
  "operation": {
    "layer": "panel" | "skin" | "state-definition",
    "targetWidgetId": "仅当修改单个组件时必填，必须来自现有 widgets.id",
    "targetStateKey": "仅当 layer === 'state-definition' 时必填",
    "changes": { ...仅包含需要改变的最小字段增量... }
  }
}

规则约束：
1. 若用户已锁定 selectedWidgetId（或明确提到某个状态组件如“把好感度换成心形，满10颗”“改为进度条，颜色为黄色”“把持有物品改成两列”），必须输出 layer="panel" 且 targetWidgetId 为该组件的精确 id（来自 widgets.id）。
   单个组件 changes 仅允许以下字段：
   - title (string), displayType (string), slot ("top-bar" | "sidebar" | "drawer"), visible (boolean), order (number)
   - config 对象，仅允许以下字段：
     - accentOverride: 单个组件的颜色，必须是 6 位十六进制颜色，例如 "#EAB308"（黄色）、"#DC2626"（红色）、"#2563EB"（蓝色）！绝不要输出 config.color 或 config.barColor！
     - maxIcons: 整数（心形 3-12，电池 3-10）
     - showNumericValue: boolean
     - columns: 1 | 2 | 3
     - emphasis: "normal" | "highlight" | "subtle"
     - icon: string
   示例（改进度条并改黄色）：{"displayType":"progress-bar","config":{"accentOverride":"#EAB308"}}
2. 合法 displayType 仅限：progress-bar | hearts | battery | number-badge | tag | boolean-pill | inventory-grid | timeline | stat-card。
3. 仅当未锁定单个组件且用户调整全局背景色/暗一点/强调色/字体/圆角/纹理时，输出 layer="skin"，changes 仅包含以下字段增量（所有颜色必须为 #RRGGBB 6 位十六进制，且调暗背景时同步调浅 textPrimary/textSecondary 与 surfaceBg/border 保证 WCAG AA+ 可读性）：
   - palette: canvasBg | surfaceBg | elevatedBg | border | textPrimary | textSecondary | accent | accentSoft | positive | warning | danger
   - typography: displayFont | bodyFont | monoFont | baseSizePx
   - shape: cardRadius | pillRadius | borderWidth
   - decoration: pattern ("none"|"parchment-grain"|"crt-scanline"|"ink-wash"|"halftone-dots"|"grid-tech") | shadowStyle ("soft"|"crisp"|"glow"|"flat") | headerOrnament ("none"|"gold-rule"|"cyber-brackets"|"seal-stamp"|"tape-strip")
   - motion: valueTransitionMs | highlightFlash
4. 若未锁定单个组件且用户调整面板左右位置/宽度/紧凑度/对话卡片样式，输出 layer="panel"（不填 targetWidgetId），changes 仅包含：
   - layout: desktopMode ("left-panel"|"right-panel"|"top-hud") | mobileMode ("collapsible-top-bar"|"bottom-sheet-drawer") | panelWidth (number) | density ("compact"|"comfortable"|"spacious")
   - chatChrome: messageStyle ("novel-card"|"bubble"|"terminal-log") | showAvatar | showTurnCounter | showQuickHints`;

    const userPrompt = `当前锁定目标组件 ID：${body.selectedWidgetId || "未锁定（请按语义自动判断）"}
现有组件列表：
${JSON.stringify(widgetsDigest, null, 2)}

当前布局与对话栏：
${JSON.stringify({ layout: body.panelLayer.layout, chatChrome: body.panelLayer.chatChrome })}

当前皮肤层摘要：
${JSON.stringify({
  name: body.skinLayer.name,
  palette: body.skinLayer.palette,
  shape: body.skinLayer.shape,
  decoration: body.skinLayer.decoration,
})}

创作者修改指令：${body.instruction}`;

    const llmRes = await callUserLLM({
      config: body.config,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.2,
      maxTokens: 2048,
      jsonMode: true,
    });

    const parsed = extractJsonFromLLMText<{
      summary?: string;
      operation?: PatchOperation;
    }>(llmRes.content);

    if (!parsed?.operation?.layer || !parsed.operation.changes) {
      return NextResponse.json(
        { error: "模型未返回有效的局部修改提案，请换种方式描述重试。" },
        { status: 502 },
      );
    }

    const normalizedOperation = normalizePatchOperation(parsed.operation, {
      panelLayer: body.panelLayer,
      stateDefinitions: body.stateDefinitions,
      selectedWidgetId: body.selectedWidgetId,
    });

    if (
      !normalizedOperation.changes ||
      Object.keys(normalizedOperation.changes).length === 0
    ) {
      return NextResponse.json(
        { error: "模型未返回有效的局部修改提案，请换种方式描述重试。" },
        { status: 502 },
      );
    }

    return NextResponse.json({
      summary: parsed.summary || body.instruction.slice(0, 30),
      operation: normalizedOperation,
    });
  } catch (err) {
    return NextResponse.json(
      { error: publicError(err, "生成局部修改预览失败") },
      { status: 500 },
    );
  }
}

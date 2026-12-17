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
1. 若用户已锁定 selectedWidgetId（或明确提到某个状态组件如“把好感度换成心形，满10颗”“把持有物品改成两列”），必须输出 layer="panel" 且 targetWidgetId 为该组件 id，changes 仅包含该组件需要变更的字段（如 {"displayType":"hearts","config":{"maxIcons":10}} 或 {"config":{"columns":2}}）。
2. 合法 displayType 仅限：progress-bar | hearts | battery | number-badge | tag | boolean-pill | inventory-grid | timeline | stat-card。
3. 若用户调整全局背景色/暗一点/强调色/字体/圆角/纹理，输出 layer="skin"，changes 仅包含对应 palette / typography / shape / decoration / motion 增量，并严格确保 WCAG AA+ 文字可读性（如调暗背景时同步调浅 textPrimary/textSecondary 与 surfaceBg/border！）。
4. 若用户调整面板左右位置/宽度/紧凑度/对话卡片样式，输出 layer="panel"（不填 targetWidgetId），changes 包含 layout 或 chatChrome 增量。`;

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

    // Safety guard: if user explicitly locked a widget AND operation is panel without targetWidgetId, bind it
    if (
      body.selectedWidgetId &&
      parsed.operation.layer === "panel" &&
      !parsed.operation.targetWidgetId &&
      !parsed.operation.changes.layout &&
      !parsed.operation.changes.chatChrome
    ) {
      parsed.operation.targetWidgetId = body.selectedWidgetId;
    }

    return NextResponse.json({
      summary: parsed.summary || body.instruction.slice(0, 30),
      operation: parsed.operation,
    });
  } catch (err) {
    return NextResponse.json(
      { error: publicError(err, "生成局部修改预览失败") },
      { status: 500 },
    );
  }
}

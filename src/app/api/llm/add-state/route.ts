import { publicError } from "@/lib/agent/model-transport";
import { editorialText } from "@/lib/core/story-text";
import { displayReason } from "@/lib/agent/heuristics";
import { NextResponse } from "next/server";
import type {
  LLMConfig,
  Schema08TypeSpec,
  StateProposalItem,
  WidgetDisplayType,
} from "@/types/work";
import { callUserLLM, extractJsonFromLLMText } from "@/lib/agent/llm-proxy";
import {
  DISPLAY_BY_KIND,
  inferDefaultDisplayType,
} from "@/lib/agent/design-skills";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      config: LLMConfig;
      instruction: string;
      existingKeys: string[];
      worldviewSummary: string;
    };

    if (!body?.config?.apiKey) {
      return NextResponse.json({ error: "未提供 API Key" }, { status: 400 });
    }

    const systemPrompt = `你是桃花岛状态栏 Schema 0.8 设计助手。
用户会用一句话描述想新增的一个状态项（例如：“加一个体力值，用电池图标”）。
请严格返回一个合法 JSON 对象，字段如下：
{
  "key": "英文驼峰唯一键，不可与已有键重复",
  "label": "简短中文名称",
  "type": { "kind": "number", "min": 0, "max": 100, "unit": "" } // 或 boolean / string / enum / list
  "initialValue": 80,
  "recommendedDisplay": "battery", // 仅限: progress-bar | hearts | battery | number-badge | tag | boolean-pill | inventory-grid | timeline | stat-card
  "slot": "sidebar", // top-bar | sidebar | drawer
  "rationale": "一句清晰的推荐理由",
  "maxIcons": 5
}`;

    const llmRes = await callUserLLM({
      config: body.config,
      messages: [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: `作品背景：${body.worldviewSummary}\n已有状态键：${body.existingKeys.join(
            ", ",
          )}\n用户新增需求：${body.instruction}`,
        },
      ],
      temperature: 0.3,
      maxTokens: 2048,
      jsonMode: true,
    });

    const p = extractJsonFromLLMText<Record<string, unknown>>(llmRes.content);
    let key = String(
      p.key || `custom_${Date.now().toString(36).slice(-4)}`,
    ).replace(/[^a-zA-Z0-9_]/g, "");
    if (!key || body.existingKeys.includes(key)) {
      key = `${key || "stat"}_${Date.now().toString(36).slice(-3)}`;
    }

    const label = editorialText(p.label, "新增状态").slice(0, 20);
    const t = (p.type && typeof p.type === "object" ? p.type : {}) as Record<
      string,
      unknown
    >;
    const kind = String(t.kind || "number");

    let type: Schema08TypeSpec;
    if (kind === "boolean") type = { kind: "boolean" };
    else if (kind === "enum") {
      const opts = Array.isArray(t.options)
        ? t.options.map(String).filter(Boolean)
        : ["低", "中", "高"];
      type = { kind: "enum", options: opts.length ? opts : ["低", "中", "高"] };
    } else if (kind === "list") {
      type = { kind: "list", itemKind: "string", maxItems: 20 };
    } else if (kind === "string") {
      type = { kind: "string", maxLength: 80 };
    } else {
      type = {
        kind: "number",
        min: typeof t.min === "number" ? t.min : 0,
        max: typeof t.max === "number" ? t.max : 100,
        unit: typeof t.unit === "string" ? t.unit : "",
      };
    }

    const rawDisplay = String(p.recommendedDisplay || "");
    const recommendedDisplay: WidgetDisplayType = DISPLAY_BY_KIND[
      type.kind
    ].includes(rawDisplay as WidgetDisplayType)
      ? (rawDisplay as WidgetDisplayType)
      : inferDefaultDisplayType(key, label, type.kind);

    const item: StateProposalItem = {
      key,
      label,
      type,
      initialValue:
        type.kind === "number"
          ? Number.isFinite(Number(p.initialValue))
            ? Number(p.initialValue)
            : 50
          : type.kind === "boolean"
            ? p.initialValue === true || p.initialValue === "true"
            : type.kind === "list"
              ? Array.isArray(p.initialValue)
                ? p.initialValue.map(String)
                : []
              : type.kind === "enum"
                ? type.options.includes(String(p.initialValue))
                  ? String(p.initialValue)
                  : type.options[0]
                : String(p.initialValue ?? ""),
      recommendedDisplay,
      slot: p.slot === "top-bar" ? "top-bar" : "sidebar",
      rationale: editorialText(
        p.rationale,
        displayReason(label, recommendedDisplay),
      ),
      inheritedFromCard: false,
      accepted: true,
      maxIcons:
        typeof p.maxIcons === "number"
          ? p.maxIcons
          : recommendedDisplay === "battery" || recommendedDisplay === "hearts"
            ? 5
            : undefined,
      columns: recommendedDisplay === "inventory-grid" ? 2 : undefined,
    };

    return NextResponse.json({ item });
  } catch (err) {
    return NextResponse.json(
      { error: publicError(err, "新增状态项失败") },
      { status: 500 },
    );
  }
}

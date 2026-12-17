import { publicError } from "@/lib/agent/model-transport";
import { NextResponse } from "next/server";
import type { LLMConfig } from "@/types/work";
import { callUserLLM } from "@/lib/agent/llm-proxy";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { config?: LLMConfig };
    if (!body?.config) {
      return NextResponse.json(
        { ok: false, error: "缺少模型配置" },
        { status: 400 },
      );
    }

    const started = Date.now();
    const res = await callUserLLM({
      config: body.config,
      messages: [
        {
          role: "system",
          content: "You are a connectivity probe. Reply with OK only.",
        },
        { role: "user", content: "Reply with OK" },
      ],
      temperature: 0,
      maxTokens: body.config.provider === "anthropic" ? 1024 : 256,
      timeoutMs: 120000,
    });

    if (!res.content.trim()) {
      return NextResponse.json(
        { ok: false, error: "模型未返回可用的文字回复，请重试或切换模型。" },
        { status: 422 },
      );
    }

    return NextResponse.json({
      ok: true,
      model: res.model,
      latencyMs: Date.now() - started,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: publicError(err, "连接测试失败") },
      { status: 400 },
    );
  }
}

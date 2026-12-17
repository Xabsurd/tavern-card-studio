import { NextResponse } from "next/server";
import {
  characterFields,
  fields,
  parseCharacter,
} from "@/lib/agent/create-card";
import { callUserLLM, extractJsonFromLLMText } from "@/lib/agent/llm-proxy";
import { publicError } from "@/lib/agent/model-transport";

export async function POST(req: Request) {
  try {
    const { config, idea, only, current } = await req.json();
    if (
      !config?.apiKey ||
      typeof idea !== "string" ||
      !idea.trim() ||
      idea.length > 1800 ||
      (only !== undefined && !fields.includes(only))
    )
      return NextResponse.json(
        { error: "请填写故事构想并连接模型。" },
        { status: 400 },
      );
    const result = await callUserLLM({
      config,
      temperature: 0.8,
      maxTokens: 3600,
      jsonMode: true,
      messages: [
        {
          role: "system",
          content:
            "你是互动小说作者。根据用户的灵感写一张原创中文角色卡。返回扁平 JSON 对象，值全部为纯文本，不含说明、标签、代码、思考过程。字段含义为" +
            JSON.stringify(characterFields) +
            "。姓名只写名字，开场白以具体动作和对白邀请玩家回应，不代替玩家行动。世界书写两到四条，每行用关键词｜设定。初始状态两到五项，每行用名称: 数字/上限。人物、设定与状态彼此呼应。" +
            (only
              ? "只重写并返回 " + only + " 字段，保持已有其他设定。"
              : "必须包含所有字段。"),
        },
        {
          role: "user",
          content: JSON.stringify({
            idea,
            only,
            current: only ? current : undefined,
          }).slice(0, 18000),
        },
      ],
    });
    return NextResponse.json({
      character: parseCharacter(extractJsonFromLLMText(result.content), only),
    });
  } catch (e) {
    return NextResponse.json(
      { error: publicError(e, "角色资料不完整，请重试。") },
      { status: 422 },
    );
  }
}

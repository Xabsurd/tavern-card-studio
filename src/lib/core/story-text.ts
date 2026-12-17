import { withoutModelNotes, stripHtmlToPlainText } from "./card-parser";

// A model can append a plain-text panel even inside valid response JSON.
const statusAppendix =
  /(?:^|\r?\n)(?:[ \t]*(?:-{3,}|_{3,})[ \t]*\r?\n)?[ \t]*(?:#{1,6}[ \t]+)?(?:【|\[|\*\*)?(?:当前状态|本轮状态|角色状态|状态栏|状态面板|状态更新|行动建议)(?:】|\]|\*\*)?[：:]?[ \t]*\r?\n(?=[ \t]*(?:[-*•][ \t]+|\d+[.)、][ \t]+|(?:\*\*)?(?:时间|地点|当前任务|生命|精力|好感度|信用点|持有物品)[：:]))/;

function stripStatusAppendix(text: string) {
  const index = text.search(statusAppendix);
  return index < 0 ? text : text.slice(0, index);
}

// Remove model-only notes and embedded status blocks from the reading view.
// The original file, including its markup, stays in the archive.
export function storyText(text: string, title = ""): string {
  const plain = stripHtmlToPlainText(
    withoutModelNotes(text)
      .replace(
        /<(think|thinking|reasoning|analysis|status|statusbar|stateops|script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi,
        "",
      )
      .replace(
        /<mc\b[^>]*>([\s\S]*?)<\/mc>/gi,
        (_, body: string) =>
          body.match(/<txt\b[^>]*>([\s\S]*?)<\/txt>/i)?.[1] || "",
      )
      .replace(
        /<details\b[^>]*>\s*<summary[^>]*>[^<]*(?:状态|面板|status|属性)[\s\S]*?(?:<\/details>|$)/gi,
        "",
      )
      .replace(/```(?:json|html|css)[\s\S]*?(?:```|$)/gi, "")
      .replace(
        /^\s*(?:【(?:开局引子|本地预演模式)[^】]*】|（当前处于无 Key 本地预演模式.*|此刻，你正站在故事的起点。四周的气息.*|(?:思考过程|分析过程|输出格式|状态变更|以下是.*?回复|作为(?:一个|一名)?\s*AI|我(?:将|会|需要)(?:按照|根据|遵循|输出))[:：\s]?.*)$/gim,
        "",
      )
      .replace(/^.*(?:schema\s*0\.8|["']stateOps["']\s*:).*$/gim, "")
      .replace(/\{\{user\}\}/gi, "你")
      .replace(/\{\{char\}\}/gi, () => title || "对方"),
  );
  return stripStatusAppendix(plain).trimEnd();
}

export function editorialText(raw: unknown, fallback: string) {
  return typeof raw === "string" &&
    raw.trim() &&
    !/status_tag|html_details|schema\s*0\.8|stateops|agent|json|[<>]|作为(?:一个|一名)?\s*AI|我(?:将|会|需要)(?:根据|按照|遵循|输出)|提示词|零副作用|[{}]/i.test(
      raw,
    )
    ? raw.trim()
    : fallback;
}

export function friendlyError(error: unknown, fallback: string) {
  const msg = error instanceof Error ? error.message : "";
  if (/模型返回的分析格式不完整/.test(msg))
    return "模型返回的分析格式不完整，请重试。";
  if (/模型未返回有效的状态方案/.test(msg))
    return "模型没有给出可用的状态建议，请重试。";
  if (/此地址尚未启用/.test(msg))
    return "此模型地址尚未启用，请在模型设置中选择已支持的接口。";
  if (/401|403|api.?key|密钥|授权/i.test(msg))
    return "无法连接模型，请在模型设置中检查密钥和访问权限。";
  if (/429|限流|频率/.test(msg)) return "请求过于频繁，请稍后再试。";
  if (/timeout|超时|abort/i.test(msg)) return "等待回复超时，请重试。";
  if (/fetch|network|网络|连接失败/i.test(msg))
    return "连接失败，请检查网络和模型地址。";
  if (/404|模型不存在/.test(msg))
    return "找不到模型，请检查模型名称和接口地址。";
  if (/模型未返回有效的局部修改提案/.test(msg))
    return "模型未能给出有效的修改方案，请换种方式描述重试。";
  if (/修改对象与所选状态不符|颜色不可用|展示形式不可用|布局不可用/.test(msg))
    return msg;
  return fallback;
}

// Keep a card's full title in the archive. Remove decorative wrappers and trailing lists of tags in the reader.
export function readingTitle(value: string) {
  const text = value
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200d]/gu, "")
    .trim();
  return (
    text
      .replace(/\s*【[^【】/／]+(?:[/／][^【】/／]+){2,}】\s*$/u, (match) =>
        /18|成人/i.test(match) ? match : "",
      )
      .replace(/^【([^【】]+)】(?=\s*(?:[（(]|$))/u, "$1")
      .trim() ||
    text ||
    "未命名故事"
  );
}

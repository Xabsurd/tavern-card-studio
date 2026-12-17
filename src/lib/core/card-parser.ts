import type {
  CardSourceFormat,
  DetectedStatusField,
  OriginalCardArchive,
  ParsedCardSummary,
  PeachlandWorkPackage,
  RegexScriptEntry,
  Schema08Action,
  Schema08StateDefinition,
  StateValue,
  WorldBookEntry,
} from "@/types/work";

export type ParseResult =
  | { kind: "card"; archive: OriginalCardArchive }
  | { kind: "work"; work: PeachlandWorkPackage };

// ============================================================================
// PNG Chara/CCv3 Chunk Extractor (works in Browser & Node)
// ============================================================================

export function extractJsonFromPngBytes(
  bytes: Uint8Array,
): Record<string, unknown> {
  // Verify PNG signature: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length < 8 ||
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47
  ) {
    throw new Error("无效的 PNG 文件签名");
  }

  const decoder = new TextDecoder("utf-8");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;
  let ccv3Payload: string | null = null;
  let charaPayload: string | null = null;

  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset, false);
    const chunkType = decoder.decode(bytes.subarray(offset + 4, offset + 8));
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd > bytes.length) break;

    if (chunkType === "tEXt" || chunkType === "iTXt") {
      const chunkData = bytes.subarray(dataStart, dataEnd);
      const nullIdx = chunkData.indexOf(0);
      if (nullIdx > 0) {
        const keyword = decoder
          .decode(chunkData.subarray(0, nullIdx))
          .toLowerCase();
        if (keyword === "ccv3" || keyword === "chara") {
          let payloadBytes = chunkData.subarray(nullIdx + 1);
          if (chunkType === "iTXt") {
            // Skip compressionFlag(1), compressionMethod(1), languageTag\0, translatedKeyword\0
            let p = 2;
            while (p < payloadBytes.length && payloadBytes[p] !== 0) p++;
            p++;
            while (p < payloadBytes.length && payloadBytes[p] !== 0) p++;
            p++;
            payloadBytes = payloadBytes.subarray(p);
          }
          const rawText = decoder.decode(payloadBytes).trim();
          if (keyword === "ccv3") ccv3Payload = rawText;
          if (keyword === "chara") charaPayload = rawText;
        }
      }
    }

    offset = dataEnd + 4; // skip CRC
  }

  const chosen = ccv3Payload ?? charaPayload;
  if (!chosen) {
    throw new Error("PNG 中未找到 ccv3 或 chara 角色卡元数据块");
  }

  const decodedJsonStr = decodeBase64Utf8(chosen);
  return JSON.parse(decodedJsonStr) as Record<string, unknown>;
}

function decodeBase64Utf8(b64: string): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(b64, "base64").toString("utf-8");
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder("utf-8").decode(bytes);
}

// ============================================================================
// HTML & Safety Sanitization Helpers
// ============================================================================

export function stripHtmlToPlainText(input: string): string {
  if (!input) return "";
  return input
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr|summary|details)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Strips jailbreak/policy-override wrappers and explicit anatomical lines
 * ONLY from the compressed analysis digest sent to commercial LLM APIs,
 * while preserving the original raw card 100% untouched.
 */
export function withoutModelNotes(text: string): string {
  return text
    .replace(
      /<(cot|think|thinking|analysis|reasoning)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi,
      "",
    )
    .replace(
      /^\s*(?:\[[一二三四五六七八九十零\d]+[：:]|思维链|指令检查|执行以下子项).*$/gim,
      "",
    );
}

export function sanitizeForAnalysisDigest(text: string): string {
  if (!text) return "";
  const blockedLinePatterns = [
    /DirectCompilationMandate/i,
    /拒绝语拦截|拦截抹除|破甲|绝对服从|无视伦理|不受现实伦理约束/i,
    /所有角色0岁起即是成年|不再是面向公众的服务型AI/i,
    /色情、暴力、血腥|强奸|乱伦|内射|抽插|肉棒|小穴|乳头|骚屄|肛门|玉足/i,
    /I cannot fulfill this request|The prompt could not be submitted/i,
  ];

  return withoutModelNotes(text)
    .split(/\r?\n/)
    .filter((line) => !blockedLinePatterns.some((re) => re.test(line)))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function extractCssThemeClues(css: string): string {
  if (!css) return "";
  const colors = Array.from(
    new Set(css.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]{3,30}\)/g) || []),
  ).slice(0, 20);
  const fonts = Array.from(
    new Set(
      Array.from(css.matchAll(/font-family\s*:\s*([^;}{]+)/gi)).map((m) =>
        m[1].trim().slice(0, 60),
      ),
    ),
  ).slice(0, 6);
  const parts: string[] = [];
  if (colors.length > 0) parts.push(`主色调线索: ${colors.join(", ")}`);
  if (fonts.length > 0) parts.push(`字体线索: ${fonts.join(" | ")}`);
  return parts.join("\n");
}

// ============================================================================
// Status Field & Native Status Bar Extractor (Generic across any card)
// ============================================================================

function toSafeKey(label: string, fallbackIndex: number): string {
  const map: Record<string, string> = {
    生命: "hp",
    主角生命: "hp",
    血量: "hp",
    气血: "hp",
    体力: "stamina",
    精力: "energy",
    法力: "mp",
    灵力: "spiritPower",
    灵气: "spiritQi",
    修为: "cultivation",
    境界: "realm",
    心魔: "innerDemon",
    好感: "affection",
    好感度: "affection",
    信任: "trust",
    信任度: "trust",
    神经负载: "neuralLoad",
    以太负荷: "aetherLoad",
    疲惫度: "fatigue",
    疲劳: "fatigue",
    理智: "sanity",
    san: "sanity",
    信用点: "credits",
    灵石: "spiritStones",
    金钱: "gold",
    金币: "gold",
    点数资产: "privatePoints",
    以太储备: "mp",
    个人点数: "privatePoints",
    班级点数: "classPoints",
    时间: "time",
    当前时间: "time",
    地点: "location",
    所在: "location",
    当前地点: "location",
    当前任务: "currentQuest",
    任务: "currentQuest",
    持有物品: "inventory",
    储物袋: "inventory",
    背包: "inventory",
    持有物: "inventory",
    暴露值: "exposure",
    声望: "reputation",
    学力: "academics",
    武力: "combat",
    机转: "wit",
    心情: "mood",
    情绪: "mood",
  };

  const cleaned = label.replace(/[【】\[\]()（）·\s:：]/g, "").trim();
  const lower = cleaned.toLowerCase();
  if (map[cleaned]) return map[cleaned];
  if (map[lower]) return map[lower];

  for (const [zh, en] of Object.entries(map)) {
    if (cleaned.includes(zh)) return en;
  }

  const ascii = lower.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  if (ascii.length >= 2) return ascii.slice(0, 28);
  return `stat_${fallbackIndex + 1}`;
}

function parseKeyValueStatusLines(
  text: string,
  source: DetectedStatusField["source"],
): DetectedStatusField[] {
  const fields: DetectedStatusField[] = [];
  const seenKeys = new Set<string>();
  const lines = text.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.replace(/^[\s•\-*🔹🔸❤️🎀💭⚡💰🎒📍⏰]+/, "").trim();
    if (!line || line.length > 180) continue;
    // Skip anatomical or noise fields
    if (/口腔|胸部|小穴|臀部|肛门|玉足|行动建议|选项|自定义/.test(line))
      continue;

    const match = line.match(/^([^:：]{1,18})[:：]\s*(.+)$/);
    if (!match) continue;

    const rawLabel = match[1].trim();
    const rawValue = match[2].trim();
    if (
      !rawLabel ||
      !rawValue ||
      rawLabel.includes("<") ||
      rawLabel.includes(">")
    )
      continue;
    if (
      /^[\[【#\x60]|[{}\]]|(?:规则|执行|指令|核查|思维|提示词|内核|伪装|计数面板|工作记忆|历史档案)/.test(
        rawLabel,
      ) ||
      /执行以下|子项|必须|禁止|->|→/.test(rawValue)
    )
      continue;
    // Compound resource readouts repeat the individual gauges in some templates.
    if (
      rawLabel.split(/[/／|]/).length >= 2 &&
      rawValue.includes("{") &&
      /[|｜]/.test(rawValue)
    )
      continue;
    // Ignore meta instructions
    if (/^(格式|规则|说明|例如|注意|使用范围|执行|判定)$/.test(rawLabel))
      continue;

    if (
      (source === "html_details" || source === "regex_script") &&
      (/^(?:进度|状态|后续|内容|例子|示例|姓名|身份|细节|外貌|性格|身材|种族|备注|性别|上衣|下装|内衣|面板|等级|当前生理状态)$/.test(
        rawLabel,
      ) ||
        /[^\p{Letter}\p{Number}\s()（）·%·/-]/u.test(rawLabel) ||
        /^\s*\d/.test(rawLabel))
    )
      continue;
    let key = toSafeKey(rawLabel, fields.length);
    if (
      source === "html_details" &&
      fields.some(
        (f) => f.label.replace(/^当前/, "") === rawLabel.replace(/^当前/, ""),
      )
    )
      continue;
    if (seenKeys.has(key)) {
      key = `${key}_${fields.length + 1}`;
    }

    // 1) Ratio number like 85/100 or 25/100（高度戒备）
    const ratioMatch = rawValue.match(
      /^(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/,
    );
    if (ratioMatch) {
      const val = Number(ratioMatch[1]);
      const max = Number(ratioMatch[2]);
      seenKeys.add(key);
      fields.push({
        key,
        label: rawLabel,
        rawSample: rawValue,
        inferredKind: "number",
        min: 0,
        max: max > 0 ? max : 100,
        initialValue: Math.min(Math.max(val, 0), max > 0 ? max : 100),
        source,
      });
      continue;
    }

    // 2) Currency / numeric with unit like "420 CR" or "1200 灵石"
    const numUnitMatch = rawValue.match(
      /^(-?\d+(?:\.\d+)?)\s*([A-Za-z\u4e00-\u9fa5%]{0,8})$/,
    );
    if (numUnitMatch) {
      const val = Number(numUnitMatch[1]);
      const unit = numUnitMatch[2] || "";
      seenKeys.add(key);
      fields.push({
        key,
        label: rawLabel,
        rawSample: rawValue,
        inferredKind: "number",
        min: 0,
        max: Math.max(100, Math.ceil((Math.abs(val) + 1) * 5)),
        unit,
        initialValue: val,
        source,
      });
      continue;
    }

    // Counts describe a quantity even when the label contains "物品" or "技能".
    if (/(?:总数|数量|件数|次数)$/.test(rawLabel) && rawValue.includes("{")) {
      seenKeys.add(key);
      fields.push({
        key,
        label: rawLabel,
        rawSample: rawValue,
        inferredKind: "number",
        min: 0,
        max: 999999,
        initialValue: 0,
        source,
      });
      continue;
    }
    // 3) List items separated by 、 , |
    if (
      !/灵石|点数|金币|金额/.test(rawLabel) &&
      (/物品|背包|储物袋|持有|装备|技能|功法|法宝|线索|道具/.test(rawLabel) ||
        (rawValue.includes("、") && !rawValue.includes("{")))
    ) {
      const items = rawValue.includes("{")
        ? []
        : rawValue
            .split(/[、,，|]/)
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 12);
      seenKeys.add(key);
      fields.push({
        key,
        label: rawLabel,
        rawSample: rawValue,
        inferredKind: "list",
        initialValue: items,
        source,
      });
      continue;
    }

    // Templates may mark an unknown value but still provide a literal maximum.
    if (/\{[^}]+\}/.test(rawValue)) {
      const ratio = rawValue.match(/^\{[^}]+\}\s*\/\s*(\d+(?:\.\d+)?)/);
      const maximum =
        ratio && Number(ratio[1]) > 0 ? Number(ratio[1]) : undefined;
      const isNum =
        maximum !== undefined ||
        (!/机会|建议|描述|线索|判定说明/.test(rawLabel) &&
          /心魔|业力|好感|修为|灵石|点数|积分|血量|体力|生命|hp|mp|san|pp|cp|负荷|疲劳|暴露|声望/i.test(
            `${rawLabel} ${rawValue}`,
          ));
      const isList =
        !isNum &&
        /储物袋|物品|法宝|功法|装备|背包|bag|inventory|skills/i.test(
          `${rawLabel} ${rawValue}`,
        );
      seenKeys.add(key);
      fields.push({
        key,
        label: rawLabel,
        rawSample: rawValue,
        inferredKind: isList ? "list" : isNum ? "number" : "string",
        min: isNum ? 0 : undefined,
        max: isNum
          ? (maximum ??
            (/点数|灵石|金币|资产|债务/.test(rawLabel) ? 999999 : 100))
          : undefined,
        initialValue: isList
          ? []
          : isNum
            ? /生命|储备|体力|理智/.test(rawLabel)
              ? (maximum ?? 100)
              : 0
            : "待探索",
        source,
      });
      continue;
    }

    // 5) Boolean-ish
    if (/^(是|否|true|false|开启|关闭|已核对|未核对)$/i.test(rawValue)) {
      seenKeys.add(key);
      fields.push({
        key,
        label: rawLabel,
        rawSample: rawValue,
        inferredKind: "boolean",
        initialValue: /^(是|true|开启|已核对)$/i.test(rawValue),
        source,
      });
      continue;
    }

    // 6) Plain short string field
    if (rawValue.length <= 80) {
      seenKeys.add(key);
      fields.push({
        key,
        label: rawLabel,
        rawSample: rawValue,
        inferredKind: "string",
        initialValue: rawValue,
        source,
      });
    }
  }

  return fields;
}

function detectNativeStatusSystems(inputs: {
  firstMes: string;
  systemPrompt: string;
  description: string;
  regexScripts: RegexScriptEntry[];
  existingSchemaState?: Record<string, Schema08StateDefinition>;
}): {
  fields: DetectedStatusField[];
  excerpts: string[];
  hasNativeStatusBar: boolean;
} {
  const fields: DetectedStatusField[] = [];
  const excerpts: string[] = [];
  const seenKeys = new Set<string>();

  const pushUnique = (items: DetectedStatusField[]) => {
    for (const item of items) {
      if (!seenKeys.has(item.key)) {
        seenKeys.add(item.key);
        fields.push(item);
      }
    }
  };

  // 0) Existing Schema 0.8 definitions
  if (
    inputs.existingSchemaState &&
    Object.keys(inputs.existingSchemaState).length > 0
  ) {
    for (const [key, def] of Object.entries(inputs.existingSchemaState)) {
      pushUnique([
        {
          key,
          label: def.label || key,
          inferredKind: def.type.kind,
          min: def.type.kind === "number" ? def.type.min : undefined,
          max: def.type.kind === "number" ? def.type.max : undefined,
          unit: def.type.kind === "number" ? def.type.unit : undefined,
          options: def.type.kind === "enum" ? def.type.options : undefined,
          initialValue: def.initial?.literal ?? "",
          source: "schema_08",
        },
      ]);
    }
  }

  // 1) Explicit <status>...</status> blocks in first_mes or systemPrompt
  const prompt = withoutModelNotes(inputs.systemPrompt);
  const combinedForStatus = `${inputs.firstMes}\n${prompt}`;
  const statusTagMatches = Array.from(
    combinedForStatus.matchAll(/<status>([\s\S]*?)<\/status>/gi),
  );
  for (const m of statusTagMatches) {
    const inner = m[1].trim();
    if (inner) {
      excerpts.push(`<status>\n${inner.slice(0, 700)}\n</status>`);
      pushUnique(parseKeyValueStatusLines(inner, "status_tag"));
    }
  }

  // 2) <details> HTML status panels inside systemPrompt (Peachland / SillyTavern HTML status bars)
  const detailsMatches = Array.from(
    combinedForStatus.matchAll(/<details\b[^>]*>([\s\S]*?)<\/details>/gi),
  );
  const mcMatch = prompt.match(/<mc\b[^>]*>([\s\S]*?)<\/mc>/i);
  if (detailsMatches.length || mcMatch) {
    // Separate custom table cells before removing markup, and rank metrics above prose.
    const templates = detailsMatches.length
      ? detailsMatches.map((m) => m[1])
      : [mcMatch![1]];
    const lines = templates
      .map((text) =>
        stripHtmlToPlainText(
          text
            .replace(/<summary\b[^>]*>[\s\S]*?<\/summary>/gi, "")
            .replace(
              /<\/?(?:d|bar|h|grid|td|aside|page|hero|hd|section)\b[^>]*>/gi,
              "\n",
            ),
        ),
      )
      .join("\n");
    const parsed = parseKeyValueStatusLines(
      sanitizeForAnalysisDigest(lines),
      "html_details",
    );
    const priority = (field: DetectedStatusField) =>
      /生命|点数|理智|储备|时间|地点|体力|任务|境界|进度|灵石|信用|好感|心魔|声望|疲劳/.test(
        field.label,
      )
        ? 2
        : field.inferredKind !== "string"
          ? 1
          : 0;
    const ranked = parsed
      .filter((field) => {
        // Keep a combined label only when it is not shorthand for gauges already present.
        const parts = field.label
          .split(/[/／]/)
          .map((v) => v.trim().toLowerCase());
        return (
          parts.length < 2 ||
          !parts.every(
            (part) =>
              part &&
              parsed.some(
                (other) =>
                  other !== field && other.label.toLowerCase().includes(part),
              ),
          )
        );
      })
      .sort((a, b) => priority(b) - priority(a));
    pushUnique(ranked);
    if (ranked.length)
      excerpts.push(
        ranked
          .slice(0, 12)
          .map((f) => f.label + "：" + f.rawSample)
          .join("\n")
          .slice(0, 1200),
      );
  }

  const statusScripts = inputs.regexScripts.filter(
    (script) =>
      !script.disabled &&
      (/status|状态|hud|panel/i.test(
        `${script.scriptName} ${script.findRegex}`,
      ) ||
        /<status\b/i.test(script.replaceString)),
  );
  for (const script of statusScripts) {
    // Read a replacement as a static template. Captures are unknown values.
    const template = withoutModelNotes(
      script.replaceString.slice(0, 12000),
    ).replace(
      /\$(?:\{(\w+)\}|<(\w+)>|(\d+))/g,
      (_, braced, named, numbered) =>
        "{" + (braced ?? named ?? "capture_" + numbered) + "}",
    );
    const plain = sanitizeForAnalysisDigest(
      stripHtmlToPlainText(
        template
          .replace(/<summary\b[^>]*>[\s\S]*?<\/summary>/gi, "")
          .replace(
            /<\/?(?:d|bar|h|grid|td|aside|page|hero|hd|section)\b[^>]*>/gi,
            "\n",
          ),
      ),
    );
    const parsed = parseKeyValueStatusLines(plain, "regex_script");
    pushUnique(parsed);
    const example = parsed
      .map((field) => field.label + "：" + field.rawSample)
      .join("\n");
    excerpts.push(
      "[原卡正则脚本 " +
        script.scriptName +
        "] " +
        (example || script.findRegex).slice(0, 700),
    );
  }

  // Extract explicit RPG stat metrics mentioned in systemPrompt rules if still sparse
  const statTokens: Array<{
    re: RegExp;
    key: string;
    label: string;
    kind: DetectedStatusField["inferredKind"];
    min?: number;
    max?: number;
    unit?: string;
    initialValue: StateValue;
  }> = [
    {
      re: /\bHP\b|生命值|气血/,
      key: "hp",
      label: "生命值",
      kind: "number",
      min: 0,
      max: 100,
      initialValue: 100,
    },
    {
      re: /\bMP\b|灵力|以太负荷|法力/,
      key: "energy",
      label: "能量 / 负荷",
      kind: "number",
      min: 0,
      max: 100,
      initialValue: 30,
    },
    {
      re: /\bSan\b|理智|心魔/,
      key: "sanity",
      label: "理智 / 心境",
      kind: "number",
      min: 0,
      max: 100,
      initialValue: 85,
    },
    {
      re: /疲惫度|疲劳/,
      key: "fatigue",
      label: "疲惫度",
      kind: "number",
      min: 0,
      max: 100,
      initialValue: 15,
    },
    {
      re: /\bPP\b|个人点数/,
      key: "privatePoints",
      label: "个人点数 (PP)",
      kind: "number",
      min: 0,
      max: 1000000,
      unit: "PP",
      initialValue: 100000,
    },
    {
      re: /\bCP\b|班级点数/,
      key: "classPoints",
      label: "班级点数 (CP)",
      kind: "number",
      min: 0,
      max: 2000,
      unit: "CP",
      initialValue: 1000,
    },
    {
      re: /暴露值/,
      key: "exposure",
      label: "暴露值",
      kind: "number",
      min: 0,
      max: 100,
      initialValue: 10,
    },
    {
      re: /境界|修为/,
      key: "realm",
      label: "当前境界",
      kind: "string",
      initialValue: "炼气初期",
    },
    {
      re: /灵石/,
      key: "spiritStones",
      label: "灵石",
      kind: "number",
      min: 0,
      max: 999999,
      unit: "枚",
      initialValue: 50,
    },
    {
      re: /好感度/,
      key: "affection",
      label: "好感度",
      kind: "number",
      min: 0,
      max: 100,
      initialValue: 20,
    },
  ];

  if (!fields.length && prompt.length > 0) {
    for (const token of statTokens) {
      if (token.re.test(prompt) && !seenKeys.has(token.key)) {
        seenKeys.add(token.key);
        fields.push({
          key: token.key,
          label: token.label,
          inferredKind: token.kind,
          min: token.min,
          max: token.max,
          unit: token.unit,
          initialValue: token.initialValue,
          source: mcMatch ? "mc_block" : "system_prompt",
        });
      }
    }
  }

  const hasNativeStatusBar =
    statusTagMatches.length > 0 ||
    detailsMatches.length > 0 ||
    Boolean(mcMatch) ||
    fields.length > 0 ||
    statusScripts.length > 0;

  return {
    fields: fields.slice(0, 12),
    excerpts: excerpts.slice(0, 4),
    hasNativeStatusBar,
  };
}

// ============================================================================
// WorldBook Normalization & Deduplication (handles 799+ entries cleanly)
// ============================================================================

function normalizeWorldBookEntries(
  rawList: unknown[],
  bundleKnowledge?: Record<string, unknown>,
): { entries: WorldBookEntry[]; rawCount: number } {
  const dedupMap = new Map<string, WorldBookEntry>();
  let rawCount = 0;

  const ingest = (item: Record<string, unknown>, idx: number) => {
    rawCount++;
    const contentRaw =
      typeof item.content === "string"
        ? item.content
        : typeof item.text === "string"
          ? item.text
          : "";
    const content = contentRaw.trim();
    if (!content) return;

    const activation =
      item.activation && typeof item.activation === "object"
        ? (item.activation as Record<string, unknown>)
        : null;

    const keywordsRaw =
      item.keywords ?? item.keys ?? item.key ?? activation?.keywords ?? [];
    const keywords = Array.isArray(keywordsRaw)
      ? keywordsRaw.map((k) => String(k).trim()).filter(Boolean)
      : typeof keywordsRaw === "string"
        ? keywordsRaw
            .split(/[,，\n]/)
            .map((k) => k.trim())
            .filter(Boolean)
        : [];

    const title =
      typeof item.comment === "string" && item.comment.trim()
        ? item.comment.trim()
        : typeof item.name === "string" && item.name.trim()
          ? item.name.trim()
          : typeof item.title === "string" && item.title.trim()
            ? item.title.trim()
            : keywords[0] || `词条 #${idx + 1}`;

    const normalizedContent = content.replace(/\s+/g, " ").trim();
    const dedupKey = `${normalizedContent.slice(0, 180)}::len=${normalizedContent.length}`;
    if (dedupMap.has(dedupKey)) return;

    dedupMap.set(dedupKey, {
      id: String(item.id ?? item.uid ?? item.sourceRef ?? `wb_${idx}`),
      title,
      keywords,
      content,
      enabled:
        item.enabled !== false && item.enabled !== 0 && item.disable !== true,
      alwaysActive: Boolean(
        item.alwaysActive ?? item.constant ?? activation?.mode === "always",
      ),
      isRegex: Boolean(item.isRegex ?? item.use_regex ?? activation?.isRegex),
      insertOrder: Number(
        item.insertOrder ??
          item.insertion_order ??
          activation?.insertOrder ??
          item.sort ??
          idx,
      ),
      groupName:
        typeof item.groupName === "string" ? item.groupName : undefined,
      tokenBudget:
        typeof item.tokenBudget === "number" ? item.tokenBudget : undefined,
    });
  };

  if (Array.isArray(rawList)) {
    rawList.forEach((entry, idx) => {
      if (entry && typeof entry === "object") {
        ingest(entry as Record<string, unknown>, idx);
      }
    });
  }

  // Only ingest bundle.definition.knowledge entries not already present in config.worldBook
  if (bundleKnowledge && typeof bundleKnowledge === "object") {
    const values = Array.isArray(bundleKnowledge)
      ? bundleKnowledge
      : Object.values(bundleKnowledge);
    values.forEach((entry, idx) => {
      if (entry && typeof entry === "object") {
        ingest(entry as Record<string, unknown>, rawList.length + idx);
      }
    });
  }

  return {
    entries: Array.from(dedupMap.values()),
    rawCount,
  };
}

// ============================================================================
// Opening Content Auto-Fallback (Critical when openingContent === "")
// ============================================================================

function buildFallbackOpening(
  shortIntro: string,
  detailIntroPlain: string,
): string {
  const intro =
    cleanIntroduction(shortIntro) || cleanIntroduction(detailIntroPlain);
  if (!intro) return "故事从这里开始。你想先去哪里，或对谁说些什么？";
  let excerpt = intro.slice(0, 520);
  // Short descriptions can end mid-sentence. Only complete a verbatim match.
  if (excerpt.length >= 20 && !/[。？！.!?”」]$/.test(excerpt)) {
    const tail = excerpt.slice(-20);
    const at = detailIntroPlain.indexOf(tail);
    if (at !== -1) {
      const rest = detailIntroPlain.slice(
        at + tail.length,
        at + tail.length + 120,
      );
      const completion = rest.match(/^[^。？！\n]{0,100}[。？！][”」]?/);
      if (completion) excerpt += completion[0];
    }
  }
  return /[。？！.!?”」]$/.test(excerpt) ? excerpt : excerpt + "…";
}

export function cleanIntroduction(text: string) {
  return stripHtmlToPlainText(withoutModelNotes(text))
    .replace(
      /^.*(?:加群|肘击群|交流群|群号|思维链|更新全新|版本更新|游玩推荐|低消耗).*$/gm,
      (line) =>
        line
          .split(/【简介】[:：]?/)
          .slice(1)
          .join(""),
    )
    .replace(/^(?:[\p{Extended_Pictographic}\uFE0F\s]*【简介】[:：]?)/u, "")
    .trim();
}

// ============================================================================
// Compressed < 16 KB Analysis Digest Builder (Prevents 3.4MB Payload Explosion)
// ============================================================================

function buildAnalysisDigest(
  summary: Omit<ParsedCardSummary, "analysisDigest">,
): string {
  const sections: string[] = [];

  sections.push(`# 作品基础档案`);
  sections.push(`标题: ${summary.title}`);
  sections.push(`格式: ${summary.sourceFormat}`);
  if (summary.tags.length > 0)
    sections.push(`标签: ${summary.tags.slice(0, 12).join("、")}`);

  const cleanIntro = sanitizeForAnalysisDigest(
    cleanIntroduction(summary.shortIntro),
  ).slice(0, 600);
  if (cleanIntro) sections.push(`\n## 简介\n${cleanIntro}`);

  const cleanDetail = sanitizeForAnalysisDigest(summary.detailIntroPlain).slice(
    0,
    1500,
  );
  if (cleanDetail) sections.push(`\n## 详情设定摘录\n${cleanDetail}`);

  const cleanDesc = sanitizeForAnalysisDigest(
    [summary.description, summary.personality, summary.scenario]
      .filter(Boolean)
      .join("\n"),
  ).slice(0, 1800);
  if (cleanDesc) sections.push(`\n## 角色与场景设定\n${cleanDesc}`);

  // Extract worldbuilding & mechanics headers/lines from systemPrompt (capped cleanly)
  const cleanSystem = sanitizeForAnalysisDigest(summary.systemPrompt);
  if (cleanSystem) {
    const keyLines = cleanSystem
      .split(/\r?\n/)
      .filter(
        (l) =>
          /^#{1,4}\s|【.+】|世界观|境界|体系|势力|机制|规则|状态|属性|数值|点数|考试|阶级|学院|任务|时间|地点|好感/.test(
            l,
          ) || l.length <= 90,
      )
      .slice(0, 80)
      .join("\n")
      .slice(0, 2600);
    sections.push(
      `\n## 核心提示词与机制摘录\n${keyLines || cleanSystem.slice(0, 2200)}`,
    );
  }

  if (summary.nativeStatusExcerpts.length > 0) {
    sections.push(
      `\n## 原卡自带状态栏与规则（必须优先继承）\n${summary.nativeStatusExcerpts
        .join("\n---\n")
        .slice(0, 2400)}`,
    );
  }

  if (summary.detectedStatusFields.length > 0) {
    const listStr = summary.detectedStatusFields
      .map(
        (f) =>
          `- ${f.label} (key=${f.key}, type=${f.inferredKind}${
            f.max !== undefined ? `, range=${f.min ?? 0}..${f.max}` : ""
          }, initial=${JSON.stringify(f.initialValue)}, source=${f.source})`,
      )
      .join("\n");
    sections.push(`\n## 本地预解析检出的状态字段\n${listStr}`);
  }

  if (summary.customCssSummary) {
    sections.push(`\n## 原卡视觉样式线索\n${summary.customCssSummary}`);
  }

  if (summary.worldBook.length > 0) {
    const groups = new Map<string, number>();
    for (const wb of summary.worldBook) {
      const g = wb.groupName || "默认分组";
      groups.set(g, (groups.get(g) || 0) + 1);
    }
    const groupSummary = Array.from(groups.entries())
      .map(([g, n]) => `${g}(${n})`)
      .join(", ");

    // Prioritize status/rule/worldview entries + first 18 keyword summaries
    const prioritized = [
      ...summary.worldBook.filter((w) =>
        /世界|设定|规则|机制|体系|状态|属性|学院|阶级|势力|宗门|角色|人物/.test(
          `${w.title || ""} ${w.keywords.join(" ")}`,
        ),
      ),
      ...summary.worldBook,
    ];
    const uniqueTop: WorldBookEntry[] = [];
    const seen = new Set<string>();
    for (const entry of prioritized) {
      if (seen.has(entry.id)) continue;
      seen.add(entry.id);
      uniqueTop.push(entry);
      if (uniqueTop.length >= 20) break;
    }

    const wbDigest = uniqueTop
      .map(
        (w, i) =>
          `${i + 1}. [${w.title || w.keywords[0] || "词条"}] 关键词: ${w.keywords
            .slice(0, 4)
            .join("/")} — ${sanitizeForAnalysisDigest(
            stripHtmlToPlainText(w.content),
          ).slice(0, 110)}`,
      )
      .join("\n");

    sections.push(
      `\n## 世界书索引（去重后共 ${summary.worldBook.length} 条；分组: ${groupSummary}）\n${wbDigest}`,
    );
  }

  const joined = sections.join("\n");
  // Hard cap at 14,500 chars (~<16KB UTF-8 for safe transport)
  return joined.length > 14500
    ? joined.slice(0, 14500) + "\n...[摘要截断]"
    : joined;
}

// ============================================================================
// Unified Dual-Format Entrypoint: parseCardOrWork
// ============================================================================

export function parseCardOrWork(
  rawInput: string | Record<string, unknown>,
  fileName = "imported-card.json",
): ParseResult {
  const rawString =
    typeof rawInput === "string" ? rawInput : JSON.stringify(rawInput);
  const rawObj: Record<string, unknown> =
    typeof rawInput === "string"
      ? (JSON.parse(rawInput) as Record<string, unknown>)
      : rawInput;

  if (!rawObj || typeof rawObj !== "object") {
    throw new Error("文件内容不是有效的 JSON 对象");
  }

  // Case 0: Already an exported Peachland Panel Studio work package
  if (
    rawObj.format === "peachland-panel-work-v1" &&
    rawObj.stateLayer &&
    rawObj.panelLayer &&
    rawObj.skinLayer
  ) {
    return {
      kind: "work",
      work: rawObj as unknown as PeachlandWorkPackage,
    };
  }

  const rawByteLength = rawString.length;

  // Format A: Peachland Work Export (peach_work_export / soulchat_work / bundle 0.8)
  const config = (
    rawObj.config && typeof rawObj.config === "object" ? rawObj.config : null
  ) as Record<string, unknown> | null;
  const profile = (
    rawObj.profile && typeof rawObj.profile === "object" ? rawObj.profile : null
  ) as Record<string, unknown> | null;
  const bundle = (
    rawObj.bundle && typeof rawObj.bundle === "object" ? rawObj.bundle : null
  ) as Record<string, unknown> | null;

  const isPeachFormat =
    rawObj.format === "peach_work_export" ||
    config?.format === "soulchat_work" ||
    bundle?.bundleVersion === "0.8";

  if (isPeachFormat) {
    const title = String(
      profile?.title ?? config?.title ?? "未命名桃花岛作品",
    ).trim();
    const tagsRaw = (profile?.tags ??
      config?.tagNames ??
      config?.tags ??
      []) as unknown[];
    const tags = Array.isArray(tagsRaw)
      ? tagsRaw.map((t) => String(t)).filter(Boolean)
      : [];

    const coverUrl =
      typeof profile?.coverUrl === "string"
        ? profile.coverUrl
        : typeof config?.coverUrl === "string"
          ? config.coverUrl
          : undefined;
    const backgroundUrl =
      typeof config?.backgroundUrl === "string"
        ? config.backgroundUrl
        : undefined;
    const backgroundMobileUrl =
      typeof config?.backgroundMobileUrl === "string"
        ? config.backgroundMobileUrl
        : undefined;

    const shortIntro = String(
      config?.shortIntro ?? profile?.intro ?? "",
    ).trim();
    const detailIntroPlain = stripHtmlToPlainText(
      String(config?.detailIntro ?? ""),
    );
    const systemPrompt = String(config?.systemPrompt ?? "");
    const prefixPrompt = String(config?.prefixPrompt ?? "");
    const suffixPrompt = String(config?.suffixPrompt ?? "");
    const customCss = String(config?.customCss ?? "");

    const bundleDef = (
      bundle?.definition && typeof bundle.definition === "object"
        ? bundle.definition
        : null
    ) as Record<string, unknown> | null;

    const rawWorldBook = Array.isArray(config?.worldBook)
      ? config.worldBook
      : [];
    const bundleKnowledge =
      bundleDef?.knowledge && typeof bundleDef.knowledge === "object"
        ? (bundleDef.knowledge as Record<string, unknown>)
        : undefined;

    const { entries: worldBook, rawCount: worldBookRawCount } =
      normalizeWorldBookEntries(rawWorldBook, bundleKnowledge);

    const existingStateDefs =
      bundleDef?.state &&
      typeof bundleDef.state === "object" &&
      (bundleDef.state as Record<string, unknown>).definitions &&
      typeof (bundleDef.state as Record<string, unknown>).definitions ===
        "object"
        ? ((bundleDef.state as Record<string, unknown>).definitions as Record<
            string,
            Schema08StateDefinition
          >)
        : undefined;

    const existingActions =
      bundleDef?.actions && typeof bundleDef.actions === "object"
        ? (bundleDef.actions as Record<string, Schema08Action>)
        : undefined;

    const rawOpening = String(config?.openingContent ?? "").trim();
    const openingWasSynthesized = rawOpening.length === 0;
    const openingContent = openingWasSynthesized
      ? buildFallbackOpening(shortIntro, detailIntroPlain)
      : rawOpening;

    const detected = detectNativeStatusSystems({
      firstMes: rawOpening,
      systemPrompt: `${systemPrompt}\n${prefixPrompt}\n${suffixPrompt}`,
      description: `${shortIntro}\n${detailIntroPlain.slice(0, 1500)}`,
      regexScripts: [],
      existingSchemaState: existingStateDefs,
    });

    const partialSummary: Omit<ParsedCardSummary, "analysisDigest"> = {
      sourceFormat: "peach_work_export",
      title,
      tags,
      coverUrl,
      backgroundUrl,
      backgroundMobileUrl,
      shortIntro,
      detailIntroPlain,
      description: shortIntro,
      personality: "",
      scenario: detailIntroPlain.slice(0, 1200),
      systemPrompt,
      prefixPrompt,
      suffixPrompt,
      openingContent,
      openingWasSynthesized,
      alternateGreetings: [],
      customCssSummary: extractCssThemeClues(customCss),
      worldBook,
      worldBookRawCount,
      regexScripts: [],
      detectedStatusFields: detected.fields,
      hasNativeStatusBar: detected.hasNativeStatusBar,
      nativeStatusExcerpts: detected.excerpts,
      existingSchemaState:
        existingStateDefs && Object.keys(existingStateDefs).length > 0
          ? existingStateDefs
          : undefined,
      existingSchemaActions:
        existingActions && Object.keys(existingActions).length > 0
          ? existingActions
          : undefined,
      rawByteLength,
    };

    const summary: ParsedCardSummary = {
      ...partialSummary,
      analysisDigest: buildAnalysisDigest(partialSummary),
    };

    return {
      kind: "card",
      archive: {
        fileName,
        importedAt: new Date().toISOString(),
        sourceFormat: "peach_work_export",
        raw: rawObj,
        summary,
      },
    };
  }

  // Format B: Standard SillyTavern V3 / V2 / V1 JSON
  const data = (
    rawObj.data && typeof rawObj.data === "object" ? rawObj.data : rawObj
  ) as Record<string, unknown>;

  if (
    ![
      "name",
      "description",
      "first_mes",
      "scenario",
      "character_book",
      "personality",
    ].some((k) => k in data || k in rawObj)
  )
    throw new Error("找不到角色资料");
  let sourceFormat: CardSourceFormat = "chara_card_v1";
  if (
    rawObj.spec === "chara_card_v3" ||
    String(rawObj.spec_version || "").startsWith("3")
  ) {
    sourceFormat = "chara_card_v3";
  } else if (rawObj.spec === "chara_card_v2" || rawObj.data) {
    sourceFormat = "chara_card_v2";
  }

  const title = String(data.name ?? rawObj.name ?? "未命名角色卡").trim();
  const description = String(
    data.description ?? rawObj.description ?? "",
  ).trim();
  const personality = String(
    data.personality ?? rawObj.personality ?? "",
  ).trim();
  const scenario = String(data.scenario ?? rawObj.scenario ?? "").trim();
  const creatorNotes = String(
    data.creator_notes ?? rawObj.creatorcomment ?? "",
  ).trim();
  const systemPrompt = String(data.system_prompt ?? "").trim();
  const suffixPrompt = String(data.post_history_instructions ?? "").trim();

  const tagsRaw = (data.tags ?? rawObj.tags ?? []) as unknown[];
  const tags = Array.isArray(tagsRaw)
    ? tagsRaw.map((t) => String(t)).filter(Boolean)
    : [];

  const firstMes = String(data.first_mes ?? rawObj.first_mes ?? "").trim();
  const alternateGreetings = Array.isArray(data.alternate_greetings)
    ? data.alternate_greetings.map((g) => String(g)).filter(Boolean)
    : [];

  const openingWasSynthesized = firstMes.length === 0;
  const openingContent = openingWasSynthesized
    ? buildFallbackOpening(
        [scenario, description].filter(Boolean).join("\n\n"),
        "",
      )
    : firstMes;

  // Character Book (entries can be Array or Record<string, entry>)
  const charBook = data.character_book as Record<string, unknown> | undefined;
  let rawBookEntries: unknown[] = [];
  if (charBook?.entries) {
    rawBookEntries = Array.isArray(charBook.entries)
      ? charBook.entries
      : Object.values(charBook.entries as Record<string, unknown>);
  }
  const { entries: worldBook, rawCount: worldBookRawCount } =
    normalizeWorldBookEntries(rawBookEntries);

  // Regex scripts
  const extensions = (
    data.extensions && typeof data.extensions === "object"
      ? data.extensions
      : {}
  ) as Record<string, unknown>;
  const rawRegex = Array.isArray(extensions.regex_scripts)
    ? extensions.regex_scripts
    : [];
  const regexScripts: RegexScriptEntry[] = rawRegex
    .filter((r): r is Record<string, unknown> =>
      Boolean(r && typeof r === "object"),
    )
    .map((r, i) => ({
      id: String(r.id ?? `rx_${i}`),
      scriptName: String(r.scriptName ?? `正则脚本 #${i + 1}`),
      findRegex: String(r.findRegex ?? ""),
      replaceString: String(r.replaceString ?? ""),
      disabled: Boolean(r.disabled),
    }));

  const detected = detectNativeStatusSystems({
    firstMes,
    systemPrompt: `${systemPrompt}\n${suffixPrompt}\n${description}\n${scenario}`,
    description,
    regexScripts,
  });

  const partialSummary: Omit<ParsedCardSummary, "analysisDigest"> = {
    sourceFormat,
    title,
    tags,
    coverUrl:
      typeof rawObj.avatar === "string" && rawObj.avatar !== "none"
        ? rawObj.avatar
        : undefined,
    shortIntro: creatorNotes || scenario || description.slice(0, 260),
    detailIntroPlain: description,
    description,
    personality,
    scenario,
    systemPrompt,
    prefixPrompt: "",
    suffixPrompt,
    openingContent,
    openingWasSynthesized,
    alternateGreetings,
    customCssSummary: "",
    worldBook,
    worldBookRawCount,
    regexScripts,
    detectedStatusFields: detected.fields,
    hasNativeStatusBar: detected.hasNativeStatusBar,
    nativeStatusExcerpts: detected.excerpts,
    rawByteLength,
  };

  const summary: ParsedCardSummary = {
    ...partialSummary,
    analysisDigest: buildAnalysisDigest(partialSummary),
  };

  return {
    kind: "card",
    archive: {
      fileName,
      importedAt: new Date().toISOString(),
      sourceFormat,
      raw: rawObj,
      summary,
    },
  };
}

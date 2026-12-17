import { storyText } from "../core/story-text";

export const characterFields = {
  name: "角色名",
  description: "身份与背景",
  personality: "性格与习惯",
  scenario: "故事舞台",
  player: "玩家身份",
  conflict: "核心冲突",
  opening: "开场白",
  lore: "世界书",
  status: "初始状态",
};
export type Field = keyof typeof characterFields;
export type Character = Record<Field, string>;
export const fields = Object.keys(characterFields) as Field[];

export function parseCharacter(raw: unknown, only?: Field): Partial<Character> {
  if (!raw || typeof raw !== "object") throw new Error();
  const output: Partial<Character> = {};
  for (const field of only ? [only] : fields) {
    const value = (raw as Record<string, unknown>)[field];
    if (typeof value !== "string") throw new Error();
    const clean = storyText(value)
      .trim()
      .slice(0, field === "name" ? 60 : 3200);
    if (!clean || /^(?:我将|以下是|作为AI)/.test(clean)) throw new Error();
    output[field] = clean;
  }
  return output;
}

export function outline(idea: string, variant = 0): Character {
  const cyber = /记忆|赛博|未来|星际|太空|机器人|科幻|机械|数据/.test(idea);
  const fantasy = /仙|妖|江湖|剑|魔法|龙|精灵|神明|巫师/.test(idea);
  const name =
    idea.match(
      /(?:名叫|叫做|名字是|叫|名为|姓名[：:])\s*([\p{Script=Han}a-zA-Z·]{1,12}?)(?=[，。；、：,\s的]|$)/u,
    )?.[1] ||
    (cyber ? ["黎巡", "尤弦"] : fantasy ? ["闻舟", "云栖"] : ["程霁", "夏言"])[
      variant % 2
    ];
  const setup = cyber
    ? "雨夜的地下中转站，所有未署名的记录将在零点被清除。"
    : fantasy
      ? "入夜后的渡口，最后一艘渡船只收一件有故事的物品。"
      : "海边的旧车站即将停运，失物处还有一件无人认领的东西。";
  const thing = cyber ? "加密芯片" : fantasy ? "渡船令" : "旧车票";
  return {
    name,
    description: idea,
    personality:
      variant % 2
        ? "从不轻易许诺，思考时会反复折起手中的纸。"
        : "习惯先问清代价，对陌生人有所保留。",
    scenario: setup,
    player: "你是受邀前来取回" + thing + "的人。",
    conflict:
      variant % 2
        ? "同一件信物有两名失主，而且两个人都知道你的名字。"
        : "取回" + thing + "的代价是替一个陌生人保守秘密。",
    opening:
      variant % 2
        ? name +
          "把手里的" +
          thing +
          "收进口袋。\n\n“还有一个人也来找过我。你们谁在说谎？”"
        : setup +
          "\n\n" +
          name +
          "把" +
          thing +
          "递到你面前，又停住了。\n\n“先说好，你愿意替我保守一个秘密吗？”",
    lore: thing + "｜" + thing + "的背面刻着一个与今天相同的日期。",
    status: "信任度: 20/100\n线索: 0/5",
  };
}

export function toV3(form: Character) {
  const entries = form.lore
    .split(/\n+/)
    .filter((v) => v.trim())
    .map((row, id) => {
      const [keyword, ...rest] = row.split(/[|｜]/);
      const key = keyword.trim() || "词条" + (id + 1);
      return {
        id,
        keys: [key],
        secondary_keys: [],
        constant: false,
        selective: false,
        position: "before_char",
        comment: key,
        content: rest.join("｜").trim() || row,
        enabled: true,
        insertion_order: id + 1,
        use_regex: false,
        extensions: {},
      };
    });
  const status = form.status.trim()
    ? "\n<status>\n" + form.status.trim() + "\n</status>"
    : "";
  return {
    spec: "chara_card_v3",
    spec_version: "3.0",
    data: {
      name: form.name.trim(),
      description: form.description.trim(),
      personality: form.personality,
      scenario: [
        form.scenario,
        form.player && "玩家身份：" + form.player,
        form.conflict && "核心冲突：" + form.conflict,
      ]
        .filter(Boolean)
        .join("\n"),
      first_mes: form.opening.trim() + status,
      mes_example: "",
      creator_notes: "",
      system_prompt: "",
      post_history_instructions: "",
      alternate_greetings: [],
      group_only_greetings: [],
      tags: [],
      creator: "",
      character_version: "1.0",
      extensions: {},
      character_book: { name: form.name.trim(), entries, extensions: {} },
    },
  };
}

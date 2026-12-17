import type { ChatMessage, OriginalCardArchive } from "@/types/work";
import { sanitizeForAnalysisDigest } from "./card-parser";
import { storyText } from "./story-text";

export const RECENT_PLAY_MESSAGES = 10;
export const EARLIER_PLAY_CHARACTERS = 8000;

type DialogueEntry = Pick<ChatMessage, "turn" | "content"> & {
  role: "user" | "assistant";
};

function excerpt(text: string, limit: number) {
  if (text.length <= limit) return text;
  const start = Math.floor((limit - 1) * 0.65);
  return text.slice(0, start) + "…" + text.slice(-(limit - start - 1));
}

export function cleanCardReference(text: string, limit: number) {
  return excerpt(sanitizeForAnalysisDigest(storyText(text)), limit);
}

function keywords(input: string) {
  const terms = new Set<string>();
  for (const word of input
    .toLowerCase()
    .match(/[\p{Script=Han}]+|[a-z0-9-]+/gu) ?? []) {
    if (/[\p{Script=Han}]/u.test(word)) {
      for (let i = 0; i + 1 < word.length; i++) {
        terms.add(word.slice(i, i + 2));
        if (i + 2 < word.length) terms.add(word.slice(i, i + 3));
      }
    } else if (word.length >= 3) {
      terms.add(word);
    }
  }
  return [...terms];
}

export function buildPlayContext(
  archive: OriginalCardArchive,
  history: ChatMessage[],
  input: string,
) {
  const { summary, raw } = archive;
  const card =
    raw.data && typeof raw.data === "object"
      ? (raw.data as Record<string, unknown>)
      : raw;
  const rawExample = card.mes_example ?? raw.mes_example;
  const voiceExamples =
    typeof rawExample === "string"
      ? cleanCardReference(
          rawExample
            .replace(/<START>/gi, "\n")
            .replace(/\{\{user\}\}/gi, "玩家")
            .replace(/\{\{char\}\}/gi, "角色"),
          1300,
        )
      : "";
  const characterNotes = cleanCardReference(
    [summary.prefixPrompt, summary.suffixPrompt].filter(Boolean).join("\n"),
    750,
  );
  const personaContext = [
    cleanCardReference(summary.description, 1350),
    cleanCardReference(summary.personality, 650),
    cleanCardReference(summary.scenario, 1000),
    cleanCardReference(summary.systemPrompt, 650),
  ]
    .filter(Boolean)
    .join("\n\n");
  const opening = cleanCardReference(
    history.find((m) => m.turn === 0 && m.role === "assistant")?.content ??
      summary.openingContent,
    1000,
  );

  const dialogue = history.filter(
    (m): m is DialogueEntry & ChatMessage =>
      m.turn > 0 && (m.role === "user" || m.role === "assistant"),
  );
  const asksAboutOpening =
    /最早|最初|开头|开局|一开始|第一(?:句|条|轮)|刚醒来|\bat (?:the start|first)\b|\bin the beginning\b/i.test(
      input,
    );
  const firstPlayerMessage = asksAboutOpening
    ? dialogue.find((entry) => entry.role === "user")
    : undefined;
  const openingCallback = firstPlayerMessage
    ? excerpt(firstPlayerMessage.content, 650)
    : undefined;
  const recentMessages = dialogue
    .slice(-RECENT_PLAY_MESSAGES)
    .map(({ role, content }) => ({
      role,
      content: excerpt(content, 900),
    }));
  const older = dialogue
    .slice(0, -RECENT_PLAY_MESSAGES)
    .map(({ role, turn, content }, index) => ({
      index,
      role,
      turn,
      content: excerpt(content, 570),
    }));
  const terms = keywords(input.slice(0, 1000));
  const firstPlayer = older.find((m) => m.role === "user")?.index;
  const ranked = older
    .map((entry) => {
      const line = entry.content.toLowerCase();
      const relevance = terms.reduce(
        (score, term) => score + (line.includes(term) ? term.length - 1 : 0),
        0,
      );
      return {
        ...entry,
        priority: relevance * 4 + (entry.role === "user" ? 3 : 0),
      };
    })
    .sort((a, b) => {
      // Keep the player's opening premise even when a callback uses only "at the beginning".
      return (
        Number(b.index === firstPlayer) - Number(a.index === firstPlayer) ||
        b.priority - a.priority ||
        b.index - a.index
      );
    });

  let remaining = EARLIER_PLAY_CHARACTERS;
  const selected: typeof ranked = [];
  for (const entry of ranked) {
    const cost = entry.content.length + 48;
    if (cost > remaining) continue;
    selected.push(entry);
    remaining -= cost;
  }
  const earlierMessages: DialogueEntry[] = selected
    .sort((a, b) => a.index - b.index)
    .map(({ turn, role, content }) => ({ turn, role, content }));

  return {
    personaContext,
    opening,
    openingCallback,
    voiceExamples,
    characterNotes,
    recentMessages,
    earlierMessages,
  };
}

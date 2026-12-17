import type { WorldBookEntry } from "@/types/work";
import { stripHtmlToPlainText } from "./card-parser";

export interface WorldBookHit {
  entry: WorldBookEntry;
  score: number;
  matchedBy: string;
  excerpt: string;
}

/**
 * RAG-lite dynamic retrieval over arbitrarily large worldbooks (e.g. 799 entries).
 * Matches latest user input + recent 2 turns while respecting token/char budget
 * so 20+ playtest turns never blow up LLM context.
 */
export function retrieveWorldBookContext(
  entries: WorldBookEntry[],
  recentTexts: string[],
  options: { maxEntries?: number; maxTotalChars?: number } = {}
): WorldBookHit[] {
  const maxEntries = options.maxEntries ?? 6;
  const maxTotalChars = options.maxTotalChars ?? 1500;
  if (!entries.length) return [];

  const scanCorpus = recentTexts.filter(Boolean).join("\n").toLowerCase();
  const candidates: Array<{ entry: WorldBookEntry; score: number; matchedBy: string }> = [];

  for (const entry of entries) {
    if (!entry.enabled) continue;

    if (entry.alwaysActive) {
      candidates.push({
        entry,
        score: 1000 - Math.min(entry.insertOrder, 500),
        matchedBy: "常驻词条",
      });
      continue;
    }

    if (!scanCorpus) continue;

    let bestScore = 0;
    let matchedKeyword = "";

    for (const kw of entry.keywords) {
      const trimmed = kw.trim();
      if (!trimmed) continue;

      if (entry.isRegex) {
        try {
          const re = new RegExp(trimmed, "i");
          if (re.test(scanCorpus)) {
            bestScore += 25;
            if (!matchedKeyword) matchedKeyword = trimmed;
          }
        } catch {
          // Ignore malformed regex in user card
        }
      } else if (scanCorpus.includes(trimmed.toLowerCase())) {
        bestScore += 15 + Math.min(trimmed.length, 12);
        if (!matchedKeyword) matchedKeyword = trimmed;
      }
    }

    if (bestScore > 0) {
      candidates.push({
        entry,
        score: bestScore + Math.max(0, 100 - entry.insertOrder * 0.1),
        matchedBy: matchedKeyword || "关键词命中",
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  const selected: WorldBookHit[] = [];
  let charUsed = 0;

  for (const c of candidates) {
    if (selected.length >= maxEntries) break;
    const plain = stripHtmlToPlainText(c.entry.content);
    if (!plain) continue;

    const remaining = maxTotalChars - charUsed;
    if (remaining < 60) break;

    const excerpt = plain.length > Math.min(360, remaining)
      ? plain.slice(0, Math.min(360, remaining)) + "…"
      : plain;

    selected.push({
      entry: c.entry,
      score: c.score,
      matchedBy: c.matchedBy,
      excerpt,
    });
    charUsed += excerpt.length;
  }

  return selected;
}

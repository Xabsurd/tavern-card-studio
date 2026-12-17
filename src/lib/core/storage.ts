import { LOCAL_PREVIEW_ENABLED } from "@/lib/core/preview-mode";
import type { LLMConfig, PeachlandWorkPackage } from "@/types/work";

const DB_NAME = "peachland-panel-studio-db";
const DB_VERSION = 1;
const STORE_WORKS = "works";
const CURRENT_WORK_KEY = "active_work_v1";
const LLM_CONFIG_KEY = "peachland_llm_config_v1";

/**
 * IndexedDB persistence layer designed for 3.4MB+ / 799-worldbook-entry cards.
 * Never writes full card/work JSON to localStorage (avoids 5MB QuotaExceededError).
 */
function openStudioDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available in this environment"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_WORKS)) {
        db.createObjectStore(STORE_WORKS);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error ?? new Error("Failed to open IndexedDB"));
  });
}

type Draft = Pick<
  PeachlandWorkPackage,
  "id" | "createdAt" | "analysis" | "designDirections"
>;
type LocalWork = Draft &
  Pick<PeachlandWorkPackage, "originalCard"> &
  Partial<PeachlandWorkPackage>;
const DRAFT_KEY = "draft_v1";
const CARD_KEY = "draft_card_v1";

async function writeWorkspace(change: (store: IDBObjectStore) => void) {
  if (typeof indexedDB === "undefined") return;
  const db = await openStudioDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_WORKS, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      change(tx.objectStore(STORE_WORKS));
    });
  } finally {
    db.close();
  }
}

export function saveDraftToDb(
  draft: Draft,
  card?: PeachlandWorkPackage["originalCard"],
) {
  return writeWorkspace((store) => {
    if (card) store.put({ id: draft.id, card }, CARD_KEY);
    store.put(draft, DRAFT_KEY);
  });
}

export function saveActiveWorkToDb(work: PeachlandWorkPackage) {
  return writeWorkspace((store) => {
    store.put(work, CURRENT_WORK_KEY);
    store.delete(DRAFT_KEY);
    store.delete(CARD_KEY);
  });
}

export async function loadActiveWorkFromDb(): Promise<LocalWork | null> {
  if (typeof indexedDB === "undefined") return null;
  try {
    const db = await openStudioDb();
    try {
      const tx = db.transaction(STORE_WORKS, "readonly");
      const store = tx.objectStore(STORE_WORKS);
      const draft = store.get(DRAFT_KEY);
      const original = store.get(CARD_KEY);
      const saved = store.get(CURRENT_WORK_KEY);
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
      });
      const edits: Draft | undefined = draft.result;
      const work: PeachlandWorkPackage | undefined = saved.result;
      if (edits && edits.id === work?.id) return { ...work, ...edits };
      if (edits && edits.id === original.result?.id)
        return { ...edits, originalCard: original.result.card };
      return work ?? null;
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export function clearActiveWorkFromDb() {
  return writeWorkspace((store) => {
    store.delete(CURRENT_WORK_KEY);
    store.delete(DRAFT_KEY);
    store.delete(CARD_KEY);
  });
}

// Tiny LLM settings (never stores card JSON!)
export const DEFAULT_LLM_CONFIG: LLMConfig = {
  provider: "openai",
  baseUrl: "https://api.openai.com/v1",
  apiKey: "",
  model: "gpt-4o-mini",
  demoMode: false,
};

export function loadLLMConfig(): LLMConfig {
  if (typeof window === "undefined") return DEFAULT_LLM_CONFIG;
  try {
    const raw = window.localStorage.getItem(LLM_CONFIG_KEY);
    if (!raw) return DEFAULT_LLM_CONFIG;
    const parsed = JSON.parse(raw) as Partial<LLMConfig>;
    if (parsed.apiKey) {
      window.localStorage.removeItem(LLM_CONFIG_KEY);
      saveLLMConfig({ ...DEFAULT_LLM_CONFIG, ...parsed, apiKey: "" });
    }
    return {
      provider: parsed.provider === "anthropic" ? "anthropic" : "openai",
      baseUrl: parsed.baseUrl || DEFAULT_LLM_CONFIG.baseUrl,
      apiKey: "",
      model: parsed.model || DEFAULT_LLM_CONFIG.model,
      demoMode: LOCAL_PREVIEW_ENABLED && Boolean(parsed.demoMode),
    };
  } catch {
    return DEFAULT_LLM_CONFIG;
  }
}

export function saveLLMConfig(config: LLMConfig): void {
  if (typeof window === "undefined") return;
  try {
    const { provider, model, demoMode, baseUrl } = config;
    const parsed = new URL(baseUrl);
    const endpoint = parsed.origin + parsed.pathname;
    window.localStorage.setItem(
      LLM_CONFIG_KEY,
      JSON.stringify({
        provider,
        model,
        demoMode: LOCAL_PREVIEW_ENABLED && Boolean(demoMode),
        baseUrl: endpoint,
      }),
    );
  } catch {
    // ignore
  }
}

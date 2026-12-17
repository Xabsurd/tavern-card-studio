import { LOCAL_PREVIEW_ENABLED } from "@/lib/core/preview-mode";
import { friendlyError, storyText } from "@/lib/core/story-text";
import { create } from "zustand";
import type {
  CardAnalysisResult,
  ChatMessage,
  LLMConfig,
  OriginalCardArchive,
  PanelStructureLayer,
  PatchProposal,
  PeachlandWorkPackage,
  SkinLayer,
  StateLayer,
  StateProposalItem,
  StyleDirectionOption,
  WorkVersionSnapshot,
  WorldviewSummary,
} from "@/types/work";
import { parseCardOrWork } from "@/lib/core/card-parser";
import { buildPlayContext } from "@/lib/core/play-context";
import { applyStateOps, buildPreviewState } from "@/lib/core/state-engine";
import {
  applyConfirmedPatch,
  buildPatchProposal,
  createInitialVersionSnapshot,
  rollbackToVersionSnapshot,
} from "@/lib/core/patch-engine";
import { deserializeWorkPackage } from "@/lib/core/export-import";
import {
  clearActiveWorkFromDb,
  DEFAULT_LLM_CONFIG,
  loadActiveWorkFromDb,
  loadLLMConfig,
  saveActiveWorkToDb,
  saveDraftToDb,
  saveLLMConfig,
} from "@/lib/core/storage";
import { designFingerprint } from "@/lib/agent/art-direction";
import { retrieveWorldBookContext } from "@/lib/core/worldbook-rag";
import {
  buildPanelStructureFromState,
  DESIGN_ARCHETYPES,
  asDirection,
} from "@/lib/agent/design-skills";
import {
  buildHeuristicAddState,
  buildHeuristicAnalysis,
  buildHeuristicPatchOperation,
  buildHeuristicPlaytestTurn,
} from "@/lib/agent/heuristics";

export type ViewportPreviewMode = "desktop" | "mobile";

export interface AnalyzeProgress {
  active: boolean;
  stage: 0 | 1 | 2 | 3;
  label: string;
}

interface StudioState {
  hydrated: boolean;
  minimal: boolean;
  setMinimal: (minimal: boolean) => void;
  viewportMode: ViewportPreviewMode;
  inspectMode: boolean;
  selectedWidgetId: string | null;

  llmConfig: LLMConfig;
  llmModalOpen: boolean;
  archiveDrawerOpen: boolean;
  versionPopoverOpen: boolean;

  workId: string | null;
  createdAt: string | null;
  originalCard: OriginalCardArchive | null;
  analysis: CardAnalysisResult | null;
  designDirections: StyleDirectionOption[];
  selectedDirectionId: string | null;

  stateLayer: StateLayer | null;
  panelLayer: PanelStructureLayer | null;
  skinLayer: SkinLayer | null;

  messages: ChatMessage[];
  versions: WorkVersionSnapshot[];
  currentVersion: number;

  pendingPatch: PatchProposal | null;

  analyzeProgress: AnalyzeProgress;
  designLoading: boolean;
  addStateLoading: boolean;
  playLoading: boolean;
  retryMessage: string;
  patchLoading: boolean;
  errorBanner: string | null;
  toastMessage: string | null;

  // Actions
  hydrate: () => Promise<void>;
  clearPageState: () => void;
  setViewportMode: (mode: ViewportPreviewMode) => void;
  setInspectMode: (on: boolean) => void;
  selectWidget: (id: string | null) => void;
  setLLMConfig: (cfg: LLMConfig) => void;
  setLLMModalOpen: (open: boolean) => void;
  setArchiveDrawerOpen: (open: boolean) => void;
  setVersionPopoverOpen: (open: boolean) => void;
  clearError: () => void;
  showToast: (msg: string) => void;
  resetStudio: () => Promise<void>;

  importRawJsonOrWork: (
    rawInput: string | Record<string, unknown>,
    fileName: string,
  ) => Promise<"/play" | "/review" | void>;
  retryAnalyze: () => Promise<"/review" | void>;

  updateWorldview: (patch: Partial<WorldviewSummary>) => void;
  updateProposal: (key: string, patch: Partial<StateProposalItem>) => void;
  deleteProposal: (key: string) => void;
  addStateByNaturalLanguage: (instruction: string) => Promise<void>;

  generateStyleDirections: () => Promise<string[]>;
  saveDirection: (d: StyleDirectionOption) => void;
  selectDirectionAndBuild: (directionId: string) => Promise<void>;

  sendPlaytestMessage: (userInput: string) => Promise<void>;
  requestLocalPatch: (instruction: string) => Promise<void>;
  confirmPendingPatch: () => Promise<void>;
  cancelPendingPatch: () => void;
  rollbackToVersion: (versionNumber: number) => Promise<void>;
  undoLastVersion: () => Promise<void>;

  getWorkPackage: () => PeachlandWorkPackage | null;
}

function makeWorkId(): string {
  return `work_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

async function persistCurrentWork(get: () => StudioState) {
  const pkg = get().getWorkPackage();
  if (pkg) {
    try {
      await saveActiveWorkToDb(pkg);
    } catch {
      get().showToast("本地保存失败，请导出作品以保留进度。");
    }
  }
}

let patchRequest = 0;

export const useStudioStore = create<StudioState>((set, get) => ({
  hydrated: false,
  minimal: false,
  setMinimal: (minimal) => {
    set({ minimal });
    try {
      localStorage.setItem("studio-look", minimal ? "minimal" : "ink");
    } catch {}
  },
  viewportMode: "desktop",
  inspectMode: false,
  selectedWidgetId: null,

  llmConfig: DEFAULT_LLM_CONFIG,
  llmModalOpen: false,
  archiveDrawerOpen: false,
  versionPopoverOpen: false,

  workId: null,
  createdAt: null,
  originalCard: null,
  analysis: null,
  designDirections: [],
  selectedDirectionId: null,

  stateLayer: null,
  panelLayer: null,
  skinLayer: null,

  messages: [],
  versions: [],
  currentVersion: 0,
  pendingPatch: null,

  analyzeProgress: { active: false, stage: 0, label: "" },
  designLoading: false,
  addStateLoading: false,
  playLoading: false,
  retryMessage: "",
  patchLoading: false,
  errorBanner: null,
  toastMessage: null,

  hydrate: async () => {
    if (get().hydrated) return;
    if (get().llmConfig === DEFAULT_LLM_CONFIG)
      set({ llmConfig: loadLLMConfig() });
    try {
      set({ minimal: localStorage.getItem("studio-look") === "minimal" });
    } catch {}
    const savedWork = await loadActiveWorkFromDb();
    if (get().hydrated) return;
    if (savedWork) {
      set({
        hydrated: true,
        workId: savedWork.id,
        createdAt: savedWork.createdAt,
        originalCard: savedWork.originalCard,
        analysis: savedWork.analysis,
        stateLayer: savedWork.stateLayer ?? null,
        panelLayer: savedWork.panelLayer ?? null,
        skinLayer: savedWork.skinLayer ?? null,
        designDirections: savedWork.designDirections || [],
        selectedDirectionId: savedWork.selectedDirectionId || null,
        messages: savedWork.messages || [],
        versions: savedWork.versions || [],
        currentVersion: savedWork.currentVersion ?? 0,
      });
    } else {
      set({ hydrated: true });
    }
  },

  clearPageState: () => {
    patchRequest++;
    set({
      llmModalOpen: false,
      archiveDrawerOpen: false,
      versionPopoverOpen: false,
      patchLoading: false,
      toastMessage: null,
      errorBanner: null,
      pendingPatch: null,
      selectedWidgetId: null,
      inspectMode: false,
    });
  },
  setViewportMode: (viewportMode) => set({ viewportMode }),
  setInspectMode: (inspectMode) =>
    set((s) => ({
      inspectMode,
      selectedWidgetId: inspectMode ? s.selectedWidgetId : null,
    })),
  selectWidget: (selectedWidgetId) =>
    set({ selectedWidgetId, inspectMode: selectedWidgetId !== null }),

  setLLMConfig: (config) => {
    const llmConfig = LOCAL_PREVIEW_ENABLED
      ? config
      : { ...config, demoMode: false };
    saveLLMConfig(llmConfig);
    set({ llmConfig, errorBanner: null });
  },
  setLLMModalOpen: (llmModalOpen) => set({ llmModalOpen }),
  setArchiveDrawerOpen: (archiveDrawerOpen) => set({ archiveDrawerOpen }),
  setVersionPopoverOpen: (versionPopoverOpen) => set({ versionPopoverOpen }),
  clearError: () => set({ errorBanner: null }),

  showToast: (toastMessage) => {
    set({ toastMessage });
    setTimeout(() => {
      if (get().toastMessage === toastMessage) {
        set({ toastMessage: null });
      }
    }, 3200);
  },

  resetStudio: async () => {
    await clearActiveWorkFromDb();
    set({
      workId: null,
      createdAt: null,
      originalCard: null,
      analysis: null,
      designDirections: [],
      selectedDirectionId: null,
      stateLayer: null,
      panelLayer: null,
      skinLayer: null,
      messages: [],
      versions: [],
      currentVersion: 0,
      pendingPatch: null,
      selectedWidgetId: null,
      inspectMode: false,
      errorBanner: null,
    });
  },

  importRawJsonOrWork: async (rawInput, fileName) => {
    set({
      errorBanner: null,
      analyzeProgress: { active: true, stage: 1, label: "读取角色资料…" },
    });

    try {
      const parsed = parseCardOrWork(rawInput, fileName);

      // Exported 3-layer work package: restore 100% faithfully!
      if (parsed.kind === "work") {
        const restored = deserializeWorkPackage(
          parsed.work as unknown as Record<string, unknown>,
        );
        set({
          workId: restored.id,
          createdAt: restored.createdAt,
          originalCard: restored.originalCard,
          analysis: restored.analysis,
          stateLayer: restored.stateLayer,
          panelLayer: restored.panelLayer,
          skinLayer: restored.skinLayer,
          designDirections: restored.designDirections,
          selectedDirectionId: restored.selectedDirectionId ?? null,
          messages: restored.messages,
          versions: restored.versions,
          currentVersion: restored.currentVersion,
          retryMessage: "",
          pendingPatch: null,
          selectedWidgetId: null,
          inspectMode: false,
          analyzeProgress: { active: false, stage: 0, label: "" },
        });
        await persistCurrentWork(get);
        return "/play";
      }

      // Raw tavern card or Peachland export
      const archive = parsed.archive;
      // Keep an unconfigured first import on-device without interrupting the workflow.
      if (
        LOCAL_PREVIEW_ENABLED &&
        !get().llmConfig.apiKey.trim() &&
        !get().llmConfig.demoMode
      )
        get().setLLMConfig({ ...get().llmConfig, demoMode: true });
      set({
        workId: makeWorkId(),
        createdAt: new Date().toISOString(),
        originalCard: archive,
        analysis: null,
        designDirections: [],
        selectedDirectionId: null,
        stateLayer: null,
        panelLayer: null,
        skinLayer: null,
        messages: [],
        versions: [],
        currentVersion: 0,
        retryMessage: "",
        inspectMode: false,
        pendingPatch: null,
        selectedWidgetId: null,
        analyzeProgress: {
          active: true,
          stage: 2,
          label: `整理原有状态和世界书（${archive.summary.worldBook.length} 条）…`,
        },
      });

      return await get().retryAnalyze();
    } catch (err) {
      set({
        analyzeProgress: { active: false, stage: 0, label: "" },
        errorBanner: "无法读取文件，请选择完整的角色卡或作品文件。",
      });
    }
  },

  retryAnalyze: async () => {
    const { originalCard, llmConfig } = get();
    if (!originalCard) return;

    set({
      errorBanner: null,
      analyzeProgress: {
        active: true,
        stage: 3,
        label: "分析故事，推荐状态项…",
      },
    });

    try {
      let analysis: CardAnalysisResult;

      if (llmConfig.apiKey.trim() && !llmConfig.demoMode) {
        const res = await fetch("/api/llm/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            config: llmConfig,
            title: originalCard.summary.title,
            tags: originalCard.summary.tags,
            analysisDigest: originalCard.summary.analysisDigest,
            detectedStatusFields: originalCard.summary.detectedStatusFields,
            hasNativeStatusBar: originalCard.summary.hasNativeStatusBar,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(
            data.error || `分析接口请求失败 (HTTP ${res.status})`,
          );
        }
        analysis = data as CardAnalysisResult;
      } else if (LOCAL_PREVIEW_ENABLED && llmConfig.demoMode) {
        analysis = buildHeuristicAnalysis(originalCard.summary);
      } else {
        set({
          analyzeProgress: { active: false, stage: 0, label: "" },
          llmModalOpen: true,
          errorBanner: "请连接模型后继续分析。",
        });
        return;
      }

      set({
        analysis,
        analyzeProgress: { active: false, stage: 0, label: "" },
      });
      return "/review";
    } catch (err) {
      set({
        analyzeProgress: { active: false, stage: 0, label: "" },
        errorBanner: friendlyError(err, "分析失败，请检查模型设置后重试。"),
      });
    }
  },

  updateWorldview: (patch) =>
    set((s) => {
      if (!s.analysis) return s;
      return {
        analysis: {
          ...s.analysis,
          worldview: { ...s.analysis.worldview, ...patch },
        },
      };
    }),

  updateProposal: (key, patch) =>
    set((s) => {
      if (!s.analysis) return s;
      return {
        analysis: {
          ...s.analysis,
          proposals: s.analysis.proposals.map((p) =>
            p.key === key ? { ...p, ...patch } : p,
          ),
        },
      };
    }),

  deleteProposal: (key) =>
    set((s) => {
      if (!s.analysis) return s;
      return {
        analysis: {
          ...s.analysis,
          proposals: s.analysis.proposals.filter((p) => p.key !== key),
        },
      };
    }),

  addStateByNaturalLanguage: async (instruction) => {
    const { analysis, llmConfig } = get();
    if (!analysis || !instruction.trim()) return;

    set({ addStateLoading: true, errorBanner: null });
    try {
      const existingKeys = analysis.proposals.map((p) => p.key);
      let newItem: StateProposalItem;

      if (llmConfig.apiKey.trim() && !llmConfig.demoMode) {
        const res = await fetch("/api/llm/add-state", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            config: llmConfig,
            instruction,
            existingKeys,
            worldviewSummary: analysis.worldview.summary,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "新增状态项失败");
        newItem = data.item as StateProposalItem;
      } else if (LOCAL_PREVIEW_ENABLED && llmConfig.demoMode) {
        newItem = buildHeuristicAddState(instruction, existingKeys);
      } else {
        set({ addStateLoading: false, llmModalOpen: true });
        return;
      }

      set((s) => ({
        addStateLoading: false,
        analysis: s.analysis
          ? { ...s.analysis, proposals: [...s.analysis.proposals, newItem] }
          : null,
      }));
      get().showToast(`已新增状态项「${newItem.label}」`);
    } catch (err) {
      set({
        addStateLoading: false,
        errorBanner: friendlyError(err, "添加失败，请重试。"),
      });
    }
  },

  saveDirection: (d) =>
    set((s) => ({
      designDirections: [d, ...s.designDirections],
      errorBanner: null,
    })),
  generateStyleDirections: async () => {
    const {
      originalCard,
      analysis,
      llmConfig,
      designDirections,
      designLoading,
    } = get();
    if (!originalCard || !analysis || designLoading) return [];

    const acceptedProposals = analysis.proposals.filter((p) => p.accepted);
    if (!acceptedProposals.length) {
      set({ errorBanner: "请至少保留一条状态建议。" });
      return [];
    }

    const continuing = designDirections.some((d) => d.source === "model");
    if (!llmConfig.apiKey.trim() || llmConfig.demoMode) {
      set({ llmModalOpen: true, errorBanner: "请连接模型后生成风格。" });
      return [];
    }
    set({ designLoading: true, toastMessage: null, errorBanner: null });

    function prepend(directions: StyleDirectionOption[]) {
      const previous = get().designDirections;
      const ids = new Set(previous.map((d) => d.id));
      const names = new Set(previous.map((d) => d.name));
      const designs = new Set(previous.map(designFingerprint));
      const added: StyleDirectionOption[] = [];
      for (const d of directions) {
        const fingerprint = designFingerprint(d);
        if (ids.has(d.id) || designs.has(fingerprint)) continue;
        let name = d.name;
        for (let suffix = 2; names.has(name); suffix++)
          name = d.name + " " + suffix;
        ids.add(d.id);
        names.add(name);
        designs.add(fingerprint);
        added.push(
          name === d.name ? d : { ...d, name, skin: { ...d.skin, name } },
        );
        if (added.length === 3) break;
      }
      if (added.length) set({ designDirections: [...added, ...previous] });
      return added.map((d) => d.id);
    }

    try {
      const res = await fetch("/api/llm/design", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          config: llmConfig,
          title: originalCard.summary.title,
          tags: originalCard.summary.tags,
          worldview: analysis.worldview,
          customCssSummary: originalCard.summary.customCssSummary,
          stateLabels: acceptedProposals.map((p) => p.label),
          stateKinds: acceptedProposals.map((p) => p.type.kind),
          previousDirections: designDirections
            .slice(0, 12)
            .map((d) =>
              [d.name, d.tagline, d.rationale, d.skin.palette.canvasBg]
                .filter(Boolean)
                .join(" · "),
            ),
        }),
      });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.directions)) {
        throw new Error(data.error || "风格方向生成失败");
      }
      const directions = data.directions.filter(
        (d: StyleDirectionOption) => d.source === "model",
      );

      if (get().originalCard !== originalCard) return [];
      const added = prepend(directions);
      if (continuing && added.length) {
        get().showToast("已添加 " + added.length + " 个风格");
      }
      set({
        errorBanner: added.length
          ? null
          : "这次没有生成不同的方案，可以再次添加或自定风格。",
      });
      return added;
    } catch (err) {
      if (get().originalCard !== originalCard) return [];
      set({ errorBanner: friendlyError(err, "未能生成风格，请重试。") });
      return [];
    } finally {
      set({ designLoading: false });
    }
  },

  selectDirectionAndBuild: async (directionId) => {
    const { originalCard, analysis, designDirections } = get();
    if (!originalCard || !analysis) return;
    const extra = DESIGN_ARCHETYPES.find((a) => a.id === directionId);
    const chosen =
      designDirections.find((d) => d.id === directionId) ??
      (extra ? asDirection(extra) : null);
    if (!chosen) return;

    const { state: stateLayer, reset } = buildPreviewState(
      analysis.proposals,
      get().stateLayer,
    );
    const previous = reset ? [] : get().versions;
    const version = (previous.at(-1)?.version ?? 0) + 1;
    const { stateLayer: oldState, panelLayer: oldPanel } = get();
    const panelLayer = buildPanelStructureFromState(
      stateLayer,
      chosen,
      !reset && oldState && oldPanel
        ? { state: oldState, panel: oldPanel }
        : undefined,
    );
    const skinLayer = JSON.parse(JSON.stringify(chosen.skin)) as SkinLayer;

    const initialVersion = createInitialVersionSnapshot(
      stateLayer,
      panelLayer,
      skinLayer,
      `界面 · ${chosen.name}`,
    );

    const openingMessage: ChatMessage = {
      id: `msg_open_${Date.now()}`,
      role: "assistant",
      content:
        storyText(
          originalCard.summary.openingContent,
          originalCard.summary.title,
        ) || "你想先做什么？",
      turn: 0,
      timestamp: Date.now(),
    };

    set({
      selectedDirectionId: chosen.id,
      toastMessage: null,
      stateLayer,
      panelLayer,
      skinLayer,
      messages: oldState && !reset ? get().messages : [openingMessage],
      retryMessage: "",
      versions: [
        ...previous,
        {
          ...initialVersion,
          version,
          parentVersion: previous.length ? get().currentVersion : undefined,
          id: "v" + version + "_" + Date.now(),
        },
      ],
      currentVersion: version,
      pendingPatch: null,
      selectedWidgetId: null,
      inspectMode: false,
      errorBanner: null,
    });

    await persistCurrentWork(get);
  },

  sendPlaytestMessage: async (userInput) => {
    const trimmed = userInput.trim();
    const { originalCard, stateLayer, messages, llmConfig } = get();
    if (
      !trimmed ||
      !originalCard ||
      !stateLayer ||
      get().playLoading ||
      get().patchLoading ||
      get().pendingPatch
    )
      return;
    if (
      !llmConfig.apiKey.trim() &&
      !(LOCAL_PREVIEW_ENABLED && llmConfig.demoMode)
    ) {
      set({
        llmModalOpen: true,
        errorBanner: "请连接模型后继续试玩。",
        retryMessage: trimmed,
      });
      return;
    }

    const userMsg: ChatMessage = {
      id: `msg_u_${Date.now()}`,
      role: "user",
      content: trimmed,
      turn: stateLayer.runtime.turn + 1,
      timestamp: Date.now(),
    };

    set({
      messages: [...messages, userMsg],
      playLoading: true,
      retryMessage: "",
      errorBanner: null,
    });

    try {
      // RAG-lite retrieval over up to 799+ worldbook entries
      const recentTexts = [
        trimmed,
        ...messages.slice(-4).map((m) => m.content),
      ];
      const wbHits = retrieveWorldBookContext(
        originalCard.summary.worldBook,
        recentTexts,
        {
          maxEntries: 6,
          maxTotalChars: 1500,
        },
      );

      let rawNarrative = "";
      let rawStateOps: unknown[] = [];
      let parseFallback = false;
      let parseWarning: string | undefined;

      if (llmConfig.apiKey.trim() && !llmConfig.demoMode) {
        const res = await fetch("/api/llm/play", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            config: llmConfig,
            title: originalCard.summary.title,
            ...buildPlayContext(originalCard, messages, trimmed),
            worldBookContext: wbHits.map(
              (h) => `[${h.entry.title || h.matchedBy}] ${h.excerpt}`,
            ),
            stateDefinitions: stateLayer.state.definitions,
            currentValues: stateLayer.runtime.values,
            userInput: trimmed,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || `对话接口异常 (HTTP ${res.status})`);
        }
        rawNarrative = storyText(data.narrative, originalCard.summary.title);
        rawStateOps = Array.isArray(data.stateOps) ? data.stateOps : [];
        parseFallback = Boolean(data.parseFallback);
        parseWarning = data.parseWarning;
      } else if (LOCAL_PREVIEW_ENABLED && llmConfig.demoMode) {
        const demoTurn = buildHeuristicPlaytestTurn({
          userMessage: trimmed,
          title: originalCard.summary.title,
          stateLayer,
        });
        rawNarrative = demoTurn.narrative;
        rawStateOps = demoTurn.stateOps;
      } else {
        set({
          playLoading: false,
          llmModalOpen: true,
          errorBanner: "请连接模型后继续试玩。",
        });
        return;
      }

      if (parseFallback || !rawNarrative?.trim()) {
        set({
          playLoading: false,
          messages,
          retryMessage: trimmed,
          errorBanner: "回复不完整，已保留上一回合。",
        });
        return;
      }
      // Strict Schema 0.8 validation engine (NEVER lets bad ops corrupt state or UI)
      const applied = applyStateOps(stateLayer, rawStateOps, {
        incrementTurn: true,
        parseFallback,
        parseWarning,
      });

      const assistantMsg: ChatMessage = {
        id: `msg_a_${Date.now()}`,
        role: "assistant",
        content: rawNarrative,
        turn: applied.nextStateLayer.runtime.turn,
        timestamp: Date.now(),
        deltas: applied.deltas,
        matchedWorldBookTitles: wbHits.map((h) => h.entry.title || h.matchedBy),
        rejectedOpsCount: applied.rejected.length,
        parseWarning,
      };

      set((s) => ({
        stateLayer: applied.nextStateLayer,
        messages: [...s.messages, assistantMsg],
        playLoading: false,
      }));

      await persistCurrentWork(get);
    } catch (err) {
      // Graceful recovery: state stays 100% untouched!
      set({
        messages,
        playLoading: false,
        retryMessage: trimmed,
        errorBanner: friendlyError(err, "未收到回复，请重试。"),
      });
    }
  },

  requestLocalPatch: async (instruction) => {
    const trimmed = instruction.trim();
    const { stateLayer, panelLayer, skinLayer, selectedWidgetId, llmConfig } =
      get();
    if (
      !trimmed ||
      !stateLayer ||
      !panelLayer ||
      !skinLayer ||
      get().playLoading ||
      get().patchLoading
    )
      return;

    const request = ++patchRequest;
    set({ patchLoading: true, errorBanner: null, pendingPatch: null });

    try {
      let summary = "";
      let operation;

      if (llmConfig.apiKey.trim() && !llmConfig.demoMode) {
        const res = await fetch("/api/llm/patch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            config: llmConfig,
            instruction: trimmed,
            selectedWidgetId: selectedWidgetId ?? undefined,
            panelLayer,
            skinLayer,
            stateDefinitions: stateLayer.state.definitions,
          }),
        });
        const data = await res.json();
        if (request !== patchRequest) return;
        if (!res.ok) throw new Error(data.error || "生成局部修改提案失败");
        summary = data.summary;
        operation = data.operation;
      } else if (LOCAL_PREVIEW_ENABLED && llmConfig.demoMode) {
        const h = buildHeuristicPatchOperation({
          instruction: trimmed,
          selectedWidgetId: selectedWidgetId ?? undefined,
          panelLayer,
          skinLayer,
          stateLayer,
        });
        summary = h.summary;
        operation = h.operation;
      } else {
        set({ patchLoading: false, llmModalOpen: true });
        return;
      }

      if (
        selectedWidgetId &&
        (operation.layer !== "panel" ||
          operation.targetWidgetId !== selectedWidgetId)
      ) {
        set({
          patchLoading: false,
          errorBanner: "修改对象与所选状态不符，请重新描述。",
        });
        return;
      }
      const proposal = buildPatchProposal({
        instruction: trimmed,
        summary,
        operation,
        stateLayer,
        panelLayer,
        skinLayer,
      });

      set({
        pendingPatch: proposal.diffs.length ? proposal : null,
        errorBanner: proposal.diffs.length ? null : "当前已经是这个样式了。",
        patchLoading: false,
      });
    } catch (err) {
      if (request !== patchRequest) return;
      set({
        patchLoading: false,
        errorBanner: friendlyError(err, "未能生成修改，请明确要修改的内容。"),
      });
    }
  },

  confirmPendingPatch: async () => {
    const { pendingPatch, stateLayer, panelLayer, skinLayer, versions } = get();
    if (!pendingPatch || !stateLayer || !panelLayer || !skinLayer) return;

    const nextVersionNumber = (versions[versions.length - 1]?.version ?? 0) + 1;
    const result = applyConfirmedPatch({
      proposal: pendingPatch,
      stateLayer,
      panelLayer,
      skinLayer,
      nextVersionNumber,
    });

    set({
      stateLayer: result.nextStateLayer,
      panelLayer: result.nextPanelLayer,
      skinLayer: result.nextSkinLayer,
      versions: [
        ...versions,
        { ...result.newSnapshot, parentVersion: get().currentVersion },
      ],
      currentVersion: nextVersionNumber,
      pendingPatch: null,
    });

    await persistCurrentWork(get);
    get().showToast("修改已应用");
  },

  cancelPendingPatch: () => set({ pendingPatch: null }),

  rollbackToVersion: async (versionNumber) => {
    const { versions, stateLayer } = get();
    if (!stateLayer) return;
    const snap = versions.find((v) => v.version === versionNumber);
    if (!snap) return;

    const restored = rollbackToVersionSnapshot({
      snapshot: snap,
      currentStateLayer: stateLayer,
    });

    set({
      stateLayer: restored.nextStateLayer,
      panelLayer: restored.nextPanelLayer,
      skinLayer: restored.nextSkinLayer,
      currentVersion: snap.version,
      selectedDirectionId:
        snap.skinLayer.directionId ?? snap.skinLayer.presetId,
      selectedWidgetId: null,
      pendingPatch: null,
      versionPopoverOpen: false,
    });

    await persistCurrentWork(get);
    get().showToast("已恢复到版本 " + snap.version);
  },

  undoLastVersion: async () => {
    const { versions, currentVersion } = get();
    const idx = versions.findIndex((v) => v.version === currentVersion);
    if (idx <= 0) {
      get().showToast("已是最初版本");
      return;
    }
    await get().rollbackToVersion(
      versions[idx].parentVersion ?? versions[idx - 1].version,
    );
  },

  getWorkPackage: () => {
    const s = get();
    if (
      !s.workId ||
      !s.originalCard ||
      !s.analysis ||
      !s.stateLayer ||
      !s.panelLayer ||
      !s.skinLayer
    ) {
      return null;
    }
    return {
      format: "peachland-panel-work-v1",
      id: s.workId,
      createdAt: s.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      originalCard: s.originalCard,
      analysis: s.analysis,
      stateLayer: s.stateLayer,
      panelLayer: s.panelLayer,
      skinLayer: s.skinLayer,
      designDirections: s.designDirections,
      selectedDirectionId: s.selectedDirectionId ?? undefined,
      messages: s.messages,
      versions: s.versions,
      currentVersion: s.currentVersion,
    };
  },
}));

// Persist only the editable fields on keystrokes. A large original card is
// written once, when its first analysis becomes available.
useStudioStore.subscribe((s, previous) => {
  if (
    !previous.hydrated ||
    !s.workId ||
    !s.createdAt ||
    !s.analysis ||
    !s.originalCard
  )
    return;
  if (
    s.analysis === previous.analysis &&
    s.designDirections === previous.designDirections
  )
    return;
  if (s.panelLayer && s.panelLayer !== previous.panelLayer) return; // Imported complete work
  void saveDraftToDb(
    {
      id: s.workId,
      createdAt: s.createdAt,
      analysis: s.analysis,
      designDirections: s.designDirections,
    },
    !previous.analysis && !s.panelLayer ? s.originalCard : undefined,
  ).catch(() => s.showToast("草稿未能保存，刷新后可能丢失改动。"));
});

"use client";
import { LOCAL_PREVIEW_ENABLED } from "@/lib/core/preview-mode";
import { useRouter } from "next/navigation";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  PlugZap,
  X,
} from "lucide-react";
import { useStudioStore } from "@/store/studio-store";
import { PRESETS } from "@/lib/agent/providers";
import type { LLMConfig } from "@/types/work";

interface FetchedModel {
  id: string;
  ownedBy?: string;
  displayName?: string;
}

export function LLMSettingsModal() {
  const router = useRouter();
  const { llmModalOpen, setLLMModalOpen, llmConfig, setLLMConfig, showToast } =
    useStudioStore();
  const [draft, setDraft] = useState<LLMConfig>(llmConfig);
  const [showKey, setShowKey] = useState(false);

  // Live model discovery state
  const [fetchingModels, setFetchingModels] = useState(false);
  const [availableModels, setAvailableModels] = useState<FetchedModel[]>([]);
  const [modelSearch, setModelSearch] = useState("");
  const [fetchStatus, setFetchStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  // Connectivity test state
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!llmModalOpen) {
      setDraft((d) => (d.apiKey ? { ...d, apiKey: "" } : d));
    } else {
      setDraft(llmConfig);
      setTestResult(null);
      setFetchStatus(null);
      setModelSearch("");
    }
  }, [llmModalOpen, llmConfig]);

  useEffect(() => {
    setAvailableModels([]);
    setFetchStatus(null);
    setTestResult(null);
    setShowKey(false);
  }, [draft.baseUrl, draft.provider, llmModalOpen]);
  useEffect(() => {
    setTestResult(null);
  }, [draft.apiKey, draft.model]);
  const filteredModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    if (!q) return availableModels;
    return availableModels.filter(
      (m) =>
        m.id.toLowerCase().includes(q) ||
        (m.displayName || "").toLowerCase().includes(q) ||
        (m.ownedBy || "").toLowerCase().includes(q),
    );
  }, [availableModels, modelSearch]);

  if (!llmModalOpen) return null;

  const handleFetchModels = async () => {
    if (!draft.baseUrl.trim() || !draft.apiKey.trim()) {
      setFetchStatus({
        ok: false,
        message: "请先填写 Base URL 和 API Key 再获取模型列表。",
      });
      return;
    }

    setFetchingModels(true);
    setFetchStatus(null);
    setTestResult(null);
    try {
      const res = await fetch("/api/llm/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: draft.provider,
          baseUrl: draft.baseUrl,
          apiKey: draft.apiKey,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFetchStatus({
          ok: false,
          message:
            data.error || "无法获取模型列表，请检查 Base URL 与 API Key。",
        });
        return;
      }

      const list: FetchedModel[] = Array.isArray(data.models)
        ? data.models
        : [];
      setAvailableModels(list);

      if (list.length === 0) {
        setFetchStatus({
          ok: false,
          message:
            "接口已连通，但未返回任何模型条目；你可以直接在下方手动输入模型名称。",
        });
        return;
      }

      // Auto-select first recommended model if current draft.model is empty or absent from list
      const hasCurrent = list.some((m) => m.id === draft.model);
      if (!draft.model.trim() || !hasCurrent) {
        setDraft((d) => ({ ...d, model: list[0].id, demoMode: false }));
      }
      setFetchStatus({
        ok: true,
        message: `找到 ${list.length} 个模型`,
      });
    } catch (err) {
      setFetchStatus({
        ok: false,
        message:
          err instanceof Error ? err.message : "网络异常，获取模型列表失败",
      });
    } finally {
      setFetchingModels(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/llm/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config: draft }),
      });
      const data = await res.json();
      if (data.ok) {
        setTestResult({
          ok: true,
          message: `对话接口可用 · ${data.model}（响应 ${data.latencyMs}ms）`,
        });
      } else {
        setTestResult({
          ok: false,
          message: data.error || "连接失败，请核对模型名称或 Key 权限",
        });
      }
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : "网络请求失败",
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const studio = useStudioStore.getState();
    setLLMConfig(draft.demoMode ? { ...draft, apiKey: "" } : draft);
    setLLMModalOpen(false);
    if (
      studio.originalCard &&
      !studio.analysis &&
      !studio.analyzeProgress.active &&
      (draft.demoMode || draft.apiKey.trim())
    ) {
      void studio.retryAnalyze().then((path) => {
        if (path) router.push(path);
      });
      return;
    }
    showToast(draft.demoMode ? "已开启本地体验" : "模型设置已应用到当前会话");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#171512]/45 p-3 sm:p-5 backdrop-blur-[3px]">
      <div
        role="dialog"
        aria-label="模型设置"
        onKeyDown={(e) => {
          if (e.key === "Escape") setLLMModalOpen(false);
        }}
        className="model-dialog enter flex max-h-[94dvh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-studio-border bg-studio-pure shadow-atelier-lg"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-studio-border bg-studio-surface px-6 py-4">
          <h2>模型设置</h2>
          <button
            type="button"
            autoFocus
            aria-label="关闭模型设置"
            onClick={() => setLLMModalOpen(false)}
            className="rounded-md p-1.5 text-studio-inkFaint transition-colors hover:bg-studio-subtle hover:text-studio-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={handleSave}
          className="flex flex-1 flex-col overflow-hidden"
        >
          <div className="model-fields flex-1 overflow-y-auto studio-scroll px-6 py-5 space-y-4">
            {LOCAL_PREVIEW_ENABLED && (
              <label className="model-mode">
                <input
                  type="checkbox"
                  checked={Boolean(draft.demoMode)}
                  onChange={(e) =>
                    setDraft({ ...draft, demoMode: e.target.checked })
                  }
                  className="accent-studio-ink h-4 w-4"
                />
                <div className="text-xs leading-relaxed">
                  <span className="font-semibold text-studio-ink">
                    本地体验
                  </span>
                  <p className="text-[11px] text-studio-inkMuted mt-0.5">
                    离线匹配内置风格，试玩使用预设回复。关闭后可连接模型生成新设计。
                  </p>
                </div>
              </label>
            )}

            {/* Protocol Segmented Switch + Quick Presets */}
            <div className="space-y-2.5">
              <div className="providers grid grid-cols-2 gap-2 rounded-lg border border-studio-border bg-studio-canvas/70 p-1">
                {(
                  [
                    {
                      id: "openai",
                      label: "OpenAI 兼容",
                    },
                    { id: "anthropic", label: "Anthropic" },
                  ] as const
                ).map((opt) => {
                  const active = draft.provider === opt.id && !draft.demoMode;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setDraft((d) => {
                          const switching = d.provider !== opt.id;
                          const matchedPreset = PRESETS.find(
                            (p) =>
                              p.baseUrl === d.baseUrl.replace(/\/+$/, ""),
                          );
                          const targetPreset =
                            opt.id === "anthropic"
                              ? PRESETS.find((p) => p.provider === "anthropic")
                              : PRESETS.find(
                                  (p) =>
                                    p.baseUrl === "https://api.openai.com/v1",
                                );
                          const shouldSwitchPreset =
                            switching &&
                            Boolean(targetPreset) &&
                            ((Boolean(matchedPreset) &&
                              matchedPreset!.provider !== opt.id) ||
                              (opt.id === "anthropic" &&
                                d.baseUrl.includes("openai.com")) ||
                              (opt.id === "openai" &&
                                d.baseUrl.includes("anthropic.com")));
                          return {
                            ...d,
                            provider: opt.id,
                            apiKey: switching ? "" : d.apiKey,
                            baseUrl: shouldSwitchPreset
                              ? targetPreset!.baseUrl
                              : d.baseUrl,
                            model: shouldSwitchPreset
                              ? targetPreset!.hintModel
                              : d.model,
                            demoMode: false,
                          };
                        })
                      }
                      className={[
                        "rounded-md px-3 py-2 text-left transition-all",
                        active
                          ? "bg-studio-pure shadow-sm ring-1 ring-studio-border"
                          : "text-studio-inkMuted hover:text-studio-ink",
                      ].join(" ")}
                    >
                      <div className="text-xs font-semibold text-studio-ink">
                        {opt.label}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
            {/* Step A: Base URL + API Key */}
            <div className="space-y-3.5">
              <div>
                <div className="field-head">
                  <label htmlFor="model-host">接口地址</label>
                  <select
                    aria-label="填入常用接口"
                    value=""
                    onChange={(e) => {
                      const p = PRESETS.find(
                        (p) => p.baseUrl === e.target.value,
                      );
                      if (!p) return;
                      setDraft((d) => ({
                        ...d,
                        provider: p.provider,
                        baseUrl: p.baseUrl,
                        apiKey: d.baseUrl === p.baseUrl ? d.apiKey : "",
                        model: d.baseUrl === p.baseUrl ? d.model : p.hintModel,
                        demoMode: false,
                      }));
                    }}
                  >
                    <option value="" disabled>
                      常用接口
                    </option>
                    {PRESETS.map((p) => (
                      <option key={p.label} value={p.baseUrl}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  type="text"
                  id="model-host"
                  value={draft.baseUrl}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      baseUrl: e.target.value,
                      apiKey: "",
                      demoMode: false,
                    })
                  }
                  placeholder="https://api.openai.com/v1 或自定义中转站地址"
                  className="w-full rounded-md border border-studio-border bg-studio-pure px-3 py-2 text-xs font-mono text-studio-ink placeholder:text-studio-inkFaint/70 focus:border-studio-ink focus:outline-none focus:ring-2 focus:ring-studio-ink/10"
                />
              </div>

              <div>
                <label
                  htmlFor="model-key"
                  className="block text-xs font-medium text-studio-ink mb-1"
                >
                  API Key
                </label>
                <div className="relative">
                  <input
                    type={showKey ? "text" : "password"}
                    id="model-key"
                    value={draft.apiKey}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        apiKey: e.target.value,
                        demoMode: false,
                      })
                    }
                    placeholder="sk-..."
                    autoComplete="off"
                    aria-describedby="model-key-hint"
                    className="w-full rounded-md border border-studio-border bg-studio-pure py-2 pl-3 pr-9 text-xs font-mono text-studio-ink placeholder:text-studio-inkFaint/70 focus:border-studio-ink focus:outline-none focus:ring-2 focus:ring-studio-ink/10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    className="absolute right-2.5 top-2 text-studio-inkFaint hover:text-studio-ink"
                    title={showKey ? "隐藏 Key" : "显示 Key"}
                  >
                    {showKey ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
                <p
                  id="model-key-hint"
                  className="mt-1.5 text-xs leading-relaxed text-studio-inkMuted"
                >
                  保存后，此标签页的所有步骤共用同一个
                  Key。刷新或关闭页面后需重新填写。
                </p>
              </div>

              {fetchStatus && (
                <div
                  className={[
                    "flex items-start gap-2 rounded-md border px-3 py-2 text-xs",
                    fetchStatus.ok
                      ? "border-studio-ok/30 bg-studio-okSoft/80 text-studio-ok"
                      : "border-studio-accent/30 bg-studio-accentSoft text-studio-accent",
                  ].join(" ")}
                >
                  {fetchStatus.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  )}
                  <span className="break-all">{fetchStatus.message}</span>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div>
                <div className="field-head">
                  <label htmlFor="model-name">模型名称</label>
                  <button
                    type="button"
                    onClick={handleFetchModels}
                    disabled={
                      fetchingModels ||
                      !draft.baseUrl.trim() ||
                      !draft.apiKey.trim()
                    }
                    className="fetch-models"
                  >
                    {fetchingModels ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <RefreshCw size={13} />
                    )}
                    获取模型列表
                  </button>
                </div>
                <input
                  type="text"
                  id="model-name"
                  value={draft.model}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      model: e.target.value,
                      demoMode: false,
                    })
                  }
                  placeholder="输入模型名，或从列表中选择"
                  className="w-full rounded-md border border-studio-border bg-studio-pure px-3 py-2 text-xs font-mono font-medium text-studio-ink placeholder:text-studio-inkFaint/70 focus:border-studio-ink focus:outline-none focus:ring-2 focus:ring-studio-ink/10"
                />
              </div>

              {/* Searchable Fetched Model List */}
              {availableModels.length > 0 && (
                <div className="space-y-2 pt-0.5">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-studio-inkFaint" />
                    <input
                      type="text"
                      value={modelSearch}
                      onChange={(e) => setModelSearch(e.target.value)}
                      placeholder="按关键词筛选模型，如 gpt-4o / claude / deepseek / gemini..."
                      className="w-full rounded-md border border-studio-border bg-studio-pure py-1.5 pl-8 pr-3 text-xs text-studio-ink placeholder:text-studio-inkFaint focus:border-studio-ink focus:outline-none"
                    />
                  </div>

                  <div className="max-h-44 overflow-y-auto studio-scroll rounded-md border border-studio-border bg-studio-pure divide-y divide-studio-border/60">
                    {filteredModels.length === 0 ? (
                      <div className="px-3 py-5 text-center text-xs text-studio-inkFaint">
                        未找到包含 “{modelSearch}” 的模型
                      </div>
                    ) : (
                      filteredModels.map((m) => {
                        const selected = draft.model === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() =>
                              setDraft((d) => ({
                                ...d,
                                model: m.id,
                                demoMode: false,
                              }))
                            }
                            className={[
                              "flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors",
                              selected
                                ? "bg-studio-accentSoft/70 text-studio-accent font-semibold"
                                : "text-studio-ink hover:bg-studio-canvas/70",
                            ].join(" ")}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-mono text-[12px]">
                                {m.id}
                              </div>
                              {(m.displayName || m.ownedBy) && (
                                <div className="truncate text-[10px] text-studio-inkFaint">
                                  {[m.displayName, m.ownedBy]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </div>
                              )}
                            </div>
                            {selected && (
                              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-studio-accent text-white">
                                <Check
                                  className="h-2.5 w-2.5"
                                  strokeWidth={2.5}
                                />
                              </span>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Privacy Note */}
            <div className="privacy flex items-center gap-2 text-xs text-studio-inkMuted">
              <ShieldCheck className="h-4 w-4 shrink-0 text-studio-ok" />
              <span>
                连接模型时，API Key
                通过本站转发给所选服务。生成内容时还会发送相关角色资料和对话，支持常用接口及自定义公网中转站地址。
              </span>
            </div>
          </div>
          {/* Keep connection feedback visible above the actions even with a long list. */}
          {testResult && (
            <div
              className={[
                "flex items-start gap-2 rounded-md border px-3.5 py-2.5 text-xs",
                testResult.ok
                  ? "border-studio-ok/30 bg-studio-okSoft text-studio-ok"
                  : "border-studio-accent/30 bg-studio-accentSoft text-studio-accent",
              ].join(" ")}
            >
              {testResult.ok ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              )}
              <span
                role="status"
                className="break-all max-h-20 overflow-y-auto"
              >
                {testResult.message}
              </span>
            </div>
          )}

          {/* Sticky Footer Actions */}
          <div className="model-footer flex items-center justify-between border-t border-studio-border bg-studio-surface px-6 py-3.5">
            <button
              type="button"
              onClick={handleTest}
              disabled={
                testing ||
                !draft.apiKey.trim() ||
                !draft.model.trim() ||
                !draft.baseUrl.trim()
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-studio-border bg-studio-pure px-3.5 py-2 text-xs font-medium text-studio-ink transition-colors hover:border-studio-borderStrong disabled:opacity-45"
            >
              {testing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <PlugZap className="h-3.5 w-3.5 text-studio-accent" />
              )}
              测试连接
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLLMModalOpen(false)}
                className="rounded-md px-3.5 py-2 text-xs font-medium text-studio-inkMuted hover:bg-studio-subtle hover:text-studio-ink"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={
                  !draft.demoMode &&
                  (!draft.model.trim() ||
                    !draft.baseUrl.trim() ||
                    !draft.apiKey.trim())
                }
                className="btn primary"
              >
                保存设置
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

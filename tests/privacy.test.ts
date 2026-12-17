import { afterEach, describe, expect, it, vi } from "vitest";
import {
  modelBase,
  modelFetch,
  publicError,
} from "@/lib/agent/model-transport";
import { callUserLLM } from "@/lib/agent/llm-proxy";
import {
  DEFAULT_LLM_CONFIG,
  loadLLMConfig,
  saveLLMConfig,
} from "@/lib/core/storage";
import { POST as listModels } from "@/app/api/llm/models/route";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("public demo privacy", () => {
  it("accepts only configured model services in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("STUDIO_MODEL_BASE_URLS", "https://approved.example/v1");
    expect(modelBase("https://approved.example/v1/")).toBe(
      "https://approved.example/v1",
    );
    expect(modelBase("https://api.openai.com/v1/models")).toBe(
      "https://api.openai.com/v1",
    );
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const config = {
      ...DEFAULT_LLM_CONFIG,
      baseUrl: "https://unlisted.example/v1",
      apiKey: "dummy",
    };
    await expect(callUserLLM({ config, messages: [] })).rejects.toThrow(
      "尚未启用",
    );
    const res = await listModels(
      new Request("https://example.org/api/llm/models", {
        method: "POST",
        body: JSON.stringify(config),
      }),
    );
    expect(res.status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("avoids redirects and caching and discards private upstream errors", async () => {
    const fetch = vi.fn(
      async () => new Response("private response", { status: 403 }),
    );
    vi.stubGlobal("fetch", fetch);
    const res = await modelFetch("https://approved.example/v1/models", {});
    expect(await res.text()).toBe("");
    expect(fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ cache: "no-store", redirect: "error" }),
    );
    expect(publicError(new Error("private"), "failed")).toBe("failed");
  });
  it("does not retain credentials, including settings saved by older versions", () => {
    const config = { ...DEFAULT_LLM_CONFIG, apiKey: "old-credential" };
    let persisted = JSON.stringify(config);
    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => persisted,
        removeItem: () => {
          persisted = "";
        },
        setItem: (_: string, value: string) => {
          persisted = value;
        },
      },
    });
    expect(loadLLMConfig().apiKey).toBe("");
    expect(persisted).not.toContain("old-credential");
    saveLLMConfig({ ...config, baseUrl: "https://example.org/v1?key=secret" });
    expect(persisted).not.toMatch(/secret|old-credential/);
  });
});

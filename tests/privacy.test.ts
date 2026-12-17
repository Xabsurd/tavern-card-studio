import { afterEach, describe, expect, it, vi } from "vitest";
import {
  assertSafeEndpoint,
  isPrivateOrReservedIp,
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
  it("allows custom public relay URLs in production while blocking local/private/metadata targets", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("STUDIO_MODEL_BASE_URLS", "");

    expect(modelBase("https://relay.example.org/v1/")).toBe(
      "https://relay.example.org/v1",
    );
    expect(modelBase("https://my-oneapi.example.com/v1/chat/completions")).toBe(
      "https://my-oneapi.example.com/v1",
    );
    expect(modelBase("https://api.anthropic.com/v1/messages")).toBe(
      "https://api.anthropic.com/v1",
    );
    expect(modelBase("http://8.8.8.8:3000/v1")).toBe("http://8.8.8.8:3000/v1");

    const blocked = [
      "http://127.0.0.1:48628/v1",
      "http://localhost:3000/v1",
      "https://sub.localhost/v1",
      "http://10.0.0.1/v1",
      "http://172.19.40.246/v1",
      "http://192.168.1.1/v1",
      "http://100.100.100.200/latest/meta-data",
      "http://169.254.169.254/latest/meta-data",
      "http://[::1]:3000/v1",
      "http://[::ffff:127.0.0.1]/v1",
      "http://[::ffff:100.100.100.200]/v1",
      "http://minio:9000/v1",
      "https://service.internal/v1",
      "https://user:pass@relay.example.org/v1",
      "https://relay.example.org/v1?key=secret",
      "file:///etc/passwd",
    ];
    for (const bad of blocked) {
      expect(() => modelBase(bad), bad).toThrow();
    }

    expect(isPrivateOrReservedIp("93.184.216.34")).toBe(false);
    expect(isPrivateOrReservedIp("2606:4700:4700::1111")).toBe(false);
    expect(isPrivateOrReservedIp("100.100.100.200")).toBe(true);
    expect(isPrivateOrReservedIp("::ffff:7f00:1")).toBe(true);
    expect(isPrivateOrReservedIp("fe80::1")).toBe(true);
    expect(isPrivateOrReservedIp("fd12:3456::1")).toBe(true);

    await expect(
      assertSafeEndpoint("https://rebind.example.org/v1/models", async () => [
        { address: "100.100.100.200" },
      ]),
    ).rejects.toThrow("本机或内网");

    await expect(
      assertSafeEndpoint("https://relay.example.org/v1/models", async () => [
        { address: "93.184.216.34" },
      ]),
    ).resolves.toBeUndefined();
  });

  it("enforces allowlist mode when STUDIO_MODEL_BASE_URLS is explicitly configured", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("STUDIO_MODEL_BASE_URLS", "https://approved.example/v1");
    expect(modelBase("https://approved.example/v1/")).toBe(
      "https://approved.example/v1",
    );
    expect(modelBase("https://api.openai.com/v1/models")).toBe(
      "https://api.openai.com/v1",
    );
    expect(modelBase("https://api.anthropic.com/v1/messages")).toBe(
      "https://api.anthropic.com/v1",
    );
    expect(modelBase("https://api.anthropic.com/")).toBe(
      "https://api.anthropic.com",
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

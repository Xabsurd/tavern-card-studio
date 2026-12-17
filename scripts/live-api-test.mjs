import fs from "fs";
import path from "path";

const ROOT = process.cwd();
const CONFIG_PATH = path.join(ROOT, "llm.local.json");
const BASE = process.env.STUDIO_URL || "http://localhost:3000";

async function postJson(endpoint, body) {
  const res = await fetch(`${BASE}${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

async function main() {
  if (!fs.existsSync(CONFIG_PATH)) {
    console.error("找不到 llm.local.json，请先填写配置。");
    process.exit(1);
  }

  const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf-8"));
  if (!cfg.baseUrl || !cfg.apiKey) {
    console.error("请先在 llm.local.json 中填写 baseUrl 和 apiKey。");
    process.exit(1);
  }

  console.log(`[Live Test] Target server: ${BASE}`);
  console.log(`[Live Test] Provider: ${cfg.provider || "openai"} | BaseURL: ${cfg.baseUrl}`);

  // 1) Fetch live models
  const modelsRes = await postJson("/api/llm/models", {
    provider: cfg.provider || "openai",
    baseUrl: cfg.baseUrl,
    apiKey: cfg.apiKey,
  });
  console.log("[1/6] /api/llm/models ->", modelsRes.status, "count:", modelsRes.data?.count ?? 0);
  if (!modelsRes.ok) {
    console.error("拉取模型列表失败:", modelsRes.data?.error);
  }

  const activeConfig = {
    provider: cfg.provider || "openai",
    baseUrl: cfg.baseUrl,
    apiKey: cfg.apiKey,
    model: cfg.model || modelsRes.data?.models?.[0]?.id || "gpt-4o-mini",
  };
  console.log(`[Live Test] Active model: ${activeConfig.model}`);

  // 2) Connectivity probe
  const testRes = await postJson("/api/llm/test", { config: activeConfig });
  console.log("[2/6] /api/llm/test ->", testRes.status, testRes.data);
  if (!testRes.ok) process.exit(1);

  // 3) Analyze Seraphina V3
  const v3 = JSON.parse(
    fs.readFileSync(path.join(ROOT, "public/samples/01_official_seraphina_v3.json"), "utf-8")
  );
  const analyzeRes = await postJson("/api/llm/analyze", {
    config: activeConfig,
    title: v3.data.name,
    tags: v3.data.tags || [],
    analysisDigest: `标题: ${v3.data.name}\n简介: ${v3.data.description}\n场景: ${v3.data.scenario}`,
    detectedStatusFields: [],
    hasNativeStatusBar: false,
  });
  console.log(
    "[3/6] /api/llm/analyze ->",
    analyzeRes.status,
    "proposals:",
    analyzeRes.data?.proposals?.length
  );
  if (!analyzeRes.ok) {
    console.error("Analyze failed:", analyzeRes.data);
    process.exit(1);
  }

  // 4) Add state by natural language
  const addRes = await postJson("/api/llm/add-state", {
    config: activeConfig,
    instruction: "加一个体力值，用电池图标",
    existingKeys: analyzeRes.data.proposals.map((p) => p.key),
    worldviewSummary: analyzeRes.data.worldview.summary,
  });
  console.log("[4/6] /api/llm/add-state ->", addRes.status, addRes.data?.item?.label, addRes.data?.item?.recommendedDisplay);
  if (!addRes.ok) {
    console.error("Add-state failed:", addRes.data);
    process.exit(1);
  }

  // 5) Generate 3 style directions (the exact step that previously failed!)
  const designRes = await postJson("/api/llm/design", {
    config: activeConfig,
    title: v3.data.name,
    tags: v3.data.tags || [],
    worldview: analyzeRes.data.worldview,
    stateLabels: analyzeRes.data.proposals.map((p) => p.label),
  });
  console.log(
    "[5/6] /api/llm/design ->",
    designRes.status,
    "directions:",
    designRes.data?.directions?.map((d) => d.name),
    "recoveredFallback:",
    designRes.data?.recoveredFallback
  );
  if (!designRes.ok || !designRes.data?.directions?.length) {
    console.error("Design failed:", designRes.data);
    process.exit(1);
  }

  // 6) Playtest turn
  const stateDefinitions = {};
  const currentValues = {};
  for (const p of analyzeRes.data.proposals) {
    stateDefinitions[p.key] = {
      label: p.label,
      type: p.type,
      ownerKind: "run",
      write: "engine",
      access: { player: true, model: "all" },
      initial: { literal: p.initialValue },
    };
    currentValues[p.key] = p.initialValue;
  }

  const playRes = await postJson("/api/llm/play", {
    config: activeConfig,
    title: v3.data.name,
    personaContext: v3.data.description,
    worldBookContext: [],
    stateDefinitions,
    currentValues,
    recentMessages: [{ role: "assistant", content: v3.data.first_mes }],
    userInput: "我向她点头致意，仔细打量周围环境并询问接下来的去向。",
  });
  console.log(
    "[6/6] /api/llm/play ->",
    playRes.status,
    "narrativeLen:",
    playRes.data?.narrative?.length,
    "stateOps:",
    playRes.data?.stateOps?.length,
    "fallback:",
    playRes.data?.parseFallback
  );
  if (!playRes.ok) {
    console.error("Play failed:", playRes.data);
    process.exit(1);
  }

  console.log("\n✅ 全部 6 个真实模型接口端到端实测通过！");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

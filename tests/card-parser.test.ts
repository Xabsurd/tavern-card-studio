import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import {
  extractJsonFromPngBytes,
  parseCardOrWork,
} from "@/lib/core/card-parser";
import { retrieveWorldBookContext } from "@/lib/core/worldbook-rag";
import { buildHeuristicAnalysis } from "@/lib/agent/heuristics";

const SAMPLES_DIR = path.resolve(__dirname, "../public/samples");

function buildTestPngWithCharaChunk(
  keyword: "chara" | "ccv3",
  jsonObj: Record<string, unknown>,
): Uint8Array {
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const b64 = Buffer.from(JSON.stringify(jsonObj), "utf-8").toString("base64");
  const keyBytes = Buffer.from(keyword, "utf-8");
  const dataBytes = Buffer.concat([
    keyBytes,
    Buffer.from([0]),
    Buffer.from(b64, "utf-8"),
  ]);
  const typeBytes = Buffer.from("tEXt", "utf-8");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(dataBytes.length, 0);
  const crcBuf = Buffer.alloc(4); // zeroed CRC for unit test parser

  return new Uint8Array(
    Buffer.concat([Buffer.from(sig), lenBuf, typeBytes, dataBytes, crcBuf]),
  );
}

describe("card-parser: Dual-format unified parser", () => {
  it("parses standard SillyTavern V3 card losslessly", () => {
    const raw = fs.readFileSync(
      path.join(SAMPLES_DIR, "01_official_seraphina_v3.json"),
      "utf-8",
    );
    const parsed = parseCardOrWork(raw, "01_official_seraphina_v3.json");
    expect(parsed.kind).toBe("card");
    if (parsed.kind !== "card") return;

    expect(parsed.archive.sourceFormat).toBe("chara_card_v3");
    expect(parsed.archive.summary.title).toBe("Seraphina");
    expect(parsed.archive.summary.worldBook.length).toBe(4);
    expect(parsed.archive.summary.openingContent.length).toBeGreaterThan(100);
    expect(parsed.archive.summary.openingWasSynthesized).toBe(false);
    expect(parsed.archive.summary.analysisDigest.length).toBeLessThan(16000);
    expect(parsed.archive.raw).toHaveProperty("spec", "chara_card_v3");
  });

  it("parses standard SillyTavern V2 card with <status> block and regex_scripts", () => {
    const raw = fs.readFileSync(
      path.join(SAMPLES_DIR, "02_neon_kessler_cyberpunk_cn_v2.json"),
      "utf-8",
    );
    const parsed = parseCardOrWork(raw, "02_neon_kessler_cyberpunk_cn_v2.json");
    expect(parsed.kind).toBe("card");
    if (parsed.kind !== "card") return;

    const { summary } = parsed.archive;
    expect(summary.sourceFormat).toBe("chara_card_v2");
    expect(summary.hasNativeStatusBar).toBe(true);
    expect(summary.regexScripts.length).toBe(1);
    expect(summary.detectedStatusFields.length).toBeGreaterThanOrEqual(5);

    const hpField = summary.detectedStatusFields.find((f) => f.key === "hp");
    expect(hpField?.inferredKind).toBe("number");
    expect(hpField?.initialValue).toBe(85);
    expect(hpField?.max).toBe(100);

    const invField = summary.detectedStatusFields.find(
      (f) => f.key === "inventory",
    );
    expect(invField?.inferredKind).toBe("list");
    expect(Array.isArray(invField?.initialValue)).toBe(true);

    // Analysis must inherit detected native status fields
    const analysis = buildHeuristicAnalysis(summary);
    expect(analysis.proposals.some((p) => p.inheritedFromCard)).toBe(true);
  });

  it("inherits fields and literal limits from an enabled status replacement template", () => {
    const parsed = parseCardOrWork({
      spec: "chara_card_v2",
      data: {
        name: "夜雨修理铺",
        first_mes: "灯亮了。<status>信用点：800 CR</status>",
        extensions: {
          regex_scripts: [
            {
              scriptName: "状态转换",
              findRegex: "<status>(.*)</status>",
              replaceString:
                "<status>\n体力：$1/120\n信用点：420 CR\n</status>",
              disabled: false,
            },
            {
              scriptName: "旧状态",
              findRegex: "<status>(.*)</status>",
              replaceString: "<status>\n废弃能力：38\n</status>",
              disabled: true,
            },
          ],
        },
      },
    });

    expect(parsed.kind).toBe("card");
    if (parsed.kind !== "card") return;
    const summary = parsed.archive.summary;
    const stamina = summary.detectedStatusFields.find(
      (field) => field.label === "体力",
    );
    expect(stamina).toMatchObject({
      source: "regex_script",
      inferredKind: "number",
      max: 120,
      rawSample: "{capture_1}/120",
    });
    expect(
      summary.detectedStatusFields.find((field) => field.label === "信用点")
        ?.initialValue,
    ).toBe(800);
    expect(
      summary.detectedStatusFields.some((field) => field.label === "废弃能力"),
    ).toBe(false);
    expect(summary.analysisDigest).toContain("{capture_1}/120");
    expect(
      buildHeuristicAnalysis(summary).proposals.find((p) => p.label === "体力")
        ?.inheritedFromCard,
    ).toBe(true);
  });

  it("extracts chara/ccv3 JSON from PNG tEXt metadata chunks", () => {
    const pngBytes = buildTestPngWithCharaChunk("ccv3", {
      spec: "chara_card_v3",
      spec_version: "3.0",
      data: {
        name: "星际领航员艾拉",
        description: "一艘深空探测舰的冷静导航员。",
        first_mes: "跃迁引擎已冷却，指挥官。",
      },
    });
    const extracted = extractJsonFromPngBytes(pngBytes);
    const parsed = parseCardOrWork(extracted, "aila.png");
    expect(parsed.kind).toBe("card");
    if (parsed.kind !== "card") return;
    expect(parsed.archive.summary.title).toBe("星际领航员艾拉");
    expect(parsed.archive.summary.openingContent).toContain("跃迁引擎");
  });

  it("parses any unseen synthetic card with empty openingContent via fallback", () => {
    const unseen = {
      spec: "chara_card_v2",
      spec_version: "2.0",
      data: {
        name: "深海观测站 #09",
        description:
          "马里亚纳海沟底部的一座深海科研站，氧气与舱体压力是生死关键。",
        scenario: "警报响起，三号舱进水。",
        first_mes: "",
        tags: ["科幻", "生存", "深海"],
      },
    };
    const parsed = parseCardOrWork(unseen, "unseen.json");
    expect(parsed.kind).toBe("card");
    if (parsed.kind !== "card") return;
    expect(parsed.archive.summary.openingWasSynthesized).toBe(true);
    expect(parsed.archive.summary.openingContent.length).toBeGreaterThan(20);
  });

  const simplePath = process.env.STUDIO_SIMPLE_CARD ?? "";
  const complexPath = process.env.STUDIO_COMPLEX_CARD ?? "";
  it.runIf(!!(simplePath || complexPath))(
    "handles private Peachland exports and large worldbooks",
    () => {
      if (simplePath) {
        const raw1 = fs.readFileSync(simplePath, "utf-8");
        const p1 = parseCardOrWork(raw1, "simple_official.json");
        expect(p1.kind).toBe("card");
        if (p1.kind === "card") {
          expect(p1.archive.sourceFormat).toBe("peach_work_export");
          expect(p1.archive.summary.openingWasSynthesized).toBe(true);
          expect(p1.archive.summary.openingContent.length).toBeGreaterThan(40);
          expect(p1.archive.summary.hasNativeStatusBar).toBe(true);
          expect(p1.archive.summary.analysisDigest.length).toBeLessThan(16000);
          expect(p1.archive.summary.analysisDigest).not.toContain(
            "DirectCompilationMandate",
          );
        }
      }

      if (complexPath) {
        const raw2 = fs.readFileSync(complexPath, "utf-8");
        const p2 = parseCardOrWork(raw2, "complex_official.json");
        expect(p2.kind).toBe("card");
        if (p2.kind === "card") {
          expect(p2.archive.sourceFormat).toBe("peach_work_export");
          // Deduplication ensures we never double-store 799 + 799 = 1598
          expect(p2.archive.summary.worldBook.length).toBeLessThanOrEqual(799);
          expect(p2.archive.summary.worldBook.length).toBeGreaterThan(500);
          expect(p2.archive.summary.openingWasSynthesized).toBe(true);
          expect(p2.archive.summary.openingContent.length).toBeGreaterThan(40);
          expect(p2.archive.summary.hasNativeStatusBar).toBe(true);
          expect(p2.archive.summary.analysisDigest.length).toBeLessThan(16000);

          // RAG-lite retrieval stays strictly bounded for 20+ turns
          const hits = retrieveWorldBookContext(
            p2.archive.summary.worldBook,
            ["我想参加特别考试并查看班级点数和学生会规则"],
            { maxEntries: 6, maxTotalChars: 1500 },
          );
          expect(hits.length).toBeLessThanOrEqual(6);
          const totalChars = hits.reduce((sum, h) => sum + h.excerpt.length, 0);
          expect(totalChars).toBeLessThanOrEqual(1600);
        }
      }
    },
  );
});

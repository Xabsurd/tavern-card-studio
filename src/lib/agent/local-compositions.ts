import type {
  Composition,
  StyleDirectionOption,
  SkinLayer,
} from "@/types/work";

// Offline examples use the same composition format as model-authored designs.
export type LocalLook = "command" | "cyber" | "fresh";
export function localLook(brief: string): LocalLook | undefined {
  if (
    !/不要终端|取消终端|去掉终端|不要命令行/.test(brief) &&
    /终端|命令行|命令提示符|terminal|\bcmd\b|\bcrt\b|dos界面/i.test(brief)
  )
    return "command";
  if (/赛博|霓虹|cyberpunk/i.test(brief)) return "cyber";
  if (/清新|自然风|森系|薄荷|小清爽/.test(brief)) return "fresh";
}

const looks: Record<
  LocalLook,
  {
    name: string;
    reason: string;
    palette: SkinLayer["palette"];
    composition: Composition;
  }
> = {
  command: {
    name: "命令提示符",
    reason: "行动紧跟在剧情下方，按上下键可翻看之前的输入。",
    palette: {
      canvasBg: "#0c0c0c",
      surfaceBg: "#171717",
      elevatedBg: "#202020",
      border: "#363636",
      textPrimary: "#dedede",
      textSecondary: "#b7b7b7",
      accent: "#86e1d0",
      accentSoft: "#152b29",
      positive: "#82e7af",
      warning: "#ffd587",
      danger: "#ff8d89",
    },
    composition: {
      header: ["emblem", "title", "space", "first", "second", "turn"],
      panel: "drawer",
      input: "inline",
      byline: "none",
      paths: ["M7 9H57V55H7Z M7 17H57 M15 26L24 34L15 42 M29 42H43"],
      styles: {
        masthead: { backgroundColor: "elevated", borderWidth: 0 },
        title: { fontSize: 15, fontWeight: 500 },
        text: { fontFamily: "mono", fontSize: 16, lineHeight: 1.72 },
      },
      mobile: { title: { fontSize: 14 }, text: { fontSize: 16 } },
    },
  },
  cyber: {
    name: "脉冲视界",
    reason: "将状态汇入顶部仪表，按编号追踪每次对话。",
    palette: {
      canvasBg: "#090d18",
      surfaceBg: "#0f1626",
      elevatedBg: "#142036",
      border: "#2b4157",
      textPrimary: "#e3f5ff",
      textSecondary: "#9bb5cc",
      accent: "#49f5ef",
      accentSoft: "#11343c",
      positive: "#b9fa44",
      warning: "#ffd369",
      danger: "#ff4b91",
    },
    composition: {
      header: ["emblem", "title", "space", "first", "second", "turn"],
      panel: "split",
      input: "docked",
      byline: "index",
      paths: ["M4 34H16L24 10L34 54L42 23L47 34H60", "M4 22V7H19 M45 57H60V42"],
      styles: {
        masthead: {
          backgroundColor: "canvas",
          borderBottomWidth: 2,
          borderColor: "accent",
        },
        title: {
          fontSize: 22,
          fontWeight: 700,
          letterSpacing: 1.8,
          fontFamily: "mono",
        },
        fact: { borderLeftWidth: 2, borderColor: "accent", paddingInline: 12 },
        widget: {
          borderWidth: 0,
          borderLeftWidth: 2,
          borderColor: "line",
          borderRadius: 0,
          padding: 12,
        },
        label: { color: "muted", letterSpacing: 1 },
        value: { color: "accent", fontSize: 15 },
        meter: { height: 5, borderRadius: 0 },
        byline: {
          letterSpacing: 1.5,
          fontFamily: "mono",
          color: "accent",
          marginBottom: 14,
        },
        passage: {
          borderLeftWidth: 2,
          borderColor: "line",
          paddingInline: 22,
          maxWidth: 800,
        },
        reply: {
          borderLeftWidth: 2,
          borderColor: "accent",
          backgroundColor: "soft",
          padding: 16,
          maxWidth: 800,
        },
        form: {
          borderWidth: 1,
          borderColor: "line",
          borderBottomWidth: 3,
          borderRadius: 0,
          maxWidth: 800,
        },
      },
      mobile: {
        title: { fontSize: 16, letterSpacing: 0 },
        passage: { paddingInline: 12 },
        reply: { padding: 12 },
      },
    },
  },
  fresh: {
    name: "风过青枝",
    reason: "用轻盈的留白分开对话，随时展开状态查看细节。",
    palette: {
      canvasBg: "#f9fcf8",
      surfaceBg: "#f0f7ef",
      elevatedBg: "#ffffff",
      border: "#d1e3d8",
      textPrimary: "#213e38",
      textSecondary: "#506f65",
      accent: "#24755d",
      accentSoft: "#e1f2e9",
      positive: "#197653",
      warning: "#956105",
      danger: "#be4a42",
    },
    composition: {
      header: ["emblem", "title", "space", "turn"],
      panel: "split",
      input: "docked",
      byline: "speaker",
      paths: [
        "M12 57Q25 36 49 18M26 40Q16 6 58 7Q56 42 26 40ZM17 49Q2 43 7 24Q22 27 20 44",
      ],
      styles: {
        masthead: {
          backgroundColor: "canvas",
          borderWidth: 0,
          paddingBlock: 24,
        },
        title: {
          fontFamily: "serif",
          fontSize: 25,
          letterSpacing: 2,
          fontWeight: 500,
        },
        panel: { backgroundColor: "surface", borderWidth: 0, gap: 12 },
        widget: {
          borderWidth: 0,
          borderRadius: 16,
          backgroundColor: "elevated",
          padding: 16,
        },
        meter: { height: 5, borderRadius: 5 },
        passage: { maxWidth: 660 },
        reply: { maxWidth: 660, marginTop: 32 },
        text: {
          lineHeight: 2.1,
          letterSpacing: 0.5,
          borderWidth: 0,
          borderRadius: 20,
          paddingInline: 20,
          paddingBlock: 14,
        },
        form: {
          borderRadius: 32,
          backgroundColor: "elevated",
          padding: 12,
          maxWidth: 660,
        },
        send: { borderRadius: 22 },
      },
      mobile: {
        title: { fontSize: 18 },
        masthead: { paddingBlock: 14 },
        text: { fontSize: 15, padding: 12 },
      },
    },
  },
};

export function applyLocalLook(
  direction: StyleDirectionOption,
  look: LocalLook,
) {
  const { name, reason, palette, composition } = looks[look];
  const skin = direction.skin;
  direction.name = skin.name = name;
  skin.rationale = direction.rationale = reason;
  direction.source = "local";
  skin.composition = structuredClone(composition);
  skin.palette = { ...palette };
  skin.illustration = "none";
  skin.glow = false;
  skin.shape.cardRadius = look === "fresh" ? "16px" : "0px";
  skin.decoration = {
    pattern: look === "cyber" ? "grid-tech" : "none",
    shadowStyle: "flat",
    headerOrnament: "none",
  };
  skin.typography = {
    monoFont: "Consolas, 'SFMono-Regular', 'Microsoft YaHei UI', monospace",
    bodyFont: "system-ui, 'Microsoft YaHei UI', sans-serif",
    displayFont: "system-ui, 'Microsoft YaHei UI', sans-serif",
    baseSizePx: 16,
  };
  direction.suggestedMessageStyle =
    look === "command"
      ? "terminal-log"
      : look === "fresh"
        ? "bubble"
        : "novel-card";
  direction.suggestedDesktopMode =
    look === "command"
      ? "left-panel"
      : look === "cyber"
        ? "top-hud"
        : "right-panel";
  direction.density = look === "fresh" ? "spacious" : "compact";
  skin.finish =
    look === "command" ? "console" : look === "cyber" ? "ledger" : undefined;
  direction.tagline =
    look === "command"
      ? "命令行 · 状态抽屉"
      : look === "cyber"
        ? "顶栏 · 信号矩阵"
        : "右栏 · 轻盈对话";
}

import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "-apple-system",
          "BlinkMacSystemFont",
          "'PingFang SC'",
          "'Hiragino Sans GB'",
          "'Microsoft YaHei UI'",
          "'Microsoft YaHei'",
          "'Segoe UI'",
          "system-ui",
          "sans-serif",
        ],
        // Modern display heading stack — NEVER falls back to jagged Windows SimSun
        serif: [
          "'PingFang SC'",
          "'Hiragino Sans GB'",
          "'Microsoft YaHei UI'",
          "'Microsoft YaHei'",
          "'Segoe UI'",
          "system-ui",
          "sans-serif",
        ],
        mono: [
          "'Cascadia Code'",
          "'SF Mono'",
          "'Consolas'",
          "'Liberation Mono'",
          "ui-monospace",
          "monospace",
        ],
      },
      colors: {
        studio: {
          canvas: "#faf9f6",
          surface: "#FAFAF7",
          pure: "#FFFFFF",
          subtle: "#EEEEEA",
          border: "#E3E4DC",
          borderStrong: "#CDD1C9",
          ink: "#222823",
          inkMuted: "#586460",
          inkFaint: "#6A746F",
          accent: "#AF4934",
          accentHover: "#8F3426",
          accentSoft: "#FBEFEA",
          ok: "#059669",
          okSoft: "#ECFDF5",
          warn: "#D97706",
          warnSoft: "#FFFBEB",
        },
      },
      boxShadow: {
        atelier: "0 1px 2px rgba(15, 23, 42, 0.04), 0 6px 20px -8px rgba(15, 23, 42, 0.07)",
        "atelier-md": "0 2px 6px rgba(15, 23, 42, 0.05), 0 14px 32px -10px rgba(15, 23, 42, 0.12)",
        "atelier-lg": "0 8px 20px rgba(15, 23, 42, 0.08), 0 28px 56px -16px rgba(15, 23, 42, 0.22)",
      },
    },
  },
  plugins: [],
};

export default config;

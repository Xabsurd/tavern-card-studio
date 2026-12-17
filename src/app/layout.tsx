import type { Metadata, Viewport } from "next";
import { StudioShell } from "@/components/StudioShell";
import "./globals.css";
import "./studio.css";
import "./story.css";
import "./atelier.css";
import "./terminal.css";
import "./composition.css";

export const metadata: Metadata = {
  title: "角色卡工坊 · 桃花岛",
  description: "导入角色卡，自定义故事状态与界面，一边试玩一边修改。",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen bg-studio-canvas text-studio-ink font-sans antialiased selection:bg-studio-accentSoft selection:text-studio-accent">
        <StudioShell>{children}</StudioShell>
      </body>
    </html>
  );
}

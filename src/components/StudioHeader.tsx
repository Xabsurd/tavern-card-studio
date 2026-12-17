"use client";
import { LOCAL_PREVIEW_ENABLED } from "@/lib/core/preview-mode";

import { flushSync } from "react-dom";
import { PanelsTopLeft, Mountain } from "lucide-react";
import { useRef } from "react";
import { Download, BookOpen, Settings2, CircleHelp, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useStudioStore } from "@/store/studio-store";
import { canOpen, steps } from "@/lib/studio-routes";
import { triggerWorkJsonDownload } from "@/lib/core/export-import";

export function StudioHeader() {
  const s = useStudioStore();
  const help = useRef<HTMLDialogElement>(null);
  const path = usePathname();
  const home = path === "/";
  const busy =
    !!s.pendingPatch ||
    s.analyzeProgress.active ||
    s.designLoading ||
    s.playLoading ||
    s.patchLoading ||
    s.addStateLoading;
  function switchLook() {
    const swap = () => flushSync(() => s.setMinimal(!s.minimal));
    if (
      document.startViewTransition &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      document.startViewTransition(swap);
    } else swap();
  }
  const ready = s.llmConfig.apiKey.trim() && !s.llmConfig.demoMode;
  return (
    <header className="studio-head">
      <Link className="brand" href="/" aria-label="桃花岛首页">
        <svg viewBox="0 0 40 40" width="35" aria-hidden>
          {[0, 72, 144, 216, 288].map((a) => (
            <path
              key={a}
              transform={`rotate(${a} 20 20)`}
              fill="currentColor"
              d="M20 18 Q9 9 16 2 Q19 1 20 5 Q23 0 26 4 Q29 11 20 18"
            />
          ))}
          <circle cx="20" cy="20" r="2.4" fill="currentColor" />
        </svg>
        <span>桃花岛</span>
        {!home && <span className="brand-sub">角色卡工坊</span>}
      </Link>
      {!home && (
        <nav aria-label="创作步骤">
          {steps.map(({ path: href, label }) =>
            href === path || (!busy && canOpen(href, s)) ? (
              <Link
                key={href}
                href={href}
                aria-current={path === href ? "step" : undefined}
              >
                {label}
              </Link>
            ) : (
              <span key={href} aria-disabled="true">
                {label}
              </span>
            ),
          )}
        </nav>
      )}
      <div className="flex items-center gap-1 justify-end">
        <button
          className="tool switch-look"
          aria-label={s.minimal ? "切换至水墨界面" : "切换至极简界面"}
          title={s.minimal ? "切换至水墨界面" : "切换至极简界面"}
          onClick={switchLook}
        >
          {s.minimal ? <Mountain /> : <PanelsTopLeft />}
          <span>{s.minimal ? "水墨" : "极简"}</span>
        </button>
        {home && (
          <>
            <button className="tool" onClick={() => help.current?.showModal()}>
              <CircleHelp />
              使用指南
            </button>
            <dialog
              className="guide"
              ref={help}
              aria-labelledby="guide-title"
              onClick={(e) => {
                if (e.target === e.currentTarget) help.current?.close();
              }}
            >
              <div>
                <h2 id="guide-title">
                  使用指南
                  <button
                    className="tool"
                    aria-label="关闭"
                    onClick={() => help.current?.close()}
                  >
                    <X />
                  </button>
                </h2>
                <h3>可以导入哪些文件？</h3>
                <p>
                  选择桃花岛或 SillyTavern 的 JSON 角色卡、带角色数据的
                  PNG，或工坊导出的作品。普通图片无法读取角色资料。
                </p>
                <h3>没有现成的角色卡？</h3>
                <p>
                  点「创作角色卡」，写下人物和故事的构想。连接模型后可生成角色并单独重写某一项。离开创作窗口前，请导出角色卡或继续制作面板。
                </p>
                <h3>如何制作面板？</h3>
                <p>
                  勾选要保留的状态，点名称调整初始值，再选一种风格，或点「自定风格」描述想要的界面。试玩时点「修改」，就能选中面板里的项目并预览改动。
                </p>
                <h3>怎样生成新剧情？</h3>
                <p>
                  {LOCAL_PREVIEW_ENABLED && "本地体验使用预设回复。"}
                  连接模型后，密钥、相关角色资料与对话会经本站转发至所选服务。
                </p>
                <h3>作品存在哪里？</h3>
                <p>
                  原卡、草稿和对话保存在当前浏览器。导出的作品也包含这些内容。在共用设备上，使用后请清除本站数据。
                </p>
                <button
                  className="btn primary"
                  onClick={() => {
                    help.current?.close();
                    s.setLLMModalOpen(true);
                  }}
                >
                  模型设置
                </button>
              </div>
            </dialog>
          </>
        )}
        {!home && s.originalCard && (
          <button
            className="tool"
            title="查看原卡"
            onClick={() => s.setArchiveDrawerOpen(true)}
          >
            <BookOpen />
            <span className="hidden xl:inline">原卡</span>
          </button>
        )}
        <button
          className="tool"
          aria-label="模型设置"
          title="模型设置"
          onClick={() => s.setLLMModalOpen(true)}
        >
          <Settings2 />
          <span
            className={
              !home && s.originalCard && !s.llmConfig.demoMode
                ? "hidden lg:inline"
                : ""
            }
          >
            {s.llmConfig.demoMode ? "本地体验" : "模型设置"}
          </span>
          {ready && (
            <i
              className="h-1.5 w-1.5 rounded-full bg-studio-ok"
              title="已配置模型"
            />
          )}
        </button>
        {!home && s.panelLayer && (
          <button
            className="btn primary"
            title="导出作品 JSON"
            onClick={() => {
              const pkg = s.getWorkPackage();
              if (pkg) triggerWorkJsonDownload(pkg);
            }}
            disabled={s.playLoading}
          >
            <Download />
            导出
          </button>
        )}
      </div>
    </header>
  );
}

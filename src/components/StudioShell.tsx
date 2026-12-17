"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useStudioStore } from "@/store/studio-store";
import { steps, canOpen } from "@/lib/studio-routes";
import { StudioHeader } from "./StudioHeader";
import { LLMSettingsModal } from "./LLMSettingsModal";
import { OriginalCardDrawer } from "./OriginalCardDrawer";

export function StudioShell({ children }: { children: ReactNode }) {
  const s = useStudioStore();
  const path = usePathname();
  const router = useRouter();
  const step = steps.findIndex((item) => item.path === path) + 1;
  const ready = path === "/" || (s.hydrated && canOpen(path, s));

  useEffect(() => {
    void s.hydrate();
  }, [s.hydrate]);

  useEffect(() => {
    if (step && s.hydrated && !ready)
      router.replace(s.analysis && s.originalCard ? "/review" : "/");
  }, [router, step, s.hydrated, s.analysis, s.originalCard, ready]);

  useEffect(() => {
    return () => useStudioStore.getState().clearPageState();
  }, [path]);

  if (!step) return children;

  return (
    <div
      className="min-h-screen flex flex-col studio-paper-bg text-studio-ink"
      data-step={step}
      data-look={s.minimal ? "minimal" : "ink"}
    >
      <StudioHeader />
      <main className="flex-1 min-w-0">
        {ready ? (
          children
        ) : (
          <div
            role="status"
            className="flex h-[60vh] items-center justify-center gap-2.5 text-xs text-studio-inkMuted"
          >
            <Loader2 className="h-4 w-4 animate-spin text-studio-accent" />
            <span>正在打开工作区…</span>
          </div>
        )}
      </main>
      <LLMSettingsModal />
      <OriginalCardDrawer />
      {s.toastMessage && (
        <div
          role="status"
          className="pointer-events-none fixed top-[calc(var(--header)+10px)] left-1/2 z-50 -translate-x-1/2 flex items-center gap-2.5 rounded-md border border-white/10 bg-studio-ink px-4 py-2.5 text-xs font-medium text-white shadow-atelier-md max-w-[92vw]"
        >
          <span className="break-words">{s.toastMessage}</span>
        </div>
      )}
    </div>
  );
}

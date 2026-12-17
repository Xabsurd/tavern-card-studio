"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

// Measure the workspace, but keep the emulated phone's internal dimensions constant.
export function PreviewFrame({
  mobile,
  preview = false,
  children,
}: {
  mobile: boolean;
  preview?: boolean;
  children: ReactNode;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const element = host.current;
    if (!mobile || !element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setScale(Math.min(1, width / 390, height / 844));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [mobile]);
  return (
    <div
      className={
        "canvas" + (mobile ? " mobile" : "") + (preview ? " preview" : "")
      }
      ref={host}
    >
      <div
        className="frame-inner"
        style={mobile ? { transform: "scale(" + scale + ")" } : undefined}
      >
        {children}
      </div>
    </div>
  );
}

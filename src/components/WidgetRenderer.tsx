"use client";

import React from "react";
import { Check, Circle, Heart, Package } from "lucide-react";
import type {
  PanelWidget,
  Schema08StateDefinition,
  SkinLayer,
  StateDelta,
  StateValue,
} from "@/types/work";

interface WidgetRendererProps {
  widget: PanelWidget;
  definition?: Schema08StateDefinition;
  value: StateValue | undefined;
  delta?: StateDelta;
  skin: SkinLayer;

  inspectMode: boolean;
  selected: boolean;
  onSelect: (widgetId: string) => void;
}

export function WidgetRenderer({
  widget,
  definition,
  value,
  delta,
  skin,

  inspectMode,
  selected,
  onSelect,
}: WidgetRendererProps) {
  if (!widget.visible) return null;

  const accent = widget.config.accentOverride || skin.palette.accent;
  const isHighlight = widget.config.emphasis === "highlight";
  const hasRecentDelta = Boolean(delta && Date.now() - delta.timestamp < 5500);
  const flashClass =
    hasRecentDelta && skin.motion.highlightFlash ? "animate-value-flash" : "";

  const shadowCss =
    skin.decoration.shadowStyle === "crisp"
      ? `2px 2px 0px ${skin.palette.border}`
      : skin.decoration.shadowStyle === "soft"
        ? "0 2px 10px rgba(0, 0, 0, 0.045)"
        : "none";

  const handleClick = (e: React.MouseEvent) => {
    if (inspectMode) {
      e.stopPropagation();
      onSelect(widget.id);
    }
  };

  return (
    <div
      title={inspectMode ? "修改" + widget.title : undefined}
      data-widget={widget.id}
      data-kind={definition?.type.kind}
      data-display={widget.displayType}
      role={inspectMode ? "button" : undefined}
      tabIndex={inspectMode ? 0 : undefined}
      onClick={handleClick}
      aria-label={inspectMode ? widget.title : undefined}
      onKeyDown={(e) => {
        if (inspectMode && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onSelect(widget.id);
        }
      }}
      className={[
        "group relative p-3.5 transition-colors",
        inspectMode ? "cursor-pointer" : "",
        flashClass,
      ].join(" ")}
      style={{
        backgroundColor: isHighlight
          ? skin.palette.elevatedBg
          : skin.palette.surfaceBg,
        border: `${skin.shape.borderWidth} solid ${
          selected ? accent : isHighlight ? accent + "50" : skin.palette.border
        }`,
        borderRadius: skin.shape.cardRadius,
        boxShadow: shadowCss,
      }}
    >
      {/* Precision Viewfinder Corner Brackets */}
      <CornerBrackets
        visible={inspectMode && selected}
        hoverVisible={inspectMode}
      />

      {/* Floating Delta Pill on Value Change */}
      {hasRecentDelta && delta && (
        <DeltaFloatPill
          key={`${delta.turn}_${delta.timestamp}`}
          delta={delta}
          skin={skin}
        />
      )}

      {/* Widget Header */}
      <div className="value-heading flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {isHighlight && (
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: accent }}
            />
          )}
          <span
            className="text-[13px] font-semibold tracking-tight truncate"
            style={{
              color: skin.palette.textSecondary,
              fontFamily: skin.typography.displayFont,
            }}
          >
            {widget.title}
          </span>
        </div>

        {widget.config.showNumericValue !== false &&
          definition?.type.kind === "number" &&
          widget.displayType !== "number-badge" &&
          widget.displayType !== "tag" && (
            <span
              className="readout font-mono text-xs font-semibold tabular-nums shrink-0"
              key={String(value)}
              style={{ color: skin.palette.textPrimary }}
            >
              {typeof value === "number"
                ? value
                : Number(definition.initial.literal) || 0}
              {definition.type.max !== undefined ? (
                <span className="opacity-55 font-normal">
                  {" "}
                  / {definition.type.max}
                </span>
              ) : null}
              {definition.type.unit ? (
                <span className="opacity-70 font-normal">
                  {" "}
                  {definition.type.unit}
                </span>
              ) : null}
            </span>
          )}

        {widget.displayType === "inventory-grid" && Array.isArray(value) && (
          <span
            className="font-mono text-[10px] px-1.5 py-0.5 shrink-0"
            style={{
              backgroundColor: skin.palette.canvasBg,
              color: skin.palette.textSecondary,
              borderRadius: skin.shape.pillRadius,
            }}
          >
            {value.length} 项
          </span>
        )}
      </div>

      {/* Widget Body by DisplayType */}
      <div className="value-body">
        {renderWidgetBody({ widget, definition, value, skin, accent })}
      </div>
    </div>
  );
}

function CornerBrackets({
  visible,
  hoverVisible,
}: {
  visible: boolean;
  hoverVisible: boolean;
}) {
  if (!hoverVisible && !visible) return null;
  const cls = visible ? "opacity-100" : "opacity-0 group-hover:opacity-100";

  return (
    <>
      <span className={`corner-bracket corner-bracket-tl ${cls}`} />
      <span className={`corner-bracket corner-bracket-tr ${cls}`} />
      <span className={`corner-bracket corner-bracket-bl ${cls}`} />
      <span className={`corner-bracket corner-bracket-br ${cls}`} />
    </>
  );
}

function DeltaFloatPill({
  delta,
  skin,
}: {
  delta: StateDelta;
  skin: SkinLayer;
}) {
  const color =
    delta.direction === "up"
      ? skin.palette.positive
      : delta.direction === "down"
        ? skin.palette.danger
        : skin.palette.accent;

  return (
    <span
      className="animate-delta-float pointer-events-none absolute -top-2.5 right-2.5 z-20 rounded-[4px] px-2 py-0.5 font-mono text-[10px] font-semibold shadow-sm"
      style={{
        backgroundColor: skin.palette.elevatedBg,
        border: `1px solid ${color}`,
        color,
      }}
    >
      {delta.deltaText}
    </span>
  );
}

function getNumericRatio(
  value: StateValue | undefined,
  def?: Schema08StateDefinition,
): number {
  const num = typeof value === "number" ? value : Number(value) || 0;
  const min = def?.type.kind === "number" ? (def.type.min ?? 0) : 0;
  const max = def?.type.kind === "number" ? (def.type.max ?? 100) : 100;
  if (max <= min) return 0;
  return Math.min(1, Math.max(0, (num - min) / (max - min)));
}

function renderWidgetBody(params: {
  widget: PanelWidget;
  definition?: Schema08StateDefinition;
  value: StateValue | undefined;
  skin: SkinLayer;
  accent: string;
}) {
  const { widget, definition, value, skin, accent } = params;

  switch (widget.displayType) {
    case "progress-bar": {
      const ratio = getNumericRatio(value, definition);
      const pct = Math.round(ratio * 100);
      const isRisk =
        /负载|侵蚀|压力|疲劳|暴露|危险|污染|负荷|risk|stress|fatigue/i.test(
          widget.title,
        );
      const remaining = isRisk ? 1 - ratio : ratio;
      const barColor = widget.config.accentOverride
        ? widget.config.accentOverride
        : remaining <= 0.22
          ? skin.palette.danger
          : remaining <= 0.45
            ? skin.palette.warning
            : accent;

      return (
        <div className="space-y-1">
          <div
            className="relative h-2 w-full overflow-hidden"
            style={{
              backgroundColor: skin.palette.border + "B0",
              borderRadius: skin.shape.pillRadius,
            }}
          >
            <div
              className="work-progress-fill h-full"
              style={{
                width: `${pct}%`,
                backgroundColor: barColor,
                borderRadius: skin.shape.pillRadius,
              }}
            />
            {/* Subtle quarter tick marks */}
            <div className="pointer-events-none absolute inset-0 flex justify-evenly">
              <span
                className="h-full w-px opacity-20"
                style={{ backgroundColor: skin.palette.surfaceBg }}
              />
              <span
                className="h-full w-px opacity-20"
                style={{ backgroundColor: skin.palette.surfaceBg }}
              />
              <span
                className="h-full w-px opacity-20"
                style={{ backgroundColor: skin.palette.surfaceBg }}
              />
            </div>
          </div>
        </div>
      );
    }

    case "hearts": {
      const maxIcons = Math.min(Math.max(widget.config.maxIcons ?? 5, 3), 12);
      const ratio = getNumericRatio(value, definition);
      const filled = Math.round(ratio * maxIcons);
      return (
        <div className="flex items-center gap-1 pt-0.5">
          {Array.from({ length: maxIcons }).map((_, idx) => {
            const active = idx < filled;
            return (
              <Heart
                key={idx}
                className="h-4 w-4 min-w-0 transition-[color,fill,transform] duration-300"
                strokeWidth={1.8}
                style={{
                  color: active ? accent : skin.palette.border,
                  fill: active ? accent : "transparent",
                  transform: active ? "scale(1)" : "scale(0.9)",
                }}
              />
            );
          })}
        </div>
      );
    }

    case "battery": {
      const maxIcons = Math.min(Math.max(widget.config.maxIcons ?? 5, 3), 10);
      const ratio = getNumericRatio(value, definition);
      const filled = Math.round(ratio * maxIcons);
      const cellColor = widget.config.accentOverride
        ? widget.config.accentOverride
        : ratio <= 0.25
          ? skin.palette.danger
          : ratio <= 0.5
            ? skin.palette.warning
            : skin.palette.positive;

      return (
        <div className="flex items-center gap-1 pt-0.5">
          <div
            className="flex flex-1 items-center gap-1 p-1"
            style={{
              border: `1.5px solid ${skin.palette.border}`,
              borderRadius: skin.shape.pillRadius,
              backgroundColor: skin.palette.canvasBg,
            }}
          >
            {Array.from({ length: maxIcons }).map((_, idx) => {
              const active = idx < filled;
              return (
                <div
                  key={idx}
                  className="h-3 flex-1 transition-colors duration-300"
                  style={{
                    backgroundColor: active ? cellColor : "transparent",
                    border: active
                      ? "none"
                      : `1px solid ${skin.palette.border}`,
                    borderRadius: "2px",
                  }}
                />
              );
            })}
          </div>
          <div
            className="h-3 w-1.5 rounded-r-[2px]"
            style={{ backgroundColor: skin.palette.border }}
          />
        </div>
      );
    }

    case "number-badge": {
      const num = typeof value === "number" ? value : Number(value) || 0;
      const unit =
        definition?.type.kind === "number" ? definition.type.unit || "" : "";
      return (
        <div className="flex items-baseline gap-1.5 pt-0.5">
          <span
            className="readout font-mono text-2xl font-bold tabular-nums tracking-tight leading-none"
            key={num}
            style={{ color: accent }}
          >
            {num.toLocaleString("zh-CN")}
          </span>
          {unit && (
            <span
              className="font-mono text-xs"
              style={{ color: skin.palette.textSecondary }}
            >
              {unit}
            </span>
          )}
        </div>
      );
    }

    case "boolean-pill": {
      const truthy = Boolean(value);
      const pillColor = widget.config.accentOverride || skin.palette.positive;
      return (
        <div className="inline-flex items-center gap-1.5 pt-0.5">
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium"
            style={{
              backgroundColor: truthy
                ? widget.config.accentOverride
                  ? widget.config.accentOverride + "22"
                  : skin.palette.accentSoft
                : skin.palette.canvasBg,
              color: truthy ? pillColor : skin.palette.textSecondary,
              border: `1px solid ${truthy ? pillColor + "55" : skin.palette.border}`,
              borderRadius: skin.shape.pillRadius,
            }}
          >
            {truthy ? (
              <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
            ) : (
              <Circle className="h-2.5 w-2.5" />
            )}
            {truthy ? "是" : "否"}
          </span>
        </div>
      );
    }

    case "inventory-grid": {
      const items = Array.isArray(value) ? value : value ? [String(value)] : [];
      const cols = widget.config.columns ?? 2;
      const gridClass =
        cols === 3 ? "grid-cols-3" : cols === 1 ? "grid-cols-1" : "grid-cols-2";

      if (items.length === 0) {
        return (
          <div
            className="text-xs italic py-1"
            style={{ color: skin.palette.textSecondary }}
          >
            暂无持有物品
          </div>
        );
      }
      return (
        <div className={`grid ${gridClass} gap-1.5 pt-0.5`}>
          {items.map((item, idx) => (
            <div
              key={`${item}_${idx}`}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs truncate"
              style={{
                backgroundColor: skin.palette.canvasBg,
                border: `1px solid ${skin.palette.border}`,
                borderRadius: skin.shape.pillRadius,
                color: skin.palette.textPrimary,
              }}
              title={item}
            >
              <Package
                className="h-3.5 w-3.5 shrink-0 opacity-70"
                style={{ color: accent }}
              />
              <span className="whitespace-normal break-words font-medium">
                {item}
              </span>
            </div>
          ))}
        </div>
      );
    }

    case "timeline": {
      const options =
        definition?.type.kind === "enum" && definition.type.options.length > 0
          ? definition.type.options
          : [String(value ?? "当前")];
      const current = String(value ?? options[0]);
      const currentIdx = Math.max(0, options.indexOf(current));

      return (
        <div className="pt-1.5">
          <div className="relative flex items-start justify-between gap-1">
            {/* Connector track */}
            <div
              className="pointer-events-none absolute left-2 right-2 top-[5px] h-[2px]"
              style={{ backgroundColor: skin.palette.border }}
            />
            {options.map((opt, idx) => {
              const reached = idx <= currentIdx;
              const isCurrent = idx === currentIdx;
              return (
                <div
                  key={opt}
                  className="relative z-10 flex flex-1 flex-col items-center gap-1.5 min-w-0"
                >
                  <span
                    className="h-3 w-3 rounded-full transition-all duration-300"
                    style={{
                      backgroundColor: isCurrent
                        ? accent
                        : reached
                          ? accent
                          : skin.palette.surfaceBg,
                      border: `2px solid ${reached ? accent : skin.palette.border}`,
                      boxShadow: isCurrent
                        ? `0 0 0 3px ${skin.palette.accentSoft}`
                        : undefined,
                    }}
                  />
                  <span
                    className="text-[10px] truncate max-w-full text-center"
                    style={{
                      color: isCurrent ? accent : skin.palette.textSecondary,
                      fontWeight: isCurrent ? 600 : 400,
                    }}
                  >
                    {opt}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    case "tag": {
      return (
        <div className="pt-0.5">
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium"
            style={{
              backgroundColor: skin.palette.accentSoft,
              color: accent,
              borderRadius: skin.shape.pillRadius,
            }}
          >
            {typeof value === "boolean"
              ? value
                ? "是"
                : "否"
              : String(value ?? "—")}
          </span>
        </div>
      );
    }

    case "stat-card":
    default: {
      return (
        <div
          className="pl-2.5 text-xs leading-relaxed whitespace-pre-wrap"
          style={{
            color: skin.palette.textPrimary,
            borderLeft: `2px solid ${accent}66`,
          }}
        >
          {Array.isArray(value)
            ? value.join("、")
            : typeof value === "boolean"
              ? value
                ? "是"
                : "否"
              : String(value ?? "—")}
        </div>
      );
    }
  }
}

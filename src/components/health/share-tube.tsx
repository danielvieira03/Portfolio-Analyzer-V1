"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChartTooltipBox, ChartTooltipRow } from "@/components/charts/chart-tooltip";

export interface TubeSegment {
  key: string;
  /** The symbol shown centred under the segment; left out when the segment is too narrow for it. */
  label: string;
  /** Share of the WHOLE tube, as a fraction (0.21 = 21%). */
  share: number;
  /** What the hover box shows: the symbol, the name, and one labelled value (e.g. "Weight  1.6%"). */
  tip: { symbol: string; name: string; valueLabel: string; value: string };
}

/** The width of an element in pixels, kept up to date as the window changes (0 until measured). */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setWidth(el.getBoundingClientRect().width);
    read();
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Roughly how wide a label is in the 12px monospace font used below, plus a little breathing room. */
const labelPx = (text: string) => text.length * 7.4 + 6;
/** The amount above the amber part is about this wide; if the amber part is narrower, the amount starts at the left edge instead. */
const AMOUNT_PX = 64;
/** Half the width of the hover box, so it can be kept inside the window's edges. */
const TIP_HALF_PX = 120;
/** How far below the pointer the hover box starts, and roughly how tall it is (to know when to open it above instead). */
const TIP_DROP_PX = 18;
const TIP_HEIGHT_PX = 96;

/**
 * A tube that stands for the whole (all the income, or the whole portfolio). The listed holdings fill the share they provide, side by
 * side with a thin dark divider between them, so you see both the combined share and how big each one is. The empty rest is "everything
 * else". Symbols are centred under their segment and left out where the segment is too narrow to hold them. The amount for the amber
 * part sits above its end, and the total above the end of the tube.
 */
export function ShareTube({
  segments,
  filledLabel,
  totalLabel,
  otherLabel,
}: {
  segments: readonly TubeSegment[];
  /** Above the end of the amber part (e.g. "$8,439"). */
  filledLabel: React.ReactNode;
  /** Above the right end of the tube (e.g. "$15,770 total annual income"). */
  totalLabel: React.ReactNode;
  /** Grey caption centred under the empty part (e.g. "Other income"); left out when there is no empty part or it is too narrow. */
  otherLabel: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const fill = Math.min(
    segments.reduce((t, s) => t + s.share, 0),
    1,
  );
  const hasOther = fill < 0.9995;
  // The amber amount and the total share one line unless the amber part reaches nearly the end of the tube.
  const crowded = fill > 0.8;
  const [shown, setShown] = useState<{ index: number; closing: boolean; x: number; y: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const enter = (index: number, e: React.MouseEvent) => {
    if (timer.current) clearTimeout(timer.current);
    setShown({ index, closing: false, x: e.clientX, y: e.clientY });
  };
  const move = (e: React.MouseEvent) => setShown((s) => (s && !s.closing ? { ...s, x: e.clientX, y: e.clientY } : s));
  // The box fades out when the mouse leaves; it is removed once the fade has finished.
  const leave = () => {
    setShown((s) => (s ? { ...s, closing: true } : s));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setShown(null), 150);
  };
  const widthOfShare = (share: number) => Math.max(share, 0.008);
  const tip = shown ? segments[shown.index] : null;

  const fits = (share: number, text: string) => width > 0 && share * width >= labelPx(text);
  const filledLeftAligned = width > 0 && fill * width < AMOUNT_PX;

  return (
    <div ref={ref} className="relative space-y-1">
      {hasOther && !crowded ? (
        <div className="relative h-4 text-[12px]">
          <span className="absolute top-0 whitespace-nowrap" style={filledLeftAligned ? { left: 0 } : { right: `${(1 - fill) * 100}%` }}>
            {filledLabel}
          </span>
          <span className="absolute right-0 top-0 whitespace-nowrap">{totalLabel}</span>
        </div>
      ) : (
        <div className="space-y-0.5 text-right text-[12px]">
          {hasOther && <div>{totalLabel}</div>}
          <div>{hasOther ? filledLabel : totalLabel}</div>
        </div>
      )}
      <div className="flex h-3 w-full overflow-hidden rounded-[3px] bg-foreground/10" aria-hidden>
        {segments.map((s, i) => (
          <span
            key={s.key}
            onMouseEnter={(e) => enter(i, e)}
            onMouseMove={move}
            onMouseLeave={leave}
            className={`h-full shrink-0 bg-chart-1 ${i > 0 ? "border-l-2 border-l-background" : ""}`}
            style={{ width: `${widthOfShare(s.share) * 100}%` }}
          />
        ))}
      </div>
      <div className="flex h-4 w-full text-[12px]" aria-hidden>
        {segments.map((s) => (
          <span key={s.key} className="shrink-0 whitespace-nowrap text-center font-mono font-medium" style={{ width: `${Math.max(s.share * 100, 0.8)}%` }}>
            {fits(s.share, s.label) ? s.label : ""}
          </span>
        ))}
        {hasOther && <span className="min-w-0 flex-1 whitespace-nowrap text-center text-muted-foreground">{fits(1 - fill, otherLabel) ? otherLabel : ""}</span>}
      </div>
      {tip && shown && typeof document !== "undefined" &&
        // Drawn on the page itself (not inside the card) so the card's edges can never cut it off, and placed just below the pointer
        // (above it only when there is no room below), kept inside the window's left and right edges.
        createPortal(
          <div
            className="pointer-events-none fixed z-50"
            style={{
              left: Math.min(Math.max(shown.x, TIP_HALF_PX + 8), Math.max(window.innerWidth - TIP_HALF_PX - 8, TIP_HALF_PX + 8)),
              top: shown.y + TIP_DROP_PX + TIP_HEIGHT_PX > window.innerHeight ? shown.y - TIP_DROP_PX - TIP_HEIGHT_PX : shown.y + TIP_DROP_PX,
              transform: "translateX(-50%)",
            }}
          >
            {/* Fades in while drifting down a few pixels, and fades out when the mouse leaves (as on the Dashboard donuts); skipped for people who prefer less motion. */}
            <div
              key={shown.index}
              className={shown.closing ? "animate-out fade-out-0 fill-mode-forwards duration-150 motion-reduce:animate-none" : "animate-in fade-in-0 slide-in-from-top-1 duration-200 motion-reduce:animate-none"}
            >
              <ChartTooltipBox title={tip.tip.symbol}>
                <p className="max-w-56 leading-snug text-muted-foreground">{tip.tip.name}</p>
                <ChartTooltipRow label={tip.tip.valueLabel} value={tip.tip.value} />
              </ChartTooltipBox>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}


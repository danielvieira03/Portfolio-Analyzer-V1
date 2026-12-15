"use client";

import { useEffect, useRef, useState } from "react";

export interface TubeSegment {
  key: string;
  /** The symbol shown centred under the segment; left out when the segment is too narrow for it. */
  label: string;
  /** Share of the WHOLE tube, as a fraction (0.21 = 21%). */
  share: number;
  /** Hover text. */
  title: string;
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
  const fits = (share: number, text: string) => width > 0 && share * width >= labelPx(text);
  const filledLeftAligned = width > 0 && fill * width < AMOUNT_PX;

  return (
    <div ref={ref} className="space-y-1">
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
          <span key={s.key} title={s.title} className={`h-full shrink-0 bg-chart-1 ${i > 0 ? "border-l-2 border-l-background" : ""}`} style={{ width: `${Math.max(s.share * 100, 0.8)}%` }} />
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
    </div>
  );
}


"use client";

import { useEffect, useState } from "react";
import { GAUGE_TICKS, STATUS_LABEL, STATUS_THRESHOLDS } from "@/config/health";
import { arcPath, clampScore, needleDegrees, pointOnArc } from "@/lib/health/gauge";
import { roundScore, statusFor } from "@/lib/health/scoring";
import { cn } from "@/lib/utils";
import { TEXT_CLASS } from "./status";

// Dial geometry (SVG user units; the view box starts at 0,0 so the needle's rotation origin is simply the pivot).
const CENTER = { x: 130, y: 134 };
const RADIUS = 96;
const BAND = 14;

const ZONE_VAR = { bad: "var(--status-bad)", watch: "var(--status-watch)", good: "var(--status-good)" } as const;

/**
 * The Health Score speedometer: a 180-degree arc with the flat side down, a needle that sweeps from the far left (0) to the
 * far right (100), an amber fill that grows up to the needle (like something loading), ticks at 0/25/50/75/100, and the score with its label
 * just under the pivot. The needle starts at 0 and glides to the score once the page has loaded.
 */
export function HealthGauge({ score }: { score: number }) {
  const value = clampScore(score);
  const status = statusFor(value, STATUS_THRESHOLDS);

  const [shown, setShown] = useState(0);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(value));
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return (
    <div className="mx-auto w-full max-w-[340px]">
      <svg viewBox="0 0 260 160" role="img" aria-label={`Health score ${roundScore(value)} out of 100: ${STATUS_LABEL[status]}`} className="block w-full">
        {/* A progress-style dial: a dim track, and an amber fill that grows from 0 up to the needle (same animation as the needle). */}
        <path d={arcPath(0, 100, CENTER, RADIUS)} fill="none" stroke="var(--foreground)" strokeOpacity={0.1} strokeWidth={BAND} />
        <path
          d={arcPath(0, 100, CENTER, RADIUS)}
          pathLength={100}
          fill="none"
          stroke={ZONE_VAR[status]}
          strokeWidth={BAND}
          strokeDasharray={`${clampScore(shown)} 100`}
          className="motion-reduce:transition-none"
          style={{ transition: "stroke-dasharray 1.3s cubic-bezier(0.22, 1, 0.36, 1)" }}
        />

        {/* Ticks and labels at 0, 25, 50, 75, 100 */}
        {GAUGE_TICKS.map((t) => {
          const a = pointOnArc(t, CENTER, RADIUS + BAND / 2 + 3);
          const b = pointOnArc(t, CENTER, RADIUS + BAND / 2 + 8);
          const l = pointOnArc(t, CENTER, RADIUS + BAND / 2 + 19);
          return (
            <g key={t}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--muted-foreground)" strokeWidth={1} />
              <text x={l.x} y={l.y} textAnchor="middle" dominantBaseline="middle" fontSize={9} fill="var(--muted-foreground)" className="font-mono">
                {t}
              </text>
            </g>
          );
        })}

        {/* Needle: drawn pointing straight up, then rotated about the pivot. */}
        <g
          className="motion-reduce:transition-none"
          style={{
            transformOrigin: `${CENTER.x}px ${CENTER.y}px`,
            transform: `rotate(${needleDegrees(shown)}deg)`,
            transition: "transform 1.3s cubic-bezier(0.22, 1, 0.36, 1)",
          }}
        >
          <path d={`M ${CENTER.x - 3.5} ${CENTER.y} L ${CENTER.x} ${CENTER.y - (RADIUS - 6)} L ${CENTER.x + 3.5} ${CENTER.y} Z`} fill="var(--foreground)" />
        </g>
        <circle cx={CENTER.x} cy={CENTER.y} r={7} fill="var(--panel)" stroke="var(--foreground)" strokeWidth={2} />
      </svg>

      {/* Score and label, centred just below the pivot. */}
      <div className="-mt-1 text-center">
        <div className={cn("font-mono text-4xl font-semibold leading-none tabular-nums", TEXT_CLASS[status])}>{roundScore(value)}</div>
        <div className="mt-1 text-[11px] font-medium uppercase tracking-[0.09em] text-muted-foreground">{STATUS_LABEL[status]}</div>
      </div>
    </div>
  );
}

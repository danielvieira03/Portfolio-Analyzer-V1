import { clampScore } from "@/lib/health/gauge";
import { roundScore } from "@/lib/health/scoring";
import { cn } from "@/lib/utils";
import { BAR_CLASS, type CardState } from "./status";

const BLOCKS = 10;

/**
 * A terminal-style meter: ten blocks, filled (in the status colour) up to the score, the rest dark. Each block is 10 points, so
 * 79 fills 8 blocks. Without a score nothing is filled, so a missing score never looks like a low or a high one.
 */
export function SegmentedMeter({ score, state, size = "md", className }: { score: number | null; state: CardState; size?: "sm" | "md"; className?: string }) {
  const filled = score === null ? 0 : Math.round(clampScore(score) / 10);
  return (
    <span
      role="img"
      aria-label={score === null ? "No score" : `Score ${roundScore(score)} out of 100`}
      className={cn("inline-flex shrink-0 items-center", size === "sm" ? "gap-[2px]" : "gap-[3px]", className)}
    >
      {Array.from({ length: BLOCKS }, (_, i) => (
        <span key={i} className={cn("rounded-[1px]", size === "sm" ? "h-3 w-1.5" : "h-6 w-2.5", i < filled ? BAR_CLASS[state] : "bg-foreground/10")} />
      ))}
    </span>
  );
}

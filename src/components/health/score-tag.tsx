import { roundScore } from "@/lib/health/scoring";
import { cn } from "@/lib/utils";
import { STATE_LABEL, TAG_BORDER, TAG_SCORE, TAG_WORD, type CardState } from "./status";

/**
 * The score tag: a small square-cornered rectangle in two cells, the score number on a solid status-colour fill and the word
 * (Strong / Fair / Needs attention) beside it on a dark cell. Without a score (insufficient data, not applicable) the same
 * shape is shown in neutral grey with a dash, so nothing is ever shown as 0 or 100 by mistake.
 */
export function ScoreTag({ state, score, compact = false, className }: { state: CardState; score: number | null; compact?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex shrink-0 items-stretch overflow-hidden rounded-sm border", TAG_BORDER[state], className)}>
      <span
        className={cn(
          "flex items-center justify-center font-mono font-semibold tabular-nums",
          compact ? "min-w-8 px-1.5 text-[12px]" : "min-w-11 px-2.5 text-[15px]",
          TAG_SCORE[state],
        )}
      >
        {score === null ? "–" : roundScore(score)}
      </span>
      <span className={cn("flex items-center bg-panel-raised font-medium uppercase tracking-[0.09em]", compact ? "px-2 py-1 text-[10px]" : "px-2.5 py-1.5 text-[11px]", TAG_WORD[state])}>
        {STATE_LABEL[state]}
      </span>
    </span>
  );
}

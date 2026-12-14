import { roundScore } from "@/lib/health/scoring";
import { cn } from "@/lib/utils";
import { STATE_LABEL, TAG_WORD, type CardState } from "./status";

/**
 * A score readout, no box: a big number in the status colour with the word (Strong / Fair / Needs attention) underneath, right-aligned
 * on the card. In a component row (`compact`) the number and word sit side by side on one line. Without a score (insufficient data,
 * not applicable) a grey dash is shown, so nothing is ever shown as 0 or 100 by mistake.
 */
export function ScoreTag({ state, score, compact = false, className }: { state: CardState; score: number | null; compact?: boolean; className?: string }) {
  const color = TAG_WORD[state];
  if (compact) {
    return (
      <span className={cn("inline-flex items-baseline justify-end gap-2", color, className)}>
        <span className="font-mono text-[15px] font-semibold tabular-nums">{score === null ? "–" : roundScore(score)}</span>
        <span className="w-28 text-left text-[10px] font-medium uppercase tracking-[0.09em]">{STATE_LABEL[state]}</span>
      </span>
    );
  }
  return (
    <div className={cn("shrink-0 text-right", color, className)}>
      <div className="font-mono text-4xl font-semibold leading-none tabular-nums lg:text-5xl">{score === null ? "–" : roundScore(score)}</div>
      <div className="mt-1.5 text-[11px] font-medium uppercase tracking-[0.09em]">{STATE_LABEL[state]}</div>
    </div>
  );
}

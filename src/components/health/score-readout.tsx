import { roundScore } from "@/lib/health/scoring";
import { cn } from "@/lib/utils";
import { SegmentedMeter } from "./segmented-meter";
import { STATE_LABEL, TAG_WORD, type CardState } from "./status";

/**
 * A score readout, no box. On a card: the big number in the status colour with the ten-block meter beside it and the word
 * (Strong / Fair / Needs attention) underneath, right-aligned. In a component row (`compact`) the number and word sit on one line.
 * Without a score (insufficient data, not applicable) a grey dash is shown, so nothing is ever shown as 0 or 100 by mistake.
 */
export function ScoreReadout({ state, score, compact = false, className }: { state: CardState; score: number | null; compact?: boolean; className?: string }) {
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
    <div className={cn("shrink-0", color, className)}>
      <div className="flex items-center justify-end gap-3">
        <span className="font-mono text-4xl font-semibold leading-none tabular-nums">{score === null ? "–" : roundScore(score)}</span>
        <SegmentedMeter score={score} state={state} />
      </div>
      <div className="mt-1.5 text-right text-[11px] font-medium uppercase tracking-[0.09em]">{STATE_LABEL[state]}</div>
    </div>
  );
}

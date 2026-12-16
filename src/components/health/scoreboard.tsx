"use client";

import { roundScore } from "@/lib/health/scoring";
import { cn } from "@/lib/utils";
import { SegmentedMeter } from "./segmented-meter";
import { STATE_LABEL, TAG_WORD, type CardState } from "./status";

export interface ScoreboardRow {
  id: string;
  label: string;
  score: number | null;
  state: CardState;
}

/**
 * The four metrics at a glance: name, score, ten-block meter and word, one line each. Every row is a button that opens that
 * metric's card and scrolls to it, so this is also the table of contents of the page.
 */
export function Scoreboard({ rows, onSelect }: { rows: readonly ScoreboardRow[]; onSelect: (id: string) => void }) {
  return (
    <div role="list" aria-label="Scores by metric" className="divide-y rounded-sm border">
      {rows.map((r) => (
        <button
          key={r.id}
          type="button"
          role="listitem"
          onClick={() => onSelect(r.id)}
          className="grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-4 px-3 py-2 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:grid-cols-[minmax(0,1fr)_2rem_auto_9rem]"
        >
          <span className="truncate text-[13px]">{r.label}</span>
          <span className={cn("text-right font-mono text-[15px] font-semibold tabular-nums", TAG_WORD[r.state])}>{r.score === null ? "–" : roundScore(r.score)}</span>
          <SegmentedMeter score={r.score} state={r.state} size="sm" />
          <span className={cn("hidden text-[10px] font-medium uppercase tracking-[0.09em] sm:block", TAG_WORD[r.state])}>{STATE_LABEL[r.state]}</span>
        </button>
      ))}
    </div>
  );
}

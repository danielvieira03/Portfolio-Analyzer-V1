import { STATUS_THRESHOLDS } from "@/config/health";
import { statusFor } from "@/lib/health/scoring";
import { cn } from "@/lib/utils";
import { ScoreReadout } from "./score-readout";
import { BAR_CLASS, type CardState } from "./status";

export interface ComponentRow {
  id: string;
  label: string;
  /** The measured value as shown (e.g. "31.5%"). */
  valueText: string;
  /** 0-100, or null when this component has no score (never shown as 0 or 100). */
  score: number | null;
  /** Why it has no score, shown instead of the value. */
  note?: string;
}

/** Each component's own score, one row per component, so the card's headline score can be traced back to its parts. */
export function ComponentScores({ heading = "Score by component", rows }: { heading?: string; rows: readonly ComponentRow[] }) {
  return (
    <div>
      <h3 className="label-caps mb-1.5">{heading}</h3>
      <ul className="divide-y rounded-sm border">
        {rows.map((r) => {
          const state: CardState = r.score === null ? "insufficient" : statusFor(r.score, STATUS_THRESHOLDS);
          return (
            <li key={r.id} className="flex items-center gap-3 px-3 py-2">
              <span className={cn("h-6 w-0.5 shrink-0 rounded-full", BAR_CLASS[state])} aria-hidden />
              <span className="min-w-0 flex-1 text-[13px]">{r.label}</span>
              <span className="hidden font-mono text-[12px] tabular-nums text-muted-foreground sm:block">{r.score === null ? r.note ?? "No data" : r.valueText}</span>
              <ScoreReadout state={state} score={r.score} compact />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

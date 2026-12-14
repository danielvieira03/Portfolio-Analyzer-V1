"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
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
  /** This component's own "How this score is calculated" section; shown only when its row is opened. */
  workings: React.ReactNode;
}

/**
 * Each component's own score, one row per component. A row is a button: opening it reveals that component's own "How this score
 * is calculated" (and nothing else), so every score has its own workings and the rows can be opened independently.
 */
export function ComponentScores({ heading = "Score by component", rows }: { heading?: string; rows: readonly ComponentRow[] }) {
  const uid = useId();
  const [open, setOpen] = useState<Record<string, boolean>>({});

  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className="label-caps">{heading}</h3>
        <span className="text-[11px] text-muted-foreground">Select a score to see how it is calculated</span>
      </div>
      <ul className="divide-y rounded-sm border">
        {rows.map((r) => {
          const state: CardState = r.score === null ? "insufficient" : statusFor(r.score, STATUS_THRESHOLDS);
          const isOpen = !!open[r.id];
          const panelId = `${uid}-${r.id}`;
          return (
            <li key={r.id}>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpen((prev) => ({ ...prev, [r.id]: !prev[r.id] }))}
                className="flex w-full items-center gap-3 px-3 py-2 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <span className={cn("h-6 w-0.5 shrink-0 rounded-full", BAR_CLASS[state])} aria-hidden />
                <span className="min-w-0 flex-1 text-[13px]">{r.label}</span>
                <span className="hidden font-mono text-[12px] tabular-nums text-muted-foreground sm:block">{r.score === null ? r.note ?? "No data" : r.valueText}</span>
                <ScoreReadout state={state} score={r.score} compact />
                <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-300 motion-reduce:transition-none", isOpen && "rotate-180")} aria-hidden />
              </button>
              <div
                id={panelId}
                role="region"
                aria-label={`How the score is calculated: ${r.label}`}
                inert={!isOpen}
                className={cn(
                  "grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none",
                  isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
                )}
              >
                <div className="min-h-0 overflow-hidden">
                  <div className="border-t bg-panel-raised/40 px-3 py-3">{r.workings}</div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

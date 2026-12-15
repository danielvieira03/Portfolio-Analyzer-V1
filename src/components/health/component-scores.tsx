"use client";

import { Calculator, ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { STATUS_THRESHOLDS } from "@/config/health";
import { statusFor } from "@/lib/health/scoring";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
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
  /** Overrides the tag: "na" for a component that does not apply, "info" for a shown-but-not-scored row. Default: from the score. */
  state?: CardState;
  /** This component's own details, shown when its row is opened. */
  workings: React.ReactNode;
  /** This component's "How this score is calculated" block: not shown in the row, but in the card's "How the score is calculated" window. */
  calculation?: React.ReactNode;
}

/**
 * Each component's own score, one row per component. A row is a button: opening it reveals that component's own "How this score
 * is calculated" (and nothing else), so every score has its own workings and the rows can be opened independently.
 */
export function ComponentScores({ heading = "Score by component", cardName, rows, footer }: { heading?: string; /** The card's name, shown in the calculation window. */ cardName?: string; rows: readonly ComponentRow[]; /** Data coverage and similar notes, under the rows. */ footer?: React.ReactNode }) {
  const uid = useId();
  const [open, setOpen] = useState<Record<string, boolean>>({});

  // Two groups: what counts towards the score (including a part that has no score because it does not apply or lacks data), and what is
  // only shown for information. The second group gets its own small heading, so no row needs a "(for information)" tag of its own.
  const scored = rows.filter((r) => r.state !== "info");
  const info = rows.filter((r) => r.state === "info");
  const calculations = rows.filter((r) => r.calculation);

  const renderRow = (r: ComponentRow) => {
    const state: CardState = r.state ?? (r.score === null ? "insufficient" : statusFor(r.score, STATUS_THRESHOLDS));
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
          <span className="hidden font-mono text-[12px] tabular-nums text-muted-foreground sm:block">{r.score !== null ? r.valueText : (r.note ?? r.valueText)}</span>
          <ScoreReadout state={state} score={r.score} compact />
          <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-300 motion-reduce:transition-none", isOpen && "rotate-180")} aria-hidden />
        </button>
        <div
          id={panelId}
          role="region"
          aria-label={`Details: ${r.label}`}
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
  };

  return (
    <div className="space-y-4">
      <div>
        <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-4">
          <h3 className="label-caps">{heading}</h3>
          <span className="text-[11px] text-muted-foreground">Select a row for details</span>
        </div>
        <ul className="divide-y rounded-sm border">{scored.map(renderRow)}</ul>
      </div>
      {info.length > 0 && (
        <div>
          <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-4">
            <h3 className="label-caps">For information only</h3>
            <span className="text-[11px] text-muted-foreground">These do not change the score</span>
          </div>
          <ul className="divide-y rounded-sm border">{info.map(renderRow)}</ul>
        </div>
      )}
      {footer && <div className="space-y-1 text-[12px] leading-snug text-muted-foreground">{footer}</div>}
      {calculations.length > 0 && (
        <Dialog>
          <DialogTrigger render={<Button variant="outline" size="sm" />}>
            <Calculator />
            How the score is calculated
          </DialogTrigger>
          <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>How the score is calculated</DialogTitle>
              {cardName && <DialogDescription>{cardName}</DialogDescription>}
            </DialogHeader>
            <div className="space-y-5">
              {calculations.map((r) => (
                <div key={r.id}>{r.calculation}</div>
              ))}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

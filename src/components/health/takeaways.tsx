"use client";

import { STATUS_THRESHOLDS } from "@/config/health";
import type { MetricId } from "@/lib/health/settings";
import type { Takeaway } from "@/lib/health/overall";
import { ScoreReadout } from "./score-readout";
import { BAR_CLASS } from "./status";
import { cn } from "@/lib/utils";

/**
 * "Key takeaways": the lowest sub-scores across the four metrics (up to three), so it is clear where the score is held back.
 * Each line opens its card. Everything here comes from the scores by fixed rules; nothing is written by AI.
 */
export function Takeaways({ items, onSelect }: { items: readonly Takeaway[]; onSelect: (id: MetricId) => void }) {
  if (items.length === 0) return null;
  const allStrong = items.every((t) => t.score >= STATUS_THRESHOLDS.good);
  return (
    <section className="panel" aria-label="Key takeaways">
      <header className="flex items-center justify-between gap-3 border-b px-3 py-2">
        <h2 className="label-caps">Key takeaways</h2>
        <span className="label-caps hidden sm:block">{allStrong ? "Your lowest scores · all are strong" : "Your lowest scores"}</span>
      </header>
      <ul className="divide-y">
        {items.map((t) => (
          <li key={`${t.cardId}:${t.label}`}>
            <button
              type="button"
              onClick={() => onSelect(t.cardId)}
              className="flex w-full items-center gap-3 px-3 py-2 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <span className={cn("h-8 w-0.5 shrink-0 rounded-full", BAR_CLASS[t.status])} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-[13px]">{t.label}</span>
                <span className="block text-[12px] text-muted-foreground">{t.cardTitle}</span>
              </span>
              <span className="hidden font-mono text-[12px] tabular-nums text-muted-foreground sm:block">{t.valueText}</span>
              <ScoreReadout state={t.status} score={t.score} compact />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

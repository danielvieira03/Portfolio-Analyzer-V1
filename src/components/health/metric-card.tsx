"use client";

import { ChevronDown, Info } from "lucide-react";
import { useId } from "react";
import { Num } from "@/components/shared/num";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { ScoreReadout } from "./score-readout";
import type { CardState } from "./status";

/**
 * One Health metric, as a card as wide as the overall score card. Collapsed it shows only the title, one headline number, the
 * score tag (number + word) and a one-sentence summary; "Show details" opens the rest in place. The button is a real <button>
 * with aria-expanded / aria-controls, and the hidden details are `inert` so keyboard users can't tab into them while closed.
 * Open/closed is owned by the page, so several cards can be open at once and "Expand all" works.
 */
export function MetricCard({
  id,
  title,
  info,
  headline,
  state,
  score,
  summary,
  preview = false,
  open,
  onToggle,
  children,
}: {
  /** Used as the page anchor (the scoreboard scrolls to it). */
  id: string;
  title: string;
  /** The short explanation in the (i) tooltip. */
  info: string;
  /** The one big number (shown in the app's standard mono number style) and a short plain-English unit beside it. */
  headline: { value: string; unit?: string };
  state: CardState;
  /** The card's 0-100 score; null when it has none (insufficient data / not applicable). */
  score: number | null;
  summary: string;
  /** True while this card still shows placeholder numbers (a metric that has not been built yet). */
  preview?: boolean;
  open: boolean;
  onToggle: () => void;
  /** Everything shown when expanded. */
  children: React.ReactNode;
}) {
  const uid = useId();
  const titleId = `${uid}-title`;
  const panelId = `${uid}-details`;

  return (
    <section id={`health-${id}`} className="panel flex scroll-mt-28 flex-col" aria-labelledby={titleId}>
      {/* The same labelled-panel strip the other tabs use: uppercase title on the left, a note on the right, a divider below. */}
      <header className="flex items-center justify-between gap-3 border-b px-3 py-2">
        <div className="flex items-center gap-1.5">
          <h2 id={titleId} className="label-caps">{title}</h2>
          <Tooltip>
            <TooltipTrigger aria-label={`About ${title}`} className="rounded-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
              <Info className="size-3.5" />
            </TooltipTrigger>
            <TooltipContent className="max-w-64">{info}</TooltipContent>
          </Tooltip>
        </div>
        {preview && <span className="label-caps">Preview · placeholder numbers</span>}
      </header>

      <div className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <Num className="text-xl font-semibold leading-none lg:text-2xl">{headline.value}</Num>
            {headline.unit && <span className="text-[13px] text-muted-foreground">{headline.unit}</span>}
          </div>
          <p className="text-[13px] leading-snug text-muted-foreground">{summary}</p>
          <Button variant="ghost" size="xs" className="-ml-1.5 text-primary hover:text-primary" aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
            {open ? "Hide details" : "Show details"}
            <ChevronDown className={cn("transition-transform duration-300 motion-reduce:transition-none", open && "rotate-180")} />
          </Button>
        </div>
        <ScoreReadout state={state} score={score} />
      </div>

      {/* Grid-rows 0fr -> 1fr gives a smooth height animation without measuring anything. */}
      <div
        id={panelId}
        role="region"
        aria-labelledby={titleId}
        inert={!open}
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none",
          open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="space-y-4 border-t p-3">{children}</div>
        </div>
      </div>
    </section>
  );
}

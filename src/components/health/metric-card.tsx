"use client";

import { ChevronDown, Info } from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { DOT_CLASS, PILL_CLASS, STATE_LABEL, type CardState } from "./status";

/** The little coloured status pill (also used for the "insufficient data" and "not applicable" states). */
export function StatusPill({ state }: { state: CardState }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium", PILL_CLASS[state])}>
      <span className={cn("size-1.5 rounded-full", DOT_CLASS[state])} aria-hidden />
      {STATE_LABEL[state]}
    </span>
  );
}

/**
 * One Health metric. Collapsed it shows only the title, one headline number, the status pill and a one-sentence summary;
 * "Show details" opens the rest in place. The button is a real <button> with aria-expanded / aria-controls, and the hidden
 * details are `inert` so keyboard users can't tab into them while closed. Open/closed is owned by the page, so several cards
 * can be open at once and "Expand all" works.
 */
export function MetricCard({
  title,
  info,
  headline,
  state,
  summary,
  open,
  onToggle,
  children,
}: {
  title: string;
  /** The short explanation in the (i) tooltip. */
  info: string;
  headline: React.ReactNode;
  state: CardState;
  summary: string;
  open: boolean;
  onToggle: () => void;
  /** Everything shown when expanded. */
  children: React.ReactNode;
}) {
  const uid = useId();
  const titleId = `${uid}-title`;
  const panelId = `${uid}-details`;

  return (
    <section className="panel flex flex-col" aria-labelledby={titleId}>
      <div className="space-y-2 p-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <h2 id={titleId} className="label-caps">{title}</h2>
            <Tooltip>
              <TooltipTrigger aria-label={`About ${title}`} className="rounded-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                <Info className="size-3.5" />
              </TooltipTrigger>
              <TooltipContent className="max-w-64">{info}</TooltipContent>
            </Tooltip>
          </div>
          <StatusPill state={state} />
        </div>
        <div className="text-xl font-semibold tracking-tight">{headline}</div>
        <p className="text-[13px] leading-snug text-muted-foreground">{summary}</p>
        <Button variant="ghost" size="xs" className="-ml-1.5 text-primary hover:text-primary" aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
          {open ? "Hide details" : "Show details"}
          <ChevronDown className={cn("transition-transform duration-300 motion-reduce:transition-none", open && "rotate-180")} />
        </Button>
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
          <div className="space-y-4 border-t px-3 py-3">{children}</div>
        </div>
      </div>
    </section>
  );
}

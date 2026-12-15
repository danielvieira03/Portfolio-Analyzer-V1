"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { GAUGE_TICKS, STATUS_LABEL, STATUS_THRESHOLDS } from "@/config/health";
import { METRIC_IDS, type ResolvedHealthSettings } from "@/lib/health/settings";
import { METRIC_TITLE } from "@/lib/health/overall";
import { cn } from "@/lib/utils";

const pct = (fraction: number) => `${Math.round(fraction * 1000) / 10}%`;

/**
 * "Scoring methodology": one plain-English page on how every score is made, with the numbers in force right now (so it follows the
 * visitor's own thresholds). Collapsed by default, like the cards. Ends with the "educational, not advice" note.
 */
export function MethodologyPanel({ settings }: { settings: ResolvedHealthSettings }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const total = METRIC_IDS.reduce((t, id) => t + settings.weights[id], 0);
  return (
    <section className="panel" aria-label="Scoring methodology">
      <header className="flex items-center justify-between gap-3 border-b px-3 py-2">
        <h2 className="label-caps">Scoring methodology</h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((o) => !o)}
          className="inline-flex items-center gap-1 text-[12px] text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          {open ? "Hide" : "Show how scores work"}
          <ChevronDown className={cn("size-3.5 transition-transform duration-300 motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
        </button>
      </header>
      <div id={panelId} inert={!open} className={cn("grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none", open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
        <div className="min-h-0 overflow-hidden">
          <div className="space-y-4 p-3 text-[13px] leading-relaxed">
            {settings.customised && <p className="rounded-sm border border-l-2 border-l-primary bg-primary/5 px-3 py-2 text-[12px]">You have changed some thresholds, so the numbers below are yours, not the built-in ones.</p>}
            <Item title="The overall score">
              A weighted average of the four metric scores, from 0 to 100: {METRIC_IDS.map((id) => `${METRIC_TITLE[id]} ${Math.round((settings.weights[id] / total) * 1000) / 10}%`).join(", ")}. A metric that has no score (it does not
              apply to your portfolio, or there is too little data) is left out and the other weights are scaled up to fill its place, so a missing score is never counted as 0 or as 100.
            </Item>
            <Item title="Each metric's score">
              Every metric measures one thing (for example how much of your portfolio is in your biggest stock). Its score comes from a short table of anchor points, such as &ldquo;5% scores 100, 25% scores 0&rdquo;. Between two anchor
              points the score moves in a straight line, so there are no sudden jumps, and beyond the first or last anchor the score stays at that anchor&rsquo;s score. Open any card and choose &ldquo;How the score is calculated&rdquo; to see its table
              and your own number worked out.
            </Item>
            <Item title="Colours and words">
              They come only from the score: {STATUS_LABEL.good} is {STATUS_THRESHOLDS.good} or more, {STATUS_LABEL.watch} is {STATUS_THRESHOLDS.watch} up to {STATUS_THRESHOLDS.good}, and {STATUS_LABEL.bad} is below {STATUS_THRESHOLDS.watch} (the dial is marked
              at {GAUGE_TICKS.join(", ")}). Nothing is coloured by opinion.
            </Item>
            <Item title="Missing data">
              A metric needs enough of your holdings to have data: sector data for at least {pct(settings.coverage.sector)} of your equity value, a beta for at least {pct(settings.coverage.beta)} of it, and an expense ratio for at least{" "}
              {pct(settings.coverage.expense)} of your fund value. Below that it says &ldquo;insufficient data&rdquo; instead of guessing. Holdings with no data are listed on the card, and the coverage is shown.
            </Item>
            <Item title="Funds are not penalised for being funds">
              Concentration is measured on individual stocks, and funds are looked through to their sectors. Breadth only counts when stocks are most of your portfolio. Fees are measured on your funds only, so holding stocks never makes your
              fund costs look cheaper. Income from a fund counts like income from a stock.
            </Item>
            <Item title="Low or high is not good or bad by itself">
              Equity beta is scored by its distance from <em>your</em> target beta ({settings.targetBeta.toFixed(2)} now), not by being low. Yield and total income are shown for information and do not change a score.
            </Item>
            <Item title="No AI in the scores">
              Every score is plain arithmetic on your own holdings and the market data saved in this browser. The same portfolio and the same thresholds always give the same score. The wording of the summary and takeaways follows fixed rules too.
            </Item>
            <p className="border-t pt-3 text-[12px] text-muted-foreground">
              These scores are educational. They describe how your portfolio is built, they are not investment advice, and they do not say what you should buy or sell. Fund-level costs only: advisory fees, commissions and trading costs are not included.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

function Item({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="label-caps mb-1">{title}</h3>
      <p className="text-muted-foreground">{children}</p>
    </div>
  );
}

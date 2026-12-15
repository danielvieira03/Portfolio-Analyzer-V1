"use client";

import { SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { BETA } from "@/config/health";
import { METRIC_TITLE } from "@/lib/health/overall";
import type { Anchor } from "@/lib/health/scoring";
import {
  ANCHOR_KEYS,
  COVERAGE_KEYS,
  METRIC_IDS,
  draftFromSettings,
  resolveHealthSettings,
  settingsFromDraft,
  validateDraft,
  type AnchorKey,
  type CoverageKey,
  type HealthDraft,
  type ResolvedHealthSettings,
} from "@/lib/health/settings";
import { saveHealthSettingsInPortfolio } from "@/lib/storage/browser";

const ANCHOR_INFO: Record<AnchorKey, { title: string; unit: string }> = {
  top5Stocks: { title: "Diversification: top-5 stocks", unit: "Combined weight of your 5 biggest stocks (% of portfolio)" },
  largestStock: { title: "Diversification: largest stock", unit: "Weight of your biggest stock (% of portfolio)" },
  sectorOverweight: { title: "Diversification: sector overweight", unit: "Largest sector overweight vs the S&P 500 (percentage points)" },
  breadth: { title: "Diversification: breadth", unit: "Effective number of stocks" },
  beta: { title: "Equity Beta", unit: "Distance of your beta from your target beta" },
  income: { title: "Income Dependence", unit: "Share of income from your top 3 income payers (%)" },
  expense: { title: "Expense Ratio", unit: "Fund-level expense ratio (% a year)" },
};

const COVERAGE_INFO: Record<CoverageKey, string> = {
  sector: "Sector data: share of your equity value",
  beta: "Beta data: share of your equity value",
  expense: "Expense data: share of your fund value",
};

/** A number box that keeps what is being typed (so "0." or an empty box does not jump around) and reports the number, or NaN when it is not one. */
function NumField({ value, onChange, label, invalid, width = "w-24" }: { value: number; onChange: (n: number) => void; label: string; invalid?: boolean; width?: string }) {
  const [text, setText] = useState(Number.isFinite(value) ? String(value) : "");
  // When the value is changed from outside (Reset to defaults), show it.
  const [seen, setSeen] = useState(value);
  if (value !== seen && !(Number.isNaN(value) && Number.isNaN(seen))) {
    setSeen(value);
    if (Number.parseFloat(text) !== value) setText(Number.isFinite(value) ? String(value) : "");
  }
  return (
    <Input
      aria-label={label}
      aria-invalid={invalid || undefined}
      inputMode="decimal"
      className={`h-7 ${width} text-right font-mono text-[12px] tabular-nums`}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const n = e.target.value.trim() === "" ? Number.NaN : Number(e.target.value);
        setSeen(n);
        onChange(n);
      }}
    />
  );
}

function Section({ title, hint, error, children }: { title: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <div>
        <h3 className="label-caps">{title}</h3>
        {hint && <p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">{hint}</p>}
      </div>
      {children}
      {error && <p role="alert" className="text-[12px] text-destructive">{error}</p>}
    </section>
  );
}

function EditorBody({ settings, close }: { settings: ResolvedHealthSettings; close: () => void }) {
  const [draft, setDraft] = useState<HealthDraft>(() => draftFromSettings(settings));
  const errors = validateDraft(draft);
  const problems = Object.keys(errors).length;
  const total = METRIC_IDS.reduce((t, id) => t + (Number.isFinite(draft.weights[id]) ? draft.weights[id] : 0), 0);

  const setAnchor = (key: AnchorKey, index: number, field: keyof Anchor, n: number) =>
    setDraft((d) => ({ ...d, anchors: { ...d.anchors, [key]: d.anchors[key].map((a, i) => (i === index ? { ...a, [field]: n } : a)) } }));

  const save = () => {
    if (problems > 0) return;
    saveHealthSettingsInPortfolio(settingsFromDraft(draft));
    close();
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Edit thresholds</DialogTitle>
        <DialogDescription>Change how scores are made. Your choices are saved with your portfolio in this browser, and the scores update straight away.</DialogDescription>
      </DialogHeader>

      <div className="max-h-[60vh] space-y-5 overflow-y-auto pr-1">
        <Section title="How much each metric counts" hint="Percent of the overall score. They must add up to 100. A metric with no score is left out and the rest are scaled up." error={errors.weights}>
          <div className="grid gap-2 sm:grid-cols-2">
            {METRIC_IDS.map((id) => (
              <label key={id} className="flex items-center justify-between gap-3 text-[13px]">
                <span>{METRIC_TITLE[id]}</span>
                <NumField label={`${METRIC_TITLE[id]} weight`} value={draft.weights[id]} invalid={!!errors.weights} onChange={(n) => setDraft((d) => ({ ...d, weights: { ...d.weights, [id]: n } }))} />
              </label>
            ))}
          </div>
          <p className="text-right font-mono text-[12px] tabular-nums text-muted-foreground">Total {Math.round(total * 100) / 100}</p>
        </Section>

        <Section title="Target beta" hint={`The beta you want your equity holdings to have (market = ${BETA.market.toFixed(2)}), between ${BETA.targetRange.min} and ${BETA.targetRange.max}. Equity Beta is scored by the distance from it.`} error={errors.targetBeta}>
          <label className="flex items-center justify-between gap-3 text-[13px]">
            <span>Target beta</span>
            <NumField label="Target beta" value={draft.targetBeta} invalid={!!errors.targetBeta} onChange={(n) => setDraft((d) => ({ ...d, targetBeta: n }))} />
          </label>
        </Section>

        <Section title="Score thresholds" hint="Each table says what a measured value scores. Between two rows the score moves in a straight line; outside the first and last rows it stays at that row's score. Values must go up from row to row, and scores are 0 to 100.">
          <div className="space-y-4">
            {ANCHOR_KEYS.map((key) => (
              <div key={key} className="space-y-1">
                <div className="text-[13px] font-medium">{ANCHOR_INFO[key].title}</div>
                <table className="w-full text-[12px]">
                  <thead>
                    <tr className="text-left text-muted-foreground">
                      <th className="pb-1 font-medium">{ANCHOR_INFO[key].unit}</th>
                      <th className="w-28 pb-1 text-right font-medium">Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {draft.anchors[key].map((a, i) => (
                      <tr key={i} className="border-t">
                        <td className="py-1">
                          <NumField label={`${ANCHOR_INFO[key].title}, row ${i + 1} value`} value={a.x} invalid={!!errors[`anchors.${key}`]} onChange={(n) => setAnchor(key, i, "x", n)} />
                        </td>
                        <td className="py-1 text-right">
                          <NumField label={`${ANCHOR_INFO[key].title}, row ${i + 1} score`} value={a.score} invalid={!!errors[`anchors.${key}`]} onChange={(n) => setAnchor(key, i, "score", n)} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {errors[`anchors.${key}`] && <p role="alert" className="text-[12px] text-destructive">{errors[`anchors.${key}`]}</p>}
              </div>
            ))}
          </div>
        </Section>

        <Section title="Minimum data coverage" hint="How much of the relevant value must have data before a metric is scored. Below it, the metric says &ldquo;insufficient data&rdquo; instead of guessing (percent, 0 to 100).">
          <div className="space-y-2">
            {COVERAGE_KEYS.map((key) => (
              <label key={key} className="flex items-center justify-between gap-3 text-[13px]">
                <span>{COVERAGE_INFO[key]}</span>
                <NumField label={COVERAGE_INFO[key]} value={draft.coverage[key]} invalid={!!errors[`coverage.${key}`]} onChange={(n) => setDraft((d) => ({ ...d, coverage: { ...d.coverage, [key]: n } }))} />
              </label>
            ))}
            {COVERAGE_KEYS.map((key) => errors[`coverage.${key}`] && <p key={key} role="alert" className="text-[12px] text-destructive">{COVERAGE_INFO[key]}: {errors[`coverage.${key}`]}</p>)}
          </div>
        </Section>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        <Button type="button" variant="ghost" size="sm" onClick={() => setDraft(draftFromSettings(resolveHealthSettings({})))}>
          Reset to defaults
        </Button>
        <div className="flex items-center gap-2">
          {problems > 0 && <span role="status" className="text-[12px] text-destructive">Fix {problems === 1 ? "1 problem" : `${problems} problems`} to save</span>}
          <Button type="button" variant="outline" size="sm" onClick={close}>
            Cancel
          </Button>
          <Button type="button" size="sm" disabled={problems > 0} onClick={save}>
            Save
          </Button>
        </div>
      </div>
    </>
  );
}

/** The "Edit thresholds" button and its window. The editor is built fresh each time the window opens, so Cancel really discards. */
export function EditThresholdsDialog({ settings }: { settings: ResolvedHealthSettings }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="xs" />}>
        <SlidersHorizontal />
        Edit thresholds
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] sm:max-w-2xl">{open && <EditorBody settings={settings} close={() => setOpen(false)} />}</DialogContent>
    </Dialog>
  );
}

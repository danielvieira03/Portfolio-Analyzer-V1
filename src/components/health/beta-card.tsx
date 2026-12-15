"use client";

import { useState } from "react";
import { Bar, BarChart, Cell, LabelList, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltipBox, ChartTooltipRow } from "@/components/charts/chart-tooltip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BETA } from "@/config/health";
import { DEFAULT_BETA_SETTINGS, type BetaSettings, scenariosFor, type BetaResult, type BetaScenario } from "@/lib/health/beta";
import { formatCurrency, formatPercent, formatSignedCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ComponentRow } from "./component-scores";
import { HowCalculated } from "./how-calculated";

const PRESETS = [
  { label: "Conservative", value: BETA.presets.conservative },
  { label: "Balanced", value: BETA.presets.balanced },
  { label: "Growth", value: BETA.presets.growth },
] as const;

const signedPct = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)}%`;

// Same colours as the over/underweight chart: orange when the market goes up, blue when it goes down.
const UP = "var(--chart-1)";
const DOWN = "var(--chart-2)";

function SubHeading({ children }: { children: React.ReactNode }) {
  return <h4 className="label-caps mb-1.5">{children}</h4>;
}

/** The target beta: three presets and a box for any value. A beta of 1.00 moves with the market; lower is calmer, higher is more aggressive. */
function TargetBetaControl({ target, onChange }: { target: number; onChange: (value: number) => void }) {
  const [text, setText] = useState(target.toFixed(2));
  const [error, setError] = useState(false);
  const [shownTarget, setShownTarget] = useState(target);
  // Follow a change made elsewhere (a preset, another tab), but never while the box is being typed in with a bad value.
  if (shownTarget !== target) {
    setShownTarget(target);
    setText(target.toFixed(2));
    setError(false);
  }
  const { min, max } = BETA.targetRange;

  const commit = () => {
    const value = Number(text);
    if (text.trim() === "" || !Number.isFinite(value) || value < min || value > max) {
      setError(true);
      return;
    }
    setError(false);
    onChange(value);
  };

  return (
    <div>
      <SubHeading>Target beta</SubHeading>
      <p className="mb-2 text-[12px] leading-snug text-muted-foreground">
        The beta you want your equity holdings to have. 1.00 moves with the S&amp;P 500, lower is calmer and higher is more aggressive. The score measures how close you are to
        YOUR target, so a low beta is not rewarded by itself.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {PRESETS.map((p) => (
          <Button key={p.label} type="button" size="sm" variant={Math.abs(target - p.value) < 0.005 ? "default" : "outline"} aria-pressed={Math.abs(target - p.value) < 0.005} onClick={() => onChange(p.value)}>
            {p.label} {p.value.toFixed(2)}
          </Button>
        ))}
        <label className="ml-1 flex items-center gap-2 text-[12px] text-muted-foreground">
          Custom
          <Input
            type="number"
            inputMode="decimal"
            step={0.05}
            min={min}
            max={max}
            value={text}
            aria-invalid={error}
            aria-label="Custom target beta"
            className="h-8 w-24 font-mono"
            onChange={(e) => {
              setText(e.target.value);
              setError(false);
            }}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit();
            }}
          />
        </label>
      </div>
      {error && <p className="mt-1 text-[12px] text-muted-foreground">Enter a number between {min.toFixed(2)} and {max.toFixed(2)}.</p>}
    </div>
  );
}

function ContributorsTable({ result }: { result: BetaResult }) {
  const max = Math.max(...result.contributors.map((c) => Math.abs(c.contribution)), 0.0001);
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[34rem] text-[12px]">
          <thead>
            <tr className="text-left text-muted-foreground">
              <th className="pb-1 font-medium">Position</th>
              <th className="pb-1 text-right font-medium">Weight</th>
              <th className="pb-1 text-right font-medium">Beta</th>
              <th className="pb-1 text-right font-medium">Adds to beta</th>
              <th className="w-32 pb-1 pl-3 font-medium" aria-hidden />
              <th className="pb-1 text-right font-medium">Share of beta</th>
            </tr>
          </thead>
          <tbody>
            {result.contributors.map((c) => (
              <tr key={c.ticker} className="border-t">
                <td className="py-1.5">
                  <span className="font-mono font-medium">{c.ticker}</span>{" "}
                  <span className="text-muted-foreground">{c.name}</span>
                  {c.kind === "fund" && <span className="ml-2 rounded-sm border px-1 py-px text-[9px] font-medium uppercase tracking-[0.08em] text-muted-foreground">fund</span>}
                </td>
                <td className="py-1.5 text-right font-mono tabular-nums">{formatPercent(c.weight, 1)}</td>
                <td className="py-1.5 text-right font-mono tabular-nums">{c.beta.toFixed(2)}</td>
                <td className="py-1.5 text-right font-mono tabular-nums">{c.contribution.toFixed(3)}</td>
                <td className="py-1.5 pl-3" aria-hidden>
                  <span className="block h-2 rounded-[2px] bg-foreground/10">
                    <span className={cn("block h-full rounded-[2px]", c.contribution >= 0 ? "bg-chart-1" : "bg-chart-2")} style={{ width: `${(Math.abs(c.contribution) / max) * 100}%` }} />
                  </span>
                </td>
                <td className="py-1.5 text-right font-mono tabular-nums">{c.shareOfBeta === null ? "–" : formatPercent(c.shareOfBeta, 1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[12px] leading-snug text-muted-foreground">
        Weight is a share of the equity holdings that have a beta; “adds to beta” is weight × beta, and these add up to your portfolio beta of {result.portfolioBeta?.toFixed(2)}.
        Equity funds count as one position at the fund’s own beta. The top 10 are shown.
      </p>
    </div>
  );
}

/** Vertical bars: the estimated change in the value of the equity holdings for each market move, in dollars, written on the bar. */
/**
 * `bound` is the largest dollar change the chart can ever show (at the slider's highest beta and the biggest market move). The scale stays
 * fixed at it, so a bar visibly grows and shrinks as the meter moves instead of the chart re-fitting itself to the biggest bar.
 * The bar animation is off on purpose: the chart hides a bar's dollar label while the bar is animating, and dragging the meter keeps
 * restarting the animation, so the numbers would vanish. Without it the bars follow the meter live and the numbers always stay.
 */
function ScenarioChart({ scenarios, beta, changed, bound, coveredValue }: { scenarios: BetaScenario[]; beta: number; changed: boolean; bound: number; coveredValue: number }) {
  const data = scenarios.map((s) => ({ label: `${s.marketMovePct > 0 ? "+" : ""}${s.marketMovePct}%`, ...s }));
  return (
    <div>
      <div className="mb-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-[2px]" style={{ background: UP }} /> Market goes up
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-[2px]" style={{ background: DOWN }} /> Market goes down
        </span>
        <span className="ml-auto">Estimated change in the value of your equity holdings{changed ? ` at a beta of ${beta.toFixed(2)}` : ""}</span>
      </div>
      <div
        className="h-64"
        role="img"
        aria-label={`Estimated change in your equity holdings for each market move${changed ? ` at a beta of ${beta.toFixed(2)}` : ""}: ${scenarios
          .map((s) => `market ${signedPct(s.marketMovePct)}: ${formatSignedCurrency(s.equityChangeValue)} (${signedPct(s.equityChangePct)})`)
          .join("; ")}`}
      >
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height: 256 }}>
          <BarChart data={data} margin={{ top: 24, right: 12, bottom: 8, left: 12 }} barCategoryGap="22%">
            <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickMargin={14} />
            <YAxis hide domain={[-bound, bound]} />
            <ReferenceLine y={0} stroke="var(--muted-foreground)" />
            <Tooltip
              cursor={{ fill: "oklch(1 0 0 / 5%)" }}
              content={({ active, payload }) => {
                const r = active ? (payload?.[0]?.payload as (typeof data)[number] | undefined) : undefined;
                if (!r) return null;
                return (
                  <ChartTooltipBox title={`Market ${r.marketMovePct > 0 ? "up" : "down"} ${Math.abs(r.marketMovePct)}%`}>
                    <ChartTooltipRow label="Equity holdings" value={signedPct(r.equityChangePct)} />
                    <ChartTooltipRow label="In dollars" value={formatSignedCurrency(r.equityChangeValue)} />
                  </ChartTooltipBox>
                );
              }}
            />
            <Bar dataKey="equityChangeValue" radius={2} barSize={56} isAnimationActive={false}>
              {data.map((r) => (
                <Cell key={r.marketMovePct} fill={r.marketMovePct >= 0 ? UP : DOWN} />
              ))}
              {/* Two lines at the free end of each bar: the dollar change, and just below it the percentage change. For every bar `y` is the
                  bar's far end (the top of an orange bar, the bottom of a blue one; blue bars report a negative height). */}
              <LabelList
                dataKey="equityChangeValue"
                content={(props) => {
                  const { x, y, width, value } = props as { x: number; y: number; width: number; value: number };
                  const up = value >= 0;
                  const pct = coveredValue > 0 ? (value / coveredValue) * 100 : 0;
                  const cx = x + width / 2;
                  return (
                    <g fontFamily="var(--font-geist-mono)" fontSize={11} textAnchor="middle">
                      <text x={cx} y={up ? y - 20 : y + 15} fill="var(--foreground)">
                        {formatSignedCurrency(value)}
                      </text>
                      <text x={cx} y={up ? y - 6 : y + 29} fill="var(--muted-foreground)">
                        {signedPct(pct)}
                      </text>
                    </g>
                  );
                }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** The "what if my beta were..." slider: starts at the portfolio's real beta, moves to any beta, and "Reset beta" puts it back. */
function BetaSlider({ original, value, max, onChange, onReset }: { original: number; value: number; max: number; onChange: (v: number) => void; onReset: () => void }) {
  const min = 0;
  const changed = Math.abs(value - original) >= 0.005;
  const at = (v: number) => `${((v - min) / (max - min)) * 100}%`;
  return (
    <div className="rounded-sm border p-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div>
          <label htmlFor="what-if-beta" className="label-caps">
            What if your equity beta were different?
          </label>
          <p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">Drag the meter to try another beta; the bars below update. Your real portfolio is not changed.</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="font-mono text-2xl font-semibold tabular-nums" aria-live="polite">
            {value.toFixed(2)}
          </span>
          <Button type="button" size="sm" variant="outline" disabled={!changed} onClick={onReset}>
            Reset beta
          </Button>
        </div>
      </div>
      <div className="relative mt-3 px-1.5">
        <input
          id="what-if-beta"
          type="range"
          min={min}
          max={max}
          step={0.01}
          value={value}
          aria-valuetext={`Beta ${value.toFixed(2)}${changed ? "" : ", your current beta"}`}
          onChange={(e) => onChange(Number(e.target.value))}
          className="h-2 w-full cursor-pointer accent-primary"
        />
        {/* Where the portfolio really is, so the starting point is never lost. */}
        <div className="pointer-events-none relative mt-1 h-7 text-[11px] text-muted-foreground" aria-hidden>
          <span className="absolute -translate-x-1/2 text-center" style={{ left: at(original) }}>
            <span className="mx-auto block h-1.5 w-px bg-primary" />
            Your beta {original.toFixed(2)}
          </span>
          <span className="absolute left-0 font-mono">{min.toFixed(1)}</span>
          <span className="absolute right-0 font-mono">{max.toFixed(1)}</span>
        </div>
      </div>
    </div>
  );
}

function ScenarioTable({ result }: { result: BetaResult }) {
  const original = result.portfolioBeta ?? 1;
  // null = "at my real beta". Kept here only (not saved), so a reload or a reset is back to the real portfolio.
  const [whatIf, setWhatIf] = useState<number | null>(null);
  const max = Math.max(2.5, Math.ceil((original + 0.5) * 10) / 10);
  const biggestMove = Math.max(...result.scenarios.map((s) => Math.abs(s.marketMovePct)), 1);
  const bound = Math.max(result.coveredValue * max * (biggestMove / 100), 1) * 1.3; // headroom for the two-line labels at the end of the longest bars
  const beta = whatIf ?? original;
  const changed = whatIf !== null && Math.abs(whatIf - original) >= 0.005;
  const scenarios = changed ? scenariosFor(beta, result.coveredValue, result.scenarios.map((s) => s.marketMovePct)) : result.scenarios;
  return (
    <div className="space-y-3">
      <BetaSlider original={original} value={beta} max={max} onChange={setWhatIf} onReset={() => setWhatIf(null)} />
      <ScenarioChart scenarios={scenarios} beta={beta} changed={changed} bound={bound} coveredValue={result.coveredValue} />
      <p className="text-[12px] leading-snug text-foreground">Applies to equity holdings only; excludes fixed income, alternatives and cash. Not a forecast of total portfolio change.</p>
      <p className="text-[12px] leading-snug text-muted-foreground">
        Estimated as the value of the equity holdings that have a beta ({formatCurrency(result.coveredValue)}) × beta × the market’s move
        {changed ? `, using the what-if beta of ${beta.toFixed(2)} instead of your real ${original.toFixed(2)}` : ""}. Real results differ, because beta is only a rough guide to how a holding has moved with the market.
      </p>
    </div>
  );
}

/** The rows of the Equity Beta card's "Score by component": the scored distance from the target, then two rows shown for information. */
export function betaRows(r: BetaResult, onTargetChange: (value: number) => void, settings: BetaSettings = DEFAULT_BETA_SETTINGS): ComponentRow[] {
  const ok = r.availability === "ok";
  const stateOf = r.availability === "ok" ? undefined : r.availability === "insufficient" ? ("insufficient" as const) : ("na" as const);

  const rows: ComponentRow[] = [
    {
      id: "beta",
      label: `Distance from your target beta (${r.targetBeta.toFixed(2)})`,
      valueText: r.deviation === null ? "–" : r.deviation.toFixed(2),
      score: r.score,
      note: r.availability === "insufficient" ? "Low data coverage" : r.availability === "not_applicable" ? "No equities" : undefined,
      state: stateOf,
      workings: (
        <div className="space-y-4">
          <TargetBetaControl target={r.targetBeta} onChange={onTargetChange} />
          {ok && r.portfolioBeta !== null ? (
            <p className="text-[13px] leading-snug">
              Your equity holdings have a beta of <span className="font-mono font-medium">{r.portfolioBeta.toFixed(2)}</span> against the market’s {r.marketBeta.toFixed(2)} and your target of{" "}
              <span className="font-mono font-medium">{r.targetBeta.toFixed(2)}</span>.
            </p>
          ) : (
            r.reason && <p className="text-[12px] leading-snug text-muted-foreground">{r.reason}</p>
          )}
          {r.availability !== "not_applicable" && (
            <p className="text-[12px] leading-snug text-muted-foreground">
              Data coverage: beta covers {r.coverage === null ? "–" : formatPercent(r.coverage, 1)} of your equity value ({formatCurrency(r.coveredValue)} of {formatCurrency(r.equityValue)}).
              {r.excluded.length > 0 && ` No beta for: ${r.excluded.map((e) => e.ticker).join(", ")}, so they are left out.`}
              {r.stale.length > 0 && ` Older than ${settings.refreshDays} days (refreshed at the next price update): ${r.stale.join(", ")}.`}
            </p>
          )}
          <p className="text-[12px] leading-snug text-muted-foreground">
            Betas are the market data provider’s own for each stock and fund (it does not say what period they cover), saved in this browser and refreshed about weekly. Nothing is calculated from price history here.
          </p>
        </div>
      ),
      calculation: (
        <HowCalculated
            name="Distance from target beta"
            inputLabel="Distance |portfolio beta − target|"
            inputValue={ok ? r.deviation : null}
            inputText={ok && r.deviation !== null ? r.deviation.toFixed(2) : "Not available"}
            anchors={settings.deviation}
            anchorUnit="|Beta − target|"
            explanation="The gap between your equity beta and your target beta. Being below or above the target by the same amount scores the same, so a low beta is not rewarded on its own."
          />
      ),
    },
  ];

  if (ok) {
    const top = r.contributors[0];
    rows.push(
      {
        id: "contributors",
        label: "Biggest contributors to your beta",
        valueText: top ? `${top.ticker}${top.shareOfBeta === null ? "" : ` ${formatPercent(top.shareOfBeta, 0)}`}` : "–",
        score: null,
        state: "info",
        workings: <ContributorsTable result={r} />,
      },
      {
        id: "scenarios",
        label: "If the market moves, how much does your equity value change?",
        valueText: "-20% to +20%",
        score: null,
        state: "info",
        workings: <ScenarioTable result={r} />,
      },
    );
  }
  return rows;
}

"use client";

import { Bar, BarChart, Cell, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltipBox, ChartTooltipRow } from "@/components/charts/chart-tooltip";
import { DEFAULT_DIVERSIFICATION_SETTINGS, type DiversificationSettings, type ComponentResult, type DiversificationResult, type SectorOverweightRow, type WeightedHolding } from "@/lib/health/diversification";
import { formatCurrency, formatDate, formatPercent } from "@/lib/format";
import type { ComponentRow } from "./component-scores";
import { HowCalculated } from "./how-calculated";
import { ShareTube } from "./share-tube";

const OVER = "var(--chart-1)";
const UNDER = "var(--chart-2)";
const signed = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)}`;

function SubHeading({ children }: { children: React.ReactNode }) {
  return <h4 className="label-caps mb-1.5">{children}</h4>;
}

/** Over / underweight vs the S&P 500, in percentage points, for each sector of the equity part of the portfolio. */
function SectorChart({ rows, asOf }: { rows: readonly SectorOverweightRow[]; asOf: string }) {
  const data = [...rows].sort((x, y) => y.differencePts - x.differencePts);
  return (
    <div>
      <div className="mb-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-[2px]" style={{ background: OVER }} /> Overweight
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-[2px]" style={{ background: UNDER }} /> Underweight
        </span>
        <span className="ml-auto">vs the S&amp;P 500 as of {formatDate(asOf)} · percentage points</span>
      </div>
      <div style={{ height: data.length * 26 + 30 }}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height: 316 }}>
          <BarChart data={data} layout="vertical" margin={{ top: 0, right: 12, bottom: 0, left: 0 }} barCategoryGap={6}>
            <CartesianGrid horizontal={false} stroke="var(--border)" />
            <XAxis type="number" tickFormatter={(v) => `${v}`} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="sector" width={150} tick={{ fill: "var(--foreground)", fontSize: 11 }} axisLine={false} tickLine={false} />
            <ReferenceLine x={0} stroke="var(--muted-foreground)" />
            <Tooltip
              cursor={{ fill: "oklch(1 0 0 / 5%)" }}
              content={({ active, payload }) => {
                const r = active ? (payload?.[0]?.payload as SectorOverweightRow | undefined) : undefined;
                if (!r) return null;
                return (
                  <ChartTooltipBox title={r.sector}>
                    <ChartTooltipRow label="Your equities" value={`${r.portfolioPct.toFixed(1)}%`} />
                    <ChartTooltipRow label="S&P 500" value={`${r.benchmarkPct.toFixed(1)}%`} />
                    <ChartTooltipRow label={r.differencePts >= 0 ? "Overweight" : "Underweight"} value={`${signed(r.differencePts)} pts`} />
                  </ChartTooltipBox>
                );
              }}
            />
            <Bar dataKey="differencePts" radius={[0, 2, 2, 0]} barSize={12} isAnimationActive={false}>
              {data.map((r) => (
                <Cell key={r.sector} fill={r.differencePts >= 0 ? OVER : UNDER} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** The top individual stocks as a tube that stands for the whole portfolio (cash included), each stock filling its own share (see `ShareTube`). */
function TopStocksTube({ stocks }: { stocks: readonly WeightedHolding[] }) {
  const together = stocks.reduce((t, h) => t + h.weight, 0);
  return (
    <div>
      <SubHeading>Your {stocks.length === 1 ? "largest individual stock" : `${stocks.length} largest individual stocks`}</SubHeading>
      <div className="mt-3">
        <ShareTube
          segments={stocks.map((h) => ({ key: h.ticker, label: h.ticker, share: h.weight, title: `${h.ticker} ${h.name}: ${formatPercent(h.weight, 1)} of your portfolio (${formatCurrency(h.value)})` }))}
          filledLabel={<span className="font-mono font-semibold tabular-nums">{formatPercent(together, 1)}</span>}
          totalLabel={
            <>
              <span className="font-mono font-semibold tabular-nums">100%</span> <span className="text-muted-foreground">of your portfolio</span>
            </>
          }
          otherLabel="Rest of your portfolio"
        />
      </div>
      <ul className="mt-2 divide-y rounded-sm border text-[13px]">
        {[...stocks]
          .sort((a, b) => b.weight - a.weight || a.ticker.localeCompare(b.ticker))
          .map((h) => (
            <li key={h.ticker} className="flex items-baseline justify-between gap-3 px-3 py-1.5">
              <span className="min-w-0 truncate">
                <span className="font-mono font-medium">{h.ticker}</span> <span>{h.name}</span>
              </span>
              <span className="shrink-0 font-mono tabular-nums">{formatPercent(h.weight, 1)}</span>
            </li>
          ))}
      </ul>
      <p className="mt-2 text-[12px] leading-snug text-muted-foreground">
        The tube is your whole portfolio, cash included. The filled part is your {stocks.length === 1 ? "largest individual stock" : `${stocks.length} largest individual stocks`} ({formatPercent(together, 1)}), and each divider marks where one stock ends
        and the next begins. Only individual stocks are counted here: funds are never treated as stock concentration.
      </p>
    </div>
  );
}

const unavailable = (c: ComponentResult) => (c.applicable ? null : <p className="text-[12px] leading-snug text-muted-foreground">{c.reason}</p>);

function workingsFor(c: ComponentResult, anchors: ComponentResultAnchors, unit: string, explanation: string) {
  return (
    <HowCalculated
      name={c.name}
      inputLabel={c.label}
      inputValue={c.applicable ? c.value : null}
      inputText={c.applicable ? c.valueText : "Not available"}
      anchors={anchors}
      anchorUnit={unit}
      explanation={explanation}
    />
  );
}
type ComponentResultAnchors = (typeof DEFAULT_DIVERSIFICATION_SETTINGS)["top5Stocks"];

const stateOf = (c: ComponentResult) => (c.applicable ? undefined : ("na" as const));

/** The rows of the Diversification card's "Score by component", each with its own details and its own "How this score is calculated". */
export function diversificationRows(r: DiversificationResult, benchmarkAsOf: string, s: DiversificationSettings = DEFAULT_DIVERSIFICATION_SETTINGS): ComponentRow[] {
  const byId = (id: string) => r.components.find((c) => c.id === id)!;
  const a = byId("top5Stocks");
  const b = byId("largestStock");
  const c = byId("sectorOverweight");
  const d = byId("breadth");

  const rows: ComponentRow[] = [
    {
      id: a.id,
      label: a.label,
      valueText: a.valueText,
      score: a.score,
      note: a.note,
      state: stateOf(a),
      workings: (
        <div className="space-y-4">
          {r.topStocks.length > 0 && <TopStocksTube stocks={r.topStocks} />}
          {unavailable(a)}
        </div>
      ),
      calculation: workingsFor(a, s.top5Stocks, "Top-5 stocks (% of portfolio)", "The combined share of the portfolio held in the five biggest individual stocks."),
    },
    {
      id: b.id,
      label: b.label,
      valueText: b.valueText,
      score: b.score,
      note: b.note,
      state: stateOf(b),
      workings: (
        <div className="space-y-4">
          {r.largestStock && (
            <p className="text-[13px] leading-snug">
              Your largest individual stock is <span className="font-mono font-medium">{r.largestStock.ticker}</span> ({r.largestStock.name}): {formatCurrency(r.largestStock.value)}, or {formatPercent(r.largestStock.weight, 1)} of your portfolio.
            </p>
          )}
          {unavailable(b)}
        </div>
      ),
      calculation: workingsFor(b, s.largestStock, "Largest stock (% of portfolio)", "The share of the portfolio held in the single biggest individual stock."),
    },
    {
      id: c.id,
      label: c.label,
      valueText: c.valueText,
      score: c.score,
      note: c.note,
      state: stateOf(c),
      workings: (
        <div className="space-y-4">
          {r.sector.coverage !== null && r.sector.rows.some((x) => x.portfolioPct > 0) && (
            <div>
              <SubHeading>Sector mix of your equities vs the S&amp;P 500</SubHeading>
              <SectorChart rows={r.sector.rows} asOf={benchmarkAsOf} />
              <p className="mt-1 text-[12px] leading-snug text-muted-foreground">
                Equity funds are split across their sectors; bond funds, alternatives and cash are not part of this view. Underweights are not penalised.
              </p>
            </div>
          )}
          {r.sector.coverage !== null && (
            <p className="text-[12px] leading-snug text-muted-foreground">
              Data coverage: sector data covers {formatPercent(r.sector.coverage, 1)} of your equity value ({formatCurrency(r.sector.equityValue)}).
              {r.sector.unclassified.length > 0 && ` Not included: ${r.sector.unclassified.map((u) => `${u.ticker} (${u.reason})`).join(", ")}.`}
            </p>
          )}
          {unavailable(c)}
        </div>
      ),
      calculation: workingsFor(c, s.sectorOverweight, "Overweight (percentage points)", "How far the most overweight sector is above the S&P 500, on the equity part of the portfolio. Underweights are not penalised."),
    },
    {
      id: d.id,
      label: d.label,
      valueText: d.valueText,
      score: d.score,
      note: d.note,
      state: stateOf(d),
      workings: (
        <div className="space-y-4">
          <p className="text-[13px] leading-snug">
            You hold {r.breadth.stockCount} individual {r.breadth.stockCount === 1 ? "stock" : "stocks"}, {formatPercent(r.breadth.stockShare, 1)} of your portfolio
            {r.breadth.effectiveStocks !== null && <>; they behave like about <span className="font-mono font-medium">{r.breadth.effectiveStocks.toFixed(1)}</span> equally sized stocks</>}.
          </p>
          {unavailable(d)}
        </div>
      ),
      calculation: workingsFor(d, s.breadth, "Effective number of stocks", "How many equally sized stocks your stock holdings behave like (1 divided by the sum of the squared weights). Only counted when stocks are most of the portfolio."),
    },
  ];

  return rows;
}

/** The card's data-coverage lines (shown under the component rows). */
export function DiversificationCoverage({ result }: { result: DiversificationResult }) {
  if (result.coverageNotes.length === 0 && !result.insufficientReason) return null;
  return (
    <>
      {result.insufficientReason && <p>{result.insufficientReason}</p>}
      {result.coverageNotes.map((n) => (
        <p key={n}>{n}</p>
      ))}
    </>
  );
}

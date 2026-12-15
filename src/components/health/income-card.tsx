"use client";

import { DEFAULT_INCOME_SETTINGS, type IncomeSettings, type IncomeDependenceResult, type PayerRow } from "@/lib/health/income-concentration";
import { formatCurrency, formatPercent } from "@/lib/format";
import type { ComponentRow } from "./component-scores";
import { HowCalculated } from "./how-calculated";

const pct1 = (n: number) => `${n.toFixed(1)}%`;

/** The small tag after a holding's name: what kind of holding it is. */
const ASSET_TAG: Record<PayerRow["category"], string> = { Equities: "equity", "Fixed Income": "fixed income", Alternatives: "alternative" };

function SubHeading({ children }: { children: React.ReactNode }) {
  return <h4 className="label-caps mb-1.5">{children}</h4>;
}

function AssetTag({ category }: { category: PayerRow["category"] }) {
  return <span className="ml-2 shrink-0 rounded-sm border px-1 py-px text-[9px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{ASSET_TAG[category]}</span>;
}

/** A plain-English callout with an amber edge: the "Potential income dependence" flag, or the "only N holdings" note. */
function Flag({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div role="note" className="rounded-sm border border-l-2 border-l-primary bg-primary/5 px-3 py-2">
      <div className="label-caps text-primary">{title}</div>
      <p className="mt-1 text-[13px] leading-snug">{children}</p>
    </div>
  );
}

const joinNames = (names: string[]) => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** The biggest income payers (the ones the score uses) with their share of income. */
function TopPayersTable({ r }: { r: IncomeDependenceResult }) {
  const together = r.topPayers.reduce((t, p) => t + p.annual, 0);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[28rem] text-[12px]">
        <thead>
          <tr className="text-left text-muted-foreground">
            <th className="pb-1 pl-2 font-medium">Holding</th>
            <th className="pb-1 text-right font-medium">Annual income</th>
            <th className="pb-1 pr-2 text-right font-medium">Share of your income</th>
          </tr>
        </thead>
        <tbody>
          {r.topPayers.map((p) => (
            <tr key={`${p.category}:${p.ticker}`} className="border-t">
              <td className="py-1.5 pl-2">
                <span className="font-mono font-medium">{p.ticker}</span> <span className="text-muted-foreground">{p.name}</span>
                <AssetTag category={p.category} />
              </td>
              <td className="py-1.5 text-right font-mono tabular-nums">{formatCurrency(p.annual)}</td>
              <td className="py-1.5 pr-2 text-right font-mono tabular-nums">{formatPercent(p.shareOfIncome, 1)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t font-medium">
            <td className="py-1.5 pl-2">Together</td>
            <td className="py-1.5 text-right font-mono tabular-nums">{formatCurrency(together)}</td>
            <td className="py-1.5 pr-2 text-right font-mono tabular-nums">{r.totalAnnual > 0 ? formatPercent(together / r.totalAnnual, 1) : "–"}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/**
 * A tube that stands for ALL of the portfolio's annual income. The top payers fill the share they provide, side by side with a thin gap
 * between them, so you can see both the combined share and how big each one is on its own. The empty rest is the other income.
 */
function IncomeTube({ r }: { r: IncomeDependenceResult }) {
  const together = r.topPayers.reduce((t, p) => t + p.annual, 0);
  const other = Math.max(0, r.totalAnnual - together);
  const fill = r.totalAnnual > 0 ? Math.min(together / r.totalAnnual, 1) : 0;
  const widthOf = (share: number) => `${Math.max(share * 100, 0.8)}%`;
  // The top-3 amount sits above the end of the amber part and the total above the end of the tube. When the amber part reaches nearly
  // the end of the tube there is no room for both on one line, so the total goes on its own line above.
  const crowded = fill > 0.8;
  const topLabel = (
    <span className="whitespace-nowrap">
      <span className="font-mono font-semibold tabular-nums">{formatCurrency(together)}</span> <span className="text-muted-foreground">top {r.topPayers.length} · {formatPercent(fill, 1)}</span>
    </span>
  );
  const totalLabel = (
    <span className="whitespace-nowrap">
      <span className="font-mono font-semibold tabular-nums">{formatCurrency(r.totalAnnual)}</span> <span className="text-muted-foreground">total annual income</span>
    </span>
  );
  return (
    <div className="mt-3 space-y-1">
      {other > 0 && !crowded ? (
        <div className="relative h-4 text-[12px]">
          <span className="absolute top-0" style={{ right: `${(1 - fill) * 100}%` }}>
            {topLabel}
          </span>
          <span className="absolute right-0 top-0">{totalLabel}</span>
        </div>
      ) : (
        <div className="space-y-0.5 text-right text-[12px]">
          {other > 0 && <div>{totalLabel}</div>}
          <div>{other > 0 ? topLabel : totalLabel}</div>
        </div>
      )}
      <div className="flex h-3 w-full overflow-hidden rounded-[3px] bg-foreground/10" aria-hidden>
        {r.topPayers.map((p, i) => (
          <span
            key={`${p.category}:${p.ticker}`}
            title={`${p.ticker}: ${formatCurrency(p.annual)} a year (${formatPercent(p.shareOfIncome, 1)} of your income)`}
            className={`h-full shrink-0 bg-chart-1 ${i > 0 ? "border-l-2 border-l-background" : ""}`}
            style={{ width: widthOf(p.shareOfIncome) }}
          />
        ))}
      </div>
      <div className="flex w-full text-[12px]" aria-hidden>
        {r.topPayers.map((p) => (
          <span key={`${p.category}:${p.ticker}`} className="shrink-0 whitespace-nowrap text-center font-mono font-medium" style={{ width: widthOf(p.shareOfIncome) }}>
            {p.ticker}
          </span>
        ))}
        {other > 0 && <span className="min-w-0 flex-1 whitespace-nowrap text-center text-muted-foreground">Other income</span>}
      </div>
      <p className="pt-1 text-[12px] leading-snug text-muted-foreground">
        The tube is your whole annual income. The filled part is your top {r.topPayers.length} ({formatPercent(fill, 1)}), and each divider marks where one holding ends and the next begins.
      </p>
    </div>
  );
}

/** The row of the Income Dependence card: the scored top-3 share, with the top 3 payers inside. */
export function incomeRows(r: IncomeDependenceResult, settings: IncomeSettings = DEFAULT_INCOME_SETTINGS): ComponentRow[] {
  const ok = r.availability === "ok";
  const n = settings.topN;
  const state = ok ? undefined : r.availability === "insufficient" ? ("insufficient" as const) : ("na" as const);
  const names = joinNames(r.topPayers.map((p) => p.ticker));

  return [
    {
      id: "income",
      label: `Top ${n} income payers, share of annual income`,
      valueText: ok && r.topSharePct !== null ? pct1(r.topSharePct) : "–",
      score: r.score,
      note: r.availability === "insufficient" ? "No dividend data" : r.flag === "few_payers" ? "Too few payers" : "No income",
      state,
      workings: (
        <div className="space-y-4">
          {r.flag === "dependence" && r.topSharePct !== null && (
            <Flag title="Potential income dependence">
              {pct1(r.topSharePct)} of your annual income comes from just your {n} highest income-paying holdings ({names}). If one of them cut or stopped its dividend, your income would drop noticeably. This is a flag, not a
              verdict: it is shown when the top {n} give more than {settings.flagAboveShare}% of your income.
            </Flag>
          )}
          {r.flag === "few_payers" && (
            <Flag title={r.flagLabel ?? "Few income payers"}>
              Only {r.payerCount} of your holdings {r.payerCount === 1 ? "pays" : "pay"} income ({names}), so your top {n} would always be 100% of it. That says little about risk, so this is not scored and is left out of
              your overall score.
            </Flag>
          )}
          {!ok && r.flag === null && r.reason && <p className="text-[12px] leading-snug text-muted-foreground">{r.reason}</p>}

          {r.topPayers.length > 0 && (
            <div>
              <SubHeading>Your top {n} income-paying {r.topPayers.length === 1 ? "holding" : "holdings"}</SubHeading>
              <TopPayersTable r={r} />
              {r.totalAnnual > 0 && <IncomeTube r={r} />}
            </div>
          )}

          {r.unavailable.length > 0 && (
            <p className="text-[12px] leading-snug text-muted-foreground">
              No dividend data yet for {r.unavailable.map((u) => u.ticker).join(", ")}: they are left out of your income and never guessed. This fills in at the next price refresh.
            </p>
          )}
        </div>
      ),
      calculation: (
        <HowCalculated
            name={`Top-${n} income share`}
            inputLabel={`Top ${n} income payers, share of annual income`}
            inputValue={ok ? r.topSharePct : null}
            inputText={ok && r.topSharePct !== null ? pct1(r.topSharePct) : "Not available"}
            anchors={settings.top3Share}
            anchorUnit={`Top-${n} share of income (%)`}
            explanation={`The share of your annual income that comes from your ${n} highest income-paying holdings (the ones that pay you the most, whatever their size). It is only scored with at least ${settings.minPayersToScore} income-paying holdings, because with fewer the share would always be 100%.`}
          />
      ),
    },
  ];
}

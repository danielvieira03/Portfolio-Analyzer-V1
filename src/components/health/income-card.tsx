"use client";

import { DEFAULT_INCOME_SETTINGS, type IncomeDependenceResult, type PayerRow } from "@/lib/health/income-concentration";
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

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-sm border p-3">
      <div className="label-caps">{label}</div>
      <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums">{value}</div>
      {note && <p className="mt-1 text-[12px] leading-snug text-muted-foreground">{note}</p>}
    </div>
  );
}

const joinNames = (names: string[]) => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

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

/** Each income payer's share of the total income as a bar (the biggest 10; the rest are added up as "Other"). */
function IncomeBars({ r }: { r: IncomeDependenceResult }) {
  const shown = r.payers.slice(0, 10);
  const rest = r.payers.slice(10);
  const restShare = rest.reduce((t, p) => t + p.shareOfIncome, 0);
  const max = Math.max(...shown.map((p) => p.shareOfIncome), restShare, 0.0001);
  const bar = (share: number, key: string, label: React.ReactNode, amount: number) => (
    <li key={key} className="grid grid-cols-[minmax(0,14rem)_1fr_4.5rem_5rem] items-center gap-3 text-[12px] sm:grid-cols-[minmax(0,24rem)_1fr_4.5rem_5rem]">
      <span className="flex min-w-0 items-center">{label}</span>
      <span className="h-2 rounded-[2px] bg-foreground/10" aria-hidden>
        <span className="block h-full rounded-[2px] bg-chart-1" style={{ width: `${(share / max) * 100}%` }} />
      </span>
      <span className="text-right font-mono tabular-nums">{formatPercent(share, 1)}</span>
      <span className="text-right font-mono tabular-nums text-muted-foreground">{formatCurrency(amount)}</span>
    </li>
  );
  return (
    <div className="space-y-2">
      <ul className="space-y-1.5">
        {shown.map((p) =>
          bar(
            p.shareOfIncome,
            `${p.category}:${p.ticker}`,
            <>
              <span className="shrink-0 font-mono font-medium">{p.ticker}</span>
              <span className="ml-1.5 min-w-0 truncate text-muted-foreground">{p.name}</span>
              <AssetTag category={p.category} />
            </>,
            p.annual,
          ),
        )}
        {rest.length > 0 && bar(restShare, "other", <span className="text-muted-foreground">Other {rest.length} {rest.length === 1 ? "holding" : "holdings"}</span>, rest.reduce((t, p) => t + p.annual, 0))}
      </ul>
      <p className="text-[12px] leading-snug text-muted-foreground">Each bar is a holding’s share of your total annual income, with its dollars on the right. The shares add up to 100%.</p>
    </div>
  );
}

/** The rows of the Income Dependence card: the scored top-3 share (with the top 3 payers inside), then two rows shown for information. */
export function incomeRows(r: IncomeDependenceResult): ComponentRow[] {
  const ok = r.availability === "ok";
  const settings = DEFAULT_INCOME_SETTINGS;
  const n = settings.topN;
  const state = ok ? undefined : r.availability === "insufficient" ? ("insufficient" as const) : ("na" as const);
  const names = joinNames(r.topPayers.map((p) => p.ticker));

  const rows: ComponentRow[] = [
    {
      id: "income",
      label: `Top-${n} holdings, share of annual income`,
      valueText: ok && r.topSharePct !== null ? pct1(r.topSharePct) : "–",
      score: r.score,
      note: r.availability === "insufficient" ? "No dividend data" : r.flag === "few_payers" ? "Too few payers" : "No income",
      state,
      workings: (
        <div className="space-y-4">
          {r.flag === "dependence" && r.topSharePct !== null && (
            <Flag title="Potential income dependence">
              {pct1(r.topSharePct)} of your annual income comes from just your top {n} holdings ({names}). If one of them cut or stopped its dividend, your income would drop noticeably. This is a flag, not a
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
            </div>
          )}

          {r.unavailable.length > 0 && (
            <p className="text-[12px] leading-snug text-muted-foreground">
              No dividend data yet for {r.unavailable.map((u) => u.ticker).join(", ")}: they are left out of your income and never guessed. This fills in at the next price refresh.
            </p>
          )}

          <HowCalculated
            name={`Top-${n} income share`}
            inputLabel={`Top-${n} holdings, share of annual income`}
            inputValue={ok ? r.topSharePct : null}
            inputText={ok && r.topSharePct !== null ? pct1(r.topSharePct) : "Not available"}
            anchors={settings.top3Share}
            anchorUnit={`Top-${n} share of income (%)`}
            explanation={`The share of your annual income that comes from your ${n} biggest income-paying holdings. It is only scored with at least ${settings.minPayersToScore} income-paying holdings, because with fewer the share would always be 100%.`}
          />
        </div>
      ),
    },
  ];

  if (r.payerCount > 0) {
    rows.push(
      {
        id: "by-holding",
        label: "Where your income comes from",
        valueText: `${r.payerCount} income-paying ${r.payerCount === 1 ? "holding" : "holdings"}`,
        score: null,
        state: "info",
        workings: <IncomeBars r={r} />,
      },
      {
        id: "glance",
        label: "Your income at a glance",
        valueText: `${formatCurrency(r.totalAnnual)} a year`,
        score: null,
        state: "info",
        workings: (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <Tile label="Expected annual income" value={formatCurrency(r.totalAnnual)} note={`About ${formatCurrency(r.monthly)} a month.`} />
              <Tile label="Income-paying holdings" value={`${r.payerCount} of ${r.holdingCount}`} note="Holdings that pay a dividend or distribution." />
              <Tile label="Portfolio yield" value={r.portfolioYield === null ? "–" : formatPercent(r.portfolioYield, 2)} note="Annual income divided by your whole portfolio." />
            </div>
            <p className="text-[12px] leading-snug text-muted-foreground">
              The same figures as the Income tab: estimated from each holding’s dividends over the last year, before tax and with no reinvestment; cash interest is not included. They are for information only,
              since a higher or lower income or yield is not good or bad by itself, so they do not change your score.
            </p>
          </div>
        ),
      },
    );
  }
  return rows;
}

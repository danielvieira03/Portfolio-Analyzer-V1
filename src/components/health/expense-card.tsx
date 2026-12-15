"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { Fragment, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EXPENSE } from "@/config/health";
import { DEFAULT_EXPENSE_SETTINGS, firstDirection, sortFunds, type ExpenseResult, type FundFee, type FundSortKey, type SortDirection } from "@/lib/health/expense";
import { formatCurrency, formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ComponentRow } from "./component-scores";
import { HowCalculated } from "./how-calculated";

const pct2 = (n: number) => `${n.toFixed(2)}%`;

function SubHeading({ children }: { children: React.ReactNode }) {
  return <h4 className="label-caps mb-1.5">{children}</h4>;
}

/**
 * A box to type a fund's own expense ratio (percent a year). Saved with the portfolio and always wins over the provider's value.
 * Leave it empty and press Enter, or use the button, to go back to the provider's value.
 */
function OverrideField({ ticker, manual, providerPct, onSave, autoFocus = false }: { ticker: string; manual: number | null; providerPct: number | null; onSave: (ticker: string, pct: number | null) => void; autoFocus?: boolean }) {
  const [text, setText] = useState(manual === null ? "" : String(manual));
  const [error, setError] = useState(false);
  const [shown, setShown] = useState(manual);
  if (shown !== manual) {
    setShown(manual);
    setText(manual === null ? "" : String(manual));
    setError(false);
  }
  const { min, max } = EXPENSE.manualRange;

  const commit = () => {
    if (text.trim() === "") {
      setError(false);
      if (manual !== null) onSave(ticker, null);
      return;
    }
    const value = Number(text);
    if (!Number.isFinite(value) || value < min || value > max) {
      setError(true);
      return;
    }
    setError(false);
    if (value !== manual) onSave(ticker, value);
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-2 text-[12px] text-muted-foreground">
        <span className="sr-only">Expense ratio for {ticker}, percent a year</span>
        <Input
          type="number"
          inputMode="decimal"
          step={0.01}
          min={min}
          max={max}
          value={text}
          placeholder="e.g. 0.20"
          autoFocus={autoFocus}
          aria-invalid={error}
          className="h-8 w-28 font-mono"
          onChange={(e) => {
            setText(e.target.value);
            setError(false);
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
          }}
        />
        % a year
      </label>
      {manual !== null && providerPct !== null && (
        <Button type="button" size="xs" variant="ghost" onClick={() => onSave(ticker, null)}>
          Use provider’s {pct2(providerPct)}
        </Button>
      )}
      {manual !== null && providerPct === null && (
        <Button type="button" size="xs" variant="ghost" onClick={() => onSave(ticker, null)}>
          Remove my value
        </Button>
      )}
      {error && <span className="text-[12px] text-muted-foreground">Enter a number between {min} and {max}.</span>}
    </div>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-sm border p-3">
      <div className="label-caps">{label}</div>
      <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums">{value}</div>
      <p className="mt-1 text-[12px] leading-snug text-muted-foreground">{note}</p>
    </div>
  );
}

function FundTable({ r, onOverride }: { r: ExpenseResult; onOverride: (ticker: string, pct: number | null) => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  // Starts as the result's own order: biggest dollar fee first. Clicking a heading sorts by it (highest first, then flips).
  const [sort, setSort] = useState<{ key: FundSortKey; dir: SortDirection }>({ key: "fee", dir: "desc" });
  const sorted = sortFunds(r.funds, sort.key, sort.dir);
  const costliest = r.funds.filter((f) => f.costliest);
  const choose = (key: FundSortKey) => setSort((prev) => (prev.key === key ? { key, dir: prev.dir === "desc" ? "asc" : "desc" } : { key, dir: firstDirection(key) }));

  const heading = (key: FundSortKey, label: string, align: "left" | "right") => {
    const active = sort.key === key;
    return (
      <th className={cn("pb-1 font-medium", align === "right" ? "text-right" : "pl-2 text-left")} aria-sort={active ? (sort.dir === "desc" ? "descending" : "ascending") : "none"}>
        <button
          type="button"
          onClick={() => choose(key)}
          className={cn(
            "inline-flex items-center gap-1 rounded-sm outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
            active ? "text-foreground" : "text-muted-foreground",
            align === "right" && "justify-end",
          )}
        >
          {label}
          {/* The arrow sits right after the name; an invisible spare keeps the headings from shifting when it appears. */}
          {active ? (sort.dir === "desc" ? <ArrowDown className="size-3" aria-hidden /> : <ArrowUp className="size-3" aria-hidden />) : <span className="size-3" aria-hidden />}
        </button>
      </th>
    );
  };
  const row = (f: FundFee) => (
    <>
      <tr className={cn("border-t", f.costliest && "bg-primary/5")}>
        <td className="py-1.5 pl-2">
          <span className="font-mono font-medium">{f.ticker}</span> <span className="text-muted-foreground">{f.name}</span>
          {f.costliest && <span className="ml-2 rounded-sm border border-primary/50 px-1 py-px text-[9px] font-medium uppercase tracking-[0.08em] text-primary">costliest</span>}
          {f.kind === "alternative" && <span className="ml-2 rounded-sm border px-1 py-px text-[9px] font-medium uppercase tracking-[0.08em] text-muted-foreground">alternative</span>}
        </td>
        <td className="py-1.5 text-right font-mono tabular-nums">{formatCurrency(f.value)}</td>
        <td className="py-1.5 text-right font-mono tabular-nums">
          {pct2(f.ratioPct)}
          {f.manual && <span className="ml-1.5 rounded-sm border px-1 py-px font-sans text-[9px] font-medium uppercase tracking-[0.08em] text-muted-foreground">manual</span>}
        </td>
        <td className="py-1.5 text-right font-mono tabular-nums">{formatCurrency(f.annualFee)}</td>
        <td className="py-1.5 text-right font-mono tabular-nums">{formatPercent(f.shareOfFees, 1)}</td>
        <td className="py-1.5 pr-2 text-right">
          <Button type="button" size="xs" variant="ghost" aria-expanded={editing === f.ticker} onClick={() => setEditing(editing === f.ticker ? null : f.ticker)}>
            {editing === f.ticker ? "Done" : "Edit"}
          </Button>
        </td>
      </tr>
      {editing === f.ticker && (
        <tr className="border-t bg-muted/30">
          <td colSpan={6} className="px-2 py-2">
            <p className="mb-1.5 text-[12px] text-muted-foreground">
              Type this fund’s expense ratio if you know a more accurate figure. {f.providerPct !== null ? `The provider says ${pct2(f.providerPct)}.` : "The provider had none."}
            </p>
            <OverrideField ticker={f.ticker} manual={f.manual ? f.ratioPct : null} providerPct={f.providerPct} onSave={onOverride} autoFocus />
          </td>
        </tr>
      )}
    </>
  );

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-[12px]">
          <thead>
            <tr className="text-muted-foreground">
              {heading("fund", "Fund", "left")}
              {heading("value", "Market value", "right")}
              {heading("ratio", "Expense ratio", "right")}
              {heading("fee", "Annual fee", "right")}
              {heading("share", "Share of total fees", "right")}
              <th className="pb-1 pr-2" aria-hidden />
            </tr>
          </thead>
          <tbody>{sorted.map((f) => <Fragment key={f.ticker}>{row(f)}</Fragment>)}</tbody>
        </table>
      </div>
      <p className="text-[12px] leading-snug text-muted-foreground">
        {sort.key === "fee" && sort.dir === "desc"
          ? "Sorted by annual fee in dollars, highest first (not by each fund’s own expense ratio): annual fee = market value × expense ratio. "
          : "Click a column heading to sort by it, and again to flip the order. Annual fee = market value × expense ratio. "}
        The {costliest.length} costliest funds in dollars are tagged
        {costliest.length > 0 && ` (${costliest.map((f) => f.ticker).join(", ")}, together ${formatPercent(costliest.reduce((t, f) => t + f.shareOfFees, 0), 0)} of your fees)`}, whatever the sort; a big cheap fund can cost more
        in dollars than a small expensive one. Expense ratios are the provider’s, refreshed about weekly, unless you typed one in.
      </p>
    </div>
  );
}

/** The Expense Ratio card has ONE row: the scored fund-level ratio, with what you pay in each fund (biggest dollar fee first) inside it. */
export function expenseRows(r: ExpenseResult, onOverride: (ticker: string, pct: number | null) => void): ComponentRow[] {
  const ok = r.availability === "ok";
  const settings = DEFAULT_EXPENSE_SETTINGS;
  const state = r.availability === "ok" ? undefined : r.availability === "insufficient" ? ("insufficient" as const) : ("na" as const);

  const rows: ComponentRow[] = [
    {
      id: "expense",
      label: "Fund-level expense ratio (fund holdings only)",
      valueText: r.fundSleevePct === null ? "–" : pct2(r.fundSleevePct),
      score: r.score,
      note: r.availability === "insufficient" ? "Low data coverage" : r.availability === "not_applicable" ? "No funds" : undefined,
      state,
      workings: (
        <div className="space-y-4">
          {ok && r.annualFee !== null && r.portfolioPct !== null && r.fundSleevePct !== null ? (
            <div className="grid gap-3 sm:grid-cols-3">
              <Tile label="Annual fee" value={formatCurrency(r.annualFee)} note="What your funds charge you in a year, in dollars: each fund’s value × its expense ratio, added up." />
              <Tile label="% of your portfolio" value={pct2(r.portfolioPct)} note="The annual fee divided by your whole portfolio, including stocks and cash." />
              <Tile label="% of your funds" value={pct2(r.fundSleevePct)} note="The annual fee divided by your fund holdings only. This is the figure the score uses." />
            </div>
          ) : (
            r.reason && <p className="text-[12px] leading-snug text-muted-foreground">{r.reason}</p>
          )}

          {ok && r.funds.length > 0 && (
            <div>
              <SubHeading>What you pay in each fund</SubHeading>
              <FundTable r={r} onOverride={onOverride} />
            </div>
          )}

          {r.missing.length > 0 && (
            <div>
              <SubHeading>Funds with no expense ratio</SubHeading>
              <ul className="divide-y rounded-sm border">
                {r.missing.map((m) => (
                  <li key={m.ticker} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2">
                    <span className="min-w-0 text-[13px]">
                      <span className="font-mono font-medium">{m.ticker}</span> <span className="text-muted-foreground">{m.name} · {formatCurrency(m.value)}</span>
                    </span>
                    <OverrideField ticker={m.ticker} manual={null} providerPct={null} onSave={onOverride} />
                  </li>
                ))}
              </ul>
              <p className="mt-1.5 text-[12px] leading-snug text-muted-foreground">
                These are left out of the totals, never counted as free. Type a fund’s expense ratio (from its fact sheet) to include it; it is saved with your portfolio.
              </p>
            </div>
          )}

          {r.availability !== "not_applicable" && (
            <p className="text-[12px] leading-snug text-muted-foreground">
              Data coverage: expense data covers {r.coverage === null ? "–" : formatPercent(r.coverage, 1)} of your fund value ({formatCurrency(r.coveredValue)} of {formatCurrency(r.fundValue)}).
              {r.manualCount > 0 && ` ${r.manualCount} ${r.manualCount === 1 ? "value was" : "values were"} typed in by you.`} These are fund-level costs only: advisory fees, commissions and trading costs are not included.
            </p>
          )}

          <HowCalculated
            name="Fund expense ratio"
            inputLabel="Fund-level expense ratio (annual fee ÷ fund value)"
            inputValue={ok ? r.fundSleevePct : null}
            inputText={ok && r.fundSleevePct !== null ? pct2(r.fundSleevePct) : "Not available"}
            anchors={settings.fundSleeve}
            anchorUnit="Expense ratio (% a year)"
            explanation="The average yearly fee of your fund holdings, weighted by how much you hold in each. It is measured on funds only, so holding stocks never makes your fund costs look cheaper."
          />
        </div>
      ),
    },
  ];

  return rows;
}

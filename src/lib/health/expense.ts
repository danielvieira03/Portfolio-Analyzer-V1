// Portfolio Health: Expense Ratio (fund-level costs). Pure: no network, no browser, no AI.
//
// Worked out in DOLLARS first: annual fee = the sum over funds of (market value x expense ratio). Individual stocks have no fund fee, so they
// count as 0%. From that: the portfolio expense ratio (fee / whole portfolio, cash included) and the FUND-SLEEVE expense ratio (fee / value of
// the fund holdings only). The score uses the fund-sleeve ratio so that holding stocks can never make fund costs look cheaper than they are.
//
// Fund-level costs only: advisory fees, commissions and trading costs are not included.
// What counts as a fund: every holding that is not an individual stock (equity ETFs/funds, bond funds, and alternatives, which in this app are
// ETFs and trusts that charge a fee too). Funds are not penalised for being funds: a fund is scored on how much it charges, not on being a fund.
//
// Missing data is never counted as 0%: a fund with no expense ratio is left out of the totals and listed, and below the coverage minimum the
// metric says "insufficient data". A visitor's own manual value takes precedence over the provider's.

import { COVERAGE_MIN, EXPENSE, STATUS_THRESHOLDS } from "@/config/health";
import { formatCurrency } from "@/lib/format";
import { marketValue, summarize } from "@/lib/portfolio/calc";
import type { ExpenseRecord, HoldingClass, Position } from "@/lib/portfolio/types";
import { holdingKind } from "./diversification";
import { interpolate, statusFor, type Anchor, type MetricAvailability, type Status } from "./scoring";

export interface ExpenseSettings {
  /** Score from the FUND-SLEEVE expense ratio (percent a year). */
  fundSleeve: readonly Anchor[];
  /** At least this share (a fraction) of FUND value must have an expense ratio. */
  coverageMin: number;
  /** How many of the costliest funds (by dollar fee) are highlighted. */
  highlight: number;
}

export const DEFAULT_EXPENSE_SETTINGS: ExpenseSettings = { fundSleeve: EXPENSE.fundSleeve, coverageMin: COVERAGE_MIN.expense, highlight: 3 };

export interface ExpenseInput {
  positions: Position[];
  cash: number;
  /** The provider's saved ratios (`doc.expenseRatios`) and the visitor's own (`doc.expenseOverrides`), by upper-case ticker, in percent a year. */
  expenseRatios: Record<string, ExpenseRecord>;
  expenseOverrides: Record<string, number>;
}

export interface FundFee {
  ticker: string;
  name: string;
  kind: "fund" | "alternative";
  /** The holding's asset class (Equities = an equity ETF/fund, Fixed Income = a bond fund, Alternatives), shown as a tag after the name. */
  assetClass: HoldingClass;
  value: number;
  /** Percent a year (0.03 = 0.03%). */
  ratioPct: number;
  /** True when the visitor typed this ratio in (it replaces the provider's). */
  manual: boolean;
  /** The provider's own ratio for this fund, if it gave one (kept for reference next to a manual value). */
  providerPct: number | null;
  /** Dollars a year: value x ratio. */
  annualFee: number;
  /** Fraction of the total annual fee. */
  shareOfFees: number;
  /** One of the costliest funds by dollar fee. */
  costliest: boolean;
}

export interface MissingFund {
  ticker: string;
  name: string;
  value: number;
}

export interface ExpenseResult {
  availability: MetricAvailability;
  score: number | null;
  status: Status | null;
  /** Dollars a year across the funds that have a ratio; null when not scored. */
  annualFee: number | null;
  /** Annual fee as a percent of the whole portfolio (cash and stocks included); null when not scored. */
  portfolioPct: number | null;
  /** Annual fee as a percent of the value of the funds that have a ratio. This is what the score uses. */
  fundSleevePct: number | null;
  totalValue: number;
  /** Value of all fund holdings, and of the ones that have a ratio. */
  fundValue: number;
  coveredValue: number;
  /** Share (fraction) of fund value that has a ratio; null when there are no funds. */
  coverage: number | null;
  /** Funds with a ratio, costliest first (by dollar fee). Empty when not scored. */
  funds: FundFee[];
  missing: MissingFund[];
  manualCount: number;
  headlineValue: string;
  headlineUnit: string;
  summary: string;
  reason?: string;
}

const pct2 = (n: number) => `${n.toFixed(2)}%`;

/** "low" up to the second anchor, "moderate" up to the third, otherwise "high" (the same lines the score is built on). */
export function costWord(fundSleevePct: number, anchors: readonly Anchor[]): "low" | "moderate" | "high" {
  const lowUpTo = anchors[1]?.x ?? 0.25;
  const moderateUpTo = anchors[2]?.x ?? 0.4;
  return fundSleevePct <= lowUpTo ? "low" : fundSleevePct <= moderateUpTo ? "moderate" : "high";
}

export function expenseRatio(input: ExpenseInput, settings: ExpenseSettings = DEFAULT_EXPENSE_SETTINGS): ExpenseResult {
  const { positions, cash, expenseRatios, expenseOverrides } = input;
  const totalValue = summarize(positions, cash).totalValue;

  const fundPositions = positions.filter((p) => marketValue(p) > 0 && holdingKind(p) !== "stock");
  const fundValue = fundPositions.reduce((t, p) => t + marketValue(p), 0);
  const base = { totalValue, fundValue, funds: [] as FundFee[], missing: [] as MissingFund[], manualCount: 0 };

  if (fundPositions.length === 0) {
    return {
      ...base,
      availability: "not_applicable",
      score: null,
      status: null,
      annualFee: null,
      portfolioPct: null,
      fundSleevePct: null,
      coveredValue: 0,
      coverage: null,
      headlineValue: "–",
      headlineUnit: "no funds held",
      summary: "You hold no funds, so there are no fund fees to measure.",
      reason: "Individual stocks have no fund fee. This metric applies once you hold ETFs or other funds.",
    };
  }

  const fees: Omit<FundFee, "shareOfFees" | "costliest">[] = [];
  const missing: MissingFund[] = [];
  for (const p of fundPositions) {
    const ticker = p.ticker.toUpperCase();
    const value = marketValue(p);
    const manual = expenseOverrides[ticker];
    const provider = expenseRatios[ticker]?.pct;
    const providerPct = typeof provider === "number" && Number.isFinite(provider) ? provider : null;
    const ratio = typeof manual === "number" && Number.isFinite(manual) ? manual : providerPct;
    if (ratio === null) {
      missing.push({ ticker, name: p.name, value });
      continue;
    }
    fees.push({ ticker, name: p.name, kind: holdingKind(p) === "alternative" ? "alternative" : "fund", assetClass: p.assetClass, value, ratioPct: ratio, manual: typeof manual === "number", providerPct, annualFee: (value * ratio) / 100 });
  }
  missing.sort((a, b) => b.value - a.value);

  const coveredValue = fees.reduce((t, f) => t + f.value, 0);
  const coverage = fundValue > 0 ? coveredValue / fundValue : 0;
  const manualCount = fees.filter((f) => f.manual).length;

  if (coveredValue <= 0 || coverage < settings.coverageMin) {
    return {
      ...base,
      missing,
      manualCount,
      availability: "insufficient",
      score: null,
      status: null,
      annualFee: null,
      portfolioPct: null,
      fundSleevePct: null,
      coveredValue,
      coverage,
      headlineValue: "–",
      headlineUnit: "not enough fund fee data",
      summary: `Expense data covers only ${pct2(coverage * 100)} of your fund value (at least ${pct2(settings.coverageMin * 100)} is needed), so this is not scored.`,
      reason: `Expense data covers only ${pct2(coverage * 100)} of your fund value (at least ${pct2(settings.coverageMin * 100)} is needed), so this is left out rather than guessed. You can enter a fund's expense ratio by hand.`,
    };
  }

  const annualFee = fees.reduce((t, f) => t + f.annualFee, 0);
  const fundSleevePct = (annualFee / coveredValue) * 100;
  const portfolioPct = totalValue > 0 ? (annualFee / totalValue) * 100 : 0;
  const score = interpolate(fundSleevePct, settings.fundSleeve);

  const ranked = [...fees].sort((a, b) => b.annualFee - a.annualFee || a.ticker.localeCompare(b.ticker));
  const costliestSet = new Set(ranked.slice(0, settings.highlight).map((f) => f.ticker));
  const funds: FundFee[] = ranked.map((f) => ({ ...f, shareOfFees: annualFee > 0 ? f.annualFee / annualFee : 0, costliest: costliestSet.has(f.ticker) }));

  return {
    ...base,
    funds,
    missing,
    manualCount,
    availability: "ok",
    score,
    status: statusFor(score, STATUS_THRESHOLDS),
    annualFee,
    portfolioPct,
    fundSleevePct,
    coveredValue,
    coverage,
    headlineValue: formatCurrency(annualFee),
    headlineUnit: `per year in fund fees · ${pct2(portfolioPct)} of your portfolio`,
    summary: `Your funds charge about ${pct2(fundSleevePct)} a year on average, which is ${costWord(fundSleevePct, settings.fundSleeve)}.`,
  };
}

export type FundSortKey = "fund" | "value" | "ratio" | "fee" | "share";
export type SortDirection = "desc" | "asc";

/** The direction a column starts in when it is clicked: text A to Z, numbers highest first. */
export const firstDirection = (key: FundSortKey): SortDirection => (key === "fund" ? "asc" : "desc");

/**
 * The fund list in the order the visitor picked (the table's column headings). Ties are broken by ticker, so the order never jumps around.
 * Returns a new list; the result's own `funds` order (biggest dollar fee first) is left alone.
 */
export function sortFunds(funds: readonly FundFee[], key: FundSortKey, dir: SortDirection): FundFee[] {
  const pick = (f: FundFee): number | string => (key === "fund" ? f.ticker : key === "value" ? f.value : key === "ratio" ? f.ratioPct : key === "fee" ? f.annualFee : f.shareOfFees);
  const sign = dir === "asc" ? 1 : -1;
  return [...funds].sort((a, b) => {
    const x = pick(a);
    const y = pick(b);
    const c = typeof x === "string" && typeof y === "string" ? x.localeCompare(y) : (x as number) - (y as number);
    return c !== 0 ? sign * c : a.ticker.localeCompare(b.ticker);
  });
}

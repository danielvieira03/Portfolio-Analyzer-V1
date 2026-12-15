// Portfolio Health: Income Dependence. Pure: no network, no browser, no AI. It reuses the Income tab's own numbers (`portfolioIncome`),
// so the two tabs can never disagree: each holding's expected annual income is its dividend per share times its shares, pre-tax, with no
// reinvestment, and cash interest is not counted.
//
// The metric is the share of the total annual income that comes from the 3 biggest income-producing holdings. Portfolio yield and total
// income are shown for information only (a high yield is not "good" and a low one is not "bad").
//
// Funds are not penalised for being funds: an ETF or bond fund is one income payer like any stock, scored on how much of your income it
// provides, not on being a fund.
//
// Fairness: with 3 or fewer income payers the top-3 share is 100% by construction, so it is NOT scored (it is shown as "income comes from
// only N holdings" and left out of the overall score). With no payers there is nothing to measure. A holding whose dividend is not known
// yet is left out and listed, never guessed.

import { INCOME, STATUS_THRESHOLDS } from "@/config/health";
import { portfolioIncome } from "@/lib/portfolio/income";
import type { HoldingClass, Position } from "@/lib/portfolio/types";
import { interpolate, statusFor, type Anchor, type MetricAvailability, type Status } from "./scoring";

export interface IncomeSettings {
  /** Score from the share (percent) of income that comes from the top holdings. */
  top3Share: readonly Anchor[];
  /** How many of the biggest payers are counted. */
  topN: number;
  /** Flag when the top holdings give MORE than this share (percent). */
  flagAboveShare: number;
  /** At least this many income payers are needed to score it. */
  minPayersToScore: number;
}

export const DEFAULT_INCOME_SETTINGS: IncomeSettings = {
  top3Share: INCOME.top3Share,
  topN: INCOME.topN,
  flagAboveShare: INCOME.flagAboveShare,
  minPayersToScore: INCOME.minPayersToScore,
};

export interface PayerRow {
  ticker: string;
  name: string;
  category: HoldingClass;
  /** Expected annual income in dollars. */
  annual: number;
  /** Fraction of the portfolio's total annual income. */
  shareOfIncome: number;
  /** Market value of the holding, and its yield (annual income / value). */
  value: number;
  yield: number;
}

export type IncomeFlag = "dependence" | "few_payers";

export interface IncomeDependenceResult {
  availability: MetricAvailability;
  score: number | null;
  status: Status | null;
  /** Share (percent) of the annual income from the top holdings; null when there are no payers. For 3 or fewer payers it is 100 but not scored. */
  topSharePct: number | null;
  /** Every holding that pays income, biggest first (ties by ticker), and the biggest `topN` of them. */
  payers: PayerRow[];
  topPayers: PayerRow[];
  payerCount: number;
  holdingCount: number;
  /** Expected annual income in dollars (what the Income tab shows), the same per month, and the portfolio yield (fraction), for information. */
  totalAnnual: number;
  monthly: number;
  portfolioYield: number | null;
  /** Holdings with no dividend data yet: left out of the income and listed. */
  unavailable: { ticker: string; name: string }[];
  /** "dependence" = the top holdings give more than the flag share; "few_payers" = income comes from so few holdings that the share is not scored. */
  flag: IncomeFlag | null;
  /** What to show in the card's header strip for the flag. */
  flagLabel: string | null;
  headlineValue: string;
  headlineUnit: string;
  summary: string;
  reason?: string;
}

export interface IncomeDependenceInput {
  positions: Position[];
  cash: number;
}

const pct0 = (n: number) => `${Math.round(n)}%`;

export function incomeDependence(input: IncomeDependenceInput, settings: IncomeSettings = DEFAULT_INCOME_SETTINGS): IncomeDependenceResult {
  const income = portfolioIncome(input.positions, input.cash);
  const totalAnnual = income.total.expected;

  const payers: PayerRow[] = income.categories
    .flatMap((c) => c.contributors.map((h) => ({ ticker: h.ticker, name: h.name, category: c.category, annual: h.annual, shareOfIncome: totalAnnual > 0 ? h.annual / totalAnnual : 0, value: h.value, yield: h.yield })))
    .sort((a, b) => b.annual - a.annual || a.ticker.localeCompare(b.ticker));
  const topPayers = payers.slice(0, settings.topN);
  const topSum = topPayers.reduce((t, p) => t + p.annual, 0);
  const topSharePct = totalAnnual > 0 ? (topSum / totalAnnual) * 100 : null;

  const base = {
    payers,
    topPayers,
    payerCount: payers.length,
    holdingCount: income.holdingCount,
    totalAnnual,
    monthly: income.monthly,
    portfolioYield: income.yield,
    unavailable: income.unavailable,
  };

  // Nothing pays income: either none of them do (a friendly empty state), or we cannot tell yet because dividends are unknown.
  if (payers.length === 0) {
    const unknown = income.unavailable.length > 0;
    return {
      ...base,
      availability: unknown ? "insufficient" : "not_applicable",
      score: null,
      status: null,
      topSharePct: null,
      flag: null,
      flagLabel: null,
      headlineValue: "–",
      headlineUnit: unknown ? "dividend data not available yet" : "no income-paying holdings",
      summary: unknown
        ? "Dividend data is not available yet for your holdings, so income dependence cannot be measured."
        : "None of your holdings pay income, so there is nothing to measure here.",
      reason: unknown
        ? `Dividend data is missing for ${income.unavailable.map((u) => u.ticker).join(", ")}. It fills in at the next price refresh; it is never guessed.`
        : "Income dependence applies once you hold stocks or funds that pay dividends or distributions.",
    };
  }

  // Too few payers for a top-3 share to mean anything (it would be 100% by construction): shown, flagged, not scored.
  if (payers.length < settings.minPayersToScore) {
    const n = payers.length;
    return {
      ...base,
      availability: "not_applicable",
      score: null,
      status: null,
      topSharePct,
      flag: "few_payers",
      flagLabel: `Income from only ${n} ${n === 1 ? "holding" : "holdings"}`,
      headlineValue: String(n),
      headlineUnit: `income-paying ${n === 1 ? "holding" : "holdings"} · too few to score`,
      summary: `Your income comes from only ${n} ${n === 1 ? "holding" : "holdings"}, so the share from your top ${settings.topN} would always be 100% and is not scored.`,
      reason: `With ${settings.minPayersToScore - 1} or fewer income-paying holdings the top-${settings.topN} share is 100% by construction, so it is left out of your score. It is shown here for information.`,
    };
  }

  const share = topSharePct ?? 0;
  const score = interpolate(share, settings.top3Share);
  const dependent = share > settings.flagAboveShare;
  return {
    ...base,
    availability: "ok",
    score,
    status: statusFor(score, STATUS_THRESHOLDS),
    topSharePct: share,
    flag: dependent ? "dependence" : null,
    flagLabel: dependent ? "Potential income dependence" : null,
    headlineValue: pct0(share),
    headlineUnit: `of income from your top ${settings.topN} income payers`,
    summary: incomeSummary(share, settings),
  };
}

/** One plain-English sentence by rule, from how concentrated the income is. */
export function incomeSummary(topSharePct: number, settings: IncomeSettings): string {
  const n = settings.topN;
  const wellSpreadUpTo = settings.top3Share[0]?.x ?? 40;
  if (topSharePct <= wellSpreadUpTo) return "Your income is well spread across your holdings.";
  if (topSharePct <= settings.flagAboveShare) return `A fair share of your income comes from your top ${n} holdings, but not most of it.`;
  if (topSharePct <= (settings.top3Share[2]?.x ?? 65)) return `More than half of your income comes from just ${n} holdings.`;
  return `Most of your income comes from just ${n} holdings.`;
}

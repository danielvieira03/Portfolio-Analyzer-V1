// Portfolio Health: the overall score, its one-line summary and the key takeaways. Pure: no network, no browser, no AI; the words come from
// fixed rules. It runs the four metrics with the visitor's settings, then combines the ones that have a score: a metric with no score
// (not applicable, or too little data) is left out and the other weights are re-normalised, never counted as 0 or 100.

import { STATUS_THRESHOLDS } from "@/config/health";
import type { PortfolioDoc } from "@/lib/portfolio/ledger";
import type { Sector } from "@/lib/portfolio/sectors";
import { equityBeta, type BetaResult } from "./beta";
import { diversification, type DiversificationResult } from "./diversification";
import { expenseRatio, type ExpenseResult } from "./expense";
import { incomeDependence, type IncomeDependenceResult } from "./income-concentration";
import { resolveHealthSettings, METRIC_IDS, type MetricId, type ResolvedHealthSettings } from "./settings";
import { roundScore, statusFor, weightedAverage, type MetricAvailability, type Status } from "./scoring";

export const METRIC_TITLE: Record<MetricId, string> = {
  diversification: "Diversification & Concentration",
  beta: "Equity Beta vs Market",
  income: "Income Dependence",
  expense: "Expense Ratio",
};

export interface MetricPart {
  id: MetricId;
  title: string;
  score: number | null;
  availability: MetricAvailability;
  /** The weight the visitor's settings give it (percent), and the weight it actually carries once the metrics without a score are left out (0 when left out). */
  weight: number;
  effectiveWeight: number;
}

export interface Takeaway {
  cardId: MetricId;
  cardTitle: string;
  label: string;
  valueText: string;
  score: number;
  status: Status;
}

export interface HealthReport {
  settings: ResolvedHealthSettings;
  diversification: DiversificationResult;
  beta: BetaResult;
  income: IncomeDependenceResult;
  expense: ExpenseResult;
  parts: MetricPart[];
  /** 0-100, or null when no metric has a score. */
  overall: number | null;
  status: Status | null;
  summary: string;
  /** The (up to 3) lowest sub-scores across the four metrics, lowest first. */
  takeaways: Takeaway[];
  /** Metrics left out of the overall score, with the reason, in plain English. */
  leftOut: { id: MetricId; title: string; reason: string }[];
}

export interface HealthInput {
  doc: Pick<PortfolioDoc, "holdings" | "cash" | "etfBreakdowns" | "betas" | "expenseRatios" | "expenseOverrides" | "healthSettings">;
  /** The S&P 500 sector weights in percent. */
  benchmark: Record<Sector, number>;
  now: Date;
}

const pct1 = (n: number) => `${n.toFixed(1)}%`;

export function healthReport({ doc, benchmark, now }: HealthInput): HealthReport {
  const settings = resolveHealthSettings(doc.healthSettings);
  const { holdings: positions, cash } = doc;
  const div = diversification({ positions, cash, etfBreakdowns: doc.etfBreakdowns, benchmark }, settings.diversification);
  const beta = equityBeta({ positions, betas: doc.betas, target: settings.targetBeta, now }, settings.beta);
  const income = incomeDependence({ positions, cash }, settings.income);
  const expense = expenseRatio({ positions, cash, expenseRatios: doc.expenseRatios, expenseOverrides: doc.expenseOverrides }, settings.expense);

  const scores: Record<MetricId, { score: number | null; availability: MetricAvailability; reason: string }> = {
    diversification: { score: div.score, availability: div.availability, reason: div.insufficientReason ?? "not enough data" },
    beta: { score: beta.score, availability: beta.availability, reason: beta.reason ?? "not enough data" },
    income: { score: income.score, availability: income.availability, reason: income.reason ?? income.summary },
    expense: { score: expense.score, availability: expense.availability, reason: expense.reason ?? expense.summary },
  };

  const avg = weightedAverage(METRIC_IDS.map((id) => ({ id, score: scores[id].score, weight: settings.weights[id] })));
  const used = new Map(avg.used.map((u) => [u.id, u.weight]));
  const parts: MetricPart[] = METRIC_IDS.map((id) => ({
    id,
    title: METRIC_TITLE[id],
    score: scores[id].score,
    availability: scores[id].availability,
    weight: settings.weights[id],
    effectiveWeight: used.get(id) ?? 0,
  }));
  const leftOut = parts
    .filter((p) => p.effectiveWeight === 0)
    .map((p) => ({
      id: p.id,
      title: p.title,
      reason: p.score === null ? scores[p.id].reason : "its weight is set to 0",
    }));

  const overall = avg.score;
  return {
    settings,
    diversification: div,
    beta,
    income,
    expense,
    parts,
    overall,
    status: overall === null ? null : statusFor(overall, STATUS_THRESHOLDS),
    summary: overallSummary(parts),
    takeaways: keyTakeaways(div, beta, income, expense),
    leftOut,
  };
}

/** One plain-English sentence by rule: the strongest and the weakest metric that have a score (the rating word is shown beside the score, so it is not repeated). */
export function overallSummary(parts: readonly MetricPart[]): string {
  const scored = parts.filter((p) => p.score !== null && p.effectiveWeight > 0) as (MetricPart & { score: number })[];
  if (scored.length === 0) return "There is not enough data to score your portfolio yet.";
  if (scored.length === 1) return `Based on ${scored[0].title} only: the other metrics have no score yet.`;
  const sorted = [...scored].sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  const strongest = sorted[0];
  const weakest = sorted[sorted.length - 1];
  if (roundScore(strongest.score) === roundScore(weakest.score)) return `Every area scores about the same (${roundScore(weakest.score)}).`;
  if (statusFor(weakest.score, STATUS_THRESHOLDS) === "good") {
    return `Every area is strong: ${strongest.title} is highest (${roundScore(strongest.score)}) and ${weakest.title} is lowest (${roundScore(weakest.score)}).`;
  }
  return `${strongest.title} is your strongest area (${roundScore(strongest.score)}), and ${weakest.title} needs the most attention (${roundScore(weakest.score)}).`;
}

/** The lowest sub-scores across the four metrics (up to `count`), lowest first. Ties are broken by card order, then label, so the list never jumps around. */
export function keyTakeaways(div: DiversificationResult, beta: BetaResult, income: IncomeDependenceResult, expense: ExpenseResult, count = 3): Takeaway[] {
  const all: Omit<Takeaway, "status">[] = [];
  for (const c of div.components) {
    if (c.score !== null) all.push({ cardId: "diversification", cardTitle: METRIC_TITLE.diversification, label: c.label, valueText: c.valueText, score: c.score });
  }
  if (beta.score !== null && beta.deviation !== null) {
    all.push({ cardId: "beta", cardTitle: METRIC_TITLE.beta, label: `Distance from your target beta (${beta.targetBeta.toFixed(2)})`, valueText: beta.deviation.toFixed(2), score: beta.score });
  }
  if (income.score !== null && income.topSharePct !== null) {
    all.push({ cardId: "income", cardTitle: METRIC_TITLE.income, label: "Top 3 income payers, share of annual income", valueText: pct1(income.topSharePct), score: income.score });
  }
  if (expense.score !== null && expense.fundSleevePct !== null) {
    all.push({ cardId: "expense", cardTitle: METRIC_TITLE.expense, label: "Fund-level expense ratio (fund holdings only)", valueText: `${expense.fundSleevePct.toFixed(2)}%`, score: expense.score });
  }
  const order = (id: MetricId) => METRIC_IDS.indexOf(id);
  return all
    .sort((a, b) => a.score - b.score || order(a.cardId) - order(b.cardId) || a.label.localeCompare(b.label))
    .slice(0, count)
    .map((t) => ({ ...t, status: statusFor(t.score, STATUS_THRESHOLDS) }));
}

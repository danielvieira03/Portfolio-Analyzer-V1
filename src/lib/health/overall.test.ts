import { describe, expect, it } from "vitest";
import { SP500_SECTOR_WEIGHTS } from "@/config/sp500-sectors";
import type { HoldingClass, Position } from "@/lib/portfolio/types";
import { healthReport, keyTakeaways, overallSummary, type MetricPart } from "./overall";

const NOW = new Date("2026-12-10T12:00:00Z");
const fresh = "2026-12-08T12:00:00.000Z";

const part = (id: MetricPart["id"], score: number | null, weight = 25, effectiveWeight = score === null ? 0 : weight): MetricPart => ({
  id,
  title: { diversification: "Diversification & Concentration", beta: "Equity Beta vs Market", income: "Income Dependence", expense: "Expense Ratio" }[id],
  score,
  availability: score === null ? "not_applicable" : "ok",
  weight,
  effectiveWeight,
});

describe("overallSummary (fixed rules)", () => {
  it("names the strongest and the weakest metric", () => {
    const s = overallSummary([part("diversification", 99, 40), part("beta", 92, 25), part("income", 69, 20), part("expense", 40, 15)]);
    expect(s).toBe("Diversification & Concentration is your strongest area (99), and Expense Ratio needs the most attention (40).");
  });
  it("when even the weakest is strong, says every area is strong", () => {
    expect(overallSummary([part("diversification", 99, 40), part("beta", 92, 25), part("income", 80, 20), part("expense", 88, 15)])).toBe(
      "Every area is strong: Diversification & Concentration is highest (99) and Income Dependence is lowest (80).",
    );
  });
  it("leaves out metrics with no score, and says so when only one is left", () => {
    expect(overallSummary([part("diversification", 60, 40), part("beta", null), part("income", null), part("expense", null)])).toBe("Based on Diversification & Concentration only: the other metrics have no score yet.");
  });
  it("nothing scored: says there is not enough data (never a score)", () => {
    expect(overallSummary([part("diversification", null), part("beta", null), part("income", null), part("expense", null)])).toBe("There is not enough data to score your portfolio yet.");
  });
  it("equal scores are not split into a 'strongest' and a 'weakest'", () => {
    expect(overallSummary([part("diversification", 50), part("beta", 50)])).toBe("Every area scores about the same (50).");
  });
  it("a metric left out by a weight of 0 is not named", () => {
    expect(overallSummary([part("diversification", 90, 0, 0), part("beta", 60, 100, 100), part("income", 30, 0, 0)])).toBe("Based on Equity Beta vs Market only: the other metrics have no score yet.");
  });
});

// A small portfolio with data for all four metrics.
const stock = (ticker: string, value: number, dividend: number, sector = "Information Technology"): Position => ({
  id: ticker, ticker, name: `${ticker} Co`, assetClass: "Equities", sector, subtype: null, shares: 1, costBasisPerShare: value, currentPrice: value, dividend,
});
const fund = (ticker: string, value: number, dividend: number): Position => ({
  id: ticker, ticker, name: `${ticker} Fund`, assetClass: "Fixed Income" as HoldingClass, sector: null, subtype: null, shares: 1, costBasisPerShare: value, currentPrice: value, dividend,
});
const holdings = [stock("A", 2000, 40), stock("B", 2000, 30, "Financials"), stock("C", 2000, 20, "Health Care"), stock("D", 2000, 10, "Energy"), fund("BND", 2000, 100)];
const baseDoc = {
  holdings,
  cash: 0,
  etfBreakdowns: {},
  betas: { A: { beta: 1.1, checkedAt: fresh }, B: { beta: 1, checkedAt: fresh }, C: { beta: 0.9, checkedAt: fresh }, D: { beta: 1, checkedAt: fresh } },
  expenseRatios: { BND: { pct: 0.03, checkedAt: fresh } },
  expenseOverrides: {},
  healthSettings: {},
};

describe("healthReport", () => {
  it("the overall score is the weighted average of the four metric scores (40/25/20/15)", () => {
    const r = healthReport({ doc: baseDoc, benchmark: SP500_SECTOR_WEIGHTS, now: NOW });
    const [d, b, i, e] = r.parts.map((p) => p.score as number);
    expect(r.parts.every((p) => p.score !== null)).toBe(true);
    expect(r.overall).toBeCloseTo((d * 40 + b * 25 + i * 20 + e * 15) / 100, 8);
    expect(r.parts.map((p) => p.effectiveWeight)).toEqual([40, 25, 20, 15]);
    expect(r.leftOut).toEqual([]);
  });

  it("the visitor's weights change the overall score (and only through the weights)", () => {
    const even = healthReport({ doc: { ...baseDoc, healthSettings: { weights: { diversification: 25, beta: 25, income: 25, expense: 25 } } }, benchmark: SP500_SECTOR_WEIGHTS, now: NOW });
    const [d, b, i, e] = even.parts.map((p) => p.score as number);
    expect(even.overall).toBeCloseTo((d + b + i + e) / 4, 8);
    expect(even.settings.customised).toBe(true);
  });

  it("a metric with no score is left out and the weights are re-normalised (never counted as 0 or 100)", () => {
    const noFunds = { ...baseDoc, holdings: holdings.slice(0, 4) }; // Expense Ratio does not apply
    const r = healthReport({ doc: noFunds, benchmark: SP500_SECTOR_WEIGHTS, now: NOW });
    expect(r.parts.find((p) => p.id === "expense")).toMatchObject({ score: null, effectiveWeight: 0 });
    expect(r.parts.map((p) => p.effectiveWeight).reduce((t, w) => t + w, 0)).toBeCloseTo(100, 8);
    expect(r.leftOut.map((l) => l.id)).toContain("expense");
    const scored = r.parts.filter((p) => p.score !== null);
    const total = scored.reduce((t, p) => t + p.weight, 0);
    expect(r.overall).toBeCloseTo(scored.reduce((t, p) => t + (p.score as number) * p.weight, 0) / total, 8);
  });

  it("changing an anchor changes that metric's score (the visitor's thresholds are used everywhere)", () => {
    // The top 3 payers give 170 of 200 = 85% of the income: 0 with the built-in anchors, 75 with these (halfway from 80 to 90, between scores 100 and 50).
    const loose = healthReport({ doc: { ...baseDoc, healthSettings: { anchors: { income: [{ x: 80, score: 100 }, { x: 90, score: 50 }, { x: 95, score: 25 }, { x: 100, score: 0 }] } } }, benchmark: SP500_SECTOR_WEIGHTS, now: NOW });
    const normal = healthReport({ doc: baseDoc, benchmark: SP500_SECTOR_WEIGHTS, now: NOW });
    expect(normal.income.score).toBe(0);
    expect(loose.income.score).toBeCloseTo(75, 8); // 85% is halfway between 80 (100) and 90 (50)... = 75
  });

  it("a different target beta is used", () => {
    const r = healthReport({ doc: { ...baseDoc, healthSettings: { targetBeta: 0.7 } }, benchmark: SP500_SECTOR_WEIGHTS, now: NOW });
    expect(r.beta.targetBeta).toBe(0.7);
  });
});

describe("keyTakeaways", () => {
  it("lists the lowest sub-scores across all four metrics, lowest first, at most 3", () => {
    const r = healthReport({ doc: baseDoc, benchmark: SP500_SECTOR_WEIGHTS, now: NOW });
    const t = keyTakeaways(r.diversification, r.beta, r.income, r.expense);
    expect(t.length).toBeLessThanOrEqual(3);
    expect(t.map((x) => x.score)).toEqual([...t.map((x) => x.score)].sort((a, b) => a - b));
    const everyScore = [...r.diversification.components.filter((c) => c.score !== null).map((c) => c.score as number), r.beta.score!, r.income.score!, r.expense.score!];
    expect(t[0].score).toBe(Math.min(...everyScore));
  });
  it("a metric or component with no score never appears (no zeros for missing data)", () => {
    const noFunds = healthReport({ doc: { ...baseDoc, holdings: holdings.slice(0, 4) }, benchmark: SP500_SECTOR_WEIGHTS, now: NOW });
    const t = keyTakeaways(noFunds.diversification, noFunds.beta, noFunds.income, noFunds.expense, 20);
    expect(t.some((x) => x.cardId === "expense")).toBe(false);
  });
});

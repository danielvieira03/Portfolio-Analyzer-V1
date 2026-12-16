import { describe, expect, it } from "vitest";
import { equityBeta } from "@/lib/health/beta";
import { expenseRatio } from "@/lib/health/expense";
import { incomeDependence } from "@/lib/health/income-concentration";
import { diversification } from "@/lib/health/diversification";
import { healthReport } from "@/lib/health/overall";
import { FALLBACK_BENCHMARK } from "@/lib/market/benchmark";
import { allocationByClass, compareSectors, summarize } from "@/lib/portfolio/calc";
import { countryExposure } from "@/lib/portfolio/country-exposure";
import { portfolioIncome } from "@/lib/portfolio/income";
import { bondDurations, demoDoc, emptyDoc, type PortfolioDoc } from "@/lib/portfolio/ledger";
import { displayScore, portfolioRisk, riskLabel } from "@/lib/portfolio/risk";
import type { Position } from "@/lib/portfolio/types";
import { buildPortfolioSnapshot, snapshotText } from "./snapshot";

const stock = (n: number, o: Partial<Position> = {}): Position => ({
  id: `s${n}`, ticker: `S${n}`, name: `Stock ${n}`, assetClass: "Equities", sector: "Energy", subtype: null, shares: 10, costBasisPerShare: 90, currentPrice: 100, dividend: 1, ...o,
});
const docWith = (holdings: Position[], cash = 0): PortfolioDoc => ({ ...emptyDoc(), holdings, cash });

describe("buildPortfolioSnapshot", () => {
  it("is null for an empty portfolio (the chat asks the visitor to add holdings)", () => {
    expect(buildPortfolioSnapshot(emptyDoc())).toBeNull();
    expect(snapshotText(emptyDoc())).toBeNull();
    expect(buildPortfolioSnapshot(docWith([], 5000))).toBeNull();
  });

  it("uses the numbers the shared functions give, not its own", () => {
    for (const id of ["conservative", "global", "growth"] as const) {
      const doc = demoDoc(id);
      const snap = buildPortfolioSnapshot(doc)!;
      const summary = summarize(doc.holdings, doc.cash);
      const risk = portfolioRisk(doc.holdings, doc.cash, doc.etfBreakdowns, bondDurations(doc));
      const income = portfolioIncome(doc.holdings, doc.cash);

      expect(snap.totals.portfolioValue).toBeCloseTo(summary.totalValue, 2);
      expect(snap.totals.holdingCount).toBe(doc.holdings.length);
      expect(snap.risk.scoreOutOf5).toBe(displayScore(risk.score!));
      expect(snap.risk.riskType).toBe(riskLabel(risk.score!));
      expect(snap.income.expectedAnnual).toBeCloseTo(income.total.expected, 2);
      expect(snap.income.lowAnnual).toBeCloseTo(income.total.low, 2);
      expect(snap.income.highAnnual).toBeCloseTo(income.total.high, 2);
      expect(snap.allocationByAssetClass.map((s) => s.assetClass)).toEqual(allocationByClass(doc.holdings, doc.cash).map((s) => s.assetClass));
      const health = diversification({ positions: doc.holdings, cash: doc.cash, etfBreakdowns: doc.etfBreakdowns, benchmark: FALLBACK_BENCHMARK.weights });
      expect(snap.portfolioHealth.diversification.scoreOutOf100).toBe(health.score === null ? null : Math.round(health.score));
      expect(snap.portfolioHealth.diversification.positions).toEqual(health.counts);
      expect(snap.portfolioHealth.diversification.components.map((c) => c.component)).toEqual(health.components.map((c) => c.name));
      const sectors = compareSectors(doc.holdings, FALLBACK_BENCHMARK.weights, doc.etfBreakdowns);
      expect(snap.sectorsVsSp500.rows).toHaveLength(sectors.length);
      expect(snap.sectorsVsSp500.rows[0].sp500Pct).toBeCloseTo(sectors[0].benchmark * 100, 1);
    }
  });

  it("lists holdings biggest first with weights that include cash", () => {
    const snap = buildPortfolioSnapshot(docWith([stock(1, { shares: 1 }), stock(2, { shares: 9 })], 1000))!;
    expect(snap.holdings.map((h) => h.ticker)).toEqual(["S2", "S1"]);
    expect(snap.holdings[0].value).toBe(900);
    expect(snap.holdings[0].weightPct).toBe(45); // 900 of 2,000 (1,000 of it cash)
    expect(snap.smallerHoldings).toBeNull();
  });

  it("lists the biggest 40 holdings and sums the rest", () => {
    const many = Array.from({ length: 45 }, (_, i) => stock(i, { shares: 100 - i }));
    const snap = buildPortfolioSnapshot(docWith(many))!;
    expect(snap.holdings).toHaveLength(40);
    expect(snap.smallerHoldings?.count).toBe(5);
    expect(snap.totals.holdingCount).toBe(45);
  });

  it("says what is missing instead of guessing", () => {
    const snap = buildPortfolioSnapshot(docWith([stock(1, { sector: null }), stock(2, { dividend: null }), { ...stock(3), assetClass: "Fixed Income", sector: null, ticker: "ZZBOND" }]))!;
    expect(snap.risk.missingSector).toEqual(["S1"]);
    expect(snap.risk.missingDuration).toEqual(["ZZBOND"]);
    expect(snap.bondDuration.averageYears).toBeNull();
    const notes = snap.dataNotes.join(" ");
    expect(notes).toContain("No sector data for: S1");
    expect(notes).toContain("No duration for: ZZBOND");
    expect(notes).toContain("Income not available yet for: S2");
  });

  it("compares against the benchmark it is given (and says as of when)", () => {
    const fresh = { asOf: "2030-01-02", weights: { ...FALLBACK_BENCHMARK.weights, "Information Technology": 50, Financials: 0.5 } };
    const snap = buildPortfolioSnapshot(demoDoc("global"), fresh)!;
    expect(snap.sectorsVsSp500.benchmarkAsOf).toBe("2030-01-02");
    expect(snap.sectorsVsSp500.rows.find((r) => r.sector === "Information Technology")!.sp500Pct).toBe(50);
    expect(buildPortfolioSnapshot(demoDoc("global"))!.sectorsVsSp500.benchmarkAsOf).toBe(FALLBACK_BENCHMARK.asOf);
  });

  it("includes the diversification health score, and says why a part is not scored instead of guessing", () => {
    const noData = buildPortfolioSnapshot(docWith([{ ...stock(1), assetClass: "Fixed Income", sector: null, ticker: "ZZBOND" }]))!.portfolioHealth.diversification;
    expect(noData.scoreOutOf100).toBeNull();
    expect(noData.rating).toBeNull();
    expect(noData.components.every((c) => !c.scored && c.scoreOutOf100 === null && typeof c.whyNotScored === "string")).toBe(true);

    // A fund with no sector weights is listed in the data notes (it is left out of the sector check).
    const fund = buildPortfolioSnapshot(docWith([stock(1, { sector: "Financials" }), { ...stock(2), ticker: "MYSTERY", sector: "Diversified" }]))!;
    expect(fund.dataNotes.join(" ")).toContain("No sector weights for equity funds: MYSTERY");
  });

  it("includes the equity beta with its target, coverage and what is missing, using the shared calculation", () => {
    const doc: PortfolioDoc = {
      ...docWith([stock(1, { shares: 6, sector: "Financials" }), stock(2, { shares: 4, sector: "Health Care" }), stock(3, { shares: 1, sector: "Energy" })]),
      betas: { S1: { beta: 1.2, checkedAt: "2026-12-08T12:00:00.000Z" }, S2: { beta: 0.8, checkedAt: "2026-12-08T12:00:00.000Z" } },
      healthSettings: { targetBeta: 0.7 },
    };
    const snap = buildPortfolioSnapshot(doc)!.portfolioHealth.equityBeta;
    const direct = equityBeta({ positions: doc.holdings, betas: doc.betas, target: 0.7, now: new Date() });
    expect(snap.portfolioBeta).toBeCloseTo(direct.portfolioBeta!, 2);
    expect(snap.targetBeta).toBe(0.7);
    expect(snap.scoreOutOf100).toBe(Math.round(direct.score!));
    expect(snap.holdingsWithoutBeta).toEqual(["S3"]); // no beta: left out, listed, never guessed
    expect(snap.dataCoveragePct).toBeCloseTo(direct.coverage! * 100, 0);
    expect(snap.topContributors[0].ticker).toBe("S1");
    expect(snap.ifMarketMoves).toHaveLength(4);
    expect(buildPortfolioSnapshot(doc)!.dataNotes.join(" ")).toContain("No beta for equity holdings: S3");
  });

  it("includes the expense ratio (annual fee, both percentages, costliest funds, funds with no data) using the shared calculation", () => {
    const etf = (n: number, shares: number): Position => ({ ...stock(n, { shares }), sector: "Diversified", ticker: `F${n}` });
    const doc: PortfolioDoc = {
      ...docWith([etf(1, 100), etf(2, 50), etf(3, 10), stock(4, { shares: 50 })], 500),
      expenseRatios: { F1: { pct: 0.1, checkedAt: "2026-12-08T12:00:00.000Z" }, F2: { pct: 0.5, checkedAt: "2026-12-08T12:00:00.000Z" } },
      expenseOverrides: { F2: 0.4 },
    };
    const snap = buildPortfolioSnapshot(doc)!.portfolioHealth.expenseRatio;
    const direct = expenseRatio({ positions: doc.holdings, cash: doc.cash, expenseRatios: doc.expenseRatios, expenseOverrides: doc.expenseOverrides });
    expect(snap.annualFeeDollars).toBeCloseTo(direct.annualFee!, 2);
    expect(snap.fundSleeveExpenseRatioPct).toBeCloseTo(direct.fundSleevePct!, 3);
    expect(snap.portfolioExpenseRatioPct).toBeCloseTo(direct.portfolioPct!, 3);
    expect(snap.scoreOutOf100).toBe(Math.round(direct.score!));
    expect(snap.fundsWithoutExpenseRatio).toEqual(["F3"]); // no ratio: left out, listed, never counted as free
    expect(snap.costliestFunds.find((f) => f.ticker === "F2")?.typedInByVisitor).toBe(true); // the visitor's 0.4% replaced the provider's 0.5%
    expect(snap.costliestFunds.find((f) => f.ticker === "F2")?.expenseRatioPct).toBe(0.4);
    expect(buildPortfolioSnapshot(doc)!.dataNotes.join(" ")).toContain("No expense ratio for funds: F3");
  });

  it("includes income dependence (top-3 share, flag, top payers) using the shared calculation", () => {
    // five payers: 400, 300, 200, 60, 40 dollars a year -> the top 3 give 90% of the income
    const holdings = [400, 300, 200, 60, 40].map((a, i) => stock(i + 1, { shares: 100, dividend: a / 100 }));
    const doc = docWith(holdings);
    const snap = buildPortfolioSnapshot(doc)!.portfolioHealth.incomeDependence;
    const direct = incomeDependence({ positions: doc.holdings, cash: doc.cash });
    expect(snap.top3ShareOfIncomePct).toBeCloseTo(direct.topSharePct!, 1);
    expect(snap.top3ShareOfIncomePct).toBeCloseTo(90, 1);
    expect(snap.scoreOutOf100).toBe(Math.round(direct.score!));
    expect(snap.flag).toBe("Potential income dependence");
    expect(snap.incomePayingHoldings).toBe(5);
    expect(snap.top3Payers.map((p) => p.ticker)).toEqual(["S1", "S2", "S3"]);
    expect(snap.top3Payers[0].shareOfIncomePct).toBe(40);
  });

  it("says income dependence is not scored with 3 or fewer payers, no payers, or no dividend data (never guessed)", () => {
    const few = buildPortfolioSnapshot(docWith([stock(1, { dividend: 1 }), stock(2, { dividend: 2 })]))!.portfolioHealth.incomeDependence;
    expect(few.scoreOutOf100).toBeNull();
    expect(few.top3ShareOfIncomePct).toBeNull(); // 100% by construction, so not reported as a result
    expect(few.flag).toBe("Income from only 2 holdings");
    expect(few.incomePayingHoldings).toBe(2);
    const none = buildPortfolioSnapshot(docWith([stock(3, { dividend: 0 })]))!.portfolioHealth.incomeDependence;
    expect(none.scoreOutOf100).toBeNull();
    expect(none.incomePayingHoldings).toBe(0);
    const unknown = buildPortfolioSnapshot(docWith([stock(4, { dividend: null })]))!.portfolioHealth.incomeDependence;
    expect(unknown.scoreOutOf100).toBeNull();
    expect(unknown.holdingsWithoutDividendData).toEqual(["S4"]);
    expect(typeof unknown.notScoredBecause).toBe("string");
  });

  it("says the expense ratio is not scored when there are no funds or too little data", () => {
    const noFunds = buildPortfolioSnapshot(docWith([stock(1)]))!.portfolioHealth.expenseRatio;
    expect(noFunds.scoreOutOf100).toBeNull();
    expect(noFunds.annualFeeDollars).toBeNull();
    expect(typeof noFunds.notScoredBecause).toBe("string");
    const noData = buildPortfolioSnapshot(docWith([{ ...stock(2), sector: "Diversified", ticker: "NOFEE" }]))!.portfolioHealth.expenseRatio;
    expect(noData.scoreOutOf100).toBeNull();
    expect(noData.dataCoveragePct).toBe(0);
    expect(noData.fundsWithoutExpenseRatio).toEqual(["NOFEE"]);
  });

  it("says beta is not scored when there is too little data (no guessed number)", () => {
    const snap = buildPortfolioSnapshot(docWith([stock(1)]))!.portfolioHealth.equityBeta; // no betas saved at all
    expect(snap.portfolioBeta).toBeNull();
    expect(snap.scoreOutOf100).toBeNull();
    expect(snap.rating).toBeNull();
    expect(typeof snap.notScoredBecause).toBe("string");
    expect(snap.targetBeta).toBe(1); // the default target
    expect(snap.ifMarketMoves).toEqual([]);
  });

  it("scores diversification against the benchmark it is given", () => {
    const doc = docWith([stock(1, { sector: "Financials", shares: 5 }), stock(2, { sector: "Health Care", shares: 5 })]);
    const a = buildPortfolioSnapshot(doc)!.portfolioHealth.diversification.components.find((c) => c.component.startsWith("Sector"))!;
    const heavyFinancials = { asOf: "2030-01-02", weights: { ...FALLBACK_BENCHMARK.weights, Financials: 49, "Health Care": 1, "Information Technology": 1 } };
    const b = buildPortfolioSnapshot(doc, heavyFinancials)!.portfolioHealth.diversification.components.find((c) => c.component.startsWith("Sector"))!;
    expect(a.measured).not.toBe(b.measured);
  });

  it("includes the overall health score, its weights, and what was left out, with the visitor's own thresholds", () => {
    const doc = demoDoc("global");
    const snap = buildPortfolioSnapshot(doc)!.portfolioHealth.overall;
    const direct = healthReport({ doc, benchmark: FALLBACK_BENCHMARK.weights, now: new Date() });
    expect(snap.scoreOutOf100).toBe(Math.round(direct.overall!));
    expect(snap.summary).toBe(direct.summary);
    expect(snap.customThresholds).toBe(false);
    expect(snap.metrics.map((m) => m.metric)).toEqual(["Diversification & Concentration", "Equity Beta vs Market", "Income Dependence", "Expense Ratio"]);

    const mine = { ...doc, healthSettings: { weights: { diversification: 10, beta: 10, income: 10, expense: 70 } } };
    const custom = buildPortfolioSnapshot(mine)!.portfolioHealth.overall;
    expect(custom.customThresholds).toBe(true);
    expect(custom.metrics.find((m) => m.metric === "Expense Ratio")!.configuredWeightPct).toBe(70);
  });

  it("lists a metric that has no score under 'left out' (never as 0)", () => {
    const snap = buildPortfolioSnapshot(docWith([stock(1), stock(2)]))!.portfolioHealth.overall;
    expect(snap.leftOut.map((l) => l.metric)).toContain("Expense Ratio"); // no funds held
    expect(snap.metrics.find((m) => m.metric === "Expense Ratio")).toMatchObject({ scoreOutOf100: null, effectiveWeightPct: 0 });
  });

  it("lists the holdings behind the biggest countries, with their weight inside each fund, and counts alternatives", () => {
    const doc: PortfolioDoc = {
      ...docWith([stock(1, { country: "US", shares: 10 }), { ...stock(2, { sector: "Diversified", country: null, shares: 10 }), ticker: "VXUS" }, { ...stock(3, { assetClass: "Alternatives", sector: null, country: null, shares: 10 }), ticker: "VNQI" }], 500),
      etfBreakdowns: {
        VXUS: { sectors: [], countries: [{ code: "JP", weight: 0.6 }, { code: "US", weight: 0.4 }], updatedAt: "2026-12-01T00:00:00.000Z", status: "ok" },
        VNQI: { sectors: [], countries: [{ code: "JP", weight: 1 }], updatedAt: "2026-12-01T00:00:00.000Z", status: "ok" },
      },
    };
    const direct = countryExposure(doc.holdings, doc.etfBreakdowns, doc.cash);
    const snap = buildPortfolioSnapshot(doc)!.countries;
    expect(snap.top.map((c) => c.country)).toEqual(direct.rows.map((r) => r.name));
    const jp = snap.top.find((c) => c.country === "Japan")!;
    expect(jp.holdings!.map((h) => h.ticker).sort()).toEqual(["VNQI", "VXUS"]); // the alternative counts
    expect(jp.holdings!.find((h) => h.ticker === "VXUS")!.inFundPct).toBe(60);
    expect(jp.portfolioPct).toBeCloseTo(direct.rows.find((r) => r.code === "JP")!.portfolioWeight * 100, 0);
  });

  it("flags a demo portfolio", () => {
    expect(buildPortfolioSnapshot(demoDoc("global"))!.dataNotes[0]).toMatch(/demo portfolio/);
  });

  it("stays small enough to send with every question", () => {
    const many = Array.from({ length: 45 }, (_, i) => stock(i, { shares: 100 - i }));
    expect(snapshotText(docWith(many))!.length).toBeLessThan(20_000);
    expect(snapshotText(demoDoc("global"))!.length).toBeLessThan(20_000);
  });
});

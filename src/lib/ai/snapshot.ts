// The portfolio snapshot the Ask AI chat sends to Claude with every question: a compact summary of the numbers the app
// already shows. It only CALLS the shared functions (nothing is recalculated here) and rounds for size. When a new
// analytic is added to the app, add it here too (and to snapshot.test.ts) so the assistant can talk about it.

import { STATUS_LABEL } from "@/config/health";
import { healthReport } from "@/lib/health/overall";
import { FALLBACK_BENCHMARK, type Benchmark } from "@/lib/market/benchmark";
import { allocationByClass, compareSectors, gainLossPct, summarize, topHoldings } from "@/lib/portfolio/calc";
import { countryExposure } from "@/lib/portfolio/country-exposure";
import { durationType, topContributors } from "@/lib/portfolio/duration";
import { lookThroughExposure } from "@/lib/portfolio/exposure";
import { portfolioIncome } from "@/lib/portfolio/income";
import { bondDurations, type PortfolioDoc } from "@/lib/portfolio/ledger";
import { displayScore, portfolioRisk, riskLabel } from "@/lib/portfolio/risk";
import { subtypeAllocation } from "@/lib/portfolio/subtype-allocation";

/** Holdings listed one by one; the rest are summed into one "smaller holdings" line. */
const MAX_HOLDINGS = 40;
const MAX_COUNTRIES = 10;
/** The biggest countries that list the holdings behind them. */
const MAX_COUNTRY_DETAIL = 5;
const MAX_LIST = 5;

const money = (n: number) => Math.round(n * 100) / 100;
const pct = (fraction: number) => Math.round(fraction * 1000) / 10; // 0.1234 -> 12.3
const years = (n: number) => Math.round(n * 10) / 10;

/** The snapshot as a plain object, or null when there are no holdings (the chat then asks the visitor to add some). */
export function buildPortfolioSnapshot(doc: PortfolioDoc, benchmark: Benchmark = FALLBACK_BENCHMARK) {
  const { holdings: positions, cash, etfBreakdowns } = doc;
  if (positions.length === 0) return null;

  const summary = summarize(positions, cash);
  const durations = bondDurations(doc);
  const risk = portfolioRisk(positions, cash, etfBreakdowns, durations);
  const exposure = lookThroughExposure(positions, etfBreakdowns, { durations });
  const countries = countryExposure(positions, etfBreakdowns, cash);
  const income = portfolioIncome(positions, cash);
  // Portfolio Health: the same report the tab shows (the visitor's own thresholds applied).
  const report = healthReport({ doc, benchmark: benchmark.weights, now: new Date() });
  const { diversification: health, income: incomeDep, expense, beta } = report;

  const ranked = topHoldings(positions, cash, positions.length);
  const listed = ranked.slice(0, MAX_HOLDINGS);
  const rest = ranked.slice(MAX_HOLDINGS);

  const notes: string[] = [];
  if (doc.isDemoData) notes.push("This is a demo portfolio, not the visitor's own holdings.");
  if (risk.missingSector.length > 0) notes.push(`No sector data for: ${risk.missingSector.join(", ")} (left out of the risk score and sector comparison).`);
  if (risk.missingDuration.length > 0) notes.push(`No duration for: ${risk.missingDuration.join(", ")} (left out of the duration average and risk score).`);
  if (income.unavailable.length > 0) notes.push(`Income not available yet for: ${income.unavailable.map((u) => u.ticker).join(", ")} (left out of expected income).`);
  const fundsWithoutWeights = health.sector.unclassified.filter((u) => u.reason === "fund without weights");
  if (fundsWithoutWeights.length > 0) notes.push(`No sector weights for equity funds: ${fundsWithoutWeights.map((u) => u.ticker).join(", ")} (left out of the diversification sector check).`);
  if (beta.excluded.length > 0) notes.push(`No beta for equity holdings: ${beta.excluded.map((e) => e.ticker).join(", ")} (left out of the beta score).`);
  if (expense.missing.length > 0) notes.push(`No expense ratio for funds: ${expense.missing.map((m) => m.ticker).join(", ")} (left out of the fee totals; never counted as free).`);
  if (positions.some((p) => p.noLivePrice)) notes.push(`No live price for: ${positions.filter((p) => p.noLivePrice).map((p) => p.ticker.toUpperCase()).join(", ")} (a manual price is used).`);

  return {
    pricesUpdatedAt: doc.pricesUpdatedAt,
    totals: {
      portfolioValue: money(summary.totalValue),
      cash: money(cash),
      costBasis: money(summary.totalCost),
      gainLoss: money(summary.gainLoss),
      gainLossPct: pct(summary.gainLossPct),
      holdingCount: positions.length,
    },
    allocationByAssetClass: allocationByClass(positions, cash).map((s) => ({ assetClass: s.assetClass, value: money(s.value), weightPct: pct(s.weight) })),
    holdings: listed.map((h) => ({
      ticker: h.position.ticker.toUpperCase(),
      name: h.position.name,
      assetClass: h.position.assetClass,
      sector: h.position.sector,
      type: h.position.subtype,
      value: money(h.value),
      weightPct: pct(h.weight),
      gainLossPct: pct(gainLossPct(h.position)),
    })),
    smallerHoldings: rest.length === 0 ? null : { count: rest.length, value: money(rest.reduce((t, h) => t + h.value, 0)), weightPct: pct(rest.reduce((t, h) => t + h.weight, 0)) },
    risk: {
      scoreOutOf5: risk.score === null ? null : displayScore(risk.score),
      riskType: risk.score === null ? null : riskLabel(risk.score),
      shareOfPortfolioScoredPct: pct(risk.coverage),
      missingSector: risk.missingSector,
      missingDuration: risk.missingDuration,
    },
    sectorsVsSp500: {
      note: "Equities only (stocks plus equity ETFs split across their sectors); percentages are shares of the equities that have a sector.",
      benchmarkAsOf: benchmark.asOf,
      rows: compareSectors(positions, benchmark.weights, etfBreakdowns).map((r) => ({ sector: r.sector, portfolioPct: pct(r.portfolio), sp500Pct: pct(r.benchmark), differencePct: pct(r.difference) })),
      unclassifiedSharePct: pct(exposure.sector.unclassified.weight),
    },
    countries: {
      note: "Stocks by headquarters, equity ETFs, bond funds and alternatives split by their country weights; cash is not included. weightPct is the share of the holdings that have a country; portfolioPct is the same dollars as a share of the whole portfolio including cash. For the biggest countries, 'holdings' lists what puts money there: inFundPct is how much of that holding sits in the country (100 for a stock), dollars is what it puts there.",
      top: countries.rows.slice(0, MAX_COUNTRIES).map((r, i) => ({
        country: r.name,
        weightPct: pct(r.weight),
        portfolioPct: pct(r.portfolioWeight),
        ...(i < MAX_COUNTRY_DETAIL ? { holdings: r.holdings.slice(0, MAX_LIST).map((h) => ({ ticker: h.ticker, inFundPct: pct(h.fraction), dollars: money(h.value) })) } : {}),
      })),
      unclassifiedSharePct: pct(countries.unclassified.weight),
      fundsWithoutData: countries.fundsWithoutData,
    },
    income: {
      note: "Estimated from each holding's dividends per share over the last year; the low and high are the expected figure minus and plus 10%. Cash interest is not included.",
      expectedAnnual: money(income.total.expected),
      lowAnnual: money(income.total.low),
      highAnnual: money(income.total.high),
      monthly: money(income.monthly),
      portfolioYieldPct: income.yield === null ? null : pct(income.yield),
      shareOfPortfolioPayingIncomePct: pct(income.payingShare),
      byCategory: income.categories.map((c) => ({ category: c.category, expectedAnnual: money(c.income.expected), yieldPct: c.yield === null ? null : pct(c.yield) })),
      topPayers: income.categories
        .flatMap((c) => c.contributors)
        .sort((a, b) => b.annual - a.annual)
        .slice(0, MAX_LIST)
        .map((c) => ({ ticker: c.ticker, annual: money(c.annual), yieldPct: pct(c.yield) })),
    },
    portfolioHealth: {
      note: "The Portfolio Health tab (educational, not advice). Scores run 0-100 from fixed rules, and funds are not penalised for being funds. Four health scores exist: diversification, equity beta, expense ratio and income dependence; a score is null when it does not apply or there is too little data. The overall health score is the weighted average of the metrics that have a score (a metric with no score is left out and the others re-normalised). The thresholds are the visitor's own if they changed them in Edit thresholds.",
      overall: {
        scoreOutOf100: report.overall === null ? null : Math.round(report.overall),
        rating: report.status === null ? null : STATUS_LABEL[report.status],
        summary: report.summary,
        customThresholds: report.settings.customised,
        metrics: report.parts.map((p) => ({ metric: p.title, scoreOutOf100: p.score === null ? null : Math.round(p.score), configuredWeightPct: Math.round(p.weight * 10) / 10, effectiveWeightPct: Math.round(p.effectiveWeight * 10) / 10 })),
        leftOut: report.leftOut.map((l) => ({ metric: l.title, why: l.reason })),
      },
      diversification: {
        scoreOutOf100: health.score === null ? null : Math.round(health.score),
        rating: health.status === null ? null : STATUS_LABEL[health.status],
        summary: health.summary,
        positions: health.counts,
        components: health.components.map((c) => ({ component: c.name, scored: c.applicable, measured: c.valueText, scoreOutOf100: c.score === null ? null : Math.round(c.score), whyNotScored: c.reason ?? null })),
        sectorDataCoveragePct: health.sector.coverage === null ? null : pct(health.sector.coverage),
      },
      equityBeta: {
        note: "Equity holdings only (stocks and equity funds; a fund counts as one position at its own beta). Each beta is the market data provider's own and the period it covers is not stated. Fixed income, alternatives and cash are not part of it. The score measures distance from the visitor's TARGET beta, so a low or high beta is not good or bad by itself.",
        portfolioBeta: beta.portfolioBeta === null ? null : Math.round(beta.portfolioBeta * 100) / 100,
        marketBeta: beta.marketBeta,
        targetBeta: beta.targetBeta,
        scoreOutOf100: beta.score === null ? null : Math.round(beta.score),
        rating: beta.status === null ? null : STATUS_LABEL[beta.status],
        summary: beta.summary,
        dataCoveragePct: beta.coverage === null ? null : pct(beta.coverage),
        notScoredBecause: beta.reason ?? null,
        topContributors: beta.contributors.slice(0, MAX_LIST).map((c) => ({ ticker: c.ticker, weightPct: pct(c.weight), beta: Math.round(c.beta * 100) / 100, shareOfPortfolioBetaPct: c.shareOfBeta === null ? null : pct(c.shareOfBeta) })),
        holdingsWithoutBeta: beta.excluded.map((e) => e.ticker),
        ifMarketMoves: beta.scenarios.map((s) => ({ marketMovePct: s.marketMovePct, equityHoldingsChangePct: Math.round(s.equityChangePct * 10) / 10, equityHoldingsChangeValue: money(s.equityChangeValue) })),
        scenarioNote: "Equity holdings only; excludes fixed income, alternatives and cash. Not a forecast of the total portfolio.",
      },
      incomeDependence: {
        note: "How much of the annual income comes from the 3 biggest income-paying holdings (stocks, ETFs and bond funds count alike). Uses the same income figures as the Income tab (before tax, no reinvestment, cash interest not included). It is only scored with at least 4 income-paying holdings, because with 3 or fewer the share would always be 100%. Income, yield and the number of payers are for information and do not change the score.",
        scoreOutOf100: incomeDep.score === null ? null : Math.round(incomeDep.score),
        rating: incomeDep.status === null ? null : STATUS_LABEL[incomeDep.status],
        top3ShareOfIncomePct: incomeDep.availability === "ok" && incomeDep.topSharePct !== null ? Math.round(incomeDep.topSharePct * 10) / 10 : null,
        flag: incomeDep.flagLabel,
        summary: incomeDep.summary,
        notScoredBecause: incomeDep.reason ?? null,
        incomePayingHoldings: incomeDep.payerCount,
        top3Payers: incomeDep.topPayers.map((p) => ({ ticker: p.ticker, annualIncome: money(p.annual), shareOfIncomePct: pct(p.shareOfIncome) })),
        holdingsWithoutDividendData: incomeDep.unavailable.map((u) => u.ticker),
      },
      expenseRatio: {
        note: "Fund-level costs only (advisory fees, commissions and trading costs are not included). Individual stocks count as 0%. The score uses the fund-sleeve ratio (annual fees divided by the funds' own value). A fund with no expense ratio is left out and listed, never counted as free.",
        annualFeeDollars: expense.annualFee === null ? null : money(expense.annualFee),
        portfolioExpenseRatioPct: expense.portfolioPct === null ? null : Math.round(expense.portfolioPct * 1000) / 1000,
        fundSleeveExpenseRatioPct: expense.fundSleevePct === null ? null : Math.round(expense.fundSleevePct * 1000) / 1000,
        scoreOutOf100: expense.score === null ? null : Math.round(expense.score),
        rating: expense.status === null ? null : STATUS_LABEL[expense.status],
        summary: expense.summary,
        dataCoveragePct: expense.coverage === null ? null : pct(expense.coverage),
        notScoredBecause: expense.reason ?? null,
        costliestFunds: expense.funds.slice(0, 3).map((f) => ({ ticker: f.ticker, annualFeeDollars: money(f.annualFee), expenseRatioPct: f.ratioPct, shareOfTotalFeesPct: pct(f.shareOfFees), typedInByVisitor: f.manual })),
        fundsWithoutExpenseRatio: expense.missing.map((m) => m.ticker),
      },
    },
    bondDuration: {
      averageYears: exposure.duration.average === null ? null : years(exposure.duration.average),
      durationType: exposure.duration.average === null ? null : durationType(exposure.duration.average),
      topContributors: topContributors(exposure.duration, MAX_LIST).map((c) => ({ ticker: c.ticker, durationYears: years(c.years), shareOfBondFundsPct: pct(c.weight), shareOfAverageDurationPct: pct(c.shareOfDuration) })),
      fundsWithoutDuration: exposure.duration.withoutDuration.map((f) => f.ticker),
    },
    fixedIncomeByMaturity: subtypeAllocation(positions, "Fixed Income").slices.map((s) => ({ maturity: s.label, weightPct: pct(s.weight) })),
    alternativesByType: subtypeAllocation(positions, "Alternatives").slices.map((s) => ({ type: s.label, weightPct: pct(s.weight) })),
    dataNotes: notes,
  };
}

export type PortfolioSnapshot = NonNullable<ReturnType<typeof buildPortfolioSnapshot>>;

/** The snapshot as compact JSON text (what is sent to the server), or null for an empty portfolio. */
export function snapshotText(doc: PortfolioDoc, benchmark?: Benchmark): string | null {
  const snapshot = buildPortfolioSnapshot(doc, benchmark);
  return snapshot ? JSON.stringify(snapshot) : null;
}

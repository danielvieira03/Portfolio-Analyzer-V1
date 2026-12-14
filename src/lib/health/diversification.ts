// Portfolio Health: Diversification & Concentration. Pure: no network, no browser, no AI. Position-level analysis only
// (ETF overlap, i.e. the same stock sitting inside several funds, is NOT looked at).
// TODO (later): ETF overlap analysis. It would need each fund's holdings list, which the app does not store today.
//
// How funds are treated (they are never penalised for being funds):
//  - every weight is a share of the TOTAL portfolio value (cash included), so fund holdings can never inflate stock concentration;
//  - A (top-5 stocks), B (largest stock) and D (breadth) look at INDIVIDUAL STOCKS only. Funds are not counted as stocks;
//  - C (sector overweight) looks THROUGH funds: equity ETFs are split across their sectors by the shared look-through function;
//  - bond funds and alternatives count in the portfolio total but are not stocks and are not part of the sector view.

import { COVERAGE_MIN, DIVERSIFICATION, STATUS_THRESHOLDS } from "@/config/health";
import { compareSectors, marketValue, summarize, weight } from "@/lib/portfolio/calc";
import { countryExposure } from "@/lib/portfolio/country-exposure";
import { lookThroughExposure } from "@/lib/portfolio/exposure";
import { DIVERSIFIED, type Sector } from "@/lib/portfolio/sectors";
import type { EtfBreakdown, Position } from "@/lib/portfolio/types";
import { interpolate, statusFor, weightedAverage, type Anchor, type MetricAvailability, type Status } from "./scoring";

export type ComponentId = "top5Stocks" | "largestStock" | "sectorOverweight" | "breadth";

/** Everything editable about this metric (the Step 5 "Edit thresholds" dialog will pass its own). */
export interface DiversificationSettings {
  top5Stocks: readonly Anchor[];
  largestStock: readonly Anchor[];
  sectorOverweight: readonly Anchor[];
  breadth: readonly Anchor[];
  /** Breadth (D) only applies when individual stocks are more than this share of portfolio value (a fraction). */
  breadthAppliesAboveStockShare: number;
  /** Relative weights of the four components (only the ratios matter). */
  componentWeights: Record<ComponentId, number>;
  /** Sector overweight (C) needs at least this share (a fraction) of EQUITY value to have a sector. */
  sectorCoverageMin: number;
  /** Flag when the top country is above this share (a fraction). Informational only: country is not scored. */
  countryFlagShare: number;
}

export const DEFAULT_DIVERSIFICATION_SETTINGS: DiversificationSettings = {
  top5Stocks: DIVERSIFICATION.top5Stocks,
  largestStock: DIVERSIFICATION.largestStock,
  sectorOverweight: DIVERSIFICATION.sectorOverweight,
  breadth: DIVERSIFICATION.breadth,
  breadthAppliesAboveStockShare: DIVERSIFICATION.breadthAppliesAboveStockShare,
  componentWeights: DIVERSIFICATION.componentWeights,
  sectorCoverageMin: COVERAGE_MIN.sector,
  countryFlagShare: DIVERSIFICATION.countryFlagShare,
};

export type HoldingKind = "stock" | "fund" | "alternative";

/**
 * What a position is, for this metric. An individual stock is an Equities holding whose sector is not "Diversified" (the same test
 * `lookThroughExposure` uses). Equity ETFs/funds ("Diversified") and every Fixed Income holding are funds; Alternatives are "other".
 */
export function holdingKind(p: Pick<Position, "assetClass" | "sector">): HoldingKind {
  if (p.assetClass === "Alternatives") return "alternative";
  if (p.assetClass === "Fixed Income") return "fund";
  return p.sector === DIVERSIFIED ? "fund" : "stock";
}

export interface DiversificationInput {
  positions: Position[];
  cash: number;
  etfBreakdowns: Record<string, EtfBreakdown>;
  /** The S&P 500 sector weights in percent (33.9 = 33.9%), as `useBenchmark()` gives them. */
  benchmark: Record<Sector, number>;
}

export interface ComponentResult {
  id: ComponentId;
  /** The row label. */
  label: string;
  /** Short name for headings ("Top-5 stocks"). */
  name: string;
  /** False when the component does not apply or has too little data (then it is left out of the score). */
  applicable: boolean;
  /** The measured value in the anchors' unit (percent of portfolio, percentage points, or a count); null when not measured. */
  value: number | null;
  /** The value as shown. */
  valueText: string;
  /** 0-100, or null when not applicable. */
  score: number | null;
  /** Short reason shown in the row when there is no score. */
  note?: string;
  /** Plain-English reason (for the details) when there is no score. */
  reason?: string;
}

export interface WeightedHolding {
  ticker: string;
  name: string;
  value: number;
  /** Fraction of the whole portfolio (cash included). */
  weight: number;
  kind: HoldingKind;
}

export interface SectorOverweightRow {
  sector: Sector;
  /** Percent of the equity sleeve that has a sector. */
  portfolioPct: number;
  benchmarkPct: number;
  /** Percentage points; positive = overweight. */
  differencePts: number;
}

export interface DiversificationResult {
  availability: MetricAvailability;
  /** 0-100, or null when insufficient data. */
  score: number | null;
  status: Status | null;
  headlineValue: string;
  /** "positions · 12 stocks · 10 funds · 1 other" */
  headlineUnit: string;
  summary: string;
  counts: { total: number; stocks: number; funds: number; other: number };
  components: ComponentResult[];
  /** Weight of each component that counted (re-normalised to add up to 100), and the ones left out. */
  usedWeights: { id: ComponentId; weight: number }[];
  excluded: ComponentId[];
  /** The 5 largest holdings of any kind (funds are tagged by `kind`). */
  topHoldings: WeightedHolding[];
  /** The 5 largest individual stocks, as used by component A. */
  topStocks: WeightedHolding[];
  largestStock: WeightedHolding | null;
  sector: {
    rows: SectorOverweightRow[];
    /** Share (fraction) of equity value that has a sector; null when there are no equities. */
    coverage: number | null;
    equityValue: number;
    /** Equity funds with no usable sector weights, and stocks with no sector: not part of the sector view. */
    unclassified: { ticker: string; name: string; reason: "fund without weights" | "stock without sector" }[];
    largest: { sector: Sector; pts: number } | null;
  };
  breadth: { effectiveStocks: number | null; stockCount: number; stockShare: number };
  /** Country exposure: informational and NOT scored. */
  country: { rows: { code: string; name: string; weight: number }[]; topShare: number; topName: string; flagged: boolean; unclassifiedWeight: number } | null;
  /** Data coverage lines for the card. */
  coverageNotes: string[];
  insufficientReason?: string;
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const round1 = (n: number) => Math.round(n * 10) / 10;
const pct1 = (n: number) => `${n.toFixed(1)}%`;
const upper = (p: Position) => p.ticker.toUpperCase();

/** Counts by kind: positions of every kind, including ones whose price is zero. */
export function countKinds(positions: Pick<Position, "assetClass" | "sector">[]) {
  const counts = { total: positions.length, stocks: 0, funds: 0, other: 0 };
  for (const p of positions) {
    const kind = holdingKind(p);
    if (kind === "stock") counts.stocks++;
    else if (kind === "fund") counts.funds++;
    else counts.other++;
  }
  return counts;
}

function unitText(counts: ReturnType<typeof countKinds>): string {
  const parts = [
    counts.stocks > 0 ? `${counts.stocks} ${counts.stocks === 1 ? "stock" : "stocks"}` : null,
    counts.funds > 0 ? `${counts.funds} ${counts.funds === 1 ? "fund" : "funds"}` : null,
    counts.other > 0 ? `${counts.other} other` : null,
  ].filter(Boolean);
  return [counts.total === 1 ? "position" : "positions", ...parts].join(" · ");
}

export function diversification(input: DiversificationInput, settings: DiversificationSettings = DEFAULT_DIVERSIFICATION_SETTINGS): DiversificationResult {
  const { positions, cash, etfBreakdowns, benchmark } = input;
  const total = summarize(positions, cash).totalValue;
  const counts = countKinds(positions);

  const held: WeightedHolding[] = positions
    .filter((p) => marketValue(p) > 0)
    .map((p) => ({ ticker: upper(p), name: p.name, value: marketValue(p), weight: weight(marketValue(p), total), kind: holdingKind(p) }))
    .sort((a, b) => b.value - a.value || a.ticker.localeCompare(b.ticker));
  const stocks = held.filter((h) => h.kind === "stock");
  const topStocks = stocks.slice(0, 5);
  const stockValue = sum(stocks.map((s) => s.value));
  const stockShare = total > 0 ? stockValue / total : 0;

  // --- A. Top-5 individual stocks, combined weight (% of total portfolio) ---
  const top5Pct = total > 0 ? (sum(topStocks.map((s) => s.value)) / total) * 100 : 0;
  const noStocksReason = "You hold no individual stocks, so there is no single-stock concentration to measure.";
  const a: ComponentResult =
    stocks.length === 0
      ? { id: "top5Stocks", label: "Top-5 individual stocks, combined weight", name: "Top-5 stocks", applicable: false, value: null, valueText: "No stocks", score: null, note: "No stocks", reason: noStocksReason }
      : { id: "top5Stocks", label: "Top-5 individual stocks, combined weight", name: "Top-5 stocks", applicable: true, value: top5Pct, valueText: pct1(top5Pct), score: interpolate(top5Pct, settings.top5Stocks) };

  // --- B. Largest single individual stock (% of total portfolio) ---
  const largest = stocks[0] ?? null;
  const largestPct = largest ? largest.weight * 100 : 0;
  const b: ComponentResult = largest
    ? { id: "largestStock", label: "Largest single individual stock", name: "Largest individual stock", applicable: true, value: largestPct, valueText: pct1(largestPct), score: interpolate(largestPct, settings.largestStock) }
    : { id: "largestStock", label: "Largest single individual stock", name: "Largest individual stock", applicable: false, value: null, valueText: "No stocks", score: null, note: "No stocks", reason: noStocksReason };

  // --- C. Largest sector overweight vs the S&P 500, on the EQUITY sleeve (funds looked through) ---
  const exposure = lookThroughExposure(positions, etfBreakdowns).sector;
  const coverage = exposure.total > 0 ? exposure.classified / exposure.total : null;
  const sectorRows: SectorOverweightRow[] = compareSectors(positions, benchmark, etfBreakdowns).map((r) => ({
    sector: r.sector,
    portfolioPct: r.portfolio * 100,
    benchmarkPct: r.benchmark * 100,
    differencePts: r.difference * 100,
  }));
  const unclassified: DiversificationResult["sector"]["unclassified"] = [];
  for (const p of positions) {
    if (p.assetClass !== "Equities" || !(marketValue(p) > 0)) continue;
    if (holdingKind(p) === "fund") {
      const bd = etfBreakdowns[upper(p)];
      if (!bd || bd.status !== "ok") unclassified.push({ ticker: upper(p), name: p.name, reason: "fund without weights" });
    } else if (!p.sector) {
      unclassified.push({ ticker: upper(p), name: p.name, reason: "stock without sector" });
    }
  }
  const topOver = sectorRows.reduce<SectorOverweightRow | null>((best, r) => (best === null || r.differencePts > best.differencePts ? r : best), null);
  const overweightPts = topOver ? Math.max(0, topOver.differencePts) : 0;
  let c: ComponentResult;
  if (coverage === null) {
    c = { id: "sectorOverweight", label: "Largest sector overweight vs S&P 500", name: "Sector overweight vs S&P 500", applicable: false, value: null, valueText: "No equities", score: null, note: "No equities", reason: "You hold no equities, so there is no sector mix to compare with the S&P 500." };
  } else if (coverage < settings.sectorCoverageMin) {
    c = {
      id: "sectorOverweight",
      label: "Largest sector overweight vs S&P 500",
      name: "Sector overweight vs S&P 500",
      applicable: false,
      value: null,
      valueText: "Low data coverage",
      score: null,
      note: "Low data coverage",
      reason: `Sector data covers only ${pct1(coverage * 100)} of your equity value (at least ${pct1(settings.sectorCoverageMin * 100)} is needed), so this is left out rather than guessed.`,
    };
  } else {
    c = { id: "sectorOverweight", label: "Largest sector overweight vs S&P 500", name: "Sector overweight vs S&P 500", applicable: true, value: overweightPts, valueText: `${overweightPts.toFixed(1)} pts`, score: interpolate(overweightPts, settings.sectorOverweight) };
  }

  // --- D. Breadth: effective number of stocks, only when stocks are most of the portfolio ---
  const effective = stockValue > 0 ? 1 / sum(stocks.map((s) => (s.value / stockValue) ** 2)) : null;
  let d: ComponentResult;
  if (stocks.length === 0) {
    d = { id: "breadth", label: "Breadth (effective number of stocks)", name: "Breadth (effective number of stocks)", applicable: false, value: null, valueText: "No stocks", score: null, note: "No stocks", reason: noStocksReason };
  } else if (stockShare <= settings.breadthAppliesAboveStockShare) {
    d = {
      id: "breadth",
      label: "Breadth (effective number of stocks)",
      name: "Breadth (effective number of stocks)",
      applicable: false,
      value: effective,
      valueText: "Funds cover breadth",
      score: null,
      note: "Funds cover breadth",
      reason: `Individual stocks are ${pct1(stockShare * 100)} of your portfolio. Breadth is only scored when stocks are more than ${pct1(settings.breadthAppliesAboveStockShare * 100)} of it, because otherwise your funds already provide the breadth.`,
    };
  } else {
    d = { id: "breadth", label: "Breadth (effective number of stocks)", name: "Breadth (effective number of stocks)", applicable: true, value: effective, valueText: round1(effective ?? 0).toFixed(1), score: interpolate(effective ?? 0, settings.breadth) };
  }

  const components = [a, b, c, d];
  const agg = weightedAverage(components.map((x) => ({ id: x.id, score: x.score, weight: settings.componentWeights[x.id] })));
  const availability: MetricAvailability = agg.score === null ? "insufficient" : "ok";
  const score = agg.score;

  // --- Country: informational only (a home-bias benchmark would be arbitrary), flagged when one country dominates ---
  const ce = countryExposure(positions, etfBreakdowns);
  const country =
    ce.rows.length === 0
      ? null
      : {
          rows: ce.rows.slice(0, 8).map((r) => ({ code: r.code, name: r.name, weight: r.weight })),
          topShare: ce.rows[0].weight,
          topName: ce.rows[0].name,
          flagged: ce.rows[0].weight > settings.countryFlagShare,
          unclassifiedWeight: ce.unclassified.weight,
        };

  const coverageNotes: string[] = [];
  if (coverage !== null) coverageNotes.push(`Sector data covers ${pct1(coverage * 100)} of your equity value.`);
  if (unclassified.length > 0) coverageNotes.push(`No sector data for: ${unclassified.map((u) => u.ticker).join(", ")}.`);
  if (counts.other > 0 || positions.some((p) => p.assetClass === "Fixed Income")) coverageNotes.push("Bond funds and alternatives count in the portfolio total but are not stocks and are not part of the sector comparison.");

  const result: DiversificationResult = {
    availability,
    score,
    status: score === null ? null : statusFor(score, STATUS_THRESHOLDS),
    headlineValue: String(counts.total),
    headlineUnit: unitText(counts),
    summary: "",
    counts,
    components,
    usedWeights: agg.used.map((u) => ({ id: u.id as ComponentId, weight: u.weight })),
    excluded: agg.excluded as ComponentId[],
    topHoldings: held.slice(0, 5),
    topStocks,
    largestStock: largest,
    sector: { rows: sectorRows, coverage, equityValue: exposure.total, unclassified, largest: topOver ? { sector: topOver.sector, pts: overweightPts } : null },
    breadth: { effectiveStocks: effective, stockCount: stocks.length, stockShare },
    country,
    coverageNotes,
    insufficientReason: availability === "insufficient" ? "Not enough data to score diversification yet: no stocks or equities with sector data." : undefined,
  };
  result.summary = summaryLine(result);
  return result;
}

/**
 * One plain-English sentence, chosen by rule: the weakest scored component if it is below the "good" line, otherwise a
 * "well spread" line. No AI involved.
 */
export function summaryLine(r: DiversificationResult): string {
  if (r.score === null) return "Not enough data to score diversification yet.";
  const scored = r.components.filter((x): x is ComponentResult & { score: number } => x.score !== null);
  const weakest = scored.reduce((w, x) => (x.score < w.score ? x : w), scored[0]);
  if (weakest.score >= STATUS_THRESHOLDS.good) return "Well spread: no single stock, sector or small group of stocks dominates your portfolio.";
  switch (weakest.id) {
    case "top5Stocks":
      return `Your 5 largest stocks make up ${pct1(weakest.value ?? 0)} of your portfolio.`;
    case "largestStock":
      return `${r.largestStock?.ticker ?? "One stock"} alone is ${pct1(weakest.value ?? 0)} of your portfolio.`;
    case "sectorOverweight":
      return `${r.sector.largest?.sector ?? "One sector"} is ${(weakest.value ?? 0).toFixed(1)} points above the S&P 500 in your equity holdings.`;
    case "breadth":
      return `Your stocks behave like about ${round1(weakest.value ?? 0).toFixed(1)} equally sized holdings.`;
  }
}

import { describe, expect, it } from "vitest";
import { countKinds, diversification, holdingKind, type ComponentId, type DiversificationResult } from "./diversification";
import type { Sector } from "@/lib/portfolio/sectors";
import type { EtfBreakdown, HoldingClass, Position } from "@/lib/portfolio/types";

// A simple S&P 500 to compare with (percent, adds up to 100).
const BENCH: Record<Sector, number> = {
  "Information Technology": 30,
  "Communication Services": 10,
  Financials: 15,
  "Consumer Discretionary": 10,
  "Health Care": 10,
  Industrials: 7.5,
  "Consumer Staples": 5,
  Energy: 5,
  Utilities: 2.5,
  "Real Estate": 2.5,
  Materials: 2.5,
};

/** A holding worth exactly `value` dollars (1 share at that price). */
const pos = (ticker: string, value: number, o: Partial<Position> = {}): Position => ({
  id: ticker,
  ticker,
  name: `${ticker} Co`,
  assetClass: "Equities",
  sector: "Information Technology",
  subtype: null,
  shares: 1,
  costBasisPerShare: value,
  currentPrice: value,
  ...o,
});
const stock = (ticker: string, value: number, sector: string | null = "Information Technology", o: Partial<Position> = {}) => pos(ticker, value, { sector, country: "US", ...o });
const equityFund = (ticker: string, value: number) => pos(ticker, value, { sector: "Diversified" });
const bondFund = (ticker: string, value: number) => pos(ticker, value, { assetClass: "Fixed Income" as HoldingClass, sector: null, subtype: "Medium-term" });
const alt = (ticker: string, value: number) => pos(ticker, value, { assetClass: "Alternatives" as HoldingClass, sector: null, subtype: "Commodities" });
const bd = (sectors: [string, number][], countries: [string, number][] = [["US", 1]]): EtfBreakdown => ({
  sectors: sectors.map(([name, weight]) => ({ name, weight })),
  countries: countries.map(([code, weight]) => ({ code, weight })),
  updatedAt: "2026-12-01T00:00:00.000Z",
  status: "ok",
});

/** A fund whose sector weights are exactly the S&P 500's. */
const benchFundWeights = (): [string, number][] => (Object.entries(BENCH) as [Sector, number][]).map(([sector, w]) => [sector, w / 100]);

const run = (positions: Position[], cash = 0, etfBreakdowns: Record<string, EtfBreakdown> = {}): DiversificationResult => diversification({ positions, cash, etfBreakdowns, benchmark: BENCH });
const comp = (r: DiversificationResult, id: ComponentId) => r.components.find((c) => c.id === id)!;

describe("holdingKind and counts", () => {
  it("stock = equities with a sector; equity ETFs (Diversified) and all bond funds are funds; alternatives are other", () => {
    expect(holdingKind(stock("AAA", 1))).toBe("stock");
    expect(holdingKind(stock("AAA", 1, null))).toBe("stock"); // no sector yet, but still an individual stock
    expect(holdingKind(equityFund("VOO", 1))).toBe("fund");
    expect(holdingKind(bondFund("BND", 1))).toBe("fund");
    expect(holdingKind(alt("GLD", 1))).toBe("alternative");
  });

  it("counts positions and builds the headline text", () => {
    const r = run([stock("A", 100), stock("B", 100), equityFund("VOO", 100), bondFund("BND", 100), alt("GLD", 100)]);
    expect(countKinds([stock("A", 1), equityFund("V", 1), bondFund("B", 1), alt("G", 1)])).toEqual({ total: 4, stocks: 1, funds: 2, other: 1 });
    expect(r.counts).toEqual({ total: 5, stocks: 2, funds: 2, other: 1 });
    expect(r.headlineValue).toBe("5");
    expect(r.headlineUnit).toBe("positions · 20.0% on your biggest stock"); // 100 of 500
    expect(run([stock("A", 100)]).headlineUnit).toBe("position · 100.0% on your biggest stock");
    expect(run([bondFund("BND", 100), alt("GLD", 100)]).headlineUnit).toBe("positions"); // no individual stock held
  });
});

describe("A. top-5 individual stocks and B. largest single stock (share of TOTAL value, cash included)", () => {
  // Total $1,000: six stocks (200 + 5 x 100 = 700), an equity fund 200, cash 100.
  const positions = [stock("S1", 200), stock("S2", 100), stock("S3", 100), stock("S4", 100), stock("S5", 100), stock("S6", 100), equityFund("VOO", 200)];
  const r = run(positions, 100, { VOO: bd([["Information Technology", 1]]) });

  it("worked example: the top 5 stocks are 600 of 1,000 = 60%, which scores 100 - (60-25)/45 x 100 = 22.2", () => {
    expect(comp(r, "top5Stocks").value).toBeCloseTo(60, 10);
    expect(comp(r, "top5Stocks").score).toBeCloseTo(22.222, 2);
    expect(r.topStocks.map((s) => s.ticker)).toEqual(["S1", "S2", "S3", "S4", "S5"]);
  });

  it("worked example: the largest stock is 200 of 1,000 = 20%, which scores 100 - (20-5)/20 x 100 = 25", () => {
    expect(comp(r, "largestStock").value).toBeCloseTo(20, 10);
    expect(comp(r, "largestStock").score).toBeCloseTo(25, 10);
    expect(r.largestStock?.ticker).toBe("S1");
  });

  it("the fund is not a stock: it does not count in the top 5 stocks, but it is in the top 5 holdings (tagged as a fund)", () => {
    expect(r.topStocks.some((s) => s.ticker === "VOO")).toBe(false);
    expect(r.topHoldings.map((h) => h.ticker).slice(0, 2).sort()).toEqual(["S1", "VOO"]);
    expect(r.topHoldings.find((h) => h.ticker === "VOO")?.kind).toBe("fund");
  });

  it("cash counts in the denominator: a $100 stock in $1,000 is 10%, not 100%", () => {
    const small = run([stock("A", 100)], 900);
    expect(comp(small, "largestStock").value).toBeCloseTo(10, 10);
    expect(comp(small, "largestStock").score).toBeCloseTo(75, 10); // 100 - (10-5)/20 x 100
    expect(comp(small, "top5Stocks").score).toBe(100); // 10% is under 25%
  });

  it("holding funds does not make stock concentration look worse: $1,000 of stock in a $10,000 portfolio is 10%", () => {
    const withFund = run([stock("A", 1000), equityFund("VOO", 9000)], 0, { VOO: bd([["Information Technology", 1]]) });
    expect(comp(withFund, "largestStock").value).toBeCloseTo(10, 10);
    expect(comp(withFund, "top5Stocks").score).toBe(100);
  });
});

describe("C. largest sector overweight vs the S&P 500 (equity sleeve only)", () => {
  it("worked example: IT 40%, Financials 30%, Health Care 30% vs S&P 30 / 15 / 10 -> +10, +15, +20; the largest, 20 points, scores 100 - (20-3)/22 x 100 = 22.7", () => {
    const r = run([stock("A", 400, "Information Technology"), stock("B", 300, "Financials"), stock("C", 300, "Health Care")]);
    expect(r.sector.coverage).toBe(1);
    expect(comp(r, "sectorOverweight").value).toBeCloseTo(20, 10);
    expect(comp(r, "sectorOverweight").score).toBeCloseTo(22.7272727, 5); // 100 x (25 - 20) / (25 - 3)
    expect(r.sector.largest).toEqual({ sector: "Health Care", pts: expect.closeTo(20, 10) });
    const health = r.sector.rows.find((x) => x.sector === "Health Care")!;
    expect(health.portfolioPct).toBeCloseTo(30, 10);
    expect(health.benchmarkPct).toBe(10);
    expect(health.differencePts).toBeCloseTo(20, 10);
  });

  it("anchors: 3 points or less over the S&P 500 scores 100; 25 points or more scores 0; in between is a straight line", () => {
    // A portfolio that matches the S&P 500 sector by sector, then `pts` percentage points moved from Information Technology into Energy.
    const withOverweight = (pts: number) =>
      run(
        (Object.entries(BENCH) as [Sector, number][]).map(([sector, w], i) => stock(`S${i}`, w + (sector === "Energy" ? pts : sector === "Information Technology" ? -pts : 0), sector)),
      );
    expect(comp(withOverweight(3), "sectorOverweight").score).toBeCloseTo(100, 8);
    expect(comp(withOverweight(2), "sectorOverweight").score).toBe(100);
    expect(comp(withOverweight(14), "sectorOverweight").score).toBeCloseTo(50, 6); // halfway from 3 to 25
  });

  it("looks THROUGH funds: a fund that is 100% Health Care adds to Health Care, and bond funds and cash are not part of the equity sleeve", () => {
    const r = run([equityFund("XLV", 500), stock("A", 500, "Financials"), bondFund("BND", 9000)], 1000, { XLV: bd([["Health Care", 1]]) });
    // Equity sleeve = 1,000 (500 Health Care via the fund, 500 Financials): 50% / 50% vs S&P 10 / 15 -> +40 and +35.
    expect(comp(r, "sectorOverweight").value).toBeCloseTo(40, 10);
    expect(comp(r, "sectorOverweight").score).toBe(0); // 40 points is past the 25-point anchor
  });

  it("a portfolio that matches the S&P 500 exactly has no overweight and scores 100; underweights are never penalised", () => {
    const sectors = Object.entries(BENCH) as [Sector, number][];
    const r = run(sectors.map(([s, w], i) => stock(`T${i}`, w * 10, s)));
    expect(comp(r, "sectorOverweight").value).toBeCloseTo(0, 8);
    expect(comp(r, "sectorOverweight").score).toBe(100);
  });

  it("is left out (not scored 0) when sector data covers less than 60% of equity value, and lists what is missing", () => {
    // 300 stock with a sector, 700 equity fund with no weights -> 30% coverage.
    const r = run([stock("A", 300, "Financials"), equityFund("MYSTERY", 700)]);
    expect(r.sector.coverage).toBeCloseTo(0.3, 10);
    expect(comp(r, "sectorOverweight").applicable).toBe(false);
    expect(comp(r, "sectorOverweight").score).toBeNull();
    expect(comp(r, "sectorOverweight").reason).toMatch(/30\.0%/);
    expect(r.sector.unclassified).toEqual([{ ticker: "MYSTERY", name: "MYSTERY Co", reason: "fund without weights" }]);
    expect(r.excluded).toContain("sectorOverweight");
    expect(r.coverageNotes.join(" ")).toMatch(/30\.0%/);
  });

  it("applies right at the 60% coverage line", () => {
    const r = run([stock("A", 600, "Financials"), equityFund("MYSTERY", 400)]);
    expect(r.sector.coverage).toBeCloseTo(0.6, 10);
    expect(comp(r, "sectorOverweight").applicable).toBe(true);
  });

  it("lists a stock with no sector as unclassified", () => {
    const r = run([stock("A", 700, "Financials"), stock("NOSEC", 100, null)]);
    expect(r.sector.unclassified).toEqual([{ ticker: "NOSEC", name: "NOSEC Co", reason: "stock without sector" }]);
    expect(r.sector.coverage).toBeCloseTo(0.875, 10);
  });
});

describe("D. breadth (effective number of stocks, only when stocks are more than half the portfolio)", () => {
  it("worked example: 4 equal stocks give an effective number of 1 / (4 x 0.25^2) = 4, which scores (4-3)/12 x 100 = 8.3", () => {
    const r = run([stock("A", 250), stock("B", 250), stock("C", 250), stock("D", 250)]);
    expect(comp(r, "breadth").value).toBeCloseTo(4, 10);
    expect(comp(r, "breadth").score).toBeCloseTo(8.333, 2);
  });

  it("worked example: weights 75% / 25% give 1 / (0.5625 + 0.0625) = 1.6, below the 3-stock anchor, so the score is 0", () => {
    const r = run([stock("A", 750), stock("B", 250)]);
    expect(comp(r, "breadth").value).toBeCloseTo(1.6, 10);
    expect(comp(r, "breadth").score).toBe(0);
  });

  it("15 equal stocks (or more) score 100", () => {
    const r = run(Array.from({ length: 15 }, (_, i) => stock(`S${i}`, 100)));
    expect(comp(r, "breadth").value).toBeCloseTo(15, 10);
    expect(comp(r, "breadth").score).toBe(100);
  });

  it("weights are normalised WITHIN the stock sleeve, so cash does not change it", () => {
    const withCash = run([stock("A", 250), stock("B", 250), stock("C", 250), stock("D", 250)], 4000); // stocks are 20% of the portfolio...
    expect(comp(withCash, "breadth").applicable).toBe(false); // ...so breadth does not apply
    const mostly = run([stock("A", 250), stock("B", 250), stock("C", 250), stock("D", 250)], 500); // stocks 66.7%
    expect(comp(mostly, "breadth").value).toBeCloseTo(4, 10);
  });

  it("does not apply when stocks are half the portfolio or less: the funds provide the breadth", () => {
    const r = run([stock("A", 500), equityFund("VOO", 500)], 0, { VOO: bd([["Financials", 1]]) });
    expect(r.breadth.stockShare).toBeCloseTo(0.5, 10);
    expect(comp(r, "breadth").applicable).toBe(false);
    expect(comp(r, "breadth").score).toBeNull();
    expect(comp(r, "breadth").reason).toMatch(/funds already provide the breadth/);
  });
});

describe("the whole score", () => {
  it("averages the applicable components equally: A 0, B 0, C 22.7, D 0 -> 5.68", () => {
    const r = run([stock("A", 400, "Information Technology"), stock("B", 300, "Financials"), stock("C", 300, "Health Care")]);
    expect(comp(r, "top5Stocks").score).toBe(0); // 100% in 3 stocks
    expect(comp(r, "largestStock").score).toBe(0); // 40%
    expect(comp(r, "breadth").value).toBeCloseTo(1 / (0.16 + 0.09 + 0.09), 10); // 2.94 effective stocks
    expect(comp(r, "breadth").score).toBe(0);
    expect(r.score).toBeCloseTo(22.7272727 / 4, 5);
    expect(r.status).toBe("bad");
    expect(r.availability).toBe("ok");
    expect(r.usedWeights.map((w) => w.weight)).toEqual([25, 25, 25, 25]);
  });

  it("re-normalises when components are left out: a fund-only portfolio is scored on sector overweight alone", () => {
    const r = run([equityFund("VOO", 1000)], 0, { VOO: bd(benchFundWeights()) });
    expect(r.excluded.sort()).toEqual(["breadth", "largestStock", "top5Stocks"]);
    expect(r.usedWeights).toEqual([{ id: "sectorOverweight", weight: 100 }]);
    expect(r.score).toBe(100); // the fund IS the benchmark
    expect(r.status).toBe("good");
  });

  it("is 'insufficient data' when nothing can be scored (no stocks, no equities with sectors)", () => {
    const r = run([bondFund("BND", 1000), alt("GLD", 500)]);
    expect(r.availability).toBe("insufficient");
    expect(r.score).toBeNull();
    expect(r.status).toBeNull();
    expect(r.components.every((c) => !c.applicable && c.score === null)).toBe(true);
    expect(r.insufficientReason).toBeTruthy();
    expect(r.summary).toBe("Not enough data to score diversification yet.");
  });

  it("is 'insufficient data' for an equity fund with no weights and no stocks (nothing is guessed)", () => {
    const r = run([equityFund("MYSTERY", 1000)]);
    expect(r.availability).toBe("insufficient");
    expect(r.sector.coverage).toBe(0);
  });

  it("copes with an empty portfolio", () => {
    const r = run([], 0);
    expect(r.availability).toBe("insufficient");
    expect(r.counts.total).toBe(0);
    expect(r.headlineValue).toBe("0");
  });

  it("does not count a zero-priced holding in any weight (but it is still a position)", () => {
    const r = run([stock("A", 500), stock("DEAD", 0)]);
    expect(r.counts.stocks).toBe(2);
    expect(r.topStocks.map((s) => s.ticker)).toEqual(["A"]);
  });
});

describe("summary line (rule-based)", () => {
  it("names the weakest component when it is below the 'good' line", () => {
    const r = run([stock("A", 400, "Information Technology"), stock("B", 300, "Financials"), stock("C", 300, "Health Care")]);
    expect(r.summary).toBe("Your 5 largest stocks make up 100.0% of your portfolio.");
  });
  it("says 'well spread' when every scored component is good (40 stocks of $25, sectors matching the S&P 500)", () => {
    const sectors = Object.entries(BENCH) as [Sector, number][];
    // Each stock is 2.5% of the portfolio, so a sector with weight w has w / 2.5 stocks.
    const stocks = sectors.flatMap(([s, w]) => Array.from({ length: Math.round(w / 2.5) }, (_, k) => stock(`${s.slice(0, 3)}${k}`, 25, s)));
    expect(stocks).toHaveLength(40);
    const r = run(stocks);
    expect(r.score).toBe(100);
    expect(r.status).toBe("good");
    expect(r.summary).toMatch(/^Well spread/);
  });
  it("names the stock when the largest holding is the weak spot", () => {
    // One 30% stock plus a fund that IS the S&P 500: top-5 and breadth do not apply (stocks are under half), sectors match.
    const r = run([stock("BIG", 300, "Information Technology"), equityFund("VOO", 700)], 0, { VOO: bd(benchFundWeights()) });
    expect(comp(r, "largestStock").value).toBeCloseTo(30, 10);
    expect(comp(r, "largestStock").score).toBe(0);
    expect(r.summary).toBe("BIG alone is 30.0% of your portfolio.");
  });
});


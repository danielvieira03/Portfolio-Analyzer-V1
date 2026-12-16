import { describe, expect, it } from "vitest";
import { incomeDependence, incomeSummary, DEFAULT_INCOME_SETTINGS, type IncomeDependenceResult } from "./income-concentration";
import { portfolioIncome } from "@/lib/portfolio/income";
import type { HoldingClass, Position } from "@/lib/portfolio/types";

/** A holding that pays exactly `annual` dollars a year: 100 shares at $50 ($5,000 of value) with a dividend of annual / 100 per share. */
const payer = (ticker: string, annual: number, o: Partial<Position> = {}): Position => ({
  id: ticker,
  ticker,
  name: `${ticker} Co`,
  assetClass: "Equities",
  sector: "Energy",
  subtype: null,
  shares: 100,
  costBasisPerShare: 50,
  currentPrice: 50,
  dividend: annual / 100,
  ...o,
});
const fund = (ticker: string, annual: number) => payer(ticker, annual, { assetClass: "Fixed Income" as HoldingClass, sector: null });

const run = (positions: Position[], cash = 0): IncomeDependenceResult => incomeDependence({ positions, cash });

/** Payers whose annual incomes are exactly `amounts`, named P0, P1, ... */
const many = (amounts: number[]) => amounts.map((a, i) => payer(`P${i}`, a));

describe("top-3 share of annual income", () => {
  it("worked example: 400, 300, 200 of 1,000 is 90%, past the 85% anchor, so the score is 0 and it is flagged", () => {
    const r = run(many([400, 300, 200, 60, 40]));
    expect(r.totalAnnual).toBeCloseTo(1000, 8);
    expect(r.topSharePct).toBeCloseTo(90, 8);
    expect(r.score).toBe(0);
    expect(r.status).toBe("bad");
    expect(r.flag).toBe("dependence");
    expect(r.flagLabel).toBe("Potential income dependence");
    expect(r.headlineValue).toBe("90%");
    expect(r.summary).toBe("Most of your income comes from just 3 holdings.");
  });

  it("worked example: 250, 200, 150 of 1,000 is 60%, between 50% (75) and 65% (50): 75 - (10 / 15) x 25 = 58.3", () => {
    const r = run(many([250, 200, 150, 150, 150, 100]));
    expect(r.topSharePct).toBeCloseTo(60, 8);
    expect(r.score).toBeCloseTo(58.333, 2);
    expect(r.status).toBe("watch");
    expect(r.flag).toBe("dependence");
    expect(r.summary).toBe("More than half of your income comes from just 3 holdings.");
  });

  it("anchors: 40% or less is 100; 50% is 75; 65% is 50; 85% or more is 0", () => {
    // payer lists whose 3 biggest payers give exactly `top3` of 100: three equal payers, and 12 smaller ones sharing the rest
    const share = (top3: number) => run(many([top3 / 3, top3 / 3, top3 / 3, ...Array.from({ length: 12 }, () => (100 - top3) / 12)]));
    expect(share(25).score).toBe(100);
    expect(share(40).score).toBeCloseTo(100, 8);
    expect(share(50).score).toBeCloseTo(75, 8);
    expect(share(65).score).toBeCloseTo(50, 8);
    expect(share(85).score).toBeCloseTo(0, 8);
    expect(share(95).score).toBe(0);
    expect(share(45).score).toBeCloseTo(87.5, 8); // halfway from 100 (40%) to 75 (50%)
  });

  it("exactly 50% scores 75 and is NOT flagged (the flag is for MORE than 50%)", () => {
    const r = run(many([20, 15, 15, 10, 10, 10, 10, 10])); // the top 3 (20 + 15 + 15) are 50 of 100
    expect(r.topSharePct).toBeCloseTo(50, 8);
    expect(r.score).toBeCloseTo(75, 8);
    expect(r.status).toBe("good");
    expect(r.flag).toBeNull();
    expect(r.flagLabel).toBeNull();
    expect(r.summary).toBe("A fair share of your income comes from your top 3 holdings, but not most of it.");
  });

  it("income spread over many holdings scores 100 with no flag: 12 equal payers give 25%", () => {
    const r = run(many(Array.from({ length: 12 }, () => 100)));
    expect(r.topSharePct).toBeCloseTo(25, 8);
    expect(r.score).toBe(100);
    expect(r.flag).toBeNull();
    expect(r.summary).toBe("Your income is well spread across your holdings.");
  });

  it("ranks payers biggest first across asset classes, with each one's share of the total income", () => {
    const r = run([payer("STOCK", 100), fund("BOND", 600), payer("GLD", 50, { assetClass: "Alternatives" as HoldingClass, sector: null }), payer("S2", 150), payer("S3", 100)]);
    expect(r.payers.map((p) => p.ticker)).toEqual(["BOND", "S2", "S3", "STOCK", "GLD"]); // S3 and STOCK tie at $100: by ticker
    expect(r.payers[0].category).toBe("Fixed Income");
    expect(r.payers[0].shareOfIncome).toBeCloseTo(0.6, 10);
    expect(r.payers.reduce((t, p) => t + p.shareOfIncome, 0)).toBeCloseTo(1, 10);
    expect(r.topPayers.map((p) => p.ticker)).toEqual(["BOND", "S2", "S3"]);
    expect(r.topSharePct).toBeCloseTo(85, 8); // (600 + 150 + 100) / 1000
  });

  it("matches the Income tab exactly: the same total, and the same holdings", () => {
    const positions = [payer("A", 123.45), fund("B", 678.9), payer("C", 55), payer("D", 77.7), payer("E", 9.99)];
    const r = run(positions, 1000);
    const tab = portfolioIncome(positions, 1000);
    expect(r.totalAnnual).toBeCloseTo(tab.total.expected, 8);
    expect(r.monthly).toBeCloseTo(tab.monthly, 8);
    expect(r.portfolioYield).toBeCloseTo(tab.yield!, 10);
    expect(r.payerCount).toBe(tab.contributingCount);
  });

  it("ties in dollars are broken by ticker, so the order never jumps around", () => {
    const r = run(many([100, 100, 100, 100, 100]));
    expect(r.payers.map((p) => p.ticker)).toEqual(["P0", "P1", "P2", "P3", "P4"]);
  });
});

describe("fairness: too few payers is not scored", () => {
  it("with 3 income payers the top-3 share is 100% by construction: not scored, flagged as 'only 3 holdings', excluded", () => {
    const r = run(many([500, 300, 200]));
    expect(r.availability).toBe("not_applicable");
    expect(r.score).toBeNull();
    expect(r.status).toBeNull();
    expect(r.topSharePct).toBeCloseTo(100, 8);
    expect(r.flag).toBe("few_payers");
    expect(r.flagLabel).toBe("Income from only 3 holdings");
    expect(r.headlineValue).toBe("3");
    expect(r.summary).toMatch(/only 3 holdings/);
    expect(r.payers).toHaveLength(3);
  });
  it("1 and 2 payers are not scored either; the wording is singular for one", () => {
    expect(run(many([100])).flagLabel).toBe("Income from only 1 holding");
    expect(run(many([100, 50])).availability).toBe("not_applicable");
  });
  it("4 payers is the first that is scored", () => {
    const r = run(many([100, 100, 100, 100]));
    expect(r.availability).toBe("ok");
    expect(r.topSharePct).toBeCloseTo(75, 8);
  });
});

describe("no income, and missing data (never guessed)", () => {
  it("no holding pays income: a friendly 'not applicable' state, excluded from the score", () => {
    const r = run([payer("ZERO", 0), payer("ZERO2", 0)]);
    expect(r.availability).toBe("not_applicable");
    expect(r.score).toBeNull();
    expect(r.flag).toBeNull();
    expect(r.summary).toBe("None of your holdings pay income, so there is nothing to measure here.");
    expect(r.headlineUnit).toBe("no income-paying holdings");
    expect(run([], 500).availability).toBe("not_applicable");
  });

  it("holdings with no dividend data are left out and listed; if NOTHING is known it says 'insufficient', not 'no income'", () => {
    const unknown = [payer("U1", 0, { dividend: null }), payer("U2", 0, { dividend: undefined })];
    const r = run(unknown);
    expect(r.availability).toBe("insufficient");
    expect(r.unavailable.map((u) => u.ticker)).toEqual(["U1", "U2"]);
    expect(r.summary).toMatch(/not available yet/);
    expect(r.reason).toMatch(/U1, U2/);
  });

  it("a holding with unknown dividend does not count as 0 or as a payer: the others are measured as they are, and it is listed", () => {
    const r = run([...many([400, 300, 200, 100]), payer("UNK", 0, { dividend: null })]);
    expect(r.availability).toBe("ok");
    expect(r.payerCount).toBe(4);
    expect(r.unavailable.map((u) => u.ticker)).toEqual(["UNK"]);
    expect(r.topSharePct).toBeCloseTo(90, 8);
  });

  it("a dividend of exactly 0 is a holding that pays nothing: not a payer and not 'unavailable'", () => {
    const r = run([...many([400, 300, 200, 100]), payer("NOPAY", 0)]);
    expect(r.payerCount).toBe(4);
    expect(r.unavailable).toEqual([]);
  });

  it("cash interest is not income here (the Income tab does not count it either)", () => {
    expect(run(many([400, 300, 200, 100]), 1_000_000).totalAnnual).toBeCloseTo(1000, 8);
  });
});

describe("information only: income and yield do not change the score", () => {
  it("the same shares with very different dollar amounts and yields score the same", () => {
    const small = run(many([40, 30, 20, 10]));
    const large = run(many([4000, 3000, 2000, 1000]));
    expect(small.score).toBeCloseTo(large.score!, 10);
    expect(small.portfolioYield).not.toBe(large.portfolioYield);
  });
  it("lists the settings it uses: top 3, flag above 50%, at least 4 payers", () => {
    expect(DEFAULT_INCOME_SETTINGS.topN).toBe(3);
    expect(DEFAULT_INCOME_SETTINGS.flagAboveShare).toBe(50);
    expect(DEFAULT_INCOME_SETTINGS.minPayersToScore).toBe(4);
  });
  it("the summary bands follow the anchors", () => {
    expect(incomeSummary(30, DEFAULT_INCOME_SETTINGS)).toMatch(/well spread/);
    expect(incomeSummary(45, DEFAULT_INCOME_SETTINGS)).toMatch(/fair share/);
    expect(incomeSummary(60, DEFAULT_INCOME_SETTINGS)).toMatch(/More than half/);
    expect(incomeSummary(80, DEFAULT_INCOME_SETTINGS)).toMatch(/Most of your income/);
  });
});

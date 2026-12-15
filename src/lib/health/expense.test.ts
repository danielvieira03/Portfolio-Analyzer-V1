import { describe, expect, it } from "vitest";
import { costWord, expenseRatio, firstDirection, sortFunds, type ExpenseResult } from "./expense";
import { EXPENSE } from "@/config/health";
import type { ExpenseRecord, HoldingClass, Position } from "@/lib/portfolio/types";

const fresh = "2026-12-08T12:00:00.000Z";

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
const stock = (t: string, v: number) => pos(t, v);
const etf = (t: string, v: number) => pos(t, v, { sector: "Diversified" });
const bond = (t: string, v: number) => pos(t, v, { assetClass: "Fixed Income" as HoldingClass, sector: null });
const alt = (t: string, v: number) => pos(t, v, { assetClass: "Alternatives" as HoldingClass, sector: null });
const fee = (pct: number | null): ExpenseRecord => ({ pct, checkedAt: fresh });

const run = (positions: Position[], ratios: Record<string, ExpenseRecord> = {}, overrides: Record<string, number> = {}, cash = 0): ExpenseResult =>
  expenseRatio({ positions, cash, expenseRatios: ratios, expenseOverrides: overrides });

describe("worked example, in dollars first", () => {
  // Fund A $10,000 at 0.20% = $20; fund B $5,000 at 0.50% = $25; a $5,000 stock (0%); $1,000 cash. Total portfolio $21,000.
  const positions = [etf("A", 10_000), etf("B", 5_000), stock("S", 5_000)];
  const ratios = { A: fee(0.2), B: fee(0.5) };
  const r = run(positions, ratios, {}, 1_000);

  it("annual fee = 10,000 x 0.20% + 5,000 x 0.50% = $20 + $25 = $45", () => {
    expect(r.annualFee).toBeCloseTo(45, 10);
    expect(r.headlineValue).toBe("$45");
  });

  it("portfolio expense ratio = 45 / 21,000 = 0.2143% (stocks and cash count in the denominator)", () => {
    expect(r.totalValue).toBe(21_000);
    expect(r.portfolioPct).toBeCloseTo(0.2143, 4);
    expect(r.headlineUnit).toBe("per year in fund fees · 0.21% of your portfolio");
  });

  it("fund-sleeve expense ratio = 45 / 15,000 = 0.30%, the input of the score", () => {
    expect(r.fundValue).toBe(15_000);
    expect(r.fundSleevePct).toBeCloseTo(0.3, 10);
  });

  it("score = between 0.25% (75) and 0.40% (50): 75 - (0.05 / 0.15) x 25 = 66.7, 'watch'", () => {
    expect(r.score).toBeCloseTo(66.667, 2);
    expect(r.status).toBe("watch");
    expect(r.availability).toBe("ok");
    expect(r.coverage).toBe(1);
  });

  it("lists funds costliest first with each one's share of the total fee: B $25 (55.6%), then A $20 (44.4%)", () => {
    expect(r.funds.map((f) => f.ticker)).toEqual(["B", "A"]);
    expect(r.funds[0].annualFee).toBeCloseTo(25, 10);
    expect(r.funds[0].shareOfFees).toBeCloseTo(25 / 45, 10);
    expect(r.funds[1].shareOfFees).toBeCloseTo(20 / 45, 10);
    expect(r.funds.reduce((t, f) => t + f.shareOfFees, 0)).toBeCloseTo(1, 10);
  });

  it("the summary uses the fund-sleeve figure and says 'moderate' between 0.25% and 0.40%", () => {
    expect(r.summary).toBe("Your funds charge about 0.30% a year on average, which is moderate.");
  });

  it("holding stocks does not make fund costs look cheaper: the score is the same with or without them", () => {
    const withoutStock = run([etf("A", 10_000), etf("B", 5_000)], ratios, {}, 0);
    expect(withoutStock.score).toBeCloseTo(r.score!, 10);
    expect(withoutStock.portfolioPct).toBeGreaterThan(r.portfolioPct!); // only the portfolio-wide figure changes
  });
});

describe("what counts as a fund", () => {
  it("equity ETFs, bond funds and alternatives all count; individual stocks never do (0%)", () => {
    const r = run([etf("VOO", 1000), bond("BND", 1000), alt("GLD", 1000), stock("AAPL", 9000)], { VOO: fee(0.03), BND: fee(0.03), GLD: fee(0.4) });
    expect(r.funds.map((f) => f.ticker).sort()).toEqual(["BND", "GLD", "VOO"]);
    expect(r.funds.find((f) => f.ticker === "GLD")?.kind).toBe("alternative");
    expect(r.fundValue).toBe(3000);
    expect(r.annualFee).toBeCloseTo(0.3 + 0.3 + 4, 10);
  });

  it("each fund carries its asset class, for the tag after its name: equity, fixed income or alternative", () => {
    const r = run([etf("VOO", 1000), bond("BND", 1000), alt("GLD", 1000)], { VOO: fee(0.03), BND: fee(0.03), GLD: fee(0.4) });
    const cls = Object.fromEntries(r.funds.map((f) => [f.ticker, f.assetClass]));
    expect(cls).toEqual({ VOO: "Equities", BND: "Fixed Income", GLD: "Alternatives" });
  });

  it("is 'not applicable' with no funds (only stocks and cash), and excluded rather than scored", () => {
    const r = run([stock("A", 1000)], {}, {}, 500);
    expect(r.availability).toBe("not_applicable");
    expect(r.score).toBeNull();
    expect(r.status).toBeNull();
    expect(r.summary).toMatch(/no funds/);
    expect(run([], {}).availability).toBe("not_applicable");
  });

  it("ignores a zero-value fund", () => {
    const r = run([etf("A", 1000), etf("DEAD", 0)], { A: fee(0.1) });
    expect(r.missing).toEqual([]);
    expect(r.fundValue).toBe(1000);
  });
});

describe("score anchors (fund-sleeve ratio, percent a year)", () => {
  const single = (pct: number) => run([etf("F", 10_000)], { F: fee(pct) });

  it("0.10% or less is 100; 0.25% is 75; 0.40% is 50; 0.75% or more is 0", () => {
    expect(single(0.03).score).toBe(100);
    expect(single(0.1).score).toBe(100);
    expect(single(0.25).score).toBeCloseTo(75, 10);
    expect(single(0.4).score).toBeCloseTo(50, 10);
    expect(single(0.75).score).toBe(0);
    expect(single(1.2).score).toBe(0);
  });
  it("is a straight line between the anchors: 0.175% is halfway from 100 to 75 = 87.5; 0.575% is halfway from 50 to 0 = 25", () => {
    expect(single(0.175).score).toBeCloseTo(87.5, 10);
    expect(single(0.575).score).toBeCloseTo(25, 10);
  });
  it("labels the cost: low up to 0.25%, moderate up to 0.40%, high above", () => {
    expect(costWord(0.2, EXPENSE.fundSleeve)).toBe("low");
    expect(costWord(0.25, EXPENSE.fundSleeve)).toBe("low");
    expect(costWord(0.3, EXPENSE.fundSleeve)).toBe("moderate");
    expect(costWord(0.5, EXPENSE.fundSleeve)).toBe("high");
    expect(single(0.5).summary).toMatch(/which is high\.$/);
  });
});

describe("missing data and coverage (a missing fee is never 0%)", () => {
  it("a fund with no ratio is left out of the totals and listed; the fund-sleeve ratio is over the funds that have one", () => {
    // A $15,000 at 0.20% = $30, and C $5,000 with no data: coverage is 15,000 / 20,000 = 75%.
    const r = run([etf("A", 15_000), etf("C", 5_000)], { A: fee(0.2), C: fee(null) });
    expect(r.coverage).toBeCloseTo(0.75, 10);
    expect(r.availability).toBe("ok");
    expect(r.annualFee).toBeCloseTo(30, 10);
    expect(r.fundSleevePct).toBeCloseTo(0.2, 10); // 30 / 15,000, not 30 / 20,000
    expect(r.missing).toEqual([{ ticker: "C", name: "C Co", value: 5_000 }]);
  });

  it("a fund the provider was never asked about (no record at all) is missing too", () => {
    const r = run([etf("A", 15_000), etf("NEW", 1_000)], { A: fee(0.2) });
    expect(r.missing.map((m) => m.ticker)).toEqual(["NEW"]);
  });

  it("below 70% of fund value is 'insufficient data': no score, no totals, and it says why", () => {
    const r = run([etf("A", 15_000), etf("C", 7_000)], { A: fee(0.2) }); // 15 / 22 = 68.2%
    expect(r.coverage).toBeCloseTo(15 / 22, 10);
    expect(r.availability).toBe("insufficient");
    expect(r.score).toBeNull();
    expect(r.annualFee).toBeNull();
    expect(r.fundSleevePct).toBeNull();
    expect(r.funds).toEqual([]);
    expect(r.reason).toMatch(/68\.18%/);
    expect(r.reason).toMatch(/by hand/);
    expect(r.missing.map((m) => m.ticker)).toEqual(["C"]);
  });

  it("exactly 70% is enough; no fees at all is insufficient (0% coverage), not a score of 100", () => {
    expect(run([etf("A", 7_000), etf("C", 3_000)], { A: fee(0.2) }).availability).toBe("ok");
    const none = run([etf("A", 1_000)], {});
    expect(none.coverage).toBe(0);
    expect(none.availability).toBe("insufficient");
    expect(none.score).toBeNull();
  });

  it("missing funds are listed biggest first", () => {
    const r = run([etf("A", 100_000), etf("SMALL", 1_000), etf("BIGGER", 5_000)], { A: fee(0.1) });
    expect(r.missing.map((m) => m.ticker)).toEqual(["BIGGER", "SMALL"]);
  });
});

describe("manual overrides", () => {
  it("fill in a fund the provider had no ratio for, and are flagged as manual", () => {
    const r = run([etf("A", 15_000), etf("C", 7_000)], { A: fee(0.2) }, { C: 0.5 });
    expect(r.availability).toBe("ok"); // coverage is now 100%
    expect(r.missing).toEqual([]);
    expect(r.manualCount).toBe(1);
    expect(r.funds.find((f) => f.ticker === "C")).toMatchObject({ manual: true, ratioPct: 0.5, providerPct: null });
    expect(r.annualFee).toBeCloseTo(30 + 35, 10);
  });

  it("take precedence over the provider's ratio, which is kept for reference", () => {
    const r = run([etf("A", 10_000)], { A: fee(0.2) }, { A: 0.05 });
    expect(r.funds[0]).toMatchObject({ manual: true, ratioPct: 0.05, providerPct: 0.2 });
    expect(r.score).toBe(100);
  });

  it("a manual 0% is a real value (a free fund), not 'missing'", () => {
    const r = run([etf("FREE", 10_000)], {}, { FREE: 0 });
    expect(r.availability).toBe("ok");
    expect(r.annualFee).toBe(0);
    expect(r.fundSleevePct).toBe(0);
    expect(r.score).toBe(100);
    expect(r.funds[0].shareOfFees).toBe(0); // no division by a zero total
  });

  it("match by upper-case ticker", () => {
    const r = run([etf("voo", 10_000)], { VOO: fee(0.03) });
    expect(r.funds[0].ratioPct).toBe(0.03);
  });
});

describe("highlighting the costliest funds (by dollar fee, not by ratio)", () => {
  it("marks the 3 biggest dollar fees: a big cheap fund can out-cost a small expensive one", () => {
    const r = run(
      [etf("BIG", 100_000), etf("PRICEY", 1_000), etf("MID", 20_000), etf("MID2", 15_000), etf("SMALL", 500)],
      { BIG: fee(0.1), PRICEY: fee(1.0), MID: fee(0.3), MID2: fee(0.2), SMALL: fee(0.9) },
    );
    // dollar fees: BIG 100, MID 60, MID2 30, PRICEY 10, SMALL 4.5
    expect(r.funds.map((f) => f.ticker)).toEqual(["BIG", "MID", "MID2", "PRICEY", "SMALL"]);
    expect(r.funds.filter((f) => f.costliest).map((f) => f.ticker)).toEqual(["BIG", "MID", "MID2"]);
  });
  it("with fewer than 3 funds they are all highlighted", () => {
    expect(run([etf("A", 1000), etf("B", 1000)], { A: fee(0.1), B: fee(0.2) }).funds.every((f) => f.costliest)).toBe(true);
  });
});

describe("the fund list is ordered by what each fund costs the portfolio in dollars", () => {
  it("is strictly by dollar fee, highest first, even when a smaller fund has the highest expense ratio", () => {
    const r = run(
      [etf("HUGE", 200_000), etf("MIDDLE", 50_000), etf("TINY", 2_000), bond("BONDY", 120_000), alt("ALT", 10_000)],
      { HUGE: fee(0.05), MIDDLE: fee(0.4), TINY: fee(1.5), BONDY: fee(0.12), ALT: fee(0.9) },
    );
    // dollar fees: MIDDLE 200, HUGE 100, BONDY 144, ALT 90, TINY 30  ->  MIDDLE, BONDY, HUGE, ALT, TINY
    expect(r.funds.map((f) => f.ticker)).toEqual(["MIDDLE", "BONDY", "HUGE", "ALT", "TINY"]);
    const fees = r.funds.map((f) => f.annualFee);
    expect([...fees].sort((a, b) => b - a)).toEqual(fees);
    // the highest EXPENSE RATIO (TINY, 1.5%) is last, because it costs the least in dollars
    expect(Math.max(...r.funds.map((f) => f.ratioPct))).toBe(r.funds.find((f) => f.ticker === "TINY")?.ratioPct);
    expect(r.funds[r.funds.length - 1].ticker).toBe("TINY");
  });
  it("ties in dollars are broken by ticker, so the order never jumps around", () => {
    const r = run([etf("B", 1_000), etf("A", 1_000)], { A: fee(0.2), B: fee(0.2) });
    expect(r.funds.map((f) => f.ticker)).toEqual(["A", "B"]);
  });
});

describe("sorting the fund list by a column (the table headings)", () => {
  // value / ratio / fee: BIG 100,000 @ 0.05% = $50 | MID 20,000 @ 0.40% = $80 | SMALL 2,000 @ 1.00% = $20
  const r = run([etf("BIG", 100_000), etf("MID", 20_000), etf("SMALL", 2_000)], { BIG: fee(0.05), MID: fee(0.4), SMALL: fee(1.0) });
  const order = (key: Parameters<typeof sortFunds>[1], dir: Parameters<typeof sortFunds>[2]) => sortFunds(r.funds, key, dir).map((f) => f.ticker);

  it("market value: highest first, then lowest first", () => {
    expect(order("value", "desc")).toEqual(["BIG", "MID", "SMALL"]);
    expect(order("value", "asc")).toEqual(["SMALL", "MID", "BIG"]);
  });
  it("annual fee: highest dollar fee first, then lowest first", () => {
    expect(order("fee", "desc")).toEqual(["MID", "BIG", "SMALL"]);
    expect(order("fee", "asc")).toEqual(["SMALL", "BIG", "MID"]);
  });
  it("expense ratio: the fund with the highest ratio first, then lowest first (a different order from the dollar fee)", () => {
    expect(order("ratio", "desc")).toEqual(["SMALL", "MID", "BIG"]);
    expect(order("ratio", "asc")).toEqual(["BIG", "MID", "SMALL"]);
  });
  it("share of fees follows the dollar fee", () => {
    expect(order("share", "desc")).toEqual(["MID", "BIG", "SMALL"]);
  });
  it("fund: alphabetical by ticker", () => {
    expect(order("fund", "asc")).toEqual(["BIG", "MID", "SMALL"]);
    expect(order("fund", "desc")).toEqual(["SMALL", "MID", "BIG"]);
  });
  it("a column starts highest first (text starts A to Z), and ties are broken by ticker", () => {
    expect(firstDirection("value")).toBe("desc");
    expect(firstDirection("fee")).toBe("desc");
    expect(firstDirection("ratio")).toBe("desc");
    expect(firstDirection("fund")).toBe("asc");
    const tie = run([etf("B", 1_000), etf("A", 1_000)], { A: fee(0.2), B: fee(0.2) });
    expect(sortFunds(tie.funds, "fee", "desc").map((f) => f.ticker)).toEqual(["A", "B"]);
    expect(sortFunds(tie.funds, "fee", "asc").map((f) => f.ticker)).toEqual(["A", "B"]);
  });
  it("does not change the list it is given", () => {
    const before = r.funds.map((f) => f.ticker);
    sortFunds(r.funds, "ratio", "asc");
    expect(r.funds.map((f) => f.ticker)).toEqual(before);
  });
});

describe("no fee drag projection, fund-level costs only", () => {
  it("the result carries no long-term projection (annual figures only)", () => {
    const r = run([etf("A", 10_000)], { A: fee(0.2) });
    expect(Object.keys(r).some((k) => /projection|drag|decade|years/i.test(k))).toBe(false);
  });
});

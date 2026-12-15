import { describe, expect, it } from "vitest";
import { betaSummary, equityBeta, scenariosFor, type BetaResult } from "./beta";
import type { BetaRecord, HoldingClass, Position } from "@/lib/portfolio/types";

const NOW = new Date("2026-12-10T12:00:00Z");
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
const etf = (ticker: string, value: number) => pos(ticker, value, { sector: "Diversified" });
const bond = (ticker: string, value: number) => pos(ticker, value, { assetClass: "Fixed Income" as HoldingClass, sector: null });
const rec = (beta: number | null, checkedAt = fresh): BetaRecord => ({ beta, checkedAt });

const run = (positions: Position[], betas: Record<string, BetaRecord>, target = 1): BetaResult => equityBeta({ positions, betas, target, now: NOW });

describe("portfolio beta (equity-value-weighted, provider betas)", () => {
  // $600 at 1.2 and $400 at 0.8: (600 x 1.2 + 400 x 0.8) / 1,000 = (720 + 320) / 1,000 = 1.04.
  const positions = [pos("A", 600), pos("B", 400)];
  const betas = { A: rec(1.2), B: rec(0.8) };

  it("worked example: 60% at beta 1.2 and 40% at 0.8 give 0.72 + 0.32 = 1.04", () => {
    const r = run(positions, betas);
    expect(r.portfolioBeta).toBeCloseTo(1.04, 10);
    expect(r.availability).toBe("ok");
    expect(r.coverage).toBe(1);
    expect(r.headlineValue).toBe("1.04");
  });

  it("each position's contribution is weight x beta, the contributions add up to the portfolio beta, and shares add up to 100%", () => {
    const r = run(positions, betas);
    expect(r.contributors.map((c) => c.ticker)).toEqual(["A", "B"]); // biggest contribution first
    expect(r.contributors[0].weight).toBeCloseTo(0.6, 10);
    expect(r.contributors[0].contribution).toBeCloseTo(0.72, 10);
    expect(r.contributors[0].shareOfBeta).toBeCloseTo(0.72 / 1.04, 10);
    expect(r.contributors.reduce((t, c) => t + c.contribution, 0)).toBeCloseTo(1.04, 10);
    expect(r.contributors.reduce((t, c) => t + (c.shareOfBeta ?? 0), 0)).toBeCloseTo(1, 10);
  });

  it("scenario worked example: $1,000 of equities at beta 1.04: market -20% is -20.8% = -$208; +10% is +10.4% = +$104", () => {
    const r = run(positions, betas);
    expect(r.scenarios.map((s) => s.marketMovePct)).toEqual([-20, -10, 10, 20]);
    expect(r.scenarios[0].equityChangePct).toBeCloseTo(-20.8, 10);
    expect(r.scenarios[0].equityChangeValue).toBeCloseTo(-208, 10);
    expect(r.scenarios[2].equityChangePct).toBeCloseTo(10.4, 10);
    expect(r.scenarios[2].equityChangeValue).toBeCloseTo(104, 10);
    expect(r.scenarios[3].equityChangeValue).toBeCloseTo(208, 10);
  });
});

describe("scenariosFor (also used by the 'what if my beta were...' slider)", () => {
  it("worked example: $1,000 of equities at a what-if beta of 1.5: market -20% is -30% = -$300; +10% is +15% = +$150", () => {
    const s = scenariosFor(1.5, 1000, [-20, -10, 10, 20]);
    expect(s.map((x) => x.equityChangePct)).toEqual([-30, -15, 15, 30]);
    expect(s.map((x) => x.equityChangeValue)).toEqual([-300, -150, 150, 300]);
  });
  it("at the portfolio's own beta it gives exactly the scenarios the result carries", () => {
    const r = run([pos("A", 600), pos("B", 400)], { A: rec(1.2), B: rec(0.8) });
    expect(scenariosFor(r.portfolioBeta!, r.coveredValue, [-20, -10, 10, 20])).toEqual(r.scenarios);
  });
  it("a beta of 0 means no change, and a negative beta moves against the market", () => {
    expect(scenariosFor(0, 1000, [-20, 20]).map((x) => x.equityChangeValue + 0)).toEqual([0, 0]);
    expect(scenariosFor(-0.5, 1000, [-20, 20]).map((x) => x.equityChangeValue)).toEqual([100, -100]);
  });
});

describe("score: alignment with the TARGET beta, not 'lower is better'", () => {
  const positions = [pos("A", 600), pos("B", 400)];
  const betas = { A: rec(1.2), B: rec(0.8) }; // portfolio beta 1.04

  it("target 1.00: distance 0.04 is inside the 0.10 anchor, so the score is 100", () => {
    const r = run(positions, betas, 1);
    expect(r.deviation).toBeCloseTo(0.04, 10);
    expect(r.score).toBe(100);
    expect(r.status).toBe("good");
  });

  it("target 1.20 (Growth): distance 0.16 is 30% of the way from 0.10 (100) to 0.30 (60), so 100 - 0.3 x 40 = 88", () => {
    expect(run(positions, betas, 1.2).score).toBeCloseTo(88, 10);
  });

  it("target 0.70 (Conservative): distance 0.34 scores 60 - (0.04 / 0.30) x 60 = 52", () => {
    expect(run(positions, betas, 0.7).score).toBeCloseTo(52, 10);
  });

  it("the same portfolio scores 100 for a target that matches it and poorly for one that does not (a low beta is not rewarded by itself)", () => {
    const low = [pos("U", 1000)];
    const lowBeta = { U: rec(0.7) };
    expect(run(low, lowBeta, 0.7).score).toBe(100); // matches a Conservative target
    expect(run(low, lowBeta, 1.2).score).toBeCloseTo(20, 8); // distance 0.5: 60 - (0.5 - 0.3) / 0.3 x 60 = 20
  });

  it("a distance of 0.60 or more scores 0, and a score of 0 is still a real score (not 'missing')", () => {
    const r = run([pos("H", 1000)], { H: rec(1.7) }, 1);
    expect(r.deviation).toBeCloseTo(0.7, 10);
    expect(r.score).toBe(0);
    expect(r.availability).toBe("ok");
  });
});

describe("what counts: equities only, funds as one position", () => {
  it("an equity fund counts at the fund's own beta (no look-through), alongside stocks", () => {
    const r = run([etf("VOO", 500), pos("A", 500)], { VOO: rec(1.0), A: rec(1.4) });
    expect(r.portfolioBeta).toBeCloseTo(1.2, 10);
    expect(r.contributors.find((c) => c.ticker === "VOO")?.kind).toBe("fund");
    expect(r.contributors.find((c) => c.ticker === "A")?.kind).toBe("stock");
  });

  it("bond funds, alternatives and cash are outside the metric even if they have a beta saved", () => {
    const alt = pos("GLD", 5000, { assetClass: "Alternatives" as HoldingClass, sector: null });
    const r = run([pos("A", 1000), bond("BND", 9000), alt], { A: rec(1.1), BND: rec(0.99), GLD: rec(0.1) });
    expect(r.portfolioBeta).toBeCloseTo(1.1, 10);
    expect(r.equityValue).toBe(1000);
    expect(r.contributors.map((c) => c.ticker)).toEqual(["A"]);
  });

  it("is 'not applicable' with no equities at all", () => {
    const r = run([bond("BND", 1000)], { BND: rec(0.99) });
    expect(r.availability).toBe("not_applicable");
    expect(r.score).toBeNull();
    expect(r.status).toBeNull();
    expect(r.summary).toMatch(/no equities/);
    expect(run([], {}).availability).toBe("not_applicable");
  });

  it("ignores a zero-value position", () => {
    const r = run([pos("A", 1000), pos("DEAD", 0)], { A: rec(1.1) });
    expect(r.equityValue).toBe(1000);
    expect(r.excluded).toEqual([]);
  });
});

describe("missing data and coverage (never counted as 0 or 100)", () => {
  it("a holding with no beta is left out and listed; the result is weighted over the holdings that have one", () => {
    // $1,000 with beta (1.2) and $200 without: coverage 83.3%, beta 1.2 (not dragged down by the missing one).
    const r = run([pos("A", 1000), pos("MISS", 200), pos("NULL", 100)], { A: rec(1.2), NULL: rec(null) });
    expect(r.coverage).toBeCloseTo(1000 / 1300, 10);
    expect(r.portfolioBeta).toBeCloseTo(1.2, 10);
    expect(r.excluded.map((e) => e.ticker)).toEqual(["MISS", "NULL"]); // biggest first; a saved 'none' counts as missing too
    expect(r.availability).toBe("ok");
  });

  it("below 70% of equity value is 'insufficient data': no score, no beta shown, and it says why", () => {
    const r = run([pos("A", 600), pos("B", 400)], { A: rec(1.2) }); // 60% coverage
    expect(r.coverage).toBeCloseTo(0.6, 10);
    expect(r.availability).toBe("insufficient");
    expect(r.score).toBeNull();
    expect(r.portfolioBeta).toBeNull();
    expect(r.contributors).toEqual([]);
    expect(r.scenarios).toEqual([]);
    expect(r.reason).toMatch(/60\.0%/);
    expect(r.excluded.map((e) => e.ticker)).toEqual(["B"]);
  });

  it("exactly 70% is enough", () => {
    const r = run([pos("A", 700), pos("B", 300)], { A: rec(1.1) });
    expect(r.coverage).toBeCloseTo(0.7, 10);
    expect(r.availability).toBe("ok");
  });

  it("no betas at all is insufficient (coverage 0%), not a score of 0", () => {
    const r = run([pos("A", 1000)], {});
    expect(r.coverage).toBe(0);
    expect(r.availability).toBe("insufficient");
    expect(r.score).toBeNull();
  });

  it("flags betas older than a week as due for a refresh, but still uses them", () => {
    const old = "2026-12-01T12:00:00.000Z"; // 9 days before NOW
    const r = run([pos("A", 500), pos("B", 500)], { A: rec(1.2, old), B: rec(0.8) });
    expect(r.stale).toEqual(["A"]);
    expect(r.portfolioBeta).toBeCloseTo(1.0, 10);
  });
});

describe("edge cases", () => {
  it("a negative beta lowers the portfolio beta, and shares of beta are not shown when the portfolio beta is not above zero", () => {
    const r = run([pos("A", 500), pos("INV", 500)], { A: rec(0.4), INV: rec(-0.6) }); // -0.1 overall
    expect(r.portfolioBeta).toBeCloseTo(-0.1, 10);
    expect(r.contributors.every((c) => c.shareOfBeta === null)).toBe(true);
    expect(r.summary).toBe("Your equity holdings have tended to move against the market.");
    expect(r.score).toBeCloseTo(0, 10); // distance 1.1
  });

  it("lists at most the 10 biggest contributors", () => {
    const many = Array.from({ length: 12 }, (_, i) => pos(`T${i}`, 100 + i));
    const betas = Object.fromEntries(many.map((p) => [p.ticker, rec(1)]));
    const r = run(many, betas);
    expect(r.contributors).toHaveLength(10);
    expect(r.contributors[0].ticker).toBe("T11"); // the biggest holding (same beta) adds most
  });

  it("matches saved betas by upper-case ticker", () => {
    const r = run([pos("aapl", 1000)], { AAPL: rec(1.07) });
    expect(r.portfolioBeta).toBeCloseTo(1.07, 10);
  });

  it("an unreadable saved date counts as old, not as fresh", () => {
    const r = run([pos("A", 1000)], { A: rec(1.1, "not a date") });
    expect(r.stale).toEqual(["A"]);
  });
});

describe("summary line (relative to the market, not the target)", () => {
  it("says how much more or less sensitive than the S&P 500", () => {
    expect(betaSummary(1.12, 1)).toBe("Your equity holdings are about 12% more sensitive to market moves than the S&P 500.");
    expect(betaSummary(0.85, 1)).toBe("Your equity holdings are about 15% less sensitive to market moves than the S&P 500.");
  });
  it("says 'in line' within 0.03 of the market, and handles a negative beta", () => {
    expect(betaSummary(1.02, 1)).toBe("Your equity holdings move about in line with the S&P 500.");
    expect(betaSummary(0.98, 1)).toBe("Your equity holdings move about in line with the S&P 500.");
    expect(betaSummary(-0.2, 1)).toMatch(/against the market/);
  });
  it("the headline carries the target too", () => {
    const r = run([pos("A", 1000)], { A: rec(1.32) }, 0.7);
    expect(r.headlineUnit).toBe("portfolio beta vs market 1.00 · your target 0.70");
    expect(r.summary).toBe("Your equity holdings are about 32% more sensitive to market moves than the S&P 500.");
  });
});

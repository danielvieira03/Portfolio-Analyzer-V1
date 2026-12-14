import { describe, expect, it } from "vitest";
import { BETA, DIVERSIFICATION, EXPENSE, INCOME, STATUS_THRESHOLDS } from "@/config/health";
import { interpolate, roundScore, statusFor, validateAnchors, weightedAverage } from "./scoring";

describe("interpolate (piecewise-linear)", () => {
  const two = [{ x: 5, score: 100 }, { x: 25, score: 0 }];

  it("is exactly the anchor score at an anchor", () => {
    expect(interpolate(5, two)).toBe(100);
    expect(interpolate(25, two)).toBe(0);
  });

  it("worked example: halfway between (5 -> 100) and (25 -> 0) is 50; a quarter of the way is 75", () => {
    expect(interpolate(15, two)).toBe(50);
    expect(interpolate(10, two)).toBe(75);
  });

  it("clamps below the first anchor and above the last", () => {
    expect(interpolate(0, two)).toBe(100);
    expect(interpolate(-50, two)).toBe(100);
    expect(interpolate(60, two)).toBe(0);
  });

  it("works with several anchors: expense ratio 0.325% is halfway between 0.25 (75) and 0.40 (50)", () => {
    expect(interpolate(0.325, EXPENSE.fundSleeve)).toBeCloseTo(62.5, 10);
    expect(interpolate(0.1, EXPENSE.fundSleeve)).toBe(100);
    expect(interpolate(0.75, EXPENSE.fundSleeve)).toBe(0);
  });

  it("works when the score goes UP as the value grows (breadth: 3 -> 0, 15 -> 100)", () => {
    expect(interpolate(9, DIVERSIFICATION.breadth)).toBe(50);
    expect(interpolate(2, DIVERSIFICATION.breadth)).toBe(0);
    expect(interpolate(40, DIVERSIFICATION.breadth)).toBe(100);
  });

  it("beta worked example: target 1.00, portfolio 1.12 is a distance of 0.12, so 100 - (0.02/0.20)*40 = 96", () => {
    expect(interpolate(0.12, BETA.deviation)).toBeCloseTo(96, 10);
    expect(interpolate(0.45, BETA.deviation)).toBeCloseTo(30, 10); // halfway between 0.30 (60) and 0.60 (0)
  });

  it("income worked example: top-3 share 57.5% is halfway between 50 (75) and 65 (50), so 62.5", () => {
    expect(interpolate(57.5, INCOME.top3Share)).toBeCloseTo(62.5, 10);
  });

  it("rejects unusable anchors and values that are not numbers", () => {
    expect(() => interpolate(1, [{ x: 1, score: 0 }])).toThrow();
    expect(() => interpolate(1, [{ x: 5, score: 0 }, { x: 1, score: 100 }])).toThrow();
    expect(() => interpolate(Number.NaN, two)).toThrow();
  });
});

describe("validateAnchors", () => {
  it("accepts increasing anchors with scores 0-100", () => {
    expect(validateAnchors([{ x: 0, score: 100 }, { x: 1, score: 0 }])).toBeNull();
  });
  it("describes the problem otherwise", () => {
    expect(validateAnchors([])).toMatch(/two/);
    expect(validateAnchors([{ x: 1, score: 100 }, { x: 1, score: 0 }])).toMatch(/increasing/);
    expect(validateAnchors([{ x: 1, score: 101 }, { x: 2, score: 0 }])).toMatch(/between 0 and 100/);
    expect(validateAnchors([{ x: Number.NaN, score: 1 }, { x: 2, score: 0 }])).toMatch(/numbers/);
  });
  it("every anchor table in the config is valid", () => {
    for (const a of [DIVERSIFICATION.top5Stocks, DIVERSIFICATION.largestStock, DIVERSIFICATION.sectorOverweight, DIVERSIFICATION.breadth, BETA.deviation, EXPENSE.fundSleeve, INCOME.top3Share]) {
      expect(validateAnchors(a)).toBeNull();
    }
  });
});

describe("statusFor", () => {
  it("75 and above is good, 25 to 74.99 is watch (amber), below 25 is bad (the config values)", () => {
    expect(STATUS_THRESHOLDS).toEqual({ good: 75, watch: 25 });
    expect(statusFor(100, STATUS_THRESHOLDS)).toBe("good");
    expect(statusFor(75, STATUS_THRESHOLDS)).toBe("good");
    expect(statusFor(74.99, STATUS_THRESHOLDS)).toBe("watch");
    expect(statusFor(50, STATUS_THRESHOLDS)).toBe("watch");
    expect(statusFor(25, STATUS_THRESHOLDS)).toBe("watch");
    expect(statusFor(24.99, STATUS_THRESHOLDS)).toBe("bad");
    expect(statusFor(0, STATUS_THRESHOLDS)).toBe("bad");
  });
  it("follows edited thresholds", () => {
    expect(statusFor(80, { good: 90, watch: 60 })).toBe("watch");
  });
});

describe("weightedAverage", () => {
  it("worked example: 80 (weight 40) and 60 (weight 60) give 68", () => {
    const r = weightedAverage([{ id: "a", score: 80, weight: 40 }, { id: "b", score: 60, weight: 60 }]);
    expect(r.score).toBeCloseTo(68, 10);
    expect(r.used.map((u) => u.weight)).toEqual([40, 60]);
    expect(r.excluded).toEqual([]);
  });

  it("only the ratio of the weights matters", () => {
    const a = weightedAverage([{ id: "a", score: 90, weight: 4 }, { id: "b", score: 50, weight: 1 }]);
    const b = weightedAverage([{ id: "a", score: 90, weight: 80 }, { id: "b", score: 50, weight: 20 }]);
    expect(a.score).toBeCloseTo(b.score!, 10);
    expect(a.score).toBeCloseTo(82, 10);
  });

  it("a part with no score is left out and the others re-normalised (never counted as 0 or 100)", () => {
    const r = weightedAverage([
      { id: "diversification", score: 80, weight: 40 },
      { id: "beta", score: null, weight: 25 },
      { id: "income", score: 60, weight: 20 },
      { id: "expense", score: null, weight: 15 },
    ]);
    expect(r.score).toBeCloseTo((80 * 40 + 60 * 20) / 60, 10); // 73.33
    expect(r.excluded).toEqual(["beta", "expense"]);
    expect(r.used.map((u) => u.id)).toEqual(["diversification", "income"]);
    expect(r.used.reduce((s, u) => s + u.weight, 0)).toBeCloseTo(100, 10);
  });

  it("is null when nothing has a score, or when every counted weight is zero", () => {
    expect(weightedAverage([]).score).toBeNull();
    expect(weightedAverage([{ id: "a", score: null, weight: 10 }]).score).toBeNull();
    const zero = weightedAverage([{ id: "a", score: 90, weight: 0 }]);
    expect(zero.score).toBeNull();
    expect(zero.excluded).toEqual(["a"]);
  });

  it("a real score of 0 still counts (it is not 'missing')", () => {
    expect(weightedAverage([{ id: "a", score: 0, weight: 50 }, { id: "b", score: 100, weight: 50 }]).score).toBe(50);
  });
});

describe("roundScore", () => {
  it("rounds to a whole number", () => {
    expect(roundScore(73.33)).toBe(73);
    expect(roundScore(62.5)).toBe(63);
  });
});

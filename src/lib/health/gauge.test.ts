import { describe, expect, it } from "vitest";
import { STATUS_THRESHOLDS } from "@/config/health";
import { arcPath, clampScore, needleDegrees, pointOnArc, zones } from "./gauge";

const c = { x: 120, y: 120 };

describe("needleDegrees", () => {
  it("sweeps from -90 (far left, score 0) through 0 (straight up, 50) to +90 (far right, 100)", () => {
    expect(needleDegrees(0)).toBe(-90);
    expect(needleDegrees(50)).toBe(0);
    expect(needleDegrees(100)).toBe(90);
    expect(needleDegrees(25)).toBe(-45);
    expect(needleDegrees(75)).toBe(45);
  });
  it("clamps scores outside 0-100", () => {
    expect(needleDegrees(-10)).toBe(-90);
    expect(needleDegrees(140)).toBe(90);
    expect(clampScore(140)).toBe(100);
  });
});

describe("pointOnArc", () => {
  it("puts 0 on the far left, 50 at the top and 100 on the far right of the dial", () => {
    const left = pointOnArc(0, c, 100);
    const top = pointOnArc(50, c, 100);
    const right = pointOnArc(100, c, 100);
    expect(left.x).toBeCloseTo(20, 6);
    expect(left.y).toBeCloseTo(120, 6);
    expect(top.x).toBeCloseTo(120, 6);
    expect(top.y).toBeCloseTo(20, 6); // smaller y = higher on screen
    expect(right.x).toBeCloseTo(220, 6);
    expect(right.y).toBeCloseTo(120, 6);
  });
});

describe("arcPath", () => {
  it("draws left to right over the top (clockwise on screen, small arc)", () => {
    expect(arcPath(0, 100, c, 100)).toBe("M 20 120 A 100 100 0 0 1 220 120");
  });
});

describe("zones", () => {
  it("are red below the 'watch' threshold, amber up to the 'good' threshold, then green (config values, not hard-coded)", () => {
    expect(zones(STATUS_THRESHOLDS)).toEqual([
      { status: "bad", from: 0, to: 50 },
      { status: "watch", from: 50, to: 75 },
      { status: "good", from: 75, to: 100 },
    ]);
    expect(zones({ good: 90, watch: 60 })[1]).toEqual({ status: "watch", from: 60, to: 90 });
  });
});

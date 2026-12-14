// Geometry for the Health Score speedometer. Pure maths so it can be tested; the drawing is in components/health/health-gauge.tsx.
// The dial is a 180-degree semicircle with the flat side down: score 0 is the far left, 100 the far right, 50 straight up.

import type { Thresholds } from "./scoring";

export interface Point {
  x: number;
  y: number;
}

export const clampScore = (score: number): number => Math.min(100, Math.max(0, score));

/** Angle of the needle from straight up, in degrees: -90 at score 0 (left), 0 at 50 (up), +90 at 100 (right). */
export const needleDegrees = (score: number): number => (clampScore(score) / 100) * 180 - 90;

/** The point on the arc (centre `c`, radius `r`) for a score. SVG's y axis points down, so "up" is a smaller y. */
export function pointOnArc(score: number, c: Point, r: number): Point {
  const theta = Math.PI * (1 - clampScore(score) / 100); // 0 at the far right, PI at the far left
  return { x: c.x + r * Math.cos(theta), y: c.y - r * Math.sin(theta) };
}

/** SVG path for the arc from score `from` to score `to` (left to right over the top, i.e. clockwise on screen). */
export function arcPath(from: number, to: number, c: Point, r: number): string {
  const a = pointOnArc(from, c, r);
  const b = pointOnArc(to, c, r);
  const f = (n: number) => Math.round(n * 100) / 100;
  return `M ${f(a.x)} ${f(a.y)} A ${r} ${r} 0 0 1 ${f(b.x)} ${f(b.y)}`;
}

export interface Zone {
  status: "bad" | "watch" | "good";
  from: number;
  to: number;
}

/** The three coloured zones of the dial, taken from the status thresholds (never hard-coded numbers). */
export function zones(thresholds: Thresholds): Zone[] {
  return [
    { status: "bad", from: 0, to: thresholds.watch },
    { status: "watch", from: thresholds.watch, to: thresholds.good },
    { status: "good", from: thresholds.good, to: 100 },
  ];
}

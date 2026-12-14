// Shared scoring helpers for the Portfolio Health tab. Pure: no network, no browser, no AI. Every metric's sub-score is
// worked out with these, so the rules are the same everywhere:
//  - a sub-score is 0-100 from piecewise-linear interpolation between anchor points (no cliffs);
//  - the status colour comes ONLY from the score;
//  - missing data is never 0 or 100: a metric that can't be computed is left out and the other weights are re-normalised.

export type Status = "good" | "watch" | "bad";

/** One anchor point: at input value `x` the sub-score is `score`. Anchors are listed from the smallest x to the largest. */
export interface Anchor {
  x: number;
  score: number;
}

export interface Thresholds {
  /** Scores at or above this are "good" (green). */
  good: number;
  /** Scores at or above this (and below `good`) are "watch" (amber); anything lower is "bad" (red). */
  watch: number;
}

/** Why a metric has no score: not enough data to trust it, or it does not apply to this portfolio (e.g. no funds). */
export type MetricAvailability = "ok" | "insufficient" | "not_applicable";

/** What every metric hands the screen: a score (or none), how much of the portfolio it covers, and the words to show. */
export interface MetricResult {
  availability: MetricAvailability;
  /** 0-100, or null when the metric has no score (insufficient data / not applicable / informational only). */
  score: number | null;
  /** Share of the relevant value the metric could actually use, 0-1; null when coverage does not apply. */
  coverage: number | null;
  headline: string;
  summary: string;
  /** Plain-English notes: what was left out and why. */
  notes: string[];
}

/** Returns a problem description, or null when the anchors are usable (at least 2, strictly increasing x, scores 0-100). */
export function validateAnchors(anchors: readonly Anchor[]): string | null {
  if (anchors.length < 2) return "At least two anchor points are needed.";
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    if (!Number.isFinite(a.x) || !Number.isFinite(a.score)) return "Anchor values must be numbers.";
    if (a.score < 0 || a.score > 100) return "Anchor scores must be between 0 and 100.";
    if (i > 0 && a.x <= anchors[i - 1].x) return "Anchor values must be in increasing order.";
  }
  return null;
}

/**
 * Piecewise-linear interpolation: the score for `value` between the two anchors around it. A value below the first anchor
 * or above the last one is clamped to that anchor's score. Works whether the scores go up or down as x grows.
 * Worked example: anchors (5 -> 100) and (25 -> 0); value 15 is halfway, so the score is 50.
 */
export function interpolate(value: number, anchors: readonly Anchor[]): number {
  const problem = validateAnchors(anchors);
  if (problem) throw new Error(problem);
  if (!Number.isFinite(value)) throw new Error("Cannot score a value that is not a number.");
  const first = anchors[0];
  const last = anchors[anchors.length - 1];
  if (value <= first.x) return first.score;
  if (value >= last.x) return last.score;
  for (let i = 1; i < anchors.length; i++) {
    const lo = anchors[i - 1];
    const hi = anchors[i];
    if (value <= hi.x) return lo.score + ((value - lo.x) / (hi.x - lo.x)) * (hi.score - lo.score);
  }
  return last.score; // unreachable: the loop always returns for a value inside the range
}

/** The status for a score: >= good is green, >= watch is amber, below that red. Only the score decides it. */
export function statusFor(score: number, thresholds: Thresholds): Status {
  if (score >= thresholds.good) return "good";
  if (score >= thresholds.watch) return "watch";
  return "bad";
}

/** A score shown as a whole number. */
export const roundScore = (score: number): number => Math.round(score);

export interface WeightedPart {
  id: string;
  /** null = this part has no score and is left out. */
  score: number | null;
  /** Relative weight; only the ratios matter (40/25/20/15 and 4/2.5/2/1.5 give the same answer). */
  weight: number;
}

export interface WeightedResult {
  /** The weighted average of the parts that have a score, or null when none do. */
  score: number | null;
  /** The parts that counted, with their weight re-normalised to add up to 100. */
  used: { id: string; weight: number }[];
  /** Ids of the parts that were left out (no score, or no weight). */
  excluded: string[];
}

/**
 * Weighted average that never counts missing data as 0 or 100: parts with no score are dropped and the remaining weights
 * are re-normalised. Worked example: scores 80 (weight 40) and 60 (weight 60) give 68; if the first has no score the
 * result is 60, not a blend with zero.
 */
export function weightedAverage(parts: readonly WeightedPart[]): WeightedResult {
  const counted = parts.filter((p): p is WeightedPart & { score: number } => p.score !== null && Number.isFinite(p.score) && p.weight > 0);
  const excluded = parts.filter((p) => !counted.includes(p as never)).map((p) => p.id);
  const total = counted.reduce((sum, p) => sum + p.weight, 0);
  if (counted.length === 0 || total <= 0) return { score: null, used: [], excluded };
  return {
    score: counted.reduce((sum, p) => sum + p.score * p.weight, 0) / total,
    used: counted.map((p) => ({ id: p.id, weight: (p.weight / total) * 100 })),
    excluded,
  };
}

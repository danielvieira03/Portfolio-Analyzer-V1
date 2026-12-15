// Every number the Portfolio Health tab uses, in one place: status thresholds, score anchors, weights, coverage minimums.
// Scores are 0-100 and come from piecewise-linear interpolation between the anchors (see `lib/health/scoring.ts`), so there
// are no cliff-edge buckets. Each anchor is { x: the measured value, score: the sub-score at that value }; values beyond the
// first or last anchor are clamped. Scores measure risk-relevant deviations, not preferences: nothing is rewarded or
// punished just for being high or low. (The "Edit thresholds" dialog in Step 5 lets the visitor change these.)

import type { Anchor, Thresholds } from "@/lib/health/scoring";

/**
 * Status colours come ONLY from the score: >= good is green, >= watch is amber, below that red. Amber is the wide middle band
 * (25 up to 75) so red is reserved for genuinely low scores and does not dominate the dial.
 */
export const STATUS_THRESHOLDS: Thresholds = { good: 75, watch: 25 };

/** The words for each status (also the overall Health Score label). */
export const STATUS_LABEL = { good: "Strong", watch: "Fair", bad: "Needs attention" } as const;

/** Tick marks on the speedometer. */
export const GAUGE_TICKS = [0, 25, 50, 75, 100] as const;

/** How the four metrics count towards the overall score (percent; only the ratios matter). A metric with no score is left out and the rest re-normalised. */
export const METRIC_WEIGHTS = { diversification: 40, beta: 25, income: 20, expense: 15 } as const;

/** The smallest share of the relevant value that must have data, or the metric says "insufficient data" instead of guessing. */
export const COVERAGE_MIN = {
  /** Sector exposure: share of EQUITY value with a known sector. */
  sector: 0.6,
  /** Beta: share of EQUITY value with a beta. */
  beta: 0.7,
  /** Expense ratio: share of FUND value with an expense ratio. */
  expense: 0.7,
} as const;

/**
 * Diversification & Concentration. All weights are a share of TOTAL portfolio value (cash included), so fund holdings never
 * inflate individual-stock concentration. Funds are not penalised for being funds: A and B look at individual stocks only,
 * C looks through funds to their sectors, and D (breadth) only applies when stocks are most of the portfolio, because
 * otherwise the funds already provide the breadth.
 */
export const DIVERSIFICATION = {
  /** A. Combined weight of the 5 biggest individual stocks (percent of the portfolio). */
  top5Stocks: [{ x: 25, score: 100 }, { x: 70, score: 0 }] satisfies Anchor[],
  /** B. Weight of the single biggest individual stock (percent). */
  largestStock: [{ x: 5, score: 100 }, { x: 25, score: 0 }] satisfies Anchor[],
  /** C. The single largest sector overweight vs the S&P 500, in percentage points, on the equity sleeve only. Underweights are not penalised. */
  sectorOverweight: [{ x: 5, score: 100 }, { x: 25, score: 0 }] satisfies Anchor[],
  /** D. Effective number of stocks = 1 / sum(weight^2) within the stock sleeve. */
  breadth: [{ x: 3, score: 0 }, { x: 15, score: 100 }] satisfies Anchor[],
  /** D only applies when individual stocks are more than this share of portfolio value. */
  breadthAppliesAboveStockShare: 0.5,
  /** The four components count equally; each applicable component's weight is relative, so the editable weights can change this. */
  componentWeights: { top5Stocks: 1, largestStock: 1, sectorOverweight: 1, breadth: 1 },
  /** Country exposure is informational (a home-bias benchmark would be arbitrary): flag when the top country is above this share. */
  countryFlagShare: 0.75,
} as const;

/** Equity beta vs the market (S&P 500 = 1.00), using the data provider's own beta. */
export const BETA = {
  market: 1,
  /** Presets for the "Target beta" setting. */
  presets: { conservative: 0.7, balanced: 1.0, growth: 1.2 },
  defaultTarget: 1.0,
  /** The "Target beta" setting must be between these. */
  targetRange: { min: 0, max: 3 },
  /** Score from the distance |portfolio beta - target|. Low beta is not automatically "good". */
  deviation: [{ x: 0.1, score: 100 }, { x: 0.3, score: 60 }, { x: 0.6, score: 0 }] satisfies Anchor[],
  /** Market moves for the equity-only scenario table. */
  scenarios: [-20, -10, 10, 20],
  /** A saved beta is looked up again after this many days. */
  refreshDays: 7,
} as const;

/** Fund-level expense ratio (percent a year), measured on the FUND sleeve so holding stocks never hides fund costs. */
export const EXPENSE = {
  /** A manually entered expense ratio (percent a year) must be between these. */
  manualRange: { min: 0, max: 10 },
  fundSleeve: [{ x: 0.1, score: 100 }, { x: 0.25, score: 75 }, { x: 0.4, score: 50 }, { x: 0.75, score: 0 }] satisfies Anchor[],
} as const;

/** Income dependence: how much of the income comes from the top 3 income-producing holdings. */
export const INCOME = {
  top3Share: [{ x: 40, score: 100 }, { x: 50, score: 75 }, { x: 65, score: 50 }, { x: 85, score: 0 }] satisfies Anchor[],
  /** How many of the biggest income payers are counted. */
  topN: 3,
  /** Show the "Potential income dependence" flag when the top 3 give MORE than this share (percent). */
  flagAboveShare: 50,
  /** At least this many income payers are needed to score it: with 3 or fewer the top-3 share is 100% by construction, so it is not scored. */
  minPayersToScore: 4,
} as const;

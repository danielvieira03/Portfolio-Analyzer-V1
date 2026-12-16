// Portfolio Health settings the visitor can change ("Edit thresholds"): the metric weights, the score anchors, the target beta and the
// data-coverage minimums. Pure: it turns what is saved with the portfolio into the settings every metric function takes, checks an edit
// before it is saved, and works out what to save (only what differs from the built-in defaults, so a later change to a default still reaches
// everyone who never edited it). A saved value that is damaged or invalid is ignored: the default is used instead, never a guess.

import { BETA, COVERAGE_MIN, DIVERSIFICATION, EXPENSE, INCOME, METRIC_WEIGHTS } from "@/config/health";
import type { HealthSettings } from "@/lib/portfolio/types";
import { DEFAULT_BETA_SETTINGS, type BetaSettings } from "./beta";
import { DEFAULT_DIVERSIFICATION_SETTINGS, type DiversificationSettings } from "./diversification";
import { DEFAULT_EXPENSE_SETTINGS, type ExpenseSettings } from "./expense";
import { DEFAULT_INCOME_SETTINGS, type IncomeSettings } from "./income-concentration";
import { validateAnchors, type Anchor } from "./scoring";

export const METRIC_IDS = ["diversification", "beta", "income", "expense"] as const;
export type MetricId = (typeof METRIC_IDS)[number];

export const ANCHOR_KEYS = ["top5Stocks", "largestStock", "sectorOverweight", "breadth", "beta", "income", "expense"] as const;
export type AnchorKey = (typeof ANCHOR_KEYS)[number];

export const COVERAGE_KEYS = ["sector", "beta", "expense"] as const;
export type CoverageKey = (typeof COVERAGE_KEYS)[number];

export const DEFAULT_WEIGHTS: Record<MetricId, number> = { ...METRIC_WEIGHTS };
export const DEFAULT_ANCHORS: Record<AnchorKey, readonly Anchor[]> = {
  top5Stocks: DIVERSIFICATION.top5Stocks,
  largestStock: DIVERSIFICATION.largestStock,
  sectorOverweight: DIVERSIFICATION.sectorOverweight,
  breadth: DIVERSIFICATION.breadth,
  beta: BETA.deviation,
  income: INCOME.top3Share,
  expense: EXPENSE.fundSleeve,
};

/** Everything the four metric functions and the overall score need, with the visitor's changes applied. */
export interface ResolvedHealthSettings {
  weights: Record<MetricId, number>;
  targetBeta: number;
  coverage: Record<CoverageKey, number>;
  diversification: DiversificationSettings;
  beta: BetaSettings;
  income: IncomeSettings;
  expense: ExpenseSettings;
  /** True when weights, anchors or coverage minimums differ from the built-in ones (the target beta is its own setting on the Beta card). */
  customised: boolean;
}

const validWeights = (w: HealthSettings["weights"]): w is NonNullable<HealthSettings["weights"]> =>
  !!w && METRIC_IDS.every((id) => Number.isFinite(w[id]) && w[id] >= 0) && METRIC_IDS.reduce((t, id) => t + w[id], 0) > 0;

const sameAnchors = (a: readonly Anchor[], b: readonly Anchor[]) => a.length === b.length && a.every((p, i) => p.x === b[i].x && p.score === b[i].score);

/** The settings in force: the visitor's saved changes where they are valid, the built-in defaults everywhere else. */
export function resolveHealthSettings(saved: HealthSettings | undefined): ResolvedHealthSettings {
  const s = saved ?? {};
  const weights = validWeights(s.weights) ? { ...s.weights } : { ...DEFAULT_WEIGHTS };
  const anchor = (key: AnchorKey): readonly Anchor[] => {
    const own = s.anchors?.[key];
    return own && validateAnchors(own) === null && own.length === DEFAULT_ANCHORS[key].length ? own : DEFAULT_ANCHORS[key];
  };
  const cover = (key: CoverageKey): number => {
    const own = s.coverage?.[key];
    return typeof own === "number" && Number.isFinite(own) && own >= 0 && own <= 1 ? own : COVERAGE_MIN[key];
  };
  const coverage = { sector: cover("sector"), beta: cover("beta"), expense: cover("expense") };
  const targetBeta = typeof s.targetBeta === "number" && Number.isFinite(s.targetBeta) ? s.targetBeta : BETA.defaultTarget;

  const customised =
    METRIC_IDS.some((id) => weights[id] !== DEFAULT_WEIGHTS[id]) ||
    ANCHOR_KEYS.some((k) => !sameAnchors(anchor(k), DEFAULT_ANCHORS[k])) ||
    COVERAGE_KEYS.some((k) => coverage[k] !== COVERAGE_MIN[k]);

  return {
    weights,
    targetBeta,
    coverage,
    customised,
    diversification: {
      ...DEFAULT_DIVERSIFICATION_SETTINGS,
      top5Stocks: anchor("top5Stocks"),
      largestStock: anchor("largestStock"),
      sectorOverweight: anchor("sectorOverweight"),
      breadth: anchor("breadth"),
      sectorCoverageMin: coverage.sector,
    },
    beta: { ...DEFAULT_BETA_SETTINGS, deviation: anchor("beta"), coverageMin: coverage.beta },
    income: { ...DEFAULT_INCOME_SETTINGS, top3Share: anchor("income") },
    expense: { ...DEFAULT_EXPENSE_SETTINGS, fundSleeve: anchor("expense"), coverageMin: coverage.expense },
  };
}

// ---- The editor ----

/** What the "Edit thresholds" dialog edits: every value filled in (weights in percent, coverage in percent). */
export interface HealthDraft {
  weights: Record<MetricId, number>;
  targetBeta: number;
  anchors: Record<AnchorKey, Anchor[]>;
  /** Percent, 0-100. */
  coverage: Record<CoverageKey, number>;
}

export function draftFromSettings(r: ResolvedHealthSettings): HealthDraft {
  return {
    weights: { ...r.weights },
    targetBeta: r.targetBeta,
    anchors: Object.fromEntries(ANCHOR_KEYS.map((k) => [k, anchorsOf(r, k).map((a) => ({ ...a }))])) as Record<AnchorKey, Anchor[]>,
    coverage: { sector: round2(r.coverage.sector * 100), beta: round2(r.coverage.beta * 100), expense: round2(r.coverage.expense * 100) },
  };
}

function anchorsOf(r: ResolvedHealthSettings, key: AnchorKey): readonly Anchor[] {
  return key === "beta" ? r.beta.deviation : key === "income" ? r.income.top3Share : key === "expense" ? r.expense.fundSleeve : r.diversification[key];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** A short problem description per field of the draft (an empty object means it can be saved). Keys: "weights", "targetBeta", "anchors.<key>", "coverage.<key>". */
export function validateDraft(d: HealthDraft): Record<string, string> {
  const errors: Record<string, string> = {};
  const ids = METRIC_IDS as readonly MetricId[];
  if (!ids.every((id) => Number.isFinite(d.weights[id]) && d.weights[id] >= 0)) errors.weights = "Each weight must be a number, 0 or more.";
  else {
    const total = ids.reduce((t, id) => t + d.weights[id], 0);
    if (Math.abs(total - 100) > 1e-6) errors.weights = `The weights add up to ${round2(total)}; they must add up to 100.`;
  }
  const { min, max } = BETA.targetRange;
  if (!Number.isFinite(d.targetBeta) || d.targetBeta < min || d.targetBeta > max) errors.targetBeta = `The target beta must be between ${min} and ${max}.`;
  for (const k of ANCHOR_KEYS) {
    const problem = validateAnchors(d.anchors[k]);
    if (problem) errors[`anchors.${k}`] = problem;
  }
  for (const k of COVERAGE_KEYS) {
    const v = d.coverage[k];
    if (!Number.isFinite(v) || v < 0 || v > 100) errors[`coverage.${k}`] = "Must be between 0 and 100.";
  }
  return errors;
}

/** What to save for a draft: only the parts that differ from the built-in defaults (an unchanged draft gives `{}`, except for the target beta, which is kept when it is not 1.00). */
export function settingsFromDraft(d: HealthDraft): HealthSettings {
  const out: HealthSettings = {};
  const target = round2(d.targetBeta);
  if (target !== BETA.defaultTarget) out.targetBeta = target;
  if (METRIC_IDS.some((id) => d.weights[id] !== DEFAULT_WEIGHTS[id])) out.weights = { ...d.weights };
  const anchors: NonNullable<HealthSettings["anchors"]> = {};
  for (const k of ANCHOR_KEYS) if (!sameAnchors(d.anchors[k], DEFAULT_ANCHORS[k])) anchors[k] = d.anchors[k].map((a) => ({ x: a.x, score: a.score }));
  if (Object.keys(anchors).length > 0) out.anchors = anchors;
  const coverage: NonNullable<HealthSettings["coverage"]> = {};
  for (const k of COVERAGE_KEYS) {
    const fraction = round2(d.coverage[k]) / 100;
    if (Math.abs(fraction - COVERAGE_MIN[k]) > 1e-9) coverage[k] = fraction;
  }
  if (Object.keys(coverage).length > 0) out.coverage = coverage;
  return out;
}

// Portfolio Health: Equity Beta vs the market. Pure: no network, no browser, no AI. The betas themselves are NOT calculated here:
// they are the market data provider's own beta for each holding (the provider does not state the time period it uses).
//
// How funds are treated (never penalised for being funds):
//  - an equity ETF/fund is one position with the fund's OWN provider beta: no look-through, no per-underlying betas;
//  - bond funds, alternatives and cash are outside this metric (it is about the EQUITY part of the portfolio only).
//
// Missing data is never guessed: an equity with no beta is left out and listed; below the coverage minimum the metric says "insufficient data".

import { BETA, COVERAGE_MIN, STATUS_THRESHOLDS } from "@/config/health";
import { marketValue } from "@/lib/portfolio/calc";
import type { BetaRecord, Position } from "@/lib/portfolio/types";
import { holdingKind } from "./diversification";
import { interpolate, statusFor, type Anchor, type MetricAvailability, type Status } from "./scoring";

export interface BetaSettings {
  /** Score from the distance |portfolio beta - target|. */
  deviation: readonly Anchor[];
  /** At least this share (a fraction) of EQUITY value must have a beta. */
  coverageMin: number;
  /** The market's beta (S&P 500 = 1.00). */
  market: number;
  /** Market moves (percent) for the scenario table. */
  scenarios: readonly number[];
  /** A saved beta older than this many days is flagged as due for a refresh. */
  refreshDays: number;
}

export const DEFAULT_BETA_SETTINGS: BetaSettings = {
  deviation: BETA.deviation,
  coverageMin: COVERAGE_MIN.beta,
  market: BETA.market,
  scenarios: BETA.scenarios,
  refreshDays: BETA.refreshDays,
};

export interface BetaInput {
  positions: Position[];
  /** The saved betas, by upper-case ticker (`doc.betas`). */
  betas: Record<string, BetaRecord>;
  /** The visitor's target beta. */
  target: number;
  now: Date;
}

export interface BetaContributor {
  ticker: string;
  name: string;
  kind: "stock" | "fund";
  value: number;
  /** Share (fraction) of the equity value that has a beta. */
  weight: number;
  beta: number;
  /** weight x beta: what this position adds to the portfolio beta (the contributions add up to it). */
  contribution: number;
  /** Fraction of the portfolio beta; null when the portfolio beta is not above zero (a share would be meaningless). */
  shareOfBeta: number | null;
}

export interface BetaScenario {
  /** The market's move, in percent (-20 = down 20%). */
  marketMovePct: number;
  /** Estimated change of the covered equity holdings, in percent (beta x market move). */
  equityChangePct: number;
  /** The same in dollars, on the value of the equity holdings that have a beta. */
  equityChangeValue: number;
}

export interface BetaResult {
  availability: MetricAvailability;
  /** 0-100, or null when not scored. */
  score: number | null;
  status: Status | null;
  /** Equity-value-weighted beta of the holdings that have one; null when none does. Shown only when it is scored. */
  portfolioBeta: number | null;
  marketBeta: number;
  targetBeta: number;
  /** |portfolio beta - target|, the input of the score. */
  deviation: number | null;
  /** Share (fraction) of equity value that has a beta; null when there are no equities. */
  coverage: number | null;
  /** Value of all equity holdings, and of the ones that have a beta. */
  equityValue: number;
  coveredValue: number;
  headlineValue: string;
  headlineUnit: string;
  summary: string;
  /** Why it is not scored (when it is not). */
  reason?: string;
  /** The 10 positions that add most to the portfolio beta. */
  contributors: BetaContributor[];
  scenarios: BetaScenario[];
  /** Equities with no beta (left out). */
  excluded: { ticker: string; name: string; value: number }[];
  /** Equities whose saved beta is older than the refresh period (still used until the next refresh). */
  stale: string[];
}

/**
 * What the covered equity holdings would do for each market move if the portfolio had this `beta`: change % = beta x move, and
 * change in dollars = value x beta x move. Used for the scenario table and chart, and by the "what if my beta were..." slider.
 */
export function scenariosFor(beta: number, coveredValue: number, moves: readonly number[]): BetaScenario[] {
  return moves.map((move) => ({ marketMovePct: move, equityChangePct: beta * move, equityChangeValue: coveredValue * beta * (move / 100) }));
}

const pct0 = (fraction: number) => `${(fraction * 100).toFixed(1)}%`;

/** One plain-English sentence about the beta relative to the market (not the target: low or high beta is not good or bad by itself). */
export function betaSummary(beta: number, market: number): string {
  if (beta < 0) return "Your equity holdings have tended to move against the market.";
  const diff = beta - market;
  if (Math.abs(diff) < 0.03) return "Your equity holdings move about in line with the S&P 500.";
  const pct = Math.round((Math.abs(diff) / market) * 100);
  return `Your equity holdings are about ${pct}% ${diff > 0 ? "more" : "less"} sensitive to market moves than the S&P 500.`;
}

export function equityBeta(input: BetaInput, settings: BetaSettings = DEFAULT_BETA_SETTINGS): BetaResult {
  const { positions, betas, target, now } = input;
  const base = {
    marketBeta: settings.market,
    targetBeta: target,
    contributors: [] as BetaContributor[],
    scenarios: [] as BetaScenario[],
    excluded: [] as BetaResult["excluded"],
    stale: [] as string[],
  };

  const equities = positions.filter((p) => p.assetClass === "Equities" && marketValue(p) > 0);
  const equityValue = equities.reduce((t, p) => t + marketValue(p), 0);
  if (equities.length === 0) {
    return {
      ...base,
      availability: "not_applicable",
      score: null,
      status: null,
      portfolioBeta: null,
      deviation: null,
      coverage: null,
      equityValue: 0,
      coveredValue: 0,
      headlineValue: "–",
      headlineUnit: "no equity holdings",
      summary: "You hold no equities, so beta does not apply to your portfolio.",
      reason: "Beta is measured on equity holdings (stocks and equity funds). Bond funds, alternatives and cash are not part of it.",
    };
  }

  const withBeta: { p: Position; value: number; beta: number }[] = [];
  const excluded: BetaResult["excluded"] = [];
  const stale: string[] = [];
  const staleMs = settings.refreshDays * 86_400_000;
  for (const p of equities) {
    const record = betas[p.ticker.toUpperCase()];
    const value = marketValue(p);
    if (record && typeof record.beta === "number" && Number.isFinite(record.beta)) {
      withBeta.push({ p, value, beta: record.beta });
      const checked = Date.parse(record.checkedAt);
      if (Number.isNaN(checked) || now.getTime() - checked >= staleMs) stale.push(p.ticker.toUpperCase());
    } else {
      excluded.push({ ticker: p.ticker.toUpperCase(), name: p.name, value });
    }
  }
  excluded.sort((a, b) => b.value - a.value);

  const coveredValue = withBeta.reduce((t, x) => t + x.value, 0);
  const coverage = equityValue > 0 ? coveredValue / equityValue : 0;
  const common = { ...base, coverage, equityValue, coveredValue, excluded, stale };

  if (coveredValue <= 0 || coverage < settings.coverageMin) {
    return {
      ...common,
      availability: "insufficient",
      score: null,
      status: null,
      portfolioBeta: null,
      deviation: null,
      headlineValue: "–",
      headlineUnit: "not enough beta data",
      summary: `Beta data covers only ${pct0(coverage)} of your equity value (at least ${pct0(settings.coverageMin)} is needed), so this is not scored.`,
      reason: `Beta data covers only ${pct0(coverage)} of your equity value (at least ${pct0(settings.coverageMin)} is needed), so this is left out rather than guessed.`,
    };
  }

  // Weights are shares of the equity value that HAS a beta, so a missing beta never drags the result towards 0.
  const portfolioBeta = withBeta.reduce((t, x) => t + (x.value / coveredValue) * x.beta, 0);
  const contributors: BetaContributor[] = withBeta
    .map((x) => {
      const weight = x.value / coveredValue;
      const contribution = weight * x.beta;
      return {
        ticker: x.p.ticker.toUpperCase(),
        name: x.p.name,
        kind: holdingKind(x.p) === "stock" ? ("stock" as const) : ("fund" as const),
        value: x.value,
        weight,
        beta: x.beta,
        contribution,
        shareOfBeta: portfolioBeta > 0 ? contribution / portfolioBeta : null,
      };
    })
    .sort((a, b) => b.contribution - a.contribution || a.ticker.localeCompare(b.ticker))
    .slice(0, 10);

  const deviation = Math.abs(portfolioBeta - target);
  const score = interpolate(deviation, settings.deviation);
  return {
    ...common,
    availability: "ok",
    score,
    status: statusFor(score, STATUS_THRESHOLDS),
    portfolioBeta,
    deviation,
    headlineValue: portfolioBeta.toFixed(2),
    headlineUnit: `portfolio beta vs market ${settings.market.toFixed(2)} · your target ${target.toFixed(2)}`,
    summary: betaSummary(portfolioBeta, settings.market),
    contributors,
    scenarios: scenariosFor(portfolioBeta, coveredValue, settings.scenarios),
  };
}

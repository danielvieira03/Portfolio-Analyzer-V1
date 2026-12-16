import { marketValue } from "./calc";
import { lookThroughExposure, type ExposureContributor } from "./exposure";
import type { EtfBreakdown, Position } from "./types";

/** One holding's part of a country: what it puts there and what that is to the portfolio. */
export interface CountryHolding extends ExposureContributor {
  /** This holding's dollars in the country as a fraction of the holdings that have a country (the map's basis), so the holdings of a country add up to the country's `weight`. */
  shareOfCounted: number;
  /** The same dollars as a fraction of the whole portfolio, cash included. */
  shareOfPortfolio: number;
}

export interface CountryRow {
  /** ISO two-letter code. */
  code: string;
  name: string;
  value: number;
  /** Fraction of the holdings that have a country (0 to 1), so the rows add up to 100%. */
  weight: number;
  /** The same dollars as a fraction of the whole portfolio, cash included. */
  portfolioWeight: number;
  /** Every holding with exposure to this country (stocks by headquarters, funds by their country weights), biggest first. */
  holdings: CountryHolding[];
}

export interface CountryExposure {
  /** Market value of the part that has a country. */
  total: number;
  /** Everything in the portfolio: all holdings plus cash. */
  portfolioValue: number;
  /** Countries, biggest first. */
  rows: CountryRow[];
  /** The part with no country (a fund with missing weights, a stock with no country yet), as a share of everything counted. */
  unclassified: { value: number; weight: number };
  /** Funds counted that have no usable breakdown at all. */
  fundsWithoutData: number;
  /** Those funds by name, biggest first. */
  withoutData: { ticker: string; name: string; value: number }[];
  /** Oldest "last updated" among the fund breakdowns used (ISO), or null. */
  oldestBreakdown: string | null;
}

/**
 * Where the money is, by country: individual stocks (by headquarters), equity ETFs, bond funds and alternatives (split by
 * their country weights), through `lookThroughExposure`, the shared exposure function. Cash is not part of the country
 * split. Percentages are shares of the part that has a country (so they add up to 100%); the part without one is
 * reported separately as `unclassified`. Each country also lists the holdings behind it, with the same numbers.
 */
export function countryExposure(positions: Position[], breakdowns: Record<string, EtfBreakdown> = {}, cash = 0): CountryExposure {
  const { country } = lookThroughExposure(positions, breakdowns);
  const portfolioValue = positions.reduce((t, p) => t + Math.max(0, marketValue(p)), 0) + Math.max(0, cash);
  const ofCounted = (v: number) => (country.classified === 0 ? 0 : v / country.classified);
  const ofPortfolio = (v: number) => (portfolioValue === 0 ? 0 : v / portfolioValue);
  return {
    total: country.classified,
    portfolioValue,
    rows: country.rows.map((r) => ({
      code: r.key,
      name: r.label,
      value: r.value,
      weight: ofCounted(r.value),
      portfolioWeight: ofPortfolio(r.value),
      holdings: r.contributors.map((c) => ({ ...c, shareOfCounted: ofCounted(c.value), shareOfPortfolio: ofPortfolio(c.value) })),
    })),
    unclassified: country.unclassified,
    fundsWithoutData: country.fundsWithoutData,
    withoutData: country.withoutData,
    oldestBreakdown: country.oldestBreakdown,
  };
}

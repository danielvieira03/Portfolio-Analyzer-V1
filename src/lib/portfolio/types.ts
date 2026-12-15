export const ASSET_CLASSES = ["Equities", "Fixed Income", "Alternatives", "Cash"] as const;
export type AssetClass = (typeof ASSET_CLASSES)[number];

/** Asset classes that hold positions (cash is a single amount, not a position). */
export const HOLDING_CLASSES = ["Equities", "Fixed Income", "Alternatives"] as const;
export type HoldingClass = (typeof HOLDING_CLASSES)[number];

/**
 * What a fund (ETF) holds, saved in the visitor's browser per ticker. Weights are fractions (0.3 = 30%),
 * already translated to the app's sector names and ISO country codes; anything the app can't name is left
 * out (so it counts as "Unclassified"). status "none" = the provider had nothing for this fund.
 */
export interface EtfBreakdown {
  sectors: { name: string; weight: number }[];
  countries: { code: string; weight: number }[];
  /** ISO timestamp of the last lookup (used to refresh about weekly). */
  updatedAt: string;
  status: "ok" | "none";
  /** Which version of the name translation made this (`BREAKDOWN_MAPPING_VERSION`). Missing = the first version. */
  mapping?: number;
  /** "claude" when Claude read these weights from a fund page because the market data had none (the market data's own replace them later). */
  source?: "claude";
}

/**
 * A bond fund's duration (years) as found for this visitor by a lookup, saved in the browser per ticker. `years` null = the
 * lookup found none (tried again only after a week). The built-in fund library's durations are not saved here.
 */
export interface DurationRecord {
  years: number | null;
  /** ISO time of the lookup. */
  checkedAt: string;
}

/**
 * An equity's (stock or equity fund) beta from the market data provider, saved in the browser per ticker with the time it was looked up.
 * `beta` null = the provider had none (tried again at the next price refresh). Used only by the Portfolio Health tab.
 */
export interface BetaRecord {
  beta: number | null;
  /** ISO time of the lookup (a saved beta is looked up again after `BETA.refreshDays`). */
  checkedAt: string;
}

/**
 * A fund's expense ratio (percent a year, 0.03 = 0.03%) from the market data provider, saved in the browser per ticker with the time of the
 * lookup. `pct` null = the provider had none (asked again after a week). The visitor's own manual values are kept separately (`expenseOverrides`).
 */
export interface ExpenseRecord {
  pct: number | null;
  checkedAt: string;
}

/** Settings the visitor can change on the Portfolio Health tab (saved with the portfolio, in Backup too). Every field is optional. */
export interface HealthSettings {
  /** The beta the visitor wants the equity part of the portfolio to have (default 1.00, the market). */
  targetBeta?: number;
  /** How the four metrics count towards the overall score (percent; the editor makes them add up to 100). Saved as a complete set. */
  weights?: { diversification: number; beta: number; income: number; expense: number };
  /** The visitor's own score anchors (each list from the smallest x up). Only the metrics they changed are saved; the rest use the built-in ones. */
  anchors?: Partial<Record<"top5Stocks" | "largestStock" | "sectorOverweight" | "breadth" | "beta" | "income" | "expense", { x: number; score: number }[]>>;
  /** Their own data-coverage minimums, as fractions (0.6 = 60%). Only the ones they changed are saved. */
  coverage?: { sector?: number; beta?: number; expense?: number };
}

/** A position as the math functions see it — plain numbers, no database types. */
export interface Position {
  id: string;
  ticker: string;
  name: string;
  assetClass: HoldingClass;
  sector: string | null;
  /** Fixed Income: maturity bucket; Alternatives: type. Null = not set yet; empty for equities. */
  subtype: string | null;
  shares: number;
  costBasisPerShare: number;
  currentPrice: number;
  /** True when the market data API had no price for this ticker at the last refresh (the manual price is kept). */
  noLivePrice?: boolean;
  /** Individual stocks only: the company's headquarters country (ISO two-letter code), from market data. Null = not known. */
  country?: string | null;
  /** Dividend per share over roughly the last year, from market data (0 = pays none). Null or missing = not known yet (never guessed). */
  dividend?: number | null;
}

// Decides what a price refresh changes. Pure: no network, no database.

import { BREAKDOWN_MAPPING_VERSION } from "@/config/market";
import type { EtfBreakdown, ExpenseRecord, Position } from "@/lib/portfolio/types";
import type { FundRequest } from "./breakdown";
import { equitySector, type MarketProfile } from "./profile";

export interface PriceTarget {
  id: string;
  ticker: string;
  assetClass: string;
  /** The holding's sector as saved (Equities): a blank one is filled from the market profile. */
  sector?: string | null;
}

export interface PricePlan {
  /** Holdings that got a price: save it and clear any "manual" flag. */
  found: {
    id: string;
    price: number;
    /** Stocks only: headquarters country, when the provider gave one. */
    country?: string | null;
    /** Equities with no sector saved: the stock's sector in the app's names, or "Diversified" for an ETF. */
    sector?: string;
    /** The profile's dividend per share, when it gave one. */
    dividend?: number;
    /** Equities only: the provider's beta, or null when it answered with none. Saved by `applyPrices` on its own schedule. */
    beta?: number | null;
  }[];
  /** Holdings the provider answered for but has no price: keep the manual price, flag it. */
  missing: string[];
}

/**
 * `profiles` only holds tickers the provider actually answered for (null = answered, no data).
 * A ticker that is absent (usage limit, network trouble) is left completely alone.
 */
export function planPriceUpdates(targets: PriceTarget[], profiles: Map<string, MarketProfile | null>): PricePlan {
  const plan: PricePlan = { found: [], missing: [] };
  for (const t of targets) {
    if (!profiles.has(t.ticker)) continue;
    const p = profiles.get(t.ticker);
    const sector = t.assetClass === "Equities" && !t.sector && p ? equitySector(p) : null;
    if (p) plan.found.push({ id: t.id, price: p.price, ...(t.assetClass === "Equities" && p.country ? { country: p.country } : {}), ...(sector ? { sector } : {}),
      ...(typeof p.dividend === "number" ? { dividend: p.dividend } : {}),
      ...(t.assetClass === "Equities" && p.beta !== undefined ? { beta: p.beta } : {}),
    });
    else plan.missing.push(t.id);
  }
  return plan;
}

/**
 * How often a page should ask "are prices due?". Checking several times per interval makes refreshes land close
 * to on time (a refresh is stamped when it FINISHES, so checking only once per interval would often miss by a
 * moment and wait a whole extra interval). Between 15 and 60 seconds.
 */
export function checkEveryMs(minutes: number): number {
  return Math.max(15_000, Math.min(60_000, (minutes * 60_000) / 4));
}

/** True when prices were never updated, or the last update is `minutes` old or older. */
export function isStale(lastUpdated: Date | null, now: Date, minutes: number): boolean {
  if (!lastUpdated) return true;
  return now.getTime() - lastUpdated.getTime() >= minutes * 60_000;
}

/**
 * Funds whose sector / country weights should be looked up now: equity ETFs (sector "Diversified"), Fixed Income
 * funds and Alternatives (ETFs and trusts) that have no saved breakdown yet, or one `days` old or older (a "none"
 * answer is retried only this often too). Upper-case tickers, no repeats. Bond funds and alternatives are asked for
 * countries only (`sectors: false`): the sector views cover equities only.
 */
export function breakdownsDue(
  holdings: Pick<Position, "ticker" | "assetClass" | "sector">[],
  saved: Record<string, EtfBreakdown>,
  now: Date,
  days: number,
  mappingVersion: number = BREAKDOWN_MAPPING_VERSION,
): FundRequest[] {
  const due = new Map<string, FundRequest>();
  for (const h of holdings) {
    const isFund = h.assetClass === "Fixed Income" || h.assetClass === "Alternatives" || (h.assetClass === "Equities" && h.sector === "Diversified");
    if (!isFund) continue;
    const ticker = h.ticker.toUpperCase();
    const b = saved[ticker];
    const age = b ? now.getTime() - Date.parse(b.updatedAt) : Infinity;
    // Data made before the names were last translated better is looked up again right away.
    const outdated = b ? (b.mapping ?? 1) < mappingVersion : false;
    if (age < days * 86_400_000 && !outdated) continue;
    // A ticker held as an equity ETF anywhere still gets its sectors.
    due.set(ticker, { ticker, sectors: h.assetClass === "Equities" || (due.get(ticker)?.sectors ?? false) });
  }
  return [...due.values()];
}

/**
 * Funds whose expense ratio should be looked up now: every holding that is not an individual stock (equity ETFs, bond funds and
 * alternatives, which in this app are ETFs and trusts) that has no saved record yet, or one `days` old or older (an answer of "none" is
 * asked again only this often too, so a fund with no fee data does not cost a call at every refresh). Upper-case tickers, no repeats.
 */
export function expensesDue(
  holdings: Pick<Position, "ticker" | "assetClass" | "sector">[],
  saved: Record<string, ExpenseRecord>,
  now: Date,
  days: number,
): string[] {
  const due = new Set<string>();
  for (const h of holdings) {
    const isStock = h.assetClass === "Equities" && h.sector !== "Diversified";
    if (isStock) continue;
    const ticker = h.ticker.toUpperCase();
    const record = saved[ticker];
    const age = record ? now.getTime() - Date.parse(record.checkedAt) : Infinity;
    if (!(age < days * 86_400_000)) due.add(ticker); // also true for an unreadable date (NaN), so it is looked up again
  }
  return [...due];
}

// All the rules for changing a saved portfolio, as pure functions: each takes the stored portfolio
// and returns a new one. No browser, no database, so every rule is unit-tested. The browser store
// (src/lib/storage) saves the result. These rules are ported from the old server database code.

import { demoById, type DemoId } from "@/config/demo-portfolios";
import { BETA, EXPENSE } from "@/config/health";
import { DEMO_BREAKDOWNS } from "@/config/demo-data";
import { FUND_LIBRARY } from "@/config/fund-library";
import { isValidSubtype } from "@/config/subtypes";
import type { HoldingInput } from "@/lib/holdings/schema";
import { fundDurations } from "@/lib/funds/duration";
import type { FundRecord } from "@/lib/funds/library";
import type { PricePlan } from "@/lib/market/refresh-plan";
import { mergePositions } from "./calc";
import type { BetaRecord, DurationRecord, EtfBreakdown, ExpenseRecord, HealthSettings, Position } from "./types";

export const DOC_VERSION = 1;

/** Everything one visitor has saved. */
export interface PortfolioDoc {
  version: typeof DOC_VERSION;
  holdings: Position[];
  cash: number;
  /** True while the portfolio is still the untouched demo. */
  isDemoData: boolean;
  /** The demo has been offered once; clearing it never brings it back. */
  seeded: boolean;
  /** ISO time of the last price refresh; null = never. */
  pricesUpdatedAt: string | null;
  /** Funds Claude looked up for this visitor (added to the built-in fund library). */
  learnedFunds: FundRecord[];
  /** What each fund (ETF) holds by sector and country, keyed by upper-case ticker (see `EtfBreakdown`). Added after v1.1: older saves have none. */
  etfBreakdowns: Record<string, EtfBreakdown>;
  /** Bond-fund durations looked up for this visitor, keyed by upper-case ticker (see `DurationRecord`). Added after v1.3: older saves have none. */
  durations: Record<string, DurationRecord>;
  /** When Claude was last asked for a stock's sector, by upper-case ticker (so it is asked again only after a week). Added after v1.4. */
  sectorTries: Record<string, string>;
  /** Each equity's beta from the market data, by upper-case ticker, looked up again after `BETA.refreshDays` (see `BetaRecord`). Added for Portfolio Health: older saves have none. */
  betas: Record<string, BetaRecord>;
  /** Each fund's expense ratio (percent a year) from the market data, by upper-case ticker, looked up again after a week (see `ExpenseRecord`). Added for Portfolio Health: older saves have none. */
  expenseRatios: Record<string, ExpenseRecord>;
  /** Expense ratios (percent a year) the visitor typed in by hand, by upper-case ticker. Kept apart from `expenseRatios`, so a refresh never overwrites them. Added for Portfolio Health: older saves have none. */
  expenseOverrides: Record<string, number>;
  /** The visitor's Portfolio Health settings (see `HealthSettings`). Added for Portfolio Health: older saves have none. */
  healthSettings: HealthSettings;
}

type IdMaker = () => string;
const defaultId: IdMaker = () => globalThis.crypto.randomUUID();

const key = (assetClass: string, ticker: string) => `${assetClass}:${ticker}`;
const sameFund = (a: { assetClass: string; ticker: string }, b: { assetClass: string; ticker: string }) =>
  a.assetClass === b.assetClass && a.ticker === b.ticker;

/** Any edit by the user means the portfolio is no longer pure demo data. */
const leaveDemo = (doc: PortfolioDoc): PortfolioDoc => (doc.isDemoData ? { ...doc, isDemoData: false } : doc);

const fromInput = (h: HoldingInput, id: string, noLivePrice = false): Position => ({
  id,
  ticker: h.ticker,
  name: h.name,
  assetClass: h.assetClass,
  sector: h.sector,
  subtype: h.subtype,
  shares: h.shares,
  costBasisPerShare: h.costBasisPerShare,
  currentPrice: h.currentPrice,
  noLivePrice,
  country: h.country,
  dividend: h.dividend ?? null,
});

/** A portfolio with nothing in it (a visitor who starts with their own file, or whose saved copy was damaged). */
export function emptyDoc(): PortfolioDoc {
  return { version: DOC_VERSION, holdings: [], cash: 0, isDemoData: false, seeded: true, pricesUpdatedAt: null, learnedFunds: [], etfBreakdowns: {}, durations: {}, sectorTries: {}, betas: {}, expenseRatios: {}, expenseOverrides: {}, healthSettings: {} };
}

/** One of the demo portfolios as a saved portfolio: marked as demo data, with the demo funds' weights already in. */
export function demoDoc(id: DemoId, newId: IdMaker = defaultId): PortfolioDoc {
  const demo = demoById(id);
  const tickers = new Set(demo.holdings.map((h) => h.ticker));
  return {
    ...emptyDoc(),
    holdings: demo.holdings.map((h) => ({
      id: newId(),
      ticker: h.ticker,
      name: h.name,
      assetClass: h.assetClass,
      sector: h.sector,
      subtype: h.subtype ?? null,
      country: h.country ?? null,
      dividend: h.dividend,
      shares: h.shares,
      costBasisPerShare: h.cost,
      currentPrice: h.price,
      noLivePrice: false,
    })),
    cash: demo.cash,
    isDemoData: true,
    etfBreakdowns: Object.fromEntries(Object.entries(DEMO_BREAKDOWNS).filter(([t]) => tickers.has(t))),
  };
}

/** Remove every holding and zero the cash. The demo is never offered again. */
export function clearDemo(doc: PortfolioDoc): PortfolioDoc {
  return { ...doc, holdings: [], cash: 0, isDemoData: false };
}

export type AddOutcome = "added" | "merged" | "replaced" | "duplicate";
export type DuplicateChoice = "merge" | "replace";

/**
 * Add a new holding. If the ticker already exists in that class nothing changes ("duplicate")
 * unless the caller says whether to merge (average into the existing position) or replace it.
 */
export function addHolding(
  doc: PortfolioDoc,
  input: HoldingInput,
  onDuplicate?: DuplicateChoice,
  newId: IdMaker = defaultId,
): { doc: PortfolioDoc; outcome: AddOutcome } {
  const existing = doc.holdings.find((h) => sameFund(h, input));
  if (!existing) {
    return { doc: leaveDemo({ ...doc, holdings: [...doc.holdings, fromInput(input, newId())] }), outcome: "added" };
  }
  if (!onDuplicate) return { doc, outcome: "duplicate" };
  const updated: Position =
    onDuplicate === "replace"
      ? { ...fromInput(input, existing.id), noLivePrice: existing.noLivePrice, country: input.country ?? existing.country ?? null, dividend: existing.dividend ?? null }
      : { ...existing, ...mergePositions(existing, input), country: existing.country ?? input.country };
  return {
    doc: leaveDemo({ ...doc, holdings: doc.holdings.map((h) => (h.id === existing.id ? updated : h)) }),
    outcome: onDuplicate === "replace" ? "replaced" : "merged",
  };
}

/** Edit a holding. Fails if the new ticker collides with another holding in the same class. */
export function saveHolding(
  doc: PortfolioDoc,
  id: string,
  input: HoldingInput,
): { ok: true; doc: PortfolioDoc } | { ok: false; error: "duplicate" | "not_found" } {
  const current = doc.holdings.find((h) => h.id === id);
  if (!current) return { ok: false, error: "not_found" };
  if (doc.holdings.some((h) => h.id !== id && sameFund(h, input))) return { ok: false, error: "duplicate" };
  // The dividend comes from market data, not the form: keep it unless the ticker itself was changed.
  const updated = { ...fromInput(input, id, current.noLivePrice), dividend: input.ticker === current.ticker ? (current.dividend ?? null) : null };
  return { ok: true, doc: leaveDemo({ ...doc, holdings: doc.holdings.map((h) => (h.id === id ? updated : h)) }) };
}

export function removeHolding(doc: PortfolioDoc, id: string): PortfolioDoc {
  return leaveDemo({ ...doc, holdings: doc.holdings.filter((h) => h.id !== id) });
}

export function setCash(doc: PortfolioDoc, amount: number): PortfolioDoc {
  return leaveDemo({ ...doc, cash: amount });
}

export interface ImportResult {
  added: number;
  merged: number;
  replaced: number;
  skipped: number;
}
export type ImportDuplicateChoice = "skip" | DuplicateChoice;

/**
 * Save imported holdings. "add" keeps everything already there; for tickers that already exist in the
 * same class, `onDuplicate` decides: skip them, average them into the existing position (merge), or
 * overwrite it (replace). "replace" wipes the current holdings first. A cash amount from the file is
 * added to (add) or replaces (replace) the cash balance.
 */
export function importHoldings(
  doc: PortfolioDoc,
  mode: "add" | "replace",
  incoming: HoldingInput[],
  cashAmount?: number,
  onDuplicate: ImportDuplicateChoice = "skip",
  newId: IdMaker = defaultId,
): { doc: PortfolioDoc; result: ImportResult } {
  const result: ImportResult = { added: 0, merged: 0, replaced: 0, skipped: 0 };
  let holdings = mode === "replace" ? [] : [...doc.holdings];

  for (const h of incoming) {
    const at = holdings.findIndex((x) => sameFund(x, h));
    if (at === -1) {
      holdings.push(fromInput(h, newId()));
      result.added++;
    } else if (onDuplicate === "skip") {
      result.skipped++;
    } else if (onDuplicate === "replace") {
      holdings[at] = { ...fromInput(h, holdings[at].id), noLivePrice: holdings[at].noLivePrice, country: h.country ?? holdings[at].country ?? null, dividend: holdings[at].dividend ?? null };
      result.replaced++;
    } else {
      holdings[at] = { ...holdings[at], ...mergePositions(holdings[at], h), country: holdings[at].country ?? h.country };
      result.merged++;
    }
  }
  holdings = [...holdings];

  const cash = cashAmount === undefined ? doc.cash : mode === "add" ? doc.cash + cashAmount : cashAmount;
  return { doc: leaveDemo({ ...doc, holdings, cash }), result };
}

/**
 * Save refreshed prices: found prices replace the old ones (and clear the "manual" flag); holdings the
 * market data had no price for keep their price and get flagged. `now` is recorded as the refresh time
 * when `stamp` is true. Refreshing prices never changes whether the portfolio counts as demo data.
 */
export function applyPrices(doc: PortfolioDoc, plan: PricePlan, stamp: boolean, now: Date): PortfolioDoc {
  const found = new Map(plan.found.map((f) => [f.id, f]));
  const missing = new Set(plan.missing);
  return {
    ...doc,
    holdings: doc.holdings.map((h) =>
      found.has(h.id)
        ? {
            ...h,
            currentPrice: found.get(h.id)!.price,
            noLivePrice: false,
            country: h.assetClass === "Equities" ? (found.get(h.id)!.country ?? h.country ?? null) : h.country,
            // A blank sector is filled from the market profile; a sector that is set is never replaced.
            sector: h.assetClass === "Equities" && !h.sector ? (found.get(h.id)!.sector ?? h.sector) : h.sector,
            // The dividend follows the latest market data; if the profile had none, the saved one stays.
            dividend: found.get(h.id)!.dividend ?? h.dividend ?? null,
          }
        : missing.has(h.id)
          ? { ...h, noLivePrice: true }
          : h,
    ),
    betas: mergeBetas(doc, found, now),
    pricesUpdatedAt: stamp ? now.toISOString() : doc.pricesUpdatedAt,
  };
}

/**
 * Betas that came with a price refresh, saved on their own schedule: a ticker's beta is saved when it has none yet (a newly added
 * holding), when the saved one is empty, or when it is `BETA.refreshDays` old or older. A beta looked up in between is ignored, so it
 * does not change every couple of minutes. An answer of "no beta" never erases a saved number. Equities only (that is all the plan carries).
 */
function mergeBetas(doc: PortfolioDoc, found: Map<string, PricePlan["found"][number]>, now: Date): PortfolioDoc["betas"] {
  let next = doc.betas;
  const staleMs = BETA.refreshDays * 86_400_000;
  for (const h of doc.holdings) {
    const answer = found.get(h.id)?.beta;
    if (h.assetClass !== "Equities" || answer === undefined) continue;
    const t = h.ticker.toUpperCase();
    const saved = next[t];
    const due = !saved || saved.beta === null || now.getTime() - Date.parse(saved.checkedAt) >= staleMs || Number.isNaN(Date.parse(saved.checkedAt));
    if (!due || (answer === null && saved?.beta != null)) continue;
    next = { ...next, [t]: { beta: answer, checkedAt: now.toISOString() } };
  }
  return next;
}

/** Replace the visitor's Portfolio Health settings (the "Edit thresholds" dialog; `{}` = back to the defaults). Not an edit: it never changes whether the portfolio counts as demo data. */
export function setHealthSettings(doc: PortfolioDoc, next: HealthSettings): PortfolioDoc {
  return JSON.stringify(doc.healthSettings) === JSON.stringify(next) ? doc : { ...doc, healthSettings: next };
}

/** Save the visitor's target beta (Portfolio Health). Out-of-range or non-numeric values change nothing. Not an edit: it never changes whether the portfolio counts as demo data. */
export function setTargetBeta(doc: PortfolioDoc, value: number): PortfolioDoc {
  const { min, max } = BETA.targetRange;
  if (!Number.isFinite(value) || value < min || value > max) return doc;
  const target = Math.round(value * 100) / 100;
  return doc.healthSettings.targetBeta === target ? doc : { ...doc, healthSettings: { ...doc.healthSettings, targetBeta: target } };
}

/**
 * Save freshly looked-up fund breakdowns (one per ticker, replacing the old one). Funds not in `fresh` keep what
 * they had, so a failed or partial lookup never erases saved data. Looking up breakdowns is not an edit: it never
 * changes whether the portfolio counts as demo data.
 */
export function applyBreakdowns(doc: PortfolioDoc, fresh: Record<string, EtfBreakdown>): PortfolioDoc {
  const next = { ...doc.etfBreakdowns };
  let changed = false;
  for (const [ticker, b] of Object.entries(fresh)) {
    // Weights Claude read are replaced by the market data's, but the market data saying "nothing for this fund" never erases them.
    if (next[ticker]?.source === "claude" && next[ticker].status === "ok" && b.status !== "ok") continue;
    next[ticker] = b;
    changed = true;
  }
  return changed ? { ...doc, etfBreakdowns: next } : doc;
}

/**
 * Save sectors Claude read for stocks that had none: `found` (by upper-case ticker) fills a blank sector, never replaces one that
 * is set. Every ticker asked is recorded as tried. Not an edit: it never changes whether the portfolio counts as demo data.
 */
export function applyClaudeSectors(doc: PortfolioDoc, found: Record<string, string>, tried: string[], now: Date): PortfolioDoc {
  if (tried.length === 0) return doc;
  const tries = { ...doc.sectorTries };
  for (const t of tried) tries[t.toUpperCase()] = now.toISOString();
  const holdings = doc.holdings.map((h) => {
    const sector = found[h.ticker.toUpperCase()];
    return h.assetClass === "Equities" && !h.sector && sector ? { ...h, sector } : h;
  });
  return { ...doc, holdings, sectorTries: tries };
}

/**
 * Save sector weights Claude read for equity ETFs the market data had none for (`found`: by upper-case ticker, fractions).
 * A fund Claude found nothing for is recorded as tried ("none", read by Claude), so it is asked again only after a week.
 * The fund's country weights from the market data, if any, are kept. Not an edit.
 */
export function applyClaudeBreakdowns(
  doc: PortfolioDoc,
  found: Record<string, { name: string; weight: number }[]>,
  tried: string[],
  now: Date,
  mapping: number,
): PortfolioDoc {
  if (tried.length === 0) return doc;
  const next = { ...doc.etfBreakdowns };
  for (const raw of tried) {
    const t = raw.toUpperCase();
    const sectors = found[t];
    const countries = next[t]?.countries ?? [];
    next[t] =
      sectors && sectors.length > 0
        ? { sectors, countries, updatedAt: now.toISOString(), status: "ok", mapping, source: "claude" }
        : { sectors: [], countries, updatedAt: now.toISOString(), status: "none", mapping, source: "claude" };
  }
  return { ...doc, etfBreakdowns: next };
}

/**
 * Save bond-fund durations Claude just looked up. `found` has the years it read (keyed by ticker); `tried` lists every ticker it
 * looked up, so one with no answer is recorded as tried (and not asked again for a while). Never overwrites a duration already found,
 * and is not an edit: it never changes whether the portfolio counts as demo data.
 */
export function applyDurations(doc: PortfolioDoc, found: Record<string, number>, tried: string[], now: Date): PortfolioDoc {
  if (tried.length === 0 && Object.keys(found).length === 0) return doc;
  const next = { ...doc.durations };
  for (const raw of tried) {
    const t = raw.toUpperCase();
    if (next[t]?.years != null) continue;
    const years = found[t] ?? found[raw];
    next[t] = { years: typeof years === "number" && years > 0 ? years : null, checkedAt: now.toISOString() };
  }
  return { ...doc, durations: next };
}

/**
 * Fill in maturity / type for holdings that have none yet. `found` is keyed "Asset Class:TICKER".
 * Values already set are never overwritten and values not allowed for the class are ignored.
 */
export function fillSubtypes(doc: PortfolioDoc, found: Record<string, string>): { doc: PortfolioDoc; updated: number } {
  let updated = 0;
  const holdings = doc.holdings.map((h) => {
    const value = found[key(h.assetClass, h.ticker)];
    if (h.subtype || !value || !isValidSubtype(h.assetClass, value)) return h;
    updated++;
    return { ...h, subtype: value };
  });
  return { doc: updated > 0 ? { ...doc, holdings } : doc, updated };
}

// ---- Fund library: the built-in list plus funds Claude looked up for this visitor ----

const BUILTIN_FUNDS: FundRecord[] = FUND_LIBRARY.map((f) => ({
  ticker: f.ticker,
  name: f.name,
  assetClass: f.assetClass,
  subtype: f.subtype,
  durationYears: f.duration ?? null,
}));

/** The library entries (built-in first, then learned) for these tickers. */
export function libraryFunds(doc: PortfolioDoc, tickers: string[]): FundRecord[] {
  const wanted = new Set(tickers.map((t) => t.toUpperCase()));
  const seen = new Set<string>();
  const out: FundRecord[] = [];
  for (const f of [...BUILTIN_FUNDS, ...doc.learnedFunds]) {
    const t = f.ticker.toUpperCase();
    if (!wanted.has(t) || seen.has(t)) continue;
    seen.add(t);
    out.push(f);
  }
  return out;
}

/** Duration in years of every bond fund in the portfolio that has one (built-in library, then looked up for this visitor). */
export function bondDurations(doc: PortfolioDoc): Record<string, number> {
  return fundDurations(doc.holdings, libraryFunds(doc, doc.holdings.map((h) => h.ticker)), doc.durations);
}

/** Remember funds Claude looked up. An existing entry (built-in or learned) is never overwritten. */
export function addLearnedFunds(doc: PortfolioDoc, funds: FundRecord[]): PortfolioDoc {
  const have = new Set([...BUILTIN_FUNDS, ...doc.learnedFunds].map((f) => f.ticker.toUpperCase()));
  const fresh: FundRecord[] = [];
  for (const f of funds) {
    const t = f.ticker.toUpperCase();
    if (have.has(t)) continue;
    have.add(t);
    fresh.push({ ...f, ticker: t });
  }
  return fresh.length > 0 ? { ...doc, learnedFunds: [...doc.learnedFunds, ...fresh] } : doc;
}

/**
 * Save freshly looked-up expense ratios (`fresh`: by upper-case ticker, percent a year, or null = the provider had none). Funds not in `fresh`
 * keep what they had. An answer of "none" never erases a saved number (its lookup time is still updated, so it is not asked again at every
 * refresh). The visitor's own manual values are not touched. Not an edit: it never changes whether the portfolio counts as demo data.
 */
export function applyExpenseRatios(doc: PortfolioDoc, fresh: Record<string, number | null>, now: Date): PortfolioDoc {
  const entries = Object.entries(fresh);
  if (entries.length === 0) return doc;
  const next = { ...doc.expenseRatios };
  for (const [ticker, pct] of entries) {
    const saved = next[ticker];
    next[ticker] = { pct: pct === null && saved?.pct != null ? saved.pct : pct, checkedAt: now.toISOString() };
  }
  return { ...doc, expenseRatios: next };
}

/**
 * Save (or, with null, remove) the visitor's own expense ratio for a fund: percent a year, between the allowed limits. Anything out of range
 * or not a number changes nothing. Not an edit: it never changes whether the portfolio counts as demo data.
 */
export function setExpenseOverride(doc: PortfolioDoc, ticker: string, pct: number | null): PortfolioDoc {
  const t = ticker.trim().toUpperCase();
  if (!t) return doc;
  if (pct === null) {
    if (!(t in doc.expenseOverrides)) return doc;
    const { [t]: _removed, ...rest } = doc.expenseOverrides;
    void _removed;
    return { ...doc, expenseOverrides: rest };
  }
  const { min, max } = EXPENSE.manualRange;
  if (!Number.isFinite(pct) || pct < min || pct > max) return doc;
  const value = Math.round(pct * 1000) / 1000;
  return doc.expenseOverrides[t] === value ? doc : { ...doc, expenseOverrides: { ...doc.expenseOverrides, [t]: value } };
}

// The one portfolio store of this browser, and the actions the screens call to change it.
// BROWSER ONLY: it uses window.localStorage, so never import it from server code.

import { demoDoc, emptyDoc, fillSubtypes, importHoldings, addHolding, clearDemo, removeHolding, saveHolding, setCash, setExpenseOverride, setHealthSettings, setTargetBeta } from "@/lib/portfolio/ledger";
import type { DemoId } from "@/config/demo-portfolios";
import type { AddOutcome, DuplicateChoice, ImportDuplicateChoice, ImportResult } from "@/lib/portfolio/ledger";
import type { HoldingInput } from "@/lib/holdings/schema";
import type { HealthSettings } from "@/lib/portfolio/types";
import { createPortfolioStore, type PortfolioStore, type StorageLike } from "./portfolio-store";

let store: PortfolioStore | null = null;

export function getBrowserStore(): PortfolioStore {
  if (typeof window === "undefined") throw new Error("The portfolio store only exists in the browser.");
  if (!store) {
    let storage: StorageLike | null = null;
    try {
      storage = window.localStorage;
    } catch {
      storage = null; // blocked by the browser: the store falls back to memory
    }
    store = createPortfolioStore(storage);
  }
  return store;
}

// ---- The changes the screens make ----

export function addHoldingToPortfolio(input: HoldingInput, onDuplicate?: DuplicateChoice): AddOutcome {
  let outcome: AddOutcome = "added";
  getBrowserStore().update((doc) => {
    const r = addHolding(doc, input, onDuplicate);
    outcome = r.outcome;
    return r.doc;
  });
  return outcome;
}

export function saveHoldingInPortfolio(id: string, input: HoldingInput): { ok: true } | { ok: false; error: "duplicate" | "not_found" } {
  let result: { ok: true } | { ok: false; error: "duplicate" | "not_found" } = { ok: true };
  getBrowserStore().update((doc) => {
    const r = saveHolding(doc, id, input);
    if (!r.ok) {
      result = r;
      return doc;
    }
    return r.doc;
  });
  return result;
}

export function removeHoldingFromPortfolio(id: string): void {
  getBrowserStore().update((doc) => removeHolding(doc, id));
}

export function setCashInPortfolio(amount: number): void {
  getBrowserStore().update((doc) => setCash(doc, amount));
}

/** Save the visitor's target beta (Portfolio Health tab). */
export function setTargetBetaInPortfolio(value: number): void {
  getBrowserStore().update((doc) => setTargetBeta(doc, value));
}

/** Save the visitor's Portfolio Health thresholds from the "Edit thresholds" dialog (already checked; `{}` = back to the defaults). */
export function saveHealthSettingsInPortfolio(next: HealthSettings): void {
  getBrowserStore().update((doc) => setHealthSettings(doc, next));
}

/** Save (or, with null, remove) the visitor's own expense ratio for a fund, in percent a year (Portfolio Health tab). */
export function setExpenseOverrideInPortfolio(ticker: string, pct: number | null): void {
  getBrowserStore().update((doc) => setExpenseOverride(doc, ticker, pct));
}

/** Start with one of the demo portfolios. It replaces whatever is saved here; the visitor's learned funds and Health settings are kept. */
export function startDemoPortfolio(id: DemoId): void {
  const store = getBrowserStore();
  const { learnedFunds, healthSettings } = store.getSnapshot().doc;
  store.replace({ ...demoDoc(id), learnedFunds, healthSettings });
}

/** Start with an empty portfolio (to import or enter holdings). Keeps what is already saved here if there is a portfolio. */
export function startEmptyPortfolio(): void {
  const store = getBrowserStore();
  if (!store.getSnapshot().chosen) store.replace(emptyDoc());
}

export function clearDemoPortfolio(): void {
  getBrowserStore().update(clearDemo);
}

export function importIntoPortfolio(
  mode: "add" | "replace",
  holdings: HoldingInput[],
  cashAmount?: number,
  onDuplicate: ImportDuplicateChoice = "skip",
): ImportResult {
  let result: ImportResult = { added: 0, merged: 0, replaced: 0, skipped: 0 };
  getBrowserStore().update((doc) => {
    const r = importHoldings(doc, mode, holdings, cashAmount, onDuplicate);
    result = r.result;
    return r.doc;
  });
  return result;
}

/** Fill in maturity / type found by a lookup (keyed "Asset Class:TICKER"). Returns how many holdings changed. */
export function fillSubtypesInPortfolio(found: Record<string, string>): number {
  let updated = 0;
  getBrowserStore().update((doc) => {
    const r = fillSubtypes(doc, found);
    updated = r.updated;
    return r.doc;
  });
  return updated;
}

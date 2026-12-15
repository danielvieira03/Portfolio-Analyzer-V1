// Reads a fund's expense ratio from the market data provider's "ETF info" answer. Pure: no network, no database.

/**
 * The expense ratio in percent a year (0.03 means 0.03%), or null when the answer has none or it is unusable. The answer is a list of
 * one item. A value of exactly 0 is treated as "no data": a real 0.00% ETF is practically unheard of, and a missing fee must never be
 * counted as a free fund. (A visitor can enter 0 by hand if a fund really is free.)
 */
export function parseExpenseRatio(json: unknown): number | null {
  const item = Array.isArray(json) ? json[0] : null;
  if (!item || typeof item !== "object") return null;
  const v = (item as Record<string, unknown>).expenseRatio;
  return typeof v === "number" && Number.isFinite(v) && v > 0 && v <= 10 ? v : null;
}

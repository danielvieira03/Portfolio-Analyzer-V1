import { describe, expect, it } from "vitest";
import { countryExposure } from "./country-exposure";
import type { EtfBreakdown, Position } from "./types";

const stock = (ticker: string, country: string | null, shares: number, price: number, o: Partial<Position> = {}): Position => ({
  id: ticker, ticker, name: ticker, assetClass: "Equities", sector: "Energy", subtype: null,
  shares, costBasisPerShare: price, currentPrice: price, country, ...o,
});

describe("countryExposure", () => {
  it("shares individual stocks by country, biggest first, adding up to 100%", () => {
    const r = countryExposure([stock("A", "US", 10, 100), stock("B", "US", 10, 100), stock("C", "NL", 10, 100), stock("D", "JP", 10, 50)]);
    expect(r.rows.map((x) => x.code)).toEqual(["US", "NL", "JP"]);
    expect(r.rows[0]).toMatchObject({ name: "United States", value: 2000 });
    expect(r.rows[0].weight).toBeCloseTo(2000 / 3500);
    expect(r.rows.reduce((t, x) => t + x.weight, 0)).toBeCloseTo(1);
    expect(r.total).toBe(3500);
  });
  it("counts alternatives like any fund: split by their country weights, or Unclassified when the provider has none", () => {
    const saved: Record<string, EtfBreakdown> = { VNQI: { sectors: [], countries: [{ code: "JP", weight: 0.5 }, { code: "AU", weight: 0.5 }], updatedAt: "2026-10-12T00:00:00.000Z", status: "ok" } };
    const r = countryExposure(
      [stock("A", "US", 10, 100), stock("VNQI", null, 10, 100, { assetClass: "Alternatives", sector: null }), stock("GLD", null, 10, 300, { assetClass: "Alternatives", sector: null })],
      saved,
    );
    expect(r.rows.map((x) => [x.code, Math.round(x.value)])).toEqual([["US", 1000], ["AU", 500], ["JP", 500]]);
    expect(r.total).toBe(2000);
    expect(r.unclassified).toEqual({ value: 3000, weight: 0.6 });
    expect(r.withoutData.map((f) => f.ticker)).toEqual(["GLD"]);
  });
  it("splits equity ETFs and bond funds by their country weights", () => {
    const saved: Record<string, EtfBreakdown> = {
      VXUS: { sectors: [], countries: [{ code: "JP", weight: 0.5 }, { code: "TW", weight: 0.5 }], updatedAt: "2026-10-12T00:00:00.000Z", status: "ok" },
      BND: { sectors: [], countries: [{ code: "US", weight: 0.9 }, { code: "CA", weight: 0.1 }], updatedAt: "2026-10-14T00:00:00.000Z", status: "ok" },
    };
    const r = countryExposure(
      [stock("VXUS", null, 10, 100, { sector: "Diversified" }), stock("BND", null, 10, 100, { assetClass: "Fixed Income", sector: null })],
      saved,
    );
    expect(r.rows.map((x) => [x.code, Math.round(x.value)])).toEqual([["US", 900], ["JP", 500], ["TW", 500], ["CA", 100]]);
    expect(r.rows.reduce((t, x) => t + x.weight, 0)).toBeCloseTo(1);
    expect(r.oldestBreakdown).toBe("2026-10-12T00:00:00.000Z");
  });
  it("reports the part with no country separately, without changing the percentages", () => {
    const r = countryExposure([stock("A", "US", 10, 100), stock("X", null, 10, 100), stock("F", null, 10, 100, { sector: "Diversified" })]);
    expect(r.rows).toMatchObject([{ code: "US", name: "United States", value: 1000, weight: 1 }]);
    expect(r.unclassified.value).toBe(2000);
    expect(r.unclassified.weight).toBeCloseTo(2000 / 3000);
    expect(r.fundsWithoutData).toBe(1);
  });
  it("is empty when nothing has a country", () => {
    expect(countryExposure([])).toEqual({ total: 0, portfolioValue: 0, rows: [], unclassified: { value: 0, weight: 0 }, fundsWithoutData: 0, withoutData: [], oldestBreakdown: null });
    expect(countryExposure([stock("X", null, 1, 1)]).rows).toEqual([]);
  });
  it("ties break alphabetically by country name", () => {
    const r = countryExposure([stock("A", "NL", 1, 100), stock("B", "DE", 1, 100)]);
    expect(r.rows.map((x) => x.code)).toEqual(["DE", "NL"]);
  });
});

describe("countryExposure: the holdings behind each country", () => {
  const saved: Record<string, EtfBreakdown> = {
    VXUS: { sectors: [], countries: [{ code: "JP", weight: 0.6 }, { code: "US", weight: 0.4 }], updatedAt: "2026-10-12T00:00:00.000Z", status: "ok" },
  };
  const positions = [stock("AAPL", "US", 10, 100), stock("VXUS", null, 10, 300, { sector: "Diversified" })];

  it("each holding's share is on the map's basis, so a country's holdings add up to its share", () => {
    const r = countryExposure(positions, saved, 1000);
    const us = r.rows.find((x) => x.code === "US")!;
    expect(us.holdings.map((h) => [h.ticker, Math.round(h.value), h.fraction])).toEqual([["VXUS", 1200, 0.4], ["AAPL", 1000, 1]]);
    expect(us.holdings.reduce((t, h) => t + h.shareOfCounted, 0)).toBeCloseTo(us.weight, 10);
    expect(r.rows.reduce((t, x) => t + x.weight, 0)).toBeCloseTo(1, 10);
  });
  it("the whole-portfolio share includes cash, while the map's basis does not", () => {
    const r = countryExposure(positions, saved, 1000);
    expect(r.portfolioValue).toBe(5000); // 1,000 + 3,000 + 1,000 cash
    const us = r.rows.find((x) => x.code === "US")!;
    expect(us.portfolioWeight).toBeCloseTo(2200 / 5000, 10);
    expect(us.weight).toBeCloseTo(2200 / 4000, 10);
    expect(us.holdings[1].shareOfPortfolio).toBeCloseTo(1000 / 5000, 10); // AAPL
  });
});


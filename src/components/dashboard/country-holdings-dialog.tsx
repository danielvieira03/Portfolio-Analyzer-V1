"use client";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatCurrency, formatPercent } from "@/lib/format";
import type { CountryExposure, CountryHolding, CountryRow } from "@/lib/portfolio/country-exposure";
import { fundDataNote } from "@/lib/portfolio/exposure-notes";

/** The small tag after a holding's name: what kind of holding it is. */
function kindOf(h: CountryHolding): string {
  if (h.kind === "stock") return "stock";
  return h.assetClass === "Fixed Income" ? "bond fund" : h.assetClass === "Alternatives" ? "alternative" : "equity ETF";
}

/**
 * The window that opens when a country is clicked on the map or in the list: every holding with exposure to that country (stocks by
 * headquarters, equity ETFs, bond funds and alternatives by their country weights), how much of each holding sits there, the dollars,
 * and the share on the same basis as the map, so the rows add up to the country's share in the list.
 */
export function CountryHoldingsDialog({ row, exposure, onClose }: { row: CountryRow | null; exposure: CountryExposure; onClose: () => void }) {
  const note = fundDataNote(exposure.oldestBreakdown, 0);
  return (
    <Dialog open={row !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
        {row && (
          <>
            <DialogHeader>
              <DialogTitle>{row.name}</DialogTitle>
            </DialogHeader>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[38rem] text-[12px]">
                <thead>
                  <tr className="label-caps border-b text-left">
                    <th className="py-1.5 pl-1 font-medium">Holding</th>
                    <th className="py-1.5 pl-6 text-right align-bottom font-medium">
                      <span className="inline-block w-24">Exposure to country</span>
                    </th>
                    <th className="py-1.5 pl-6 text-right align-bottom font-medium">
                      <span className="inline-block w-24">$ exposed to country</span>
                    </th>
                    <th className="py-1.5 pl-6 pr-1 text-right align-bottom font-medium">
                      <span className="inline-block w-24">Share of your holdings</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {row.holdings.map((h) => (
                    <tr key={`${h.assetClass}:${h.ticker}`} className="border-b border-border/50">
                      <td className="py-1.5 pl-1">
                        <span className="font-mono font-medium">{h.ticker}</span> <span className="text-muted-foreground">{h.name}</span>
                        <span className="ml-2 rounded-sm border px-1 py-px text-[9px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{kindOf(h)}</span>
                      </td>
                      <td className="py-1.5 pl-6 text-right font-mono tabular-nums">{formatPercent(h.fraction, 2)}</td>
                      <td className="py-1.5 pl-6 text-right font-mono tabular-nums">{formatCurrency(h.value)}</td>
                      <td className="py-1.5 pl-6 pr-1 text-right font-mono tabular-nums">{formatPercent(h.shareOfCounted, 2)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="font-medium">
                    <td className="py-1.5 pl-1">Total</td>
                    <td />
                    <td className="py-1.5 pl-6 text-right font-mono tabular-nums">{formatCurrency(row.value)}</td>
                    <td className="py-1.5 pl-6 pr-1 text-right font-mono tabular-nums">{formatPercent(row.weight, 2)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="space-y-1 text-[11px] leading-snug text-muted-foreground">
              {exposure.withoutData.length > 0 && (
                <p>
                  Not counted anywhere because no country data is available: {exposure.withoutData.map((f) => f.ticker).join(", ")}. {note}
                </p>
              )}
              {exposure.withoutData.length === 0 && note && <p>{note}</p>}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

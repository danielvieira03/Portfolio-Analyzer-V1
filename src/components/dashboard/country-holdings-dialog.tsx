"use client";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
              <DialogDescription>
                {formatPercent(row.weight, 2)} of the holdings that have a country · {formatCurrency(row.value)} · {formatPercent(row.portfolioWeight, 2)} of your whole portfolio (cash included)
              </DialogDescription>
            </DialogHeader>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[34rem] text-[12px]">
                <thead>
                  <tr className="label-caps border-b text-left">
                    <th className="py-1.5 pl-1 font-medium">Holding</th>
                    <th className="py-1.5 text-right font-medium">In its own fund</th>
                    <th className="py-1.5 text-right font-medium">Your $ here</th>
                    <th className="py-1.5 pr-1 text-right font-medium">Share of your holdings</th>
                  </tr>
                </thead>
                <tbody>
                  {row.holdings.map((h) => (
                    <tr key={`${h.assetClass}:${h.ticker}`} className="border-b border-border/50">
                      <td className="py-1.5 pl-1">
                        <span className="font-mono font-medium">{h.ticker}</span> <span className="text-muted-foreground">{h.name}</span>
                        <span className="ml-2 rounded-sm border px-1 py-px text-[9px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{kindOf(h)}</span>
                      </td>
                      <td className="py-1.5 text-right font-mono tabular-nums">{h.kind === "stock" ? <span className="text-muted-foreground">Headquarters</span> : formatPercent(h.fraction, 2)}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums">{formatCurrency(h.value)}</td>
                      <td className="py-1.5 pr-1 text-right font-mono tabular-nums">{formatPercent(h.shareOfCounted, 2)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="font-medium">
                    <td className="py-1.5 pl-1">Total</td>
                    <td />
                    <td className="py-1.5 text-right font-mono tabular-nums">{formatCurrency(row.value)}</td>
                    <td className="py-1.5 pr-1 text-right font-mono tabular-nums">{formatPercent(row.weight, 2)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="space-y-1 text-[11px] leading-snug text-muted-foreground">
              <p>
                &ldquo;In its own fund&rdquo; is the share of that holding that sits in {row.name}. A stock counts fully in the country where its company is based. &ldquo;Share of your holdings&rdquo; is on the same basis as the list:
                the holdings that have a country add up to 100%.
              </p>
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

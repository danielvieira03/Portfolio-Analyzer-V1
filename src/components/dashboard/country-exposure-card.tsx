"use client";

import { useEffect, useRef, useState } from "react";
import { Num } from "@/components/shared/num";
import { Panel } from "@/components/shared/panel";
import { Button } from "@/components/ui/button";
import { countryName } from "@/config/countries";
import { formatPercent } from "@/lib/format";
import { exposureOpacity } from "@/lib/map/shade";
import type { WorldMap } from "@/lib/map/world";
import type { CountryExposure } from "@/lib/portfolio/country-exposure";
import { fundDataNote, unclassifiedNote } from "@/lib/portfolio/exposure-notes";
import { CountryHoldingsDialog } from "./country-holdings-dialog";

/** Countries listed beside the map until the visitor asks for the full list. */
const COUNTRY_LIST_TOP = 10;

let cachedWorld: WorldMap | null = null;

/** Loads the map data only when this card is shown, so the other pages stay light. */
function useWorld(): WorldMap | null {
  const [world, setWorld] = useState<WorldMap | null>(cachedWorld);
  useEffect(() => {
    if (cachedWorld) return;
    let cancelled = false;
    Promise.all([import("@/lib/map/world"), import("world-atlas/countries-110m.json")])
      .then(([builder, topology]) => {
        cachedWorld = builder.buildWorld(topology.default);
        if (!cancelled) setWorld(cachedWorld);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  return world;
}

interface Hover {
  index: number;
  x: number;
  y: number;
  /** Width of the map box, so the tooltip can flip to the left near the right edge. */
  width: number;
}

/** World map shaded by where the money is (stocks, equity ETFs and bond funds), with the countries listed beside it. */
export function CountryExposureCard({ exposure }: { exposure: CountryExposure }) {
  const world = useWorld();
  const boxRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<Hover | null>(null);
  const [showAll, setShowAll] = useState(false);
  // The country whose holdings are shown in the window (its ISO code), or null.
  const [selected, setSelected] = useState<string | null>(null);

  const rows = exposure.rows;
  const listed = showAll ? rows : rows.slice(0, COUNTRY_LIST_TOP);
  const byCode = new Map(rows.map((r) => [r.code, r]));
  const selectedRow = selected ? (byCode.get(selected) ?? null) : null;
  const maxWeight = rows[0]?.weight ?? 0;
  const drawn = new Set(world?.countries.map((c) => c.code).filter(Boolean));
  const notDrawn = world ? rows.filter((r) => !drawn.has(r.code)) : [];

  const track = (index: number, e: React.PointerEvent) => {
    const box = boxRef.current?.getBoundingClientRect();
    if (box) setHover({ index, x: e.clientX - box.left, y: e.clientY - box.top, width: box.width });
  };

  const hovered = hover && world ? world.countries[hover.index] : null;
  const hoveredRow = hovered?.code ? byCode.get(hovered.code) : undefined;
  const hoveredName = hovered ? (hovered.code ? countryName(hovered.code) : hovered.name) : "";

  const summary = rows.slice(0, 3).map((r) => `${r.name} ${formatPercent(r.weight, 0)}`).join(", ");

  return (
    <Panel title="Exposure by Country">
      {rows.length === 0 ? (
        <p className="py-10 text-center text-muted-foreground">
          No stocks or funds with a country yet. Countries fill in after the next price refresh.
        </p>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_25rem]">
          <div className="min-w-0">
            <div ref={boxRef} className="relative">
              {world ? (
                <svg
                  viewBox={`0 0 ${world.width} ${world.height}`}
                  className="block h-auto w-full"
                  role="img"
                  aria-label={`World map shaded by the share of the portfolio in each country. ${summary}.`}
                  onPointerLeave={(e) => e.pointerType !== "touch" && setHover(null)}
                >
                  <rect width={world.width} height={world.height} fill="transparent" onPointerDown={() => setHover(null)} />
                  {world.countries.map((c, i) => {
                    const row = c.code ? byCode.get(c.code) : undefined;
                    const opacity = row ? exposureOpacity(row.weight, maxWeight) : 0;
                    return (
                      <path
                        key={c.code ?? c.name}
                        d={c.d}
                        data-code={c.code ?? undefined}
                        style={opacity > 0 ? { fill: "var(--primary)", fillOpacity: opacity, cursor: "pointer" } : { fill: "var(--accent)" }}
                        stroke="var(--panel)"
                        strokeWidth={0.6}
                        onPointerEnter={(e) => track(i, e)}
                        onPointerMove={(e) => track(i, e)}
                        onClick={row ? () => setSelected(row.code) : undefined}
                      />
                    );
                  })}
                  {hovered && <path d={hovered.d} fill="none" stroke="var(--foreground)" strokeWidth={1.4} pointerEvents="none" />}
                </svg>
              ) : (
                <div className="aspect-[2/1] w-full animate-pulse rounded bg-muted/40" aria-busy="true" />
              )}
              {hover && hovered && (
                <div
                  role="tooltip"
                  className="pointer-events-none absolute z-10 whitespace-nowrap rounded-md border bg-popover px-2 py-1 text-[12px] shadow-md"
                  style={{
                    left: hover.x,
                    top: hover.y,
                    transform: `translate(${hover.x > hover.width * 0.6 ? "calc(-100% - 12px)" : "12px"}, ${hover.y > 40 ? "-130%" : "12px"})`,
                  }}
                >
                  <p className="font-medium">{hoveredName}</p>
                  <p className="num !text-left text-muted-foreground">
                    {hoveredRow ? formatPercent(hoveredRow.weight, 2) : "No exposure"}
                  </p>
                  {hoveredRow && <p className="text-[11px] text-muted-foreground">Click to see holdings</p>}
                </div>
              )}
            </div>
          </div>

          <div className="min-w-0">
            <div className="label-caps flex justify-between border-b pb-1.5">
              <span>Country</span>
              <span>Share</span>
            </div>
            <ul className={showAll ? "max-h-72 overflow-y-auto pr-1 xl:max-h-[22rem]" : undefined}>
              {listed.map((r) => (
                <li key={r.code} className="border-b border-border/50 last:border-0">
                  <button
                    type="button"
                    onClick={() => setSelected(r.code)}
                    aria-label={`${r.name}, ${formatPercent(r.weight, 2)}. Show the holdings with exposure to ${r.name}`}
                    className="flex w-full items-center gap-2 rounded-sm px-1 py-1.5 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span
                      className="size-2.5 shrink-0 rounded-sm bg-primary"
                      style={{ opacity: exposureOpacity(r.weight, maxWeight) }}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate">{r.name}</span>
                    <Num className="font-medium">{formatPercent(r.weight, 2)}</Num>
                  </button>
                </li>
              ))}
            </ul>
            {rows.length > COUNTRY_LIST_TOP && (
              <Button variant="link" size="sm" className="mt-1 px-0" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>
                {showAll ? `Show top ${COUNTRY_LIST_TOP} only` : "See full list of countries"}
              </Button>
            )}
          </div>
        </div>
      )}
      <CountryHoldingsDialog row={selectedRow} exposure={exposure} onClose={() => setSelected(null)} />
      <p className="mt-3 text-[11px] text-muted-foreground">
        Equities, Fixed Income and Alternatives included. Stocks by country of company headquarters; ETFs, bond funds and
        alternatives split by their country weights. Click a country to see the holdings behind it.
        {` ${[unclassifiedNote(exposure.unclassified.weight, "country"), fundDataNote(exposure.oldestBreakdown, exposure.fundsWithoutData)].filter(Boolean).join(" ")}`}
        {notDrawn.length > 0 && ` Too small to draw at this map size: ${notDrawn.map((r) => r.name).join(", ")}.`}
      </p>
    </Panel>
  );
}

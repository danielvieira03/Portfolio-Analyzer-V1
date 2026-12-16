"use client";

import { useCallback, useEffect, useState } from "react";

const KEY = "portfolio-analyzer:health:open";

type OpenMap = Record<string, boolean>;

function read(): OpenMap {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (!parsed || typeof parsed !== "object") return {};
    return Object.fromEntries(Object.entries(parsed).filter(([, v]) => typeof v === "boolean"));
  } catch {
    return {}; // storage blocked or unreadable: the page just starts collapsed
  }
}

/**
 * Which Health cards are open. Everything starts collapsed; the choice is remembered for this browser session only
 * (sessionStorage, nothing is saved with the portfolio). Several cards can be open at once.
 */
export function useOpenCards(ids: readonly string[]) {
  const [open, setOpen] = useState<OpenMap>({});

  useEffect(() => {
    // Read after the first paint so the server and browser render the same (collapsed) page.
    const frame = requestAnimationFrame(() => setOpen(read()));
    return () => cancelAnimationFrame(frame);
  }, []);

  const save = useCallback((next: OpenMap) => {
    try {
      window.sessionStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* not remembering is fine */
    }
  }, []);

  const toggle = useCallback(
    (id: string) =>
      setOpen((prev) => {
        const next = { ...prev, [id]: !prev[id] };
        save(next);
        return next;
      }),
    [save],
  );

  /** Opens one card (and leaves it open if it already is). */
  const openCard = useCallback(
    (id: string) =>
      setOpen((prev) => {
        if (prev[id]) return prev;
        const next = { ...prev, [id]: true };
        save(next);
        return next;
      }),
    [save],
  );

  const setAll = useCallback(
    (value: boolean) => {
      const next = Object.fromEntries(ids.map((id) => [id, value]));
      save(next);
      setOpen(next);
    },
    [ids, save],
  );

  const allOpen = ids.length > 0 && ids.every((id) => open[id]);
  return { isOpen: (id: string) => !!open[id], toggle, openCard, setAll, allOpen };
}

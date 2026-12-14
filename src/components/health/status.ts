import { STATUS_LABEL } from "@/config/health";
import type { Status } from "@/lib/health/scoring";

/** What a card can show in its pill: a score status, or why it has no score. */
export type CardState = Status | "insufficient" | "na";

export const STATE_LABEL: Record<CardState, string> = {
  good: STATUS_LABEL.good,
  watch: STATUS_LABEL.watch,
  bad: STATUS_LABEL.bad,
  insufficient: "Insufficient data",
  na: "Not applicable",
};

// Full class names (not built from strings) so Tailwind can see them.
export const PILL_CLASS: Record<CardState, string> = {
  good: "border-status-good/40 bg-status-good/10 text-status-good",
  watch: "border-status-watch/40 bg-status-watch/10 text-status-watch",
  bad: "border-status-bad/40 bg-status-bad/10 text-status-bad",
  insufficient: "border-border bg-muted text-muted-foreground",
  na: "border-border bg-muted text-muted-foreground",
};

export const DOT_CLASS: Record<CardState, string> = {
  good: "bg-status-good",
  watch: "bg-status-watch",
  bad: "bg-status-bad",
  insufficient: "bg-muted-foreground",
  na: "bg-muted-foreground",
};

export const TEXT_CLASS: Record<Status, string> = {
  good: "text-status-good",
  watch: "text-status-watch",
  bad: "text-status-bad",
};

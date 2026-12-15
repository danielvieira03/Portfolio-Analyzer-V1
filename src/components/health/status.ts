import { STATUS_LABEL } from "@/config/health";
import type { Status } from "@/lib/health/scoring";

/** What a card or row can show in its tag: a score status, or why it has no score. */
export type CardState = Status | "insufficient" | "na" | "info";

export const STATE_LABEL: Record<CardState, string> = {
  good: STATUS_LABEL.good,
  watch: STATUS_LABEL.watch,
  bad: STATUS_LABEL.bad,
  insufficient: "Insufficient data",
  na: "Not applicable",
  info: "Not scored",
};

// Full class names (not built from strings) so Tailwind can see them.
/** The status colour as text (the score and its word); grey when there is no score. */
export const TAG_WORD: Record<CardState, string> = {
  good: "text-status-good",
  watch: "text-status-watch",
  bad: "text-status-bad",
  insufficient: "text-muted-foreground",
  na: "text-muted-foreground",
  info: "text-muted-foreground",
};

/** Plain status-coloured text (the big score under the dial). */
export const TEXT_CLASS: Record<Status, string> = {
  good: "text-status-good",
  watch: "text-status-watch",
  bad: "text-status-bad",
};

/** A thin bar in the status colour (component rows). */
export const BAR_CLASS: Record<CardState, string> = {
  good: "bg-status-good",
  watch: "bg-status-watch",
  bad: "bg-status-bad",
  insufficient: "bg-border",
  na: "bg-border",
  info: "bg-border",
};

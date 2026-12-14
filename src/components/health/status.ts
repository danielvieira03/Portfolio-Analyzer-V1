import { STATUS_LABEL } from "@/config/health";
import type { Status } from "@/lib/health/scoring";

/** What a card or row can show in its tag: a score status, or why it has no score. */
export type CardState = Status | "insufficient" | "na";

export const STATE_LABEL: Record<CardState, string> = {
  good: STATUS_LABEL.good,
  watch: STATUS_LABEL.watch,
  bad: STATUS_LABEL.bad,
  insufficient: "Insufficient data",
  na: "Not applicable",
};

// Full class names (not built from strings) so Tailwind can see them.
/** The border around the whole tag. */
export const TAG_BORDER: Record<CardState, string> = {
  good: "border-status-good",
  watch: "border-status-watch",
  bad: "border-status-bad",
  insufficient: "border-border",
  na: "border-border",
};

/** The score cell: solid status colour with dark text. */
export const TAG_SCORE: Record<CardState, string> = {
  good: "bg-status-good text-background",
  watch: "bg-status-watch text-background",
  bad: "bg-status-bad text-background",
  insufficient: "bg-muted text-muted-foreground",
  na: "bg-muted text-muted-foreground",
};

/** The word cell: dark panel with status-coloured text. */
export const TAG_WORD: Record<CardState, string> = {
  good: "text-status-good",
  watch: "text-status-watch",
  bad: "text-status-bad",
  insufficient: "text-muted-foreground",
  na: "text-muted-foreground",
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
};

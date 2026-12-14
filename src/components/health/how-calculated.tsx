import type { Anchor } from "@/lib/health/scoring";
import { interpolate, roundScore } from "@/lib/health/scoring";

/**
 * "How this score is calculated": the actual input, the anchor table from the config and the sub-score that follows, so the
 * number can be checked by hand. When the input is missing there is no sub-score (never 0 or 100).
 */
export function HowCalculated({
  name,
  inputLabel,
  inputValue,
  inputText,
  anchors,
  anchorUnit,
  explanation,
}: {
  /** Which score this is, e.g. "Top-5 stocks": shown in the heading so every score on a card has its own workings. */
  name: string;
  inputLabel: string;
  /** The measured value in the same unit as the anchors; null = could not be measured. */
  inputValue: number | null;
  /** How the value is shown (e.g. "38.2%"). */
  inputText: string;
  anchors: readonly Anchor[];
  /** Unit label for the anchor column header, e.g. "Top-5 weight (%)". */
  anchorUnit: string;
  explanation: string;
}) {
  const score = inputValue === null ? null : interpolate(inputValue, anchors);
  return (
    <div>
      <h3 className="label-caps mb-1.5">
        How this score is calculated: <span className="text-foreground">{name}</span>
      </h3>
      <p className="text-[12px] leading-snug text-muted-foreground">{explanation}</p>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <table className="w-full text-[12px]">
          <thead>
            <tr className="text-left text-muted-foreground">
              <th className="pb-1 font-medium">{anchorUnit}</th>
              <th className="pb-1 text-right font-medium">Score</th>
            </tr>
          </thead>
          <tbody>
            {anchors.map((a) => (
              <tr key={a.x} className="border-t">
                <td className="py-1 font-mono tabular-nums">{a.x}</td>
                <td className="py-1 text-right font-mono tabular-nums">{a.score}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="space-y-1 text-[12px]">
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{inputLabel}</dt>
            <dd className="font-mono tabular-nums">{inputText}</dd>
          </div>
          <div className="flex justify-between gap-3 border-t pt-1">
            <dt className="text-muted-foreground">Sub-score (between the anchors, in a straight line)</dt>
            <dd className="font-mono font-semibold tabular-nums">{score === null ? "—" : roundScore(score)}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

"use client";

import { ChevronsDownUp, ChevronsUpDown } from "lucide-react";
import { DemoBadge } from "@/components/dashboard/demo-badge";
import { EmptyState } from "@/components/dashboard/empty-state";
import { ComponentScores, type ComponentRow } from "@/components/health/component-scores";
import { betaRows } from "@/components/health/beta-card";
import { expenseRows } from "@/components/health/expense-card";
import { DiversificationCoverage, diversificationRows } from "@/components/health/diversification-card";
import { HealthGauge } from "@/components/health/health-gauge";
import { HealthSkeleton } from "@/components/health/health-skeleton";
import { HowCalculated } from "@/components/health/how-calculated";
import { MetricCard } from "@/components/health/metric-card";
import { Scoreboard, type ScoreboardRow } from "@/components/health/scoreboard";
import { TEXT_CLASS } from "@/components/health/status";
import { useOpenCards } from "@/components/health/use-open-cards";
import { useBenchmark } from "@/components/providers/use-benchmark";
import { usePortfolio } from "@/components/providers/use-portfolio";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { BETA, INCOME, METRIC_WEIGHTS, STATUS_LABEL, STATUS_THRESHOLDS } from "@/config/health";
import { setExpenseOverrideInPortfolio, setTargetBetaInPortfolio } from "@/lib/storage/browser";
import { equityBeta } from "@/lib/health/beta";
import { expenseRatio } from "@/lib/health/expense";
import { diversification } from "@/lib/health/diversification";
import { interpolate, roundScore, statusFor, weightedAverage, type Anchor } from "@/lib/health/scoring";

// Diversification & Concentration is REAL (Step 1: calculated from the visitor's portfolio by `lib/health/diversification.ts`).
// Equity Beta vs Market is REAL too (Step 2: the provider's betas, saved in the visitor's browser, in `lib/health/beta.ts`).
// Expense Ratio is REAL too (Step 3: the provider's fund fees plus the visitor's own, in `lib/health/expense.ts`).
// The Income card below is still a PLACEHOLDER (marked "Preview"): the real metric arrives in Step 4 and the real overall
// score in Step 5. The sample inputs are not read from the portfolio, but every score and status shown IS worked out with the real
// scoring code and the real anchors from the config.
interface SampleComponent {
  id: string;
  /** Short name used in the "How this score is calculated: ..." heading. */
  name: string;
  label: string;
  /** The measured value in the anchors' unit, and how it is shown. */
  value: number;
  valueText: string;
  anchors: readonly Anchor[];
  anchorUnit: string;
  explanation: string;
  weight: number;
}

interface SampleMetric {
  id: keyof typeof METRIC_WEIGHTS;
  title: string;
  info: string;
  headline: { value: string; unit?: string };
  summary: string;
  componentsHeading?: string;
  components: SampleComponent[];
}

const SAMPLE: SampleMetric[] = [
  {
    id: "income",
    title: "Income Dependence",
    info: "How much of your income comes from just a few holdings.",
    headline: { value: "78%", unit: "of income from the top 3 holdings" },
    summary: "Most of your income comes from three holdings.",
    componentsHeading: "Score",
    components: [{ id: "income", name: "Top-3 income share", label: "Top-3 holdings, share of annual income", value: 78, valueText: "78%", anchors: INCOME.top3Share, anchorUnit: "Top-3 share of income (%)", explanation: "The share of your annual income that comes from your three biggest income-producing holdings.", weight: 1 }],
  },
];

// Worked out once with the real scoring code.
const SCORED = SAMPLE.map((m) => {
  const parts = m.components.map((c) => ({ ...c, score: interpolate(c.value, c.anchors) }));
  const metricScore = weightedAverage(parts.map((p) => ({ id: p.id, score: p.score, weight: p.weight }))).score;
  return { ...m, parts, score: metricScore };
});
const CARD_IDS = ["diversification", "beta", "income", "expense"];

/** What one card needs, whether it is the real Diversification card or a placeholder. */
interface CardModel {
  id: string;
  title: string;
  info: string;
  headline: { value: string; unit?: string };
  score: number | null;
  summary: string;
  preview: boolean;
  componentsHeading?: string;
  rows: ComponentRow[];
  footer?: React.ReactNode;
}

export function HealthView() {
  const state = usePortfolio();
  const benchmark = useBenchmark();
  const cards = useOpenCards(CARD_IDS);

  if (!state) return <HealthSkeleton />;
  const { holdings, cash, etfBreakdowns, betas, expenseRatios, expenseOverrides, healthSettings, isDemoData } = state.doc;
  const subtitle = "How balanced, costly and income-dependent your portfolio is";

  if (holdings.length === 0) {
    return (
      <div className="space-y-3">
        <PageHeader title="Portfolio Health" subtitle={subtitle} />
        <EmptyState title="No holdings yet" description="Upload your positions to see how healthy your portfolio is." />
      </div>
    );
  }

  // Step 1: the real Diversification & Concentration metric.
  const div = diversification({ positions: holdings, cash, etfBreakdowns, benchmark: benchmark.weights });
  // Step 2: the real Equity Beta metric, scored against the visitor's target beta.
  const target = healthSettings.targetBeta ?? BETA.defaultTarget;
  const beta = equityBeta({ positions: holdings, betas, target, now: new Date() });
  // Step 3: the real Expense Ratio metric (fund-level costs, in dollars first).
  const expense = expenseRatio({ positions: holdings, cash, expenseRatios, expenseOverrides });
  const models: CardModel[] = [
    {
      id: "diversification",
      title: "Diversification & Concentration",
      info: "How spread out your holdings are: how much sits in a few stocks or one sector.",
      headline: { value: div.headlineValue, unit: div.headlineUnit },
      score: div.score,
      summary: div.summary,
      preview: false,
      rows: diversificationRows(div, benchmark.asOf),
      footer: <DiversificationCoverage result={div} />,
    },
    {
      id: "beta",
      title: "Equity Beta vs Market",
      info: "How strongly your equity holdings move compared with the S&P 500 (market = 1.00), scored against the beta you want.",
      headline: { value: beta.headlineValue, unit: beta.headlineUnit },
      score: beta.score,
      summary: beta.summary,
      preview: false,
      rows: betaRows(beta, setTargetBetaInPortfolio),
      footer:
        beta.availability === "ok" || beta.availability === "insufficient" ? (
          <p>
            Data coverage: beta covers {beta.coverage === null ? "–" : `${(beta.coverage * 100).toFixed(1)}%`} of your equity value.
            {beta.excluded.length > 0 && ` No beta for: ${beta.excluded.map((e) => e.ticker).join(", ")}.`}
          </p>
        ) : undefined,
    },
    ...SCORED.map<CardModel>((m) => ({
      id: m.id,
      title: m.title,
      info: m.info,
      headline: m.headline,
      score: m.score,
      summary: m.summary,
      preview: true,
      componentsHeading: m.componentsHeading,
      rows: m.parts.map((p) => ({
        id: p.id,
        label: p.label,
        valueText: p.valueText,
        score: p.score,
        workings: <HowCalculated name={p.name} inputLabel={p.label} inputValue={p.value} inputText={p.valueText} anchors={p.anchors} anchorUnit={p.anchorUnit} explanation={p.explanation} />,
      })),
    })),
    {
      id: "expense",
      title: "Expense Ratio",
      info: "What your funds and ETFs charge you each year (fund-level costs only), scored on the funds you hold.",
      headline: { value: expense.headlineValue, unit: expense.headlineUnit },
      score: expense.score,
      summary: expense.summary,
      preview: false,
      rows: expenseRows(expense, setExpenseOverrideInPortfolio),
      footer:
        expense.availability === "not_applicable" ? undefined : (
          <p>
            Fund-level costs only (advisory fees, commissions and trading costs are not included). Data coverage: expense data covers {expense.coverage === null ? "–" : `${(expense.coverage * 100).toFixed(1)}%`} of your fund value.
            {expense.missing.length > 0 && ` No expense ratio for: ${expense.missing.map((m) => m.ticker).join(", ")}.`}
          </p>
        ),
    },
  ];
  const stateOf = (score: number | null) => (score === null ? ("insufficient" as const) : statusFor(score, STATUS_THRESHOLDS));

  // The overall score is still a preview: it mixes the real Diversification score with the placeholder ones until Steps 2-5.
  const weightOf = (id: string) => METRIC_WEIGHTS[id as keyof typeof METRIC_WEIGHTS] ?? 0;
  const overall = weightedAverage(models.map((m) => ({ id: m.id, score: m.score, weight: weightOf(m.id) }))).score ?? 0;
  const status = statusFor(overall, STATUS_THRESHOLDS);
  const boardRows: ScoreboardRow[] = models.map((m) => ({ id: m.id, label: m.title, score: m.score, state: stateOf(m.score) }));

  // Clicking a scoreboard row opens that card and scrolls to it once it has finished opening (so the page is tall enough to put the
  // card at the top). No smooth scrolling or waiting for people who prefer reduced motion.
  const selectCard = (id: string) => {
    const wasOpen = cards.isOpen(id);
    cards.openCard(id);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.setTimeout(
      () => document.getElementById(`health-${id}`)?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" }),
      wasOpen || calm ? 0 : 320,
    );
  };

  return (
    <div className="space-y-3">
      <PageHeader
        title="Portfolio Health"
        subtitle={subtitle}
        actions={
          <>
            {isDemoData && <DemoBadge />}
            <Button variant="outline" size="sm" onClick={() => cards.setAll(!cards.allOpen)}>
              {cards.allOpen ? <ChevronsDownUp /> : <ChevronsUpDown />}
              {cards.allOpen ? "Collapse all" : "Expand all"}
            </Button>
          </>
        }
      />

      <section className="panel" aria-label="Overall health score">
        <header className="flex items-center justify-between gap-3 border-b px-3 py-2">
          <h2 className="label-caps">Health Score</h2>
          <span className="label-caps">Preview · mixes real and placeholder scores</span>
        </header>
        <div className="grid gap-6 p-3 md:grid-cols-[340px_1fr] md:items-center">
          <HealthGauge score={overall} />
          <div className="space-y-3">
            <p className="text-base font-semibold leading-snug">
              <span className={TEXT_CLASS[status]}>{STATUS_LABEL[status]}</span> — {roundScore(overall)} out of 100
            </p>
            <Scoreboard rows={boardRows} onSelect={selectCard} />
            <p className="text-[12px] leading-snug text-muted-foreground">
              Diversification, Equity Beta and Expense Ratio are now calculated from your portfolio; the card marked Preview still shows placeholder numbers
              until its step is built, so this overall score is a preview too. Click a row to jump to its card.
            </p>
          </div>
        </div>
      </section>

      <div className="space-y-3">
        {models.map((m) => (
          <MetricCard
            key={m.id}
            id={m.id}
            title={m.title}
            info={m.info}
            headline={m.headline}
            state={stateOf(m.score)}
            score={m.score}
            summary={m.summary}
            preview={m.preview}
            open={cards.isOpen(m.id)}
            onToggle={() => cards.toggle(m.id)}
          >
            <ComponentScores heading={m.componentsHeading} rows={m.rows} footer={m.footer} />
          </MetricCard>
        ))}
      </div>

      <p className="text-[11px] text-muted-foreground">Scores are educational and are not investment advice.</p>
    </div>
  );
}

"use client";

import { ChevronsDownUp, ChevronsUpDown } from "lucide-react";
import { DemoBadge } from "@/components/dashboard/demo-badge";
import { EmptyState } from "@/components/dashboard/empty-state";
import { ComponentScores, type ComponentRow } from "@/components/health/component-scores";
import { HealthGauge } from "@/components/health/health-gauge";
import { HealthSkeleton } from "@/components/health/health-skeleton";
import { HowCalculated } from "@/components/health/how-calculated";
import { MetricCard } from "@/components/health/metric-card";
import { Scoreboard, type ScoreboardRow } from "@/components/health/scoreboard";
import { TEXT_CLASS } from "@/components/health/status";
import { useOpenCards } from "@/components/health/use-open-cards";
import { usePortfolio } from "@/components/providers/use-portfolio";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { BETA, DIVERSIFICATION, EXPENSE, INCOME, METRIC_WEIGHTS, STATUS_LABEL, STATUS_THRESHOLDS } from "@/config/health";
import { interpolate, roundScore, statusFor, weightedAverage, type Anchor } from "@/lib/health/scoring";

// STEP 0 (foundation): the inputs below are PLACEHOLDERS so the look and feel can be approved. The real metrics arrive in
// Steps 1-4 and the real overall score in Step 5. The sample inputs are not read from the visitor's portfolio, but every score
// and status shown IS worked out with the real scoring code and the real anchors from the config.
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
    id: "diversification",
    title: "Diversification & Concentration",
    info: "How spread out your holdings are: how much sits in a few stocks or one sector.",
    headline: { value: "23", unit: "positions" },
    summary: "Spread across many holdings, with one sector somewhat above the S&P 500.",
    components: [
      { id: "top5", name: "Top-5 stocks", label: "Top-5 individual stocks, combined weight", value: 31.5, valueText: "31.5%", anchors: DIVERSIFICATION.top5Stocks, anchorUnit: "Top-5 stocks (% of portfolio)", explanation: "The combined share of the portfolio held in the five biggest individual stocks.", weight: DIVERSIFICATION.componentWeights.top5Stocks },
      { id: "largest", name: "Largest individual stock", label: "Largest single individual stock", value: 8, valueText: "8.0%", anchors: DIVERSIFICATION.largestStock, anchorUnit: "Largest stock (% of portfolio)", explanation: "The share of the portfolio held in the single biggest individual stock.", weight: DIVERSIFICATION.componentWeights.largestStock },
      { id: "sector", name: "Sector overweight vs S&P 500", label: "Largest sector overweight vs S&P 500", value: 11, valueText: "11.0 pts", anchors: DIVERSIFICATION.sectorOverweight, anchorUnit: "Overweight (percentage points)", explanation: "How far the most overweight sector is above the S&P 500, on the equity part of the portfolio. Underweights are not penalised.", weight: DIVERSIFICATION.componentWeights.sectorOverweight },
      { id: "breadth", name: "Breadth (effective number of stocks)", label: "Breadth (effective number of stocks)", value: 12, valueText: "12.0", anchors: DIVERSIFICATION.breadth, anchorUnit: "Effective number of stocks", explanation: "How many equally sized stocks your stock holdings behave like. Only counted when stocks are most of the portfolio.", weight: DIVERSIFICATION.componentWeights.breadth },
    ],
  },
  {
    id: "beta",
    title: "Equity Beta vs Market",
    info: "How strongly your equity holdings move compared with the S&P 500 (market = 1.00).",
    headline: { value: "1.32", unit: "portfolio beta vs market 1.00" },
    summary: "Your equity holdings are about 32% more sensitive to market moves than the S&P 500.",
    componentsHeading: "Score",
    components: [{ id: "beta", name: "Distance from target beta", label: "Distance from your target beta (1.00)", value: 0.32, valueText: "0.32", anchors: BETA.deviation, anchorUnit: "|Beta − target|", explanation: "The gap between your portfolio's beta and your target beta. A low beta is not automatically rewarded.", weight: 1 }],
  },
  {
    id: "income",
    title: "Income Dependence",
    info: "How much of your income comes from just a few holdings.",
    headline: { value: "78%", unit: "of income from the top 3 holdings" },
    summary: "Most of your income comes from three holdings.",
    componentsHeading: "Score",
    components: [{ id: "income", name: "Top-3 income share", label: "Top-3 holdings, share of annual income", value: 78, valueText: "78%", anchors: INCOME.top3Share, anchorUnit: "Top-3 share of income (%)", explanation: "The share of your annual income that comes from your three biggest income-producing holdings.", weight: 1 }],
  },
  {
    id: "expense",
    title: "Expense Ratio",
    info: "What your funds and ETFs charge you each year (fund-level costs only).",
    headline: { value: "$412", unit: "per year in fund fees" },
    summary: "Your funds cost about 0.18% a year, which is low.",
    componentsHeading: "Score",
    components: [{ id: "expense", name: "Fund expense ratio", label: "Fund-level expense ratio (fund holdings only)", value: 0.18, valueText: "0.18%", anchors: EXPENSE.fundSleeve, anchorUnit: "Expense ratio (% a year)", explanation: "The average yearly fee across your funds and ETFs, weighted by how much you hold in each.", weight: 1 }],
  },
];

// Worked out once with the real scoring code.
const SCORED = SAMPLE.map((m) => {
  const parts = m.components.map((c) => ({ ...c, score: interpolate(c.value, c.anchors) }));
  const metricScore = weightedAverage(parts.map((p) => ({ id: p.id, score: p.score, weight: p.weight }))).score;
  return { ...m, parts, score: metricScore };
});
const OVERALL = weightedAverage(SCORED.map((m) => ({ id: m.id, score: m.score, weight: METRIC_WEIGHTS[m.id] }))).score ?? 0;
const CARD_IDS = SCORED.map((m) => m.id);

export function HealthView() {
  const state = usePortfolio();
  const cards = useOpenCards(CARD_IDS);

  if (!state) return <HealthSkeleton />;
  const { holdings, isDemoData } = state.doc;
  const subtitle = "How balanced, costly and income-dependent your portfolio is";

  if (holdings.length === 0) {
    return (
      <div className="space-y-3">
        <PageHeader title="Portfolio Health" subtitle={subtitle} />
        <EmptyState title="No holdings yet" description="Upload your positions to see how healthy your portfolio is." />
      </div>
    );
  }

  const status = statusFor(OVERALL, STATUS_THRESHOLDS);
  const boardRows: ScoreboardRow[] = SCORED.map((m) => ({
    id: m.id,
    label: m.title,
    score: m.score,
    state: m.score === null ? "insufficient" : statusFor(m.score, STATUS_THRESHOLDS),
  }));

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

      <section className="panel grid gap-6 p-4 md:grid-cols-[340px_1fr] md:items-center" aria-label="Overall health score">
        <HealthGauge score={OVERALL} />
        <div className="space-y-3">
          <div className="space-y-1">
            <h2 className="label-caps">Health Score</h2>
            <p className="text-base font-semibold leading-snug">
              <span className={TEXT_CLASS[status]}>{STATUS_LABEL[status]}</span> — {roundScore(OVERALL)} out of 100
            </p>
          </div>
          <Scoreboard rows={boardRows} onSelect={selectCard} />
          <p className="text-[12px] leading-snug text-muted-foreground">
            Preview only. These scores are placeholders so you can judge the look and feel; the four metrics are filled in step by step,
            and the real overall score, summary and key takeaways come last. Click a row to jump to its card.
          </p>
        </div>
      </section>

      <div className="space-y-3">
        {SCORED.map((m) => {
          const rows: ComponentRow[] = m.parts.map((p) => ({ id: p.id, label: p.label, valueText: p.valueText, score: p.score }));
          return (
            <MetricCard
              key={m.id}
              id={m.id}
              title={m.title}
              info={m.info}
              headline={m.headline}
              state={m.score === null ? "insufficient" : statusFor(m.score, STATUS_THRESHOLDS)}
              score={m.score}
              summary={m.summary}
              open={cards.isOpen(m.id)}
              onToggle={() => cards.toggle(m.id)}
            >
              <ComponentScores heading={m.componentsHeading} rows={rows} />
              <div className="grid gap-5 lg:grid-cols-2">
                {m.parts.map((p) => (
                  <HowCalculated key={p.id} name={p.name} inputLabel={p.label} inputValue={p.value} inputText={p.valueText} anchors={p.anchors} anchorUnit={p.anchorUnit} explanation={p.explanation} />
                ))}
              </div>
              <p className="text-[12px] text-muted-foreground">Placeholder details: the real supporting numbers, tables and charts, and the data coverage, are added when this metric is built.</p>
            </MetricCard>
          );
        })}
      </div>

      <p className="text-[11px] text-muted-foreground">Scores are educational and are not investment advice.</p>
    </div>
  );
}

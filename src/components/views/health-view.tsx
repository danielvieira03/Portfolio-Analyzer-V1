"use client";

import { ChevronsDownUp, ChevronsUpDown } from "lucide-react";
import { DemoBadge } from "@/components/dashboard/demo-badge";
import { EmptyState } from "@/components/dashboard/empty-state";
import { HealthGauge } from "@/components/health/health-gauge";
import { HealthSkeleton } from "@/components/health/health-skeleton";
import { HowCalculated } from "@/components/health/how-calculated";
import { MetricCard } from "@/components/health/metric-card";
import type { CardState } from "@/components/health/status";
import { TEXT_CLASS } from "@/components/health/status";
import { useOpenCards } from "@/components/health/use-open-cards";
import { usePortfolio } from "@/components/providers/use-portfolio";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { BETA, DIVERSIFICATION, EXPENSE, INCOME, STATUS_LABEL, STATUS_THRESHOLDS } from "@/config/health";
import { roundScore, statusFor } from "@/lib/health/scoring";
import type { Anchor } from "@/lib/health/scoring";

// STEP 0 (foundation): the numbers below are PLACEHOLDERS so the look and feel can be approved. The real metrics arrive in
// Steps 1-4 and the real overall score in Step 5. Nothing here is calculated from the visitor's portfolio yet.
const PLACEHOLDER_SCORE = 68;

interface PlaceholderCard {
  id: string;
  title: string;
  info: string;
  headline: string;
  state: CardState;
  summary: string;
  inputLabel: string;
  inputValue: number;
  inputText: string;
  anchors: readonly Anchor[];
  anchorUnit: string;
  explanation: string;
}

const CARDS: PlaceholderCard[] = [
  {
    id: "diversification",
    title: "Diversification & Concentration",
    info: "How spread out your holdings are: how much sits in a few stocks or one sector.",
    headline: "23 positions",
    state: "good",
    summary: "Your money is spread across many holdings with no single stock dominating.",
    inputLabel: "Top-5 stocks, share of portfolio",
    inputValue: 31.5,
    inputText: "31.5%",
    anchors: DIVERSIFICATION.top5Stocks,
    anchorUnit: "Top-5 stocks (% of portfolio)",
    explanation: "Placeholder example of one of the four components. The real inputs appear in Step 1.",
  },
  {
    id: "beta",
    title: "Equity Beta vs Market",
    info: "How strongly your equity holdings move compared with the S&P 500 (market = 1.00).",
    headline: "Beta 1.08 vs Market 1.00",
    state: "watch",
    summary: "Your equity holdings are about 8% more sensitive to market moves than the S&P 500.",
    inputLabel: "Distance from target beta",
    inputValue: 0.08,
    inputText: "0.08",
    anchors: BETA.deviation,
    anchorUnit: "|Beta − target|",
    explanation: "Placeholder example. The real inputs appear in Step 2.",
  },
  {
    id: "income",
    title: "Income Dependence",
    info: "How much of your income comes from just a few holdings.",
    headline: "58% from the top 3",
    state: "bad",
    summary: "More than half of your income comes from three holdings.",
    inputLabel: "Top-3 share of income",
    inputValue: 58,
    inputText: "58%",
    anchors: INCOME.top3Share,
    anchorUnit: "Top-3 share of income (%)",
    explanation: "Placeholder example. The real inputs appear in Step 4.",
  },
  {
    id: "expense",
    title: "Expense Ratio",
    info: "What your funds and ETFs charge you each year (fund-level costs only).",
    headline: "About $— per year",
    state: "insufficient",
    summary: "Not enough fund fee data yet to score this reliably.",
    inputLabel: "Fund-sleeve expense ratio",
    inputValue: 0.18,
    inputText: "0.18%",
    anchors: EXPENSE.fundSleeve,
    anchorUnit: "Fund expense ratio (%)",
    explanation: "Placeholder example of the 'insufficient data' look. The real inputs appear in Step 3.",
  },
];

const CARD_IDS = CARDS.map((c) => c.id);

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

  const status = statusFor(PLACEHOLDER_SCORE, STATUS_THRESHOLDS);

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
        <HealthGauge score={PLACEHOLDER_SCORE} />
        <div className="space-y-2">
          <h2 className="label-caps">Health Score</h2>
          <p className="text-base font-semibold leading-snug">
            <span className={TEXT_CLASS[status]}>{STATUS_LABEL[status]}</span> — {roundScore(PLACEHOLDER_SCORE)} out of 100
          </p>
          <p className="text-[13px] leading-snug text-muted-foreground">
            Preview only. This score is a placeholder so you can judge the look and feel; the four metrics below are filled in step by step,
            and the real overall score, summary and key takeaways come last.
          </p>
        </div>
      </section>

      <div className="grid items-start gap-3 md:grid-cols-2">
        {CARDS.map((c) => (
          <MetricCard key={c.id} title={c.title} info={c.info} headline={c.headline} state={c.state} summary={c.summary} open={cards.isOpen(c.id)} onToggle={() => cards.toggle(c.id)}>
            <p className="text-[13px] leading-snug text-muted-foreground">
              Placeholder details. When this metric is built, this area holds the supporting numbers, tables and charts, plus the data coverage.
            </p>
            <HowCalculated
              inputLabel={c.inputLabel}
              inputValue={c.inputValue}
              inputText={c.inputText}
              anchors={c.anchors}
              anchorUnit={c.anchorUnit}
              explanation={c.explanation}
            />
          </MetricCard>
        ))}
      </div>

      <p className="text-[11px] text-muted-foreground">Scores are educational and are not investment advice.</p>
    </div>
  );
}

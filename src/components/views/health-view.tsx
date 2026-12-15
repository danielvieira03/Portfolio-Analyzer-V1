"use client";

import { ChevronsDownUp, ChevronsUpDown } from "lucide-react";
import { DemoBadge } from "@/components/dashboard/demo-badge";
import { EmptyState } from "@/components/dashboard/empty-state";
import { betaRows } from "@/components/health/beta-card";
import { ComponentScores, type ComponentRow } from "@/components/health/component-scores";
import { DiversificationCoverage, diversificationRows } from "@/components/health/diversification-card";
import { expenseRows } from "@/components/health/expense-card";
import { HealthGauge } from "@/components/health/health-gauge";
import { HealthSkeleton } from "@/components/health/health-skeleton";
import { incomeRows } from "@/components/health/income-card";
import { MetricCard } from "@/components/health/metric-card";
import { Scoreboard, type ScoreboardRow } from "@/components/health/scoreboard";
import { TEXT_CLASS } from "@/components/health/status";
import { useOpenCards } from "@/components/health/use-open-cards";
import { useBenchmark } from "@/components/providers/use-benchmark";
import { usePortfolio } from "@/components/providers/use-portfolio";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { BETA, METRIC_WEIGHTS, STATUS_LABEL, STATUS_THRESHOLDS } from "@/config/health";
import { equityBeta } from "@/lib/health/beta";
import { diversification } from "@/lib/health/diversification";
import { expenseRatio } from "@/lib/health/expense";
import { incomeDependence } from "@/lib/health/income-concentration";
import { roundScore, statusFor, weightedAverage } from "@/lib/health/scoring";
import { setExpenseOverrideInPortfolio, setTargetBetaInPortfolio } from "@/lib/storage/browser";

// All four metrics are calculated from the visitor's portfolio by pure functions in `lib/health/` (Steps 1-4). The overall score below is
// the weighted average of the metrics that have a score; the summary, key takeaways and editable settings come in Step 5.
const CARD_IDS = ["diversification", "beta", "income", "expense"];

/** What one metric card needs. */
interface CardModel {
  id: string;
  title: string;
  info: string;
  headline: { value: string; unit?: string };
  score: number | null;
  summary: string;
  /** A short flag for the right of the card's header strip. */
  flag?: string | null;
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

  // Step 1: Diversification & Concentration.
  const div = diversification({ positions: holdings, cash, etfBreakdowns, benchmark: benchmark.weights });
  // Step 2: Equity Beta, scored against the visitor's target beta.
  const target = healthSettings.targetBeta ?? BETA.defaultTarget;
  const beta = equityBeta({ positions: holdings, betas, target, now: new Date() });
  // Step 3: Expense Ratio (fund-level costs, in dollars first).
  const expense = expenseRatio({ positions: holdings, cash, expenseRatios, expenseOverrides });
  // Step 4: Income Dependence (reuses the Income tab's numbers).
  const income = incomeDependence({ positions: holdings, cash });

  const models: CardModel[] = [
    {
      id: "diversification",
      title: "Diversification & Concentration",
      info: "How spread out your holdings are: how much sits in a few stocks or one sector.",
      headline: { value: div.headlineValue, unit: div.headlineUnit },
      score: div.score,
      summary: div.summary,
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
      rows: betaRows(beta, setTargetBetaInPortfolio),
      footer:
        beta.availability === "ok" || beta.availability === "insufficient" ? (
          <p>
            Data coverage: beta covers {beta.coverage === null ? "–" : `${(beta.coverage * 100).toFixed(1)}%`} of your equity value.
            {beta.excluded.length > 0 && ` No beta for: ${beta.excluded.map((e) => e.ticker).join(", ")}.`}
          </p>
        ) : undefined,
    },
    {
      id: "income",
      title: "Income Dependence",
      info: "How much of your income comes from just a few holdings. Uses the same income figures as the Income tab.",
      headline: { value: income.headlineValue, unit: income.headlineUnit },
      score: income.score,
      summary: income.summary,
      flag: income.flagLabel,
      rows: incomeRows(income),
      footer:
        income.unavailable.length > 0 ? (
          <p>No dividend data yet for: {income.unavailable.map((u) => u.ticker).join(", ")} (left out of your income, never guessed).</p>
        ) : undefined,
    },
    {
      id: "expense",
      title: "Expense Ratio",
      info: "What your funds and ETFs charge you each year (fund-level costs only), scored on the funds you hold.",
      headline: { value: expense.headlineValue, unit: expense.headlineUnit },
      score: expense.score,
      summary: expense.summary,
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
  // The tag state of a card or scoreboard row: a status from the score, or why there is no score.
  const availability: Record<string, string> = { diversification: div.availability, beta: beta.availability, income: income.availability, expense: expense.availability };
  const stateOf = (m: CardModel) =>
    m.score !== null ? statusFor(m.score, STATUS_THRESHOLDS) : availability[m.id] === "not_applicable" ? ("na" as const) : ("insufficient" as const);

  // The overall score: the weighted average of the metrics that have a score. A metric with no score (not applicable, or too little data)
  // is left out and the other weights are re-normalised, never counted as 0 or 100.
  const weightOf = (id: string) => METRIC_WEIGHTS[id as keyof typeof METRIC_WEIGHTS] ?? 0;
  const overall = weightedAverage(models.map((m) => ({ id: m.id, score: m.score, weight: weightOf(m.id) }))).score ?? 0;
  const status = statusFor(overall, STATUS_THRESHOLDS);
  const boardRows: ScoreboardRow[] = models.map((m) => ({ id: m.id, label: m.title, score: m.score, state: stateOf(m) }));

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
          <span className="label-caps">Preview · summary and settings come next</span>
        </header>
        <div className="grid gap-6 p-3 md:grid-cols-[340px_1fr] md:items-center">
          <HealthGauge score={overall} />
          <div className="space-y-3">
            <p className="text-base font-semibold leading-snug">
              <span className={TEXT_CLASS[status]}>{STATUS_LABEL[status]}</span> — {roundScore(overall)} out of 100
            </p>
            <Scoreboard rows={boardRows} onSelect={selectCard} />
            <p className="text-[12px] leading-snug text-muted-foreground">
              The overall score is the weighted average of the metrics that have a score (a metric that does not apply, or has too little data, is left out). Click a row to jump to its card.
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
            state={stateOf(m)}
            score={m.score}
            summary={m.summary}
            flag={m.flag}
            open={cards.isOpen(m.id)}
            onToggle={() => cards.toggle(m.id)}
          >
            <ComponentScores cardName={m.title} rows={m.rows} footer={m.footer} />
          </MetricCard>
        ))}
      </div>

      <p className="text-[11px] text-muted-foreground">Scores are educational and are not investment advice.</p>
    </div>
  );
}

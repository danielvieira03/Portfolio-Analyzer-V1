import { describe, expect, it } from "vitest";
import { COVERAGE_MIN, METRIC_WEIGHTS } from "@/config/health";
import { emptyDoc } from "@/lib/portfolio/ledger";
import { parseStoredDoc } from "@/lib/portfolio/document";
import type { HealthSettings } from "@/lib/portfolio/types";
import { DEFAULT_ANCHORS, ANCHOR_KEYS, draftFromSettings, resolveHealthSettings, settingsFromDraft, validateDraft } from "./settings";

const defaults = () => draftFromSettings(resolveHealthSettings({}));

describe("resolveHealthSettings", () => {
  it("nothing saved: every setting is the built-in default and nothing counts as customised", () => {
    const r = resolveHealthSettings({});
    expect(r.weights).toEqual(METRIC_WEIGHTS);
    expect(r.targetBeta).toBe(1);
    expect(r.coverage).toEqual(COVERAGE_MIN);
    expect(r.customised).toBe(false);
    expect(r.income.top3Share).toEqual(DEFAULT_ANCHORS.income);
    expect(resolveHealthSettings(undefined).customised).toBe(false);
  });

  it("saved weights, anchors and coverage reach the settings each metric uses", () => {
    const saved: HealthSettings = {
      targetBeta: 0.7,
      weights: { diversification: 10, beta: 10, income: 10, expense: 70 },
      anchors: { income: [{ x: 30, score: 100 }, { x: 40, score: 75 }, { x: 60, score: 50 }, { x: 80, score: 0 }], breadth: [{ x: 5, score: 0 }, { x: 20, score: 100 }] },
      coverage: { beta: 0.5 },
    };
    const r = resolveHealthSettings(saved);
    expect(r.customised).toBe(true);
    expect(r.weights.expense).toBe(70);
    expect(r.targetBeta).toBe(0.7);
    expect(r.income.top3Share[0].x).toBe(30);
    expect(r.diversification.breadth[1].x).toBe(20);
    expect(r.beta.coverageMin).toBe(0.5);
    expect(r.expense.coverageMin).toBe(COVERAGE_MIN.expense); // not changed: still the default
  });

  it("damaged or invalid saved values are ignored, never guessed: the default is used", () => {
    const r = resolveHealthSettings({
      weights: { diversification: -5, beta: 25, income: 20, expense: 15 },
      anchors: { income: [{ x: 50, score: 100 }, { x: 40, score: 0 }], expense: [{ x: 1, score: 100 }, { x: 2, score: 0 }] }, // out of order / wrong number of points
      coverage: { sector: 3 },
    });
    expect(r.weights).toEqual(METRIC_WEIGHTS);
    expect(r.income.top3Share).toEqual(DEFAULT_ANCHORS.income);
    expect(r.expense.fundSleeve).toEqual(DEFAULT_ANCHORS.expense);
    expect(r.coverage.sector).toBe(COVERAGE_MIN.sector);
    expect(r.customised).toBe(false);
  });
});

describe("validateDraft", () => {
  it("the defaults are valid", () => {
    expect(validateDraft(defaults())).toEqual({});
  });
  it("weights must add up to 100", () => {
    const d = defaults();
    d.weights.beta = 30;
    expect(validateDraft(d).weights).toMatch(/add up to 105/);
    d.weights.diversification = 35;
    expect(validateDraft(d).weights).toBeUndefined();
    d.weights.income = -1;
    expect(validateDraft(d).weights).toMatch(/0 or more/);
  });
  it("anchors must be in increasing order with scores 0-100", () => {
    const d = defaults();
    d.anchors.income[1].x = 30; // below the first (40)
    expect(validateDraft(d)["anchors.income"]).toMatch(/increasing/);
    const e = defaults();
    e.anchors.breadth[0].score = 120;
    expect(validateDraft(e)["anchors.breadth"]).toMatch(/0 and 100/);
  });
  it("target beta is 0 to 3 and coverage is 0 to 100 percent", () => {
    const d = defaults();
    d.targetBeta = 3.5;
    d.coverage.sector = 120;
    const errors = validateDraft(d);
    expect(errors.targetBeta).toMatch(/between 0 and 3/);
    expect(errors["coverage.sector"]).toMatch(/0 and 100/);
    expect(errors["coverage.beta"]).toBeUndefined();
  });
});

describe("settingsFromDraft", () => {
  it("an unchanged draft saves nothing, so a later change to a built-in default still reaches this visitor", () => {
    expect(settingsFromDraft(defaults())).toEqual({});
  });
  it("saves only what changed, and reading it back gives the same draft", () => {
    const d = defaults();
    d.weights = { diversification: 25, beta: 25, income: 25, expense: 25 };
    d.anchors.top5Stocks[1].x = 60;
    d.coverage.expense = 50;
    d.targetBeta = 1.2;
    const saved = settingsFromDraft(d);
    expect(Object.keys(saved).sort()).toEqual(["anchors", "coverage", "targetBeta", "weights"]);
    expect(Object.keys(saved.anchors!)).toEqual(["top5Stocks"]);
    expect(saved.coverage).toEqual({ expense: 0.5 });
    expect(draftFromSettings(resolveHealthSettings(saved))).toEqual(d);
  });
  it("covers every anchor table", () => {
    expect(ANCHOR_KEYS).toHaveLength(7);
  });
});

describe("saved settings are read safely", () => {
  const withSettings = (healthSettings: unknown) => parseStoredDoc(JSON.stringify({ ...emptyDoc(), healthSettings }));

  it("a good set of thresholds loads exactly", () => {
    const hs = { weights: { diversification: 10, beta: 20, income: 30, expense: 40 }, anchors: { beta: [{ x: 0.2, score: 100 }, { x: 0.5, score: 50 }, { x: 0.9, score: 0 }] }, coverage: { sector: 0.5 }, targetBeta: 0.9 };
    expect(withSettings(hs)?.healthSettings).toEqual(hs);
  });
  it("one damaged field is dropped and the others (and the whole portfolio) still load", () => {
    const doc = withSettings({ targetBeta: 0.9, weights: "lots", coverage: { sector: 0.5, beta: 7 } });
    expect(doc).not.toBeNull();
    expect(doc?.healthSettings.targetBeta).toBe(0.9);
    expect(doc?.healthSettings.weights).toBeUndefined();
    expect(doc?.healthSettings.coverage?.sector).toBe(0.5);
    expect(doc?.healthSettings.coverage?.beta).toBeUndefined();
  });
  it("an older save with no settings at all loads as all defaults", () => {
    const { healthSettings: _omit, ...older } = emptyDoc();
    void _omit;
    const doc = parseStoredDoc(JSON.stringify(older));
    expect(doc?.healthSettings).toEqual({});
  });
});

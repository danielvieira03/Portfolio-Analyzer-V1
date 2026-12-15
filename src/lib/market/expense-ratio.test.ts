import { describe, expect, it } from "vitest";
import { parseExpenseRatio } from "./expense-ratio";

describe("parseExpenseRatio", () => {
  it("reads the expense ratio in percent a year (0.03 means 0.03%)", () => {
    expect(parseExpenseRatio([{ symbol: "VOO", expenseRatio: 0.03 }])).toBe(0.03);
    expect(parseExpenseRatio([{ symbol: "DTCR", expenseRatio: 0.5 }])).toBe(0.5);
  });
  it("is null when the answer has none, or it is unusable: a missing fee is never read as 0", () => {
    for (const bad of [undefined, null, 0, -0.1, "0.03", Number.NaN, Number.POSITIVE_INFINITY, 11]) {
      expect(parseExpenseRatio([{ symbol: "X", expenseRatio: bad }])).toBeNull();
    }
    expect(parseExpenseRatio([{ symbol: "X" }])).toBeNull();
  });
  it("is null for an empty, error or non-list answer", () => {
    expect(parseExpenseRatio([])).toBeNull();
    expect(parseExpenseRatio({ "Error Message": "Limit" })).toBeNull();
    expect(parseExpenseRatio(null)).toBeNull();
    expect(parseExpenseRatio(["x"])).toBeNull();
  });
});

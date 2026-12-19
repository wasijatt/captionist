import { describe, expect, it } from "vitest";
import { editDistance, evaluateHypothesis } from "../scripts/eval/run";

describe("golden evaluation metrics", () => {
  it("computes word edit distance", () => {
    expect(editDistance(["a", "b", "c"], ["a", "x", "c"])).toBe(1);
  });

  it("reports missing and extra word rates", () => {
    const result = evaluateHypothesis("main ghar ja raha hoon", "main ghar hoon", "hinglish");
    expect(result.referenceWords).toBe(5);
    expect(result.hypothesisWords).toBe(3);
    expect(result.missingWordRate).toBeGreaterThan(0);
  });

  it("returns no synthetic success for empty golden sets", () => {
    const result = evaluateHypothesis("", "", "roman-urdu");
    expect(result.wer).toBe(0);
    expect(result.canonicalSpellingRate).toBe(1);
  });
});

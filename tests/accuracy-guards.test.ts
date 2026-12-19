import { describe, expect, it } from "vitest";
import { detectRepeatedNgrams, filterHallucinatedSegments, fuseHypotheses } from "../lib/captions/fusion";
import { isCharacterChangeWithinLimit } from "../lib/captions/quality";
import { retrieveFewShotExamples } from "../lib/captions/quality";

describe("accuracy guards", () => {
  it("detects repeated hallucination loops", () => {
    expect(detectRepeatedNgrams("main theek hoon main theek hoon main theek hoon")).toBe(true);
  });

  it("filters subtitle phantoms", () => {
    expect(filterHallucinatedSegments([{ id: "1", start: 0, end: 1, text: "Thanks for watching" }]).length).toBe(0);
  });

  it("marks disagreement as uncertain when hypotheses differ", () => {
    const fused = fuseHypotheses([
      [{ id: "1", start: 0, end: 1, text: "main theek hoon", confidence: 0.8 }],
      [{ id: "1", start: 0, end: 1, text: "mein theek hoon", confidence: 0.8 }],
    ]);
    expect(fused[0].needsReview).toBe(true);
  });

  it("rejects output exceeding the character-change limit", () => {
    expect(isCharacterChangeWithinLimit("main ghar ja raha hoon", "totally new summary")).toBe(false);
  });

  it("retrieves the most similar corrected sentences", () => {
    const examples = retrieveFewShotExamples("aaj office ja raha hoon", [
      { wrong: "office", right: "offis", fullSentence: "aaj office ja raha hoon" },
      { wrong: "khaana", right: "khana", fullSentence: "khaana time ho gaya" },
    ], 5);
    expect(examples[0].wrong).toBe("office");
  });
});

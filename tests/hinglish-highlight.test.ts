import { describe, expect, it } from "vitest";
import { isHinglishMode, isRealEnglishWord, markEnglishWordsInHinglish } from "@/lib/captions/englishHighlight";
import { applyCanonicalLexicon, getLexiconForScript } from "@/lib/captions/lexicon";
import { computePreviewFrameState } from "@/lib/templates/renderer";
import { getTemplateById } from "@/lib/templates/registry";
import { templateToCaptionStyle } from "@/lib/templates/schema";
import type { CaptionSegment } from "@/lib/captions/types";

describe("Hinglish spelling & real English word highlighting", () => {
  it("detects real English words while ignoring Roman Urdu/Hindi false-friends", () => {
    expect(isRealEnglishWord("intelligent")).toBe(true);
    expect(isRealEnglishWord("America")).toBe(true);
    expect(isRealEnglishWord("satellites")).toBe(true);
    expect(isRealEnglishWord("control")).toBe(true);
    expect(isRealEnglishWord("AI")).toBe(true);

    // False friends that mean something in Hinglish/Urdu
    expect(isRealEnglishWord("the")).toBe(false);
    expect(isRealEnglishWord("main")).toBe(false);
    expect(isRealEnglishWord("par")).toBe(false);
    expect(isRealEnglishWord("karna")).toBe(false);
    expect(isRealEnglishWord("chaah")).toBe(false);
    expect(isRealEnglishWord("hai")).toBe(false);
  });

  it("highlights English words in Hinglish preview/export frame state", () => {
    const tpl = getTemplateById("minimal-clean");
    const style = {
      ...templateToCaptionStyle(tpl),
      autoEmphasis: false,
      activeWordColor: "#FACC15",
      color: "#FFFFFF",
    };

    const seg: CaptionSegment = {
      id: "h1",
      start: 0,
      end: 3,
      text: "wo sun rays ko block karna chaah raha hai",
      sourceLanguage: "hinglish",
      outputScript: "roman",
    };

    expect(isHinglishMode(seg.sourceLanguage, seg.outputScript)).toBe(true);

    const frame = computePreviewFrameState(seg, 0.5, tpl, style);
    const allWords = frame.lines.flatMap((l) => l.words);
    const byText = new Map(allWords.map((w) => [w.text, w]));

    expect(byText.get("sun")?.color).toBe("#FACC15");
    expect(byText.get("rays")?.color).toBe("#FACC15");
    expect(byText.get("block")?.color).toBe("#FACC15");
    expect(byText.get("karna")?.color).toBe("#FFFFFF");
    expect(byText.get("hai")?.color).toBe("#FFFFFF");
  });

  it("does not force Hinglish English-word highlighting on non-Hinglish segments", () => {
    const words = markEnglishWordsInHinglish(
      [
        { text: "video", start: 0, end: 0.5 },
        { text: "hai", start: 0.5, end: 1.0 },
      ],
      false
    );
    expect(words[0].emphasized).toBeUndefined();
  });

  it("merges approved English & Brand names into the Hinglish lexicon", () => {
    const hinglishLex = getLexiconForScript("roman");
    const fixed = applyCanonicalLexicon(
      "ye vidio you tube par upload karo",
      hinglishLex,
      [],
      true,
      true
    );
    expect(fixed).toContain("video");
    expect(fixed).toContain("YouTube");
  });
});

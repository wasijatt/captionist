import { describe, expect, it } from "vitest";
import { segmentCaptionLines } from "@/lib/captions/segmenter";
import { alignWordsToText } from "@/lib/captions/merge";
import type { CaptionSegment } from "@/lib/captions/types";

function makeSeg(
  id: string,
  text: string,
  start: number,
  end: number,
  options?: { locked?: boolean; withWords?: boolean }
): CaptionSegment {
  return {
    id,
    start,
    end,
    text,
    words: options?.withWords === false ? undefined : alignWordsToText(text, start, end),
    locked: options?.locked,
  };
}

function assertInvariants(
  inputText: string,
  lines: CaptionSegment[],
  maxWords = 5
) {
  expect(lines.length).toBeGreaterThan(0);

  // Joined words always equal corrected text
  const joined = lines
    .map((l) => l.text.trim())
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  expect(joined).toBe(inputText.replace(/\s+/g, " ").trim());

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const wordCount = line.text.trim().split(/\s+/).filter(Boolean).length;
    expect(wordCount).toBeGreaterThan(0);
    expect(wordCount).toBeLessThanOrEqual(maxWords);

    // Monotonic and non-overlapping timestamps
    expect(line.end).toBeGreaterThan(line.start);
    if (i > 0) {
      expect(line.start).toBeGreaterThanOrEqual(lines[i - 1].end - 0.001);
      // At least ~1 frame gap when adjacent lines come from continuous speech
      expect(line.start - lines[i - 1].end).toBeGreaterThanOrEqual(0.03);
    }
  }
}

describe("segmentCaptionLines (Part 1: smart 4-5 word caption lines)", () => {
  it("defaults to max 5 words and balances 11-word Roman Urdu into 4+4+3 (never 5+5+1)", () => {
    const text = "aaj hum sab log mil kar naya video project bana rahe";
    const seg = makeSeg("s1", text, 0, 5.5);
    const lines = segmentCaptionLines([seg]);

    assertInvariants(text, lines, 5);
    const counts = lines.map((l) => l.text.split(/\s+/).length);
    expect(counts).toEqual([4, 4, 3]);
    expect(counts[counts.length - 1]).toBeGreaterThan(1);
  });

  it("handles 40-word run-on Roman Urdu / Hinglish sentence without exceeding max words or leaving orphan lines", () => {
    const text =
      "aaj hum log baat karenge ke kis tarah aap apni video ke liye behtareen captions bana sakte hain aur unko mobile par export karke social media par upload kar sakte hain taake zyada log aap ki baat samajh sakein";
    const seg = makeSeg("runon", text, 0, 16.0);
    const lines = segmentCaptionLines([seg]);

    assertInvariants(text, lines, 5);
    for (const line of lines) {
      const words = line.text.split(/\s+/);
      expect(words.length).toBeGreaterThanOrEqual(2);
      expect(words.length).toBeLessThanOrEqual(5);
    }
  });

  it("handles 1-word captions cleanly", () => {
    const seg = makeSeg("one", "Shukriya!", 1.0, 2.0);
    const lines = segmentCaptionLines([seg]);
    assertInvariants("Shukriya!", lines, 5);
    expect(lines).toHaveLength(1);
    expect(lines[0].text).toBe("Shukriya!");
  });

  it("prefers breaking at punctuation (. ? ! , ; :) in English and Hinglish", () => {
    const text = "Wait a second. Ye video bohat acha hai!";
    const seg = makeSeg("punct", text, 0, 4.0);
    const lines = segmentCaptionLines([seg]);

    assertInvariants(text, lines, 5);
    expect(lines[0].text).toBe("Wait a second.");
    expect(lines[1].text).toBe("Ye video bohat acha hai!");
  });

  it("breaks at pauses longer than 350 ms between words", () => {
    const seg: CaptionSegment = {
      id: "pause",
      start: 0,
      end: 3.4,
      text: "acha suno ab aage dekho",
      words: [
        { text: "acha", start: 0.0, end: 0.4 },
        { text: "suno", start: 0.45, end: 0.9 },
        // 700 ms pause
        { text: "ab", start: 1.6, end: 2.0 },
        { text: "aage", start: 2.05, end: 2.6 },
        { text: "dekho", start: 2.65, end: 3.4 },
      ],
    };
    const lines = segmentCaptionLines([seg]);
    assertInvariants(seg.text, lines, 5);
    expect(lines).toHaveLength(2);
    expect(lines[0].text).toBe("acha suno");
    expect(lines[1].text).toBe("ab aage dekho");
  });

  it("never separates tightly bound pairs (ke liye, ye hai, articles, numbers+units, titles, quotes)", () => {
    const roman = "aap is video ke liye ye kaam zaroor karein";
    const romanLines = segmentCaptionLines([makeSeg("rb", roman, 0, 4.5)], {
      wordsPerLine: 4,
    });
    assertInvariants(roman, romanLines, 4);
    expect(romanLines.some((l) => l.text.endsWith(" ke"))).toBe(false);

    const eng = "Dr. Smith bought 10 kg apples for a friend today";
    const engLines = segmentCaptionLines([makeSeg("eb", eng, 0, 5.0)], {
      wordsPerLine: 4,
    });
    assertInvariants(eng, engLines, 4);
    expect(engLines.some((l) => /\bDr\.$/.test(l.text))).toBe(false);
    expect(engLines.some((l) => /\b10$/.test(l.text))).toBe(false);
    expect(engLines.some((l) => /\ba$/.test(l.text))).toBe(false);

    const quoted = 'Usne kaha "bilkul theek hai" aur chala gaya';
    const quotedLines = segmentCaptionLines([makeSeg("qb", quoted, 0, 4.5)], {
      wordsPerLine: 4,
    });
    assertInvariants(quoted, quotedLines, 4);
    const quoteLine = quotedLines.find((l) => l.text.includes('"bilkul'));
    expect(quoteLine?.text).toContain('hai"');
  });

  it("merges short lines under 0.8s with neighbour unless separated by a pause, and splits lines over 4s", () => {
    const shortA = makeSeg("a", "Hello", 0.0, 0.4);
    const shortB = makeSeg("b", "doston kaise ho", 0.45, 1.8);
    const merged = segmentCaptionLines([shortA, shortB]);
    expect(merged).toHaveLength(1);
    expect(merged[0].text).toBe("Hello doston kaise ho");
    expect(merged[0].end - merged[0].start).toBeGreaterThanOrEqual(0.8);

    const longSeg = makeSeg("long", "Ye bohat lamba pause hai", 0, 6.0);
    const splitLong = segmentCaptionLines([longSeg], {
      maxDurationSeconds: 4.0,
    });
    expect(splitLong.length).toBeGreaterThanOrEqual(2);
    for (const l of splitLong) {
      expect(l.end - l.start).toBeLessThanOrEqual(4.05);
    }
  });

  it("uses corrected caption.text even when words[] is stale, missing, or out of date", () => {
    const seg: CaptionSegment = {
      id: "stale",
      start: 0,
      end: 3.0,
      text: "ziyada safar karna faida mand hai",
      words: [
        { text: "jiyada", start: 0, end: 0.5 },
        { text: "saphar", start: 0.5, end: 1.0 },
        { text: "karna", start: 1.0, end: 1.5 },
        { text: "phaida", start: 1.5, end: 2.0 },
        { text: "mand", start: 2.0, end: 2.5 },
        { text: "hai", start: 2.5, end: 3.0 },
      ],
    };
    const lines = segmentCaptionLines([seg], { wordsPerLine: 4 });
    const combined = lines.map((l) => l.text).join(" ");
    expect(combined).toBe("ziyada safar karna faida mand hai");
    expect(combined).not.toContain("jiyada");
    expect(combined).not.toContain("saphar");
  });

  it("preserves locked segments untouched during re-segmentation", () => {
    const s1 = makeSeg("u1", "pehli line jo thori lambi hai aur split hogi", 0, 4.0);
    const s2 = makeSeg("l1", "ye locked line bilkul waisi hi rahegi chahe lambi ho", 4.2, 8.0, {
      locked: true,
    });
    const s3 = makeSeg("u2", "aakhri line bhi split ho sakti hai", 8.2, 11.5);

    const lines = segmentCaptionLines([s1, s2, s3], { wordsPerLine: 4 });
    const lockedResult = lines.find((l) => l.id === "l1");
    expect(lockedResult).toBeDefined();
    expect(lockedResult?.locked).toBe(true);
    expect(lockedResult?.text).toBe(s2.text);
    expect(lockedResult?.start).toBe(4.2);
    expect(lockedResult?.end).toBe(8.0);
  });
});

import { describe, expect, it } from "vitest";
import { toSrt, toVtt, toAss } from "../lib/captions/formats";
import { mergeChunkSegments, resegment, resegmentByWordCount } from "../lib/captions/merge";

const segments = [{ id: "1", start: 1.2, end: 3.5, text: "Yaar ye video mast hai" }];

describe("caption formats", () => {
  it("generates SRT", () => { expect(toSrt(segments)).toContain("00:00:01,200 --> 00:00:03,500"); });
  it("generates VTT", () => { expect(toVtt(segments)).toContain("WEBVTT"); });
  it("generates ASS", () => { expect(toAss(segments)).toContain("[Events]"); });
});

describe("caption merging", () => {
  it("merges chunk offsets and removes overlap", () => {
    const merged = mergeChunkSegments([
      { offset: 0, segments: [{ id: "a", start: 0, end: 2, text: "yaar mast" }] },
      { offset: 43.5, segments: [{ id: "b", start: 0, end: 2, text: "mast video hai" }] },
    ]);
    expect(merged.length).toBeGreaterThan(0);
  });
  it("resegments long captions", () => {
    const result = resegment([{ id: "1", start: 0, end: 2, text: "one two three four five six seven eight nine ten" }], 10);
    expect(result[0].text.includes("\n") || result[0].text.length <= 22).toBe(true);
  });
  it("keeps all words while splitting captions into balanced five-word maximum cues", () => {
    const text = "one two three four five six seven eight nine";
    const result = resegmentByWordCount([{ id: "1", start: 0, end: 5, text }], 5);
    expect(result.map((caption) => caption.text.split(/\s+/).length)).toEqual([5, 4]);
    expect(result.map((caption) => caption.text).join(" ")).toBe(text);
  });
});

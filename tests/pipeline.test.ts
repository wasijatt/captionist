import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { assTime, formatAssTextWithScriptFonts, formatTimestamp, toAss, toAssColor } from "../lib/captions/formats";
import {
  alignWordsToText,
  DroppedSegmentLog,
  mergeAdjacentSegments,
  mergeChunkSegments,
  resegment,
  splitSegment,
} from "../lib/captions/merge";
import { detectSpeechRegions, parseSilenceDetectLogs, planSilenceChunks } from "../lib/captions/vad";
import {
  analyzeSpeechCoverage,
  annotateCoverageIssues,
  applyRecoverySegments,
} from "../lib/captions/coverage";
import {
  isWordCountWithinTolerance,
  parsePostprocessJson,
  validateAndMergePostprocess,
} from "../lib/captions/postprocess";
import { computeWhisperConfidence } from "../lib/providers/groq";
import { buildTranscribePrompt, WHISPER_LANGUAGE_MAP } from "../lib/captions/prompt";

describe("ASS and timestamp formatting (P3)", () => {
  it("formats ASS H:MM:SS.cc timestamps and fixes millisecond rollover", () => {
    expect(assTime(1.2)).toBe("0:00:01.20");
    expect(assTime(3661.05)).toBe("1:01:01.05");
    expect(formatTimestamp(1.9999)).toBe("00:00:02,000");
  });

  it("converts hex colors to BGR ASS format without double &H", () => {
    expect(toAssColor("#FF8800")).toBe("&H000088FF");
    const assWithBg = toAss(
      [{ id: "1", start: 0.5, end: 2.5, text: "Yaar ye mast hai" }],
      { fontFamily: "Noto Sans", fontSize: 48, color: "#FFFFFF", background: true, position: "bottom", alignment: "center", marginV: 64, outlineWidth: 2, shadowDepth: 1 }
    );
    expect(assWithBg).not.toContain("&H&H");
    expect(assWithBg).toContain("Style: Default,Noto Sans,48,&H00FFFFFF,");
    expect(assWithBg).toContain(",3,8,0,2,56,56,64,1");
    expect(assWithBg).toContain("Dialogue: 0,0:00:00.50,0:00:02.50,Default,,0,0,0,,Yaar ye mast hai");

    const assNoBg = toAss(
      [{ id: "1", start: 0, end: 1.5, text: "Top text" }],
      { background: false, position: "top", alignment: "center", marginV: 64, outlineWidth: 2, shadowDepth: 2 }
    );
    expect(assNoBg).toContain(",1,2,2,8,56,56,64,1");
  });

  it("injects ASS font-override tags for mixed Urdu/Devanagari and English text", () => {
    const mixedUrdu = formatAssTextWithScriptFonts("یہ ویڈیو YouTube پر ہے", "Noto Sans Arabic");
    expect(mixedUrdu).toContain("{\\fnNoto Sans}YouTube{\\fnNoto Sans Arabic}");
    const urduInLatin = formatAssTextWithScriptFonts("me kahan یہ ویڈیو", "Poppins");
    expect(urduInLatin).toContain("{\\fnNoto Sans Arabic}یہ ویڈیو{\\fnPoppins}");
  });
});

describe("Accuracy merge and non-truncating resegment (P1)", () => {
  it("deduplicates overlap words cleanly while keeping uncertain segments and logging drops", () => {
    const dropLog: DroppedSegmentLog[] = [];
    const merged = mergeChunkSegments(
      [
        {
          offset: 0,
          segments: [{ id: "0-0", start: 0, end: 30.5, text: "aaj hum log naya feature bana rahe hain" }],
        },
        {
          offset: 27.5,
          segments: [
            { id: "27.5-0", start: 28.0, end: 30.3, text: "naya feature bana rahe hain" },
            { id: "27.5-1", start: 29.8, end: 32.5, text: "bana rahe hain aur testing bhi karenge" },
          ],
        },
      ],
      3.0,
      dropLog
    );

    expect(merged.length).toBe(2);
    expect(merged[0].text).toBe("aaj hum log naya feature bana rahe hain");
    expect(merged[1].text).toBe("aur testing bhi karenge");
    expect(dropLog.length).toBe(1);
    expect(dropLog[0].reason).toContain("duplicate-overlap-containment");
  });

  it("splits long captions across multiple cues instead of truncating after 2 lines", () => {
    const longText =
      "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen";
    const cues = resegment([{ id: "seg-1", start: 0, end: 12, text: longText }], 25);
    const rejoined = cues.map((c) => c.text.replace(/\n/g, " ")).join(" ");
    expect(cues.length).toBeGreaterThan(1);
    expect(rejoined).toBe(longText);
  });

  it("supports split, merge, and word-timing alignment for editor rows", () => {
    const seg = { id: "s1", start: 1, end: 5, text: "me kahan jaa raha hn" };
    const split = splitSegment(seg);
    expect(split).not.toBeNull();
    if (split) {
      expect(split[0].text).toBe("me kahan jaa");
      expect(split[1].text).toBe("raha hn");
      const mergedBack = mergeAdjacentSegments(split[0], split[1]);
      expect(mergedBack.text).toBe("me kahan jaa raha hn");
      expect(mergedBack.words?.length).toBe(5);
    }
    expect(alignWordsToText("aaj video mast hai", 0, 2).length).toBe(4);
  });

  it("emits ASS \\pos(x,y) when custom X/Y percentages are provided", () => {
    const ass = toAss([{ id: "1", start: 0, end: 2, text: "Test" }], {
      positionX: 50,
      positionY: 70,
    });
    expect(ass).toContain("{\\pos(960,756)}Test");
  });
});

describe("VAD, silence chunking, and coverage guarantee (P1)", () => {
  it("parses ffmpeg silencedetect logs and plans 15-25s chunks with 2-3s overlap", () => {
    const silences = parseSilenceDetectLogs([
      "[silencedetect @ 0x1] silence_start: 31.2",
      "[silencedetect @ 0x1] silence_end: 32.0 | silence_duration: 0.8",
      "[silencedetect @ 0x1] silence_start: 62.5",
      "[silencedetect @ 0x1] silence_end: 63.3 | silence_duration: 0.8",
    ]);
    expect(silences).toEqual([
      { start: 31.2, end: 32.0 },
      { start: 62.5, end: 63.3 },
    ]);

    const chunks = planSilenceChunks(90, silences);
    expect(chunks.length).toBeGreaterThanOrEqual(4);
    expect(chunks[0].start).toBe(0);
    expect(chunks[0].end).toBeGreaterThanOrEqual(15);
    expect(chunks[0].end).toBeLessThanOrEqual(25);
    for (const chunk of chunks) {
      expect(chunk.end - chunk.start).toBeLessThanOrEqual(25.001);
    }
  });

  it("detects speech regions from PCM and flags uncovered speech + abnormal WPS", () => {
    const sr = 1000;
    const samples = new Float32Array(sr * 8);
    // Speech burst 1: 0.5s..2.5s, Speech burst 2: 4.5s..7.0s
    for (let i = 500; i < 2500; i++) samples[i] = 0.25 * Math.sin(i * 0.2);
    for (let i = 4500; i < 7000; i++) samples[i] = 0.25 * Math.sin(i * 0.2);

    const regions = detectSpeechRegions(samples, sr);
    expect(regions.length).toBe(2);

    const report = analyzeSpeechCoverage(regions, [
      { id: "s1", start: 0.5, end: 2.5, text: "hello", confidence: 0.4 },
    ]);
    expect(report.uncoveredRegions.length).toBe(1);
    expect(report.uncoveredRegions[0].start).toBeGreaterThanOrEqual(4.3);
    expect(report.flags.some((f) => f.kind === "uncovered-speech")).toBe(true);
    expect(report.flags.some((f) => f.kind === "low-confidence")).toBe(true);

    const annotated = annotateCoverageIssues(
      [{ id: "s1", start: 0.5, end: 2.5, text: "hello", confidence: 0.4 }],
      report
    );
    expect(annotated.some((s) => s.needsReview && s.id.startsWith("gap-"))).toBe(true);

    const recovered = applyRecoverySegments(
      [{ id: "s1", start: 0.5, end: 2.5, text: "hello", confidence: 0.4 }],
      [{ id: "r1", start: 0.5, end: 2.5, text: "hello yaar kaise ho", confidence: 0.85 }],
      { start: 0.5, end: 2.5 },
      "s1"
    );
    expect(recovered[0].text).toBe("hello yaar kaise ho");
  });
});

describe("Hinglish prompt, Whisper confidence, and LLM safeguards (P2)", () => {
  it("keeps Roman-script sample even when glossary and previousText are provided", () => {
    expect(WHISPER_LANGUAGE_MAP.hinglish).toBe("ur");
    expect(WHISPER_LANGUAGE_MAP.urdu).toBe("ur");
    const prompt = buildTranscribePrompt({
      language: "hinglish",
      glossary: "CaptionForge, Groq",
      previousText: "Pichli baar humne setup kiya tha.",
    });
    expect(prompt).toContain("Pakistani Roman Urdu in Latin letters only");
    expect(prompt).toContain("never Devanagari");
    expect(prompt).toContain("CaptionForge, Groq");
    expect(prompt).toContain("Pichli baar humne setup kiya tha.");
  });

  it("includes at least 15 few-shot examples in prompts/hinglish.md", () => {
    const content = fs.readFileSync(path.join(process.cwd(), "prompts", "hinglish.md"), "utf8");
    const examples = content.match(/^\d+\.\s+Input:/gm) ?? [];
    expect(examples.length).toBeGreaterThanOrEqual(15);
  });

  it("computes bounded Whisper confidence scores", () => {
    const high = computeWhisperConfidence(-0.12, 0.02);
    const low = computeWhisperConfidence(-1.4, 0.75);
    expect(high).toBeGreaterThan(0.8);
    expect(low).toBeLessThan(0.3);
  });

  it("enforces +/-15% word count, IDs, and timestamps in post-processing", () => {
    expect(isWordCountWithinTolerance("one two three four five six seven eight", "one two three four five six seven", 0.15)).toBe(true);
    expect(isWordCountWithinTolerance("one two three four five six seven eight", "one two three", 0.15)).toBe(false);

    const input = [
      { id: "1", start: 0, end: 3, text: "yaar ye video bohot mast hai aur clean lag raha" },
      { id: "2", start: 3, end: 6, text: "aaj hum log naya project build kar rahe hain" },
    ];
    const llmRaw = JSON.stringify([
      { id: "1", start: 0, end: 3, text: "Yaar ye video bohot mast hai aur clean lag raha" },
      { id: "2", start: 3, end: 6, text: "Summary: new project." }, // way too short -> must revert!
    ]);
    const parsed = parsePostprocessJson(llmRaw);
    const validation = validateAndMergePostprocess(input, parsed);

    expect(validation.validAll).toBe(false);
    expect(validation.revertedIds).toEqual(["2"]);
    expect(validation.segments[0].text).toBe("Yaar ye video bohot mast hai aur clean lag raha");
    expect(validation.segments[1].text).toBe("aaj hum log naya project build kar rahe hain");
  });

  it("keeps a Latin Pakistani Roman rewrite of Devanagari instead of reverting to Hindi script", () => {
    const input = [{ id: "1", start: 0, end: 2, text: "यार ये वीडियो बहुत मस्त है" }];
    const parsed = parsePostprocessJson(JSON.stringify([
      { id: "1", start: 0, end: 2, text: "yaar ye video bohat mast hai" },
    ]));
    const validation = validateAndMergePostprocess(input, parsed);
    expect(validation.revertedIds).toEqual([]);
    expect(validation.segments[0].text).toBe("yaar ye video bohat mast hai");
  });
});

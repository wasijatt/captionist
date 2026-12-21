import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadOutputPrompt } from "../lib/captions/prompt-loader";
import { isWordCountWithinTolerance } from "../lib/captions/postprocess";
import {
  isLatinScriptOnly,
  languageFunctionWordCounts,
  looksLikeEnglishTranslation,
  transliterateToLatin,
  validateRomanOutput,
} from "../lib/captions/transliteration";
import {
  getDefaultOutputScript,
  getOutputFormatConfig,
  getSourceLanguageConfig,
} from "../lib/languages";
import { POST as transcribePost } from "../app/api/transcribe/route";
import { POST as postprocessPost } from "../app/api/postprocess/route";
import { evaluateLanguageErrors } from "../scripts/eval/wer";

const originalApiKey = process.env.GROQ_API_KEY;
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  if (originalApiKey === undefined) delete process.env.GROQ_API_KEY;
  else process.env.GROQ_API_KEY = originalApiKey;
});

describe("language configuration and prompt loading", () => {
  it("maps Roman Urdu and Hinglish to source whisper codes and intended Roman outputs", () => {
    expect(getSourceLanguageConfig("roman-urdu").whisperLanguage).toBe("ur");
    expect(getSourceLanguageConfig("hinglish").whisperLanguage).toBe("ur");
    expect(getDefaultOutputScript("roman-urdu")).toBe("roman-urdu");
    expect(getDefaultOutputScript("hinglish")).toBe("roman-urdu");
  });

  it("throws for unknown language and output IDs without a fallback", () => {
    expect(() => getSourceLanguageConfig("Roman Urdu")).toThrow('Unknown source language id: "Roman Urdu"');
    expect(() => getOutputFormatConfig("roman_urdu")).toThrow('Unknown output format id: "roman_urdu"');
  });

  it("loads configured Roman prompts and reports missing prompt files explicitly", async () => {
    expect(await loadOutputPrompt("roman-urdu")).toContain("You are a transliterator, not a translator");
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "caption-prompt-"));
    try {
      await expect(loadOutputPrompt("roman", root)).rejects.toThrow('Prompt file "hinglish.md" for output "roman" could not be loaded');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});

describe("Roman script and language validation", () => {
  it("rejects Arabic/Devanagari output and distinguishes English translations", () => {
    expect(isLatinScriptOnly("meri web hai")).toBe(true);
    expect(isLatinScriptOnly("میری web hai")).toBe(false);
    expect(isLatinScriptOnly("मेरी web hai")).toBe(false);
    expect(looksLikeEnglishTranslation("Where are you going to the house" )).toBe(true);
    expect(looksLikeEnglishTranslation("yaar ye video bohot mast hai")).toBe(false);
    expect(languageFunctionWordCounts("ye video hai aur ye mast hai").roman).toBeGreaterThan(0);
    expect(validateRomanOutput("This is the video that is on the site", "hinglish")).toContain(
      "Roman output appears to be English rather than the selected source language"
    );
    expect(validateRomanOutput("Mujhe samajh nahi aaya", "hindi")).toEqual([]);
  });

  it("uses source-script word mappings and character transliteration for fallback", () => {
    expect(transliterateToLatin("مجھے یہ بات سمجھ نہیں آئی", "roman-urdu")).toContain("mujhe ye baat samajh nahi aayi");
    expect(transliterateToLatin("मुझे यह बात समझ नहीं आई", "hinglish")).toContain("mujhe ye baat samajh nahi aayi");
    expect(isLatinScriptOnly(transliterateToLatin("یہ ویڈیو ہے", "roman-urdu"))).toBe(true);
  });

  it("enforces +/-15% word count rules", () => {
    expect(isWordCountWithinTolerance("one two three four five six seven eight", "one two three four five six seven")).toBe(true);
    expect(isWordCountWithinTolerance("one two three four five six seven eight", "one two three")).toBe(false);
    expect(isWordCountWithinTolerance("one two three four five", "one two three")).toBe(false);
  });

  it("reports wrong-language segments per requested evaluation language", () => {
    const report = evaluateLanguageErrors(
      "1\n00:00:00,000 --> 00:00:02,000\nWhere are you going to the house\n\n2\n00:00:02,000 --> 00:00:04,000\nyaar ye video bohot mast hai",
      "hinglish"
    );
    expect(report.language).toBe("hinglish");
    expect(report.segments).toBe(2);
    expect(report.wrongLanguagePercent).toBe(50);
  });
});

describe("mocked language route integration", () => {
  it("sends Hinglish to Hindi transcription, never translation, with temperature zero", async () => {
    process.env.GROQ_API_KEY = "test-key";
    const mockedFetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = init?.body as FormData;
      expect(body.get("language")).toBe("ur");
      expect(body.get("temperature")).toBe("0");
      return new Response(JSON.stringify({ segments: [{ id: 1, start: 0, end: 1, text: "यार ये वीडियो बहुत मस्त है" }] }), { status: 200 });
    });
    vi.stubGlobal("fetch", mockedFetch);
    const form = new FormData();
    form.set("audio", new Blob(["audio"]), "chunk.wav");
    const response = await transcribePost(new Request("http://localhost/api/transcribe?language=hinglish&outputScript=roman", { method: "POST", body: form }));
    const data = await response.json();
    expect(response.status).toBe(200);
    expect(mockedFetch.mock.calls[0][0]).toContain("/audio/transcriptions");
    expect(data.whisperLanguage).toBe("ur");
    expect(data.outputLabel).toBe("Hinglish (Roman)");
  });

  it("calls Groq translation only for explicit English translation output", async () => {
    process.env.GROQ_API_KEY = "test-key";
    const mockedFetch = vi.fn(async (input: RequestInfo | URL) => {
      expect(String(input)).toContain("/audio/translations");
      return new Response(JSON.stringify({ segments: [{ id: 1, start: 0, end: 1, text: "Where are you going" }] }), { status: 200 });
    });
    vi.stubGlobal("fetch", mockedFetch);
    const form = new FormData();
    form.set("audio", new Blob(["audio"]), "chunk.wav");
    const response = await transcribePost(new Request("http://localhost/api/transcribe?language=roman-urdu&outputScript=english", { method: "POST", body: form }));
    expect(response.status).toBe(200);
  });

  it("rejects an English Whisper override unless the selected output is English translation", async () => {
    process.env.GROQ_API_KEY = "test-key";
    const mockedFetch = vi.fn();
    vi.stubGlobal("fetch", mockedFetch);
    const form = new FormData();
    form.set("audio", new Blob(["audio"]), "chunk.wav");
    const response = await transcribePost(new Request("http://localhost/api/transcribe?language=roman-urdu&outputScript=roman-urdu&languageOverride=en", { method: "POST", body: form }));
    const data = await response.json();
    expect(response.status).toBe(500);
    expect(data.error).toContain('Whisper language override "en" does not match selected source language "roman-urdu"');
    expect(mockedFetch).not.toHaveBeenCalled();
  });

  it("applies Hinglish j/z, ee, and proper-name corrections after model output", async () => {
    process.env.GROQ_API_KEY = "test-key";
    const text = "Jindagee mein mehnat karni hai in Kailifornia, phool khil gaye";
    const content = JSON.stringify([{ id: "s1", start: 0, end: 3, text }]);
    const mockedFetch = vi.fn(async () =>
      new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 })
    );
    vi.stubGlobal("fetch", mockedFetch);
    const response = await postprocessPost(new Request("http://localhost/api/postprocess", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        segments: [{ id: "s1", start: 0, end: 3, text }],
        outputScript: "roman",
        inputLanguage: "hinglish",
      }),
    }));
    const data = await response.json();
    expect(response.status).toBe(200);
    expect(data.segments[0].text).toBe("Zindagi mein mehnat karni hai in California, phool khil gaye");
  });

  it("retries English Roman output and returns marked source transliteration, never English", async () => {
    process.env.GROQ_API_KEY = "test-key";
    const english = JSON.stringify([{ id: "s1", start: 0, end: 2, text: "I did not understand this" }]);
    const mockedFetch = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: english } }] }), { status: 200 }));
    vi.stubGlobal("fetch", mockedFetch);
    const response = await postprocessPost(new Request("http://localhost/api/postprocess", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        segments: [{ id: "s1", start: 0, end: 2, text: "मुझे यह बात समझ नहीं आई" }],
        outputScript: "roman",
        inputLanguage: "hinglish",
      }),
    }));
    const data = await response.json();
    expect(response.status).toBe(200);
    expect(mockedFetch).toHaveBeenCalledTimes(2);
    expect(data.segments[0].text).toContain("mujhe ye baat samajh nahi aayi");
    expect(isLatinScriptOnly(data.segments[0].text)).toBe(true);
    expect(data.segments[0].needsReview).toBe(true);
  });

  it("returns review-flagged Roman fallback when the LLM provider fails twice", async () => {
    process.env.GROQ_API_KEY = "test-key";
    const mockedFetch = vi.fn(async () => new Response("rate limit exceeded", { status: 429 }));
    vi.stubGlobal("fetch", mockedFetch);
    const response = await postprocessPost(new Request("http://localhost/api/postprocess", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        segments: [{ id: "s429", start: 0, end: 2, text: "मुझे यह बात समझ नहीं आई" }],
        outputScript: "roman",
        inputLanguage: "hinglish",
      }),
    }));
    const data = await response.json();
    expect(response.status).toBe(200);
    expect(mockedFetch).toHaveBeenCalledTimes(2);
    expect(data.segments[0].text).toContain("mujhe ye baat samajh nahi aayi");
    expect(data.segments[0].needsReview).toBe(true);
    expect(data.warnings[0]).toContain("rate limit exceeded");
  });
});

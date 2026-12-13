"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { AlertTriangle, FileAudio, LoaderCircle, RotateCcw, Search, SkipBack, Trash2 } from "lucide-react";
import {
  CaptionSegment,
  CaptionStyle,
  DEFAULT_CAPTION_STYLE,
  InputLanguage,
  OutputScript,
} from "@/lib/captions/types";
import { DroppedSegmentLog, mergeChunkSegments, resegment } from "@/lib/captions/merge";
import { toAss, toSrt, toTxt, toVtt } from "@/lib/captions/formats";
import {
  detectSpeechRegions,
  parseSilenceDetectLogs,
  planSilenceChunks,
  SpeechRegion,
} from "@/lib/captions/vad";
import {
  analyzeSpeechCoverage,
  annotateCoverageIssues,
  applyRecoverySegments,
} from "@/lib/captions/coverage";
import ThemeToggle from "@/components/ThemeToggle";
import CaptionVideoPlayer from "@/components/CaptionVideoPlayer";
import type { FFmpeg } from "@ffmpeg/ffmpeg";

const FONT_FILES = [
  { memfsPath: "/fonts/NotoSans-Regular.ttf", url: "/fonts/NotoSans-Regular.ttf" },
  { memfsPath: "/fonts/NotoSansDevanagari-Regular.ttf", url: "/fonts/NotoSansDevanagari-Regular.ttf" },
  { memfsPath: "/fonts/NotoSansArabic-Regular.ttf", url: "/fonts/NotoSansArabic-Regular.ttf" },
];

export default function UploadPage() {
  const fileRef = useRef<HTMLInputElement>(null);
  const ffmpegRef = useRef<FFmpeg | null>(null);
  const fetchFileRef = useRef<((file: File) => Promise<Uint8Array>) | null>(null);
  const ffmpegLogsRef = useRef<string[]>([]);
  const ffmpegErrorsRef = useRef<string[]>([]);
  const fontsLoadedRef = useRef(false);

  const [file, setFile] = useState<File | null>(null);
  const [inputLanguage, setInputLanguage] = useState<InputLanguage>("hinglish");
  const [outputScript, setOutputScript] = useState<OutputScript>("roman");
  const [glossary, setGlossary] = useState("");
  const [captions, setCaptions] = useState<CaptionSegment[]>([]);
  const [progress, setProgress] = useState(0);
  const [step, setStep] = useState("Waiting for a file");
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [replace, setReplace] = useState("");
  const [history, setHistory] = useState<CaptionSegment[][]>([]);
  const [undoIndex, setUndoIndex] = useState(-1);
  const [seekRequest, setSeekRequest] = useState<{ time: number; seq: number } | null>(null);
  const [captionStyle, setCaptionStyle] = useState<CaptionStyle>(DEFAULT_CAPTION_STYLE);
  const [coverageSummary, setCoverageSummary] = useState<string>("");

  const effectiveStyle = useMemo<CaptionStyle>(() => {
    const fontFamily =
      outputScript === "urdu"
        ? "Noto Sans Arabic"
        : outputScript === "devanagari"
          ? "Noto Sans Devanagari"
          : captionStyle.fontFamily;
    return {
      ...captionStyle,
      fontFamily,
      rtl: outputScript === "urdu",
    };
  }, [captionStyle, outputScript]);

  const loadFfmpeg = async () => {
    if (ffmpegRef.current) return ffmpegRef.current;
    const [{ FFmpeg }, { fetchFile, toBlobURL }] = await Promise.all([
      import("@ffmpeg/ffmpeg"),
      import("@ffmpeg/util"),
    ]);
    const ffmpeg = new FFmpeg();
    ffmpeg.on("log", ({ type, message }) => {
      ffmpegLogsRef.current.push(message);
      if (ffmpegLogsRef.current.length > 400) ffmpegLogsRef.current.shift();
      if (type === "fferr") {
        ffmpegErrorsRef.current.push(message);
        if (ffmpegErrorsRef.current.length > 40) ffmpegErrorsRef.current.shift();
      }
    });
    const base = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm";
    await ffmpeg.load({
      coreURL: await toBlobURL(`${base}/ffmpeg-core.js`, "text/javascript"),
      wasmURL: await toBlobURL(`${base}/ffmpeg-core.wasm`, "application/wasm"),
    });
    fetchFileRef.current = fetchFile;
    ffmpegRef.current = ffmpeg;
    return ffmpeg;
  };

  const execFfmpeg = async (ffmpeg: FFmpeg, args: string[], failureMessage: string) => {
    ffmpegLogsRef.current = [];
    ffmpegErrorsRef.current = [];
    const exitCode = await ffmpeg.exec(args);
    if (exitCode !== 0) {
      const details = ffmpegErrorsRef.current.slice(-12).join("\n");
      console.error("[CaptionForge][ffmpeg] Command failed", { args, exitCode, details });
      throw new Error(
        details ? `${failureMessage}: ${details}` : `${failureMessage} (FFmpeg exit code ${exitCode})`
      );
    }
    return [...ffmpegLogsRef.current];
  };

  const ensureFontsInMemfs = async (ffmpeg: FFmpeg) => {
    if (fontsLoadedRef.current) return;
    try {
      await ffmpeg.createDir("/fonts");
    } catch {
      // Directory may already exist on subsequent exports.
    }
    for (const font of FONT_FILES) {
      const response = await fetch(font.url);
      if (!response.ok) {
        throw new Error(`Could not load caption font ${font.url} (${response.status})`);
      }
      const bytes = new Uint8Array(await response.arrayBuffer());
      await ffmpeg.writeFile(font.memfsPath, bytes);
    }
    fontsLoadedRef.current = true;
  };

  const pushHistory = (next: CaptionSegment[]) => {
    setHistory((old) => [...old.slice(0, undoIndex + 1), next]);
    setUndoIndex((old) => old + 1);
  };

  const updateCaption = (id: string, patch: Partial<CaptionSegment>) => {
    const next = captions.map((caption) => (caption.id === id ? { ...caption, ...patch } : caption));
    setCaptions(next);
    pushHistory(next);
  };

  const undo = () => {
    if (undoIndex > 0) {
      const index = undoIndex - 1;
      setUndoIndex(index);
      setCaptions(history[index]);
    }
  };

  const redo = () => {
    if (undoIndex < history.length - 1) {
      const index = undoIndex + 1;
      setUndoIndex(index);
      setCaptions(history[index]);
    }
  };

  const transcribeWindow = async (
    ffmpeg: FFmpeg,
    start: number,
    end: number,
    chunkTag: string,
    opts: { previousText?: string; temperature?: number; model?: string } = {}
  ): Promise<CaptionSegment[]> => {
    const duration = Math.max(0.4, end - start);
    const outName = `${chunkTag}.flac`;
    await execFfmpeg(
      ffmpeg,
      ["-ss", String(start), "-t", String(duration), "-i", "master.flac", "-ac", "1", "-ar", "16000", "-c:a", "flac", outName],
      `Could not prepare audio chunk ${chunkTag}`
    );
    const chunkBytes = (await ffmpeg.readFile(outName)) as Uint8Array;
    try {
      await ffmpeg.deleteFile(outName);
    } catch {
      // Non-fatal cleanup.
    }

    const blob = new Blob([new Uint8Array(chunkBytes)], { type: "audio/flac" });
    const form = new FormData();
    form.set("audio", blob, `${chunkTag}.flac`);
    if (opts.previousText) form.set("previousText", opts.previousText);

    const params = new URLSearchParams({
      language: inputLanguage,
      offset: String(start),
      glossary,
      temperature: String(opts.temperature ?? 0),
    });
    if (opts.model) params.set("model", opts.model);

    const response = await fetch(`/api/transcribe?${params.toString()}`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(45_000),
    });
    if (!response.ok) {
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      throw new Error(payload.error ?? "Transcription request failed");
    }
    const data = (await response.json()) as { segments: CaptionSegment[] };
    return data.segments ?? [];
  };

  const runPipeline = async () => {
    if (!file) {
      setError("Choose a video or audio file first.");
      return;
    }
    setProcessing(true);
    setError("");
    setCaptions([]);
    setCoverageSummary("");
    setProgress(2);
    setStep("Preparing normalized audio in your browser");

    try {
      const ffmpeg = await loadFfmpeg();
      const fetchFile = fetchFileRef.current;
      if (!fetchFile) throw new Error("The audio file reader is unavailable.");

      await ffmpeg.writeFile("input", await fetchFile(file));
      try {
        await execFfmpeg(
          ffmpeg,
          ["-i", "input", "-vn", "-ac", "1", "-ar", "16000", "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-c:a", "flac", "master.flac"],
          "Could not extract normalized audio"
        );
      } catch (normErr) {
        console.warn("[CaptionForge] loudnorm fallback triggered", normErr);
        await execFfmpeg(
          ffmpeg,
          ["-i", "input", "-vn", "-ac", "1", "-ar", "16000", "-c:a", "flac", "master.flac"],
          "Could not extract audio"
        );
      }

      setProgress(8);
      setStep("Detecting speech & silence boundaries");
      const masterBytes = (await ffmpeg.readFile("master.flac")) as Uint8Array;
      const silenceLogs = await execFfmpeg(
        ffmpeg,
        ["-i", "master.flac", "-af", "silencedetect=noise=-35dB:d=0.35", "-f", "null", "-"],
        "Silence detection failed"
      );

      let audioDuration = await getDuration(file);
      let pcmSamples: Float32Array | undefined;
      let sampleRate = 16000;
      let speechRegions: SpeechRegion[] = [];

      const decoded = await decodeFlacSamples(masterBytes);
      if (decoded) {
        audioDuration = decoded.duration;
        pcmSamples = decoded.samples;
        sampleRate = decoded.sampleRate;
        speechRegions = detectSpeechRegions(pcmSamples, sampleRate);
      }

      const silences = parseSilenceDetectLogs(silenceLogs, audioDuration);
      const chunkPlans = planSilenceChunks(audioDuration, silences, pcmSamples, sampleRate, {
        minDuration: 25,
        targetDuration: 32,
        maxDuration: 40,
        overlap: 3,
      });

      console.info("[CaptionForge][audio-prep]", {
        audioDuration,
        silencesFound: silences.length,
        speechRegions: speechRegions.length,
        chunksPlanned: chunkPlans.length,
      });

      const chunks: Array<{ offset: number; segments: CaptionSegment[] }> = [];
      let previousSentence = "";

      for (let i = 0; i < chunkPlans.length; i++) {
        const plan = chunkPlans[i];
        setStep(`Transcribing chunk ${i + 1} of ${chunkPlans.length} (${plan.splitReason})`);
        const segments = await transcribeWindow(ffmpeg, plan.start, plan.end, `chunk-${i}`, {
          previousText: previousSentence,
          temperature: 0,
        });
        chunks.push({ offset: plan.start, segments });
        const lastText = segments.at(-1)?.text?.trim() ?? "";
        if (lastText) previousSentence = lastText;
        setProgress(Math.round(12 + ((i + 1) / chunkPlans.length) * 53));
      }

      const dropLog: DroppedSegmentLog[] = [];
      let merged = mergeChunkSegments(chunks, 3.0, dropLog);

      // Coverage guarantee layer: detect missed speech regions or abnormal WPS and re-transcribe up to 2 times.
      if (speechRegions.length > 0) {
        setStep("Verifying speech coverage & quality");
        setProgress(70);
        let coverage = analyzeSpeechCoverage(speechRegions, merged);

        const retryTargets = coverage.flags.slice(0, 6);
        for (let t = 0; t < retryTargets.length; t++) {
          const target = retryTargets[t];
          const winStart = Math.max(0, target.start - 0.5);
          const winEnd = Math.min(audioDuration, target.end + 0.5);
          const contextSeg = merged.findLast((s) => s.end <= winStart + 0.5);

          for (let attempt = 1; attempt <= 2; attempt++) {
            setStep(`Re-checking uncertain region ${t + 1}/${retryTargets.length} (attempt ${attempt}/2)`);
            try {
              const recovered = await transcribeWindow(
                ffmpeg,
                winStart,
                winEnd,
                `recover-${t}-a${attempt}`,
                {
                  previousText: contextSeg?.text,
                  temperature: 0.2,
                  model: attempt === 2 ? "whisper-large-v3-turbo" : undefined,
                }
              );
              const nextMerged = applyRecoverySegments(
                merged,
                recovered,
                { start: target.start, end: target.end },
                target.segmentId
              );
              if (nextMerged !== merged) {
                merged = nextMerged;
                break;
              }
            } catch (recoverErr) {
              console.warn("[CaptionForge][recovery] Retry failed", { target, attempt, recoverErr });
            }
          }
        }

        coverage = analyzeSpeechCoverage(speechRegions, merged);
        merged = annotateCoverageIssues(merged, coverage);
        const reviewCount = merged.filter((s) => s.needsReview).length;
        setCoverageSummary(
          `Speech coverage ${Math.round(coverage.coverageRatio * 100)}%${reviewCount ? ` • ${reviewCount} need review` : ""}`
        );
      }

      setProgress(82);
      setStep("Correcting language and script");

      if (merged.length > 0) {
        const post = await fetch("/api/postprocess", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            segments: merged,
            outputScript,
            glossary: glossary
              .split(/[;,]/)
              .map((item) => item.trim())
              .filter(Boolean),
          }),
          signal: AbortSignal.timeout(60_000),
        });
        if (!post.ok) {
          const payload = (await post.json().catch(() => ({}))) as { error?: string };
          throw new Error(payload.error ?? "Post-processing failed");
        }
        const processed = (await post.json()) as { segments: CaptionSegment[] };
        merged = resegment(processed.segments, 42);
      }

      setCaptions(merged);
      setHistory([merged]);
      setUndoIndex(0);
      setProgress(100);
      setStep("Ready to review");
    } catch (caught) {
      setError(getErrorMessage(caught, "Processing failed. Please retry."));
    } finally {
      setProcessing(false);
    }
  };

  const exportMp4 = async () => {
    if (!file || !captions.length) return;
    if (file.type.startsWith("audio/")) {
      setError("MP4 caption burn-in requires a video file. Use SRT, VTT, ASS, or TXT for audio files.");
      return;
    }
    if (file.size > 500 * 1024 * 1024) {
      setError("This file is over 500 MB. MP4 export may exceed browser memory; use SRT, VTT, or TXT instead.");
      return;
    }

    setProcessing(true);
    setError("");
    setStep("Preparing fonts and burning captions into MP4");

    try {
      const ffmpeg = await loadFfmpeg();
      const fetchFile = fetchFileRef.current;
      if (!fetchFile) throw new Error("The video file reader is unavailable.");

      const assContent = toAss(captions, effectiveStyle);
      if (!assContent.includes("Dialogue:")) {
        throw new Error("No non-empty captions available to burn into MP4.");
      }

      await ensureFontsInMemfs(ffmpeg);
      try {
        await ffmpeg.deleteFile("captionforge.mp4");
      } catch {
        // Ignore if no previous output exists.
      }

      await ffmpeg.writeFile("source", await fetchFile(file));
      await ffmpeg.writeFile("captions.ass", assContent);

      await execFfmpeg(
        ffmpeg,
        [
          "-i",
          "source",
          "-vf",
          "subtitles=captions.ass:fontsdir=/fonts",
          "-c:v",
          "libx264",
          "-pix_fmt",
          "yuv420p",
          "-preset",
          "ultrafast",
          "-crf",
          "23",
          "-c:a",
          "aac",
          "-b:a",
          "128k",
          "-movflags",
          "+faststart",
          "captionforge.mp4",
        ],
        "MP4 caption burn-in failed"
      );

      const data = (await ffmpeg.readFile("captionforge.mp4")) as Uint8Array;
      if (!data.byteLength) {
        throw new Error("FFmpeg produced an empty MP4 file.");
      }
      const url = URL.createObjectURL(new Blob([new Uint8Array(data)], { type: "video/mp4" }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "captionforge.mp4";
      anchor.click();
      URL.revokeObjectURL(url);
      setStep("MP4 export complete");
    } catch (caught) {
      setError(getErrorMessage(caught, "MP4 export failed"));
    } finally {
      setProcessing(false);
    }
  };

  const download = (kind: "srt" | "vtt" | "txt" | "ass") => {
    const content =
      kind === "srt"
        ? toSrt(captions)
        : kind === "vtt"
          ? toVtt(captions)
          : kind === "txt"
            ? toTxt(captions)
            : toAss(captions, effectiveStyle);
    const url = URL.createObjectURL(new Blob([content], { type: "text/plain;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `captionforge.${kind}`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const searchReplace = () => {
    if (!search) return;
    const next = captions.map((caption) => ({
      ...caption,
      text: caption.text.split(search).join(replace),
    }));
    setCaptions(next);
    pushHistory(next);
  };

  const seekToCaption = (time: number) => {
    setSeekRequest((prev) => ({ time, seq: (prev?.seq ?? 0) + 1 }));
  };

  return (
    <main className="min-h-screen">
      <header className="sticky top-0 z-20 border-b bg-white/80 px-5 py-3 backdrop-blur dark:border-slate-800 dark:bg-zinc-950/80">
        <div className="mx-auto flex max-w-[1500px] items-center justify-between">
          <Link href="/" className="font-bold">
            <span className="text-violet-600">Caption</span>Forge
          </Link>
          <div className="flex items-center gap-2">
            {coverageSummary && (
              <span className="hidden rounded-full border px-3 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 sm:inline-block">
                {coverageSummary}
              </span>
            )}
            <ThemeToggle />
            <button
              onClick={() => download("srt")}
              disabled={!captions.length}
              className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-40"
            >
              Export SRT
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1500px] gap-5 px-5 py-5 xl:grid-cols-[300px_1fr]">
        <aside className="panel h-fit p-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">Source</h2>
          <button
            onClick={() => fileRef.current?.click()}
            className="mt-3 flex w-full items-center gap-3 rounded-xl border p-3 text-left"
          >
            <FileAudio size={20} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">
                {file?.name ?? "Choose file"}
              </span>
              <span className="text-xs text-slate-500">
                {file ? `${(file.size / 1024 / 1024).toFixed(1)} MB` : "Video or audio"}
              </span>
            </span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="video/*,audio/*"
            className="hidden"
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setSeekRequest(null);
            }}
          />

          <label className="mt-5 block text-xs font-bold">
            INPUT LANGUAGE
            <select
              value={inputLanguage}
              onChange={(event) => setInputLanguage(event.target.value as InputLanguage)}
              className="mt-2 w-full rounded-lg border bg-transparent p-2"
            >
              <option value="hinglish">Hinglish (Roman)</option>
              <option value="roman-urdu">Roman Urdu</option>
              <option value="urdu">Urdu</option>
              <option value="hindi">Hindi</option>
              <option value="punjabi">Punjabi</option>
              <option value="english">English</option>
            </select>
          </label>

          <label className="mt-4 block text-xs font-bold">
            OUTPUT SCRIPT
            <select
              value={outputScript}
              onChange={(event) => setOutputScript(event.target.value as OutputScript)}
              className="mt-2 w-full rounded-lg border bg-transparent p-2"
            >
              <option value="roman">Roman (Hinglish / Urdu)</option>
              <option value="devanagari">Devanagari</option>
              <option value="urdu">Urdu script</option>
              <option value="english">English translation</option>
            </select>
          </label>

          <label className="mt-4 block text-xs font-bold">
            GLOSSARY
            <textarea
              value={glossary}
              onChange={(event) => setGlossary(event.target.value)}
              placeholder="Names, brands, slang..."
              className="mt-2 h-20 w-full resize-none rounded-lg border bg-transparent p-2 text-sm"
            />
          </label>

          <div className="mt-4 rounded-xl border p-3">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Caption Style (WYSIWYG)
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
              <label>
                Position
                <select
                  value={captionStyle.position}
                  onChange={(e) =>
                    setCaptionStyle((s) => ({
                      ...s,
                      position: e.target.value as CaptionStyle["position"],
                    }))
                  }
                  className="mt-1 w-full rounded border bg-transparent p-1.5"
                >
                  <option value="bottom">Bottom</option>
                  <option value="middle">Middle</option>
                  <option value="top">Top</option>
                </select>
              </label>
              <label>
                Size (1080p)
                <select
                  value={captionStyle.fontSize}
                  onChange={(e) =>
                    setCaptionStyle((s) => ({ ...s, fontSize: Number(e.target.value) }))
                  }
                  className="mt-1 w-full rounded border bg-transparent p-1.5"
                >
                  <option value={36}>Small (36px)</option>
                  <option value={48}>Medium (48px)</option>
                  <option value={60}>Large (60px)</option>
                </select>
              </label>
              <label className="flex items-center justify-between gap-2 pt-1">
                <span>Text color</span>
                <input
                  type="color"
                  value={captionStyle.color}
                  onChange={(e) => setCaptionStyle((s) => ({ ...s, color: e.target.value }))}
                  className="h-6 w-8 cursor-pointer rounded border bg-transparent"
                />
              </label>
              <label className="flex items-center justify-between gap-2 pt-1">
                <span>Box bg</span>
                <input
                  type="checkbox"
                  checked={captionStyle.background}
                  onChange={(e) => setCaptionStyle((s) => ({ ...s, background: e.target.checked }))}
                />
              </label>
            </div>
          </div>

          <button
            onClick={runPipeline}
            disabled={processing || !file}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-50"
          >
            {processing ? (
              <LoaderCircle className="animate-spin" size={18} />
            ) : (
              <SkipBack size={18} />
            )}{" "}
            {processing ? "Processing" : "Generate captions"}
          </button>

          {processing && (
            <div className="mt-4">
              <div className="mb-2 flex justify-between text-xs">
                <span>{step}</span>
                <span>{progress}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full bg-violet-600 transition-all"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <button
              onClick={runPipeline}
              className="mt-4 w-full rounded-lg border border-red-300 p-3 text-left text-sm text-red-600"
            >
              {error}
              <span className="mt-1 block font-bold">Retry</span>
            </button>
          )}
        </aside>

        <section className="grid min-h-[680px] gap-5 lg:grid-cols-[minmax(320px,.75fr)_1fr]">
          <div className="panel h-fit overflow-hidden p-3">
            <CaptionVideoPlayer
              key={file ? `${file.name}-${file.size}-${file.lastModified}` : "empty"}
              file={file}
              captions={captions}
              captionStyle={effectiveStyle}
              seekRequest={seekRequest}
            />
          </div>

          <div className="panel flex min-h-[600px] flex-col p-4">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <button onClick={undo} aria-label="Undo" className="rounded-lg border p-2">
                <RotateCcw size={16} />
              </button>
              <button onClick={redo} aria-label="Redo" className="rounded-lg border p-2">
                <RotateCcw className="rotate-180" size={16} />
              </button>
              <div className="ml-auto flex gap-2">
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search"
                  className="w-28 rounded-lg border bg-transparent px-2 py-1 text-sm"
                />
                <input
                  value={replace}
                  onChange={(e) => setReplace(e.target.value)}
                  placeholder="Replace"
                  className="w-28 rounded-lg border bg-transparent px-2 py-1 text-sm"
                />
                <button
                  onClick={searchReplace}
                  className="rounded-lg border p-2"
                  aria-label="Search and replace"
                >
                  <Search size={16} />
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto pr-1">
              {captions.map((caption) => {
                const isLowConfidence =
                  typeof caption.confidence === "number" && caption.confidence < 0.55;
                const needsAttention = Boolean(caption.needsReview || isLowConfidence);
                return (
                  <div
                    key={caption.id}
                    onClick={() => seekToCaption(caption.start)}
                    className={`caption-row cursor-pointer rounded-xl border p-2 ${
                      needsAttention
                        ? "border-amber-400 bg-amber-50/60 dark:border-amber-500/60 dark:bg-amber-950/20"
                        : ""
                    }`}
                  >
                    <div className="grid grid-cols-[74px_1fr_32px] items-start gap-2">
                      <input
                        value={caption.start.toFixed(2)}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          updateCaption(caption.id, { start: Number(e.target.value) })
                        }
                        className="w-full rounded bg-transparent px-1 text-xs"
                      />
                      <textarea
                        value={caption.text}
                        dir={outputScript === "urdu" ? "rtl" : "ltr"}
                        onClick={(e) => {
                          e.stopPropagation();
                          seekToCaption(caption.start);
                        }}
                        onChange={(e) =>
                          updateCaption(caption.id, {
                            text: e.target.value,
                            needsReview: false,
                          })
                        }
                        className="min-h-[42px] resize-none rounded bg-transparent px-2 py-1 text-sm"
                      />
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          const next = captions.filter((item) => item.id !== caption.id);
                          setCaptions(next);
                          pushHistory(next);
                        }}
                        className="p-2 text-slate-400 hover:text-red-500"
                        aria-label="Delete caption"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                    {(needsAttention || typeof caption.confidence === "number") && (
                      <div className="mt-1 flex flex-wrap items-center gap-2 px-1 text-[11px] text-slate-500">
                        {typeof caption.confidence === "number" && (
                          <span
                            className={
                              isLowConfidence ? "font-semibold text-amber-700 dark:text-amber-400" : ""
                            }
                          >
                            Conf {Math.round(caption.confidence * 100)}%
                          </span>
                        )}
                        {caption.needsReview && (
                          <span
                            title={caption.reviewReason}
                            className="inline-flex items-center gap-1 rounded-full bg-amber-200/80 px-2 py-0.5 font-semibold text-amber-900 dark:bg-amber-500/20 dark:text-amber-300"
                          >
                            <AlertTriangle size={11} /> Needs review
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="mt-3 flex flex-wrap gap-2 border-t pt-3">
              <button onClick={() => download("srt")} disabled={!captions.length} className="export-button disabled:opacity-40">
                SRT
              </button>
              <button onClick={() => download("vtt")} disabled={!captions.length} className="export-button disabled:opacity-40">
                VTT
              </button>
              <button onClick={() => download("txt")} disabled={!captions.length} className="export-button disabled:opacity-40">
                TXT
              </button>
              <button onClick={() => download("ass")} disabled={!captions.length} className="export-button disabled:opacity-40">
                ASS
              </button>
              <button
                onClick={exportMp4}
                disabled={!captions.length || processing}
                className="export-button bg-violet-600 text-white disabled:opacity-40"
              >
                MP4 + captions
              </button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

function getErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error) return error.message;
  if (typeof error === "string" && error.trim()) return error;
  return fallback;
}

async function decodeFlacSamples(
  flacBytes: Uint8Array
): Promise<{ samples: Float32Array; sampleRate: number; duration: number } | null> {
  if (typeof window === "undefined") return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  const ctx = new AudioCtx({ sampleRate: 16000 });
  try {
    const copy = new Uint8Array(flacBytes).buffer;
    const buffer = await ctx.decodeAudioData(copy);
    return {
      samples: buffer.getChannelData(0).slice(),
      sampleRate: buffer.sampleRate,
      duration: buffer.duration,
    };
  } catch (err) {
    console.warn("[CaptionForge] AudioContext decodeAudioData failed, using metadata duration fallback", err);
    return null;
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

async function getDuration(file: File) {
  return new Promise<number>((resolve) => {
    const video = document.createElement(file.type.startsWith("video") ? "video" : "audio");
    const url = URL.createObjectURL(file);
    video.src = url;
    video.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(video.duration) ? video.duration : 60);
    };
    video.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(60);
    };
  });
}

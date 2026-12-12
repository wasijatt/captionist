"use client";

import { useEffect, useRef, useState } from "react";
import { Download, FileAudio, LoaderCircle, Pause, Play, RotateCcw, Search, SkipBack, Trash2 } from "lucide-react";
import { CaptionSegment, InputLanguage, OutputScript } from "@/lib/captions/types";
import { mergeChunkSegments, resegment } from "@/lib/captions/merge";
import { toAss, toSrt, toTxt, toVtt } from "@/lib/captions/formats";
import ThemeToggle from "@/components/ThemeToggle";

export default function UploadPage() {
  const fileRef = useRef<HTMLInputElement>(null);
  const mediaRef = useRef<HTMLVideoElement | null>(null);
  const ffmpegRef = useRef<any>(null);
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

  useEffect(() => () => { if (mediaRef.current?.src) URL.revokeObjectURL(mediaRef.current.src); }, []);

  const loadFfmpeg = async () => {
    if (ffmpegRef.current) return ffmpegRef.current;
    const [{ FFmpeg }, { toBlobURL, fetchFile }] = await Promise.all([import("@ffmpeg/ffmpeg"), import("@ffmpeg/util")]);
    const ffmpeg = new FFmpeg();
    const base = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm";
    await ffmpeg.load({
      coreURL: await toBlobURL(`${base}/ffmpeg-core.js`, "text/javascript"),
      wasmURL: await toBlobURL(`${base}/ffmpeg-core.wasm`, "application/wasm"),
      workerURL: await toBlobURL(`${base}/ffmpeg-worker.js`, "text/javascript"),
    });
    (window as unknown as { captionForgeFetchFile?: (file: File) => Promise<Uint8Array | Blob> }).captionForgeFetchFile = fetchFile;
    ffmpegRef.current = ffmpeg;
    return ffmpeg;
  };

  const pushHistory = (next: CaptionSegment[]) => {
    setHistory((old) => [...old.slice(0, undoIndex + 1), next]);
    setUndoIndex((old) => old + 1);
  };

  const updateCaption = (id: string, patch: Partial<CaptionSegment>) => {
    const next = captions.map((caption) => caption.id === id ? { ...caption, ...patch } : caption);
    setCaptions(next); pushHistory(next);
  };

  const undo = () => { if (undoIndex > 0) { const index = undoIndex - 1; setUndoIndex(index); setCaptions(history[index]); } };
  const redo = () => { if (undoIndex < history.length - 1) { const index = undoIndex + 1; setUndoIndex(index); setCaptions(history[index]); } };

  const runPipeline = async () => {
    if (!file) { setError("Choose a video or audio file first."); return; }
    setProcessing(true); setError(""); setCaptions([]); setProgress(2); setStep("Preparing audio in your browser");
    try {
      const ffmpeg = await loadFfmpeg();
      const fetchFile = (window as unknown as { captionForgeFetchFile: (file: File) => Promise<Uint8Array | Blob> }).captionForgeFetchFile;
      await ffmpeg.writeFile("input", await fetchFile(file));
      await ffmpeg.exec(["-i", "input", "-vn", "-ac", "1", "-ar", "16000", "-c:a", "flac", "master.flac"]);
      const master = await ffmpeg.readFile("master.flac") as Uint8Array;
      const durationEstimate = await getDuration(file);
      const chunkLength = 45;
      const overlap = 1.5;
      const chunks: Array<{ offset: number; segments: CaptionSegment[] }> = [];
      const count = Math.max(1, Math.ceil(durationEstimate / (chunkLength - overlap)));

      for (let index = 0; index < count; index++) {
        const offset = index * (chunkLength - overlap);
        const name = `chunk-${index}.flac`;
        await ffmpeg.writeFile(name, master);
        await ffmpeg.exec(["-ss", String(offset), "-t", String(chunkLength + overlap), "-i", name, "-ac", "1", "-ar", "16000", "-c:a", "flac", `out-${index}.flac`]);
        const chunk = await ffmpeg.readFile(`out-${index}.flac`) as Uint8Array;
        const blob = new Blob([new Uint8Array(chunk)], { type: "audio/flac" });
        const form = new FormData(); form.set("audio", blob, name);
        const response = await fetch(`/api/transcribe?language=${inputLanguage}&offset=${offset}&glossary=${encodeURIComponent(glossary)}`, { method: "POST", body: form, signal: AbortSignal.timeout(9000) });
        if (!response.ok) throw new Error((await response.json()).error ?? "Transcription request failed");
        const data = await response.json() as { segments: CaptionSegment[] };
        chunks.push({ offset, segments: data.segments });
        setProgress(Math.round(10 + ((index + 1) / count) * 65)); setStep(`Transcribing chunk ${index + 1} of ${count}`);
      }

      let merged = resegment(mergeChunkSegments(chunks), 42);
      setStep("Correcting language and script");
      const post = await fetch("/api/postprocess", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ segments: merged, outputScript, glossary: glossary.split(/[;,]/).map((item) => item.trim()).filter(Boolean) }), signal: AbortSignal.timeout(9000) });
      if (!post.ok) throw new Error((await post.json()).error ?? "Post-processing failed");
      const processed = await post.json() as { segments: CaptionSegment[] };
      merged = resegment(processed.segments, 42);
      setCaptions(merged); setHistory([merged]); setUndoIndex(0); setProgress(100); setStep("Ready to review");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Processing failed. Please retry.");
    } finally { setProcessing(false); }
  };

  const exportMp4 = async () => {
    if (!file || !captions.length) return;
    if (file.size > 500 * 1024 * 1024) { setError("This file is over 500 MB. MP4 export may exceed browser memory; use SRT, VTT, or TXT instead."); return; }
    setProcessing(true); setStep("Burning captions into MP4");
    try {
      const ffmpeg = await loadFfmpeg();
      const fetchFile = (window as unknown as { captionForgeFetchFile: (file: File) => Promise<Uint8Array | Blob> }).captionForgeFetchFile;
      await ffmpeg.writeFile("source", await fetchFile(file));
      await ffmpeg.writeFile("captions.ass", toAss(captions, { fontSize: 24, color: "&HFFFFFF", background: true, position: "bottom", rtl: outputScript === "urdu" }));
      await ffmpeg.exec(["-i", "source", "-vf", "subtitles=captions.ass", "-c:a", "copy", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "23", "captionforge.mp4"]);
      const data = await ffmpeg.readFile("captionforge.mp4") as Uint8Array;
      const url = URL.createObjectURL(new Blob([new Uint8Array(data)], { type: "video/mp4" }));
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = "captionforge.mp4"; anchor.click(); URL.revokeObjectURL(url);
      setStep("MP4 export complete");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "MP4 export failed"); }
    finally { setProcessing(false); }
  };

  const download = (kind: "srt" | "vtt" | "txt" | "ass") => {
    const content = kind === "srt" ? toSrt(captions) : kind === "vtt" ? toVtt(captions) : kind === "txt" ? toTxt(captions) : toAss(captions, { rtl: outputScript === "urdu" });
    const url = URL.createObjectURL(new Blob([content], { type: "text/plain;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = `captionforge.${kind === "ass" ? "ass" : kind}`; anchor.click(); URL.revokeObjectURL(url);
  };

  const searchReplace = () => {
    if (!search) return;
    const next = captions.map((caption) => ({ ...caption, text: caption.text.split(search).join(replace) }));
    setCaptions(next); pushHistory(next);
  };

  const selectedDuration = file ? "" : "";

  return (
    <main className="min-h-screen">
      <header className="sticky top-0 z-20 border-b bg-white/80 px-5 py-3 backdrop-blur dark:border-slate-800 dark:bg-zinc-950/80">
        <div className="mx-auto flex max-w-[1500px] items-center justify-between"><a href="/" className="font-bold"><span className="text-violet-600">Caption</span>Forge</a><div className="flex items-center gap-2"><ThemeToggle /><button onClick={() => download("srt")} disabled={!captions.length} className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-40">Export SRT</button></div></div>
      </header>
      <div className="mx-auto grid max-w-[1500px] gap-5 px-5 py-5 xl:grid-cols-[300px_1fr]">
        <aside className="panel h-fit p-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">Source</h2>
          <button onClick={() => fileRef.current?.click()} className="mt-3 flex w-full items-center gap-3 rounded-xl border p-3 text-left"><FileAudio size={20}/><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{file?.name ?? "Choose file"}</span><span className="text-xs text-slate-500">{file ? `${(file.size / 1024 / 1024).toFixed(1)} MB` : "Video or audio"}</span></span></button>
          <input ref={fileRef} type="file" accept="video/*,audio/*" className="hidden" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          <label className="mt-5 block text-xs font-bold">INPUT LANGUAGE<select value={inputLanguage} onChange={(event) => setInputLanguage(event.target.value as InputLanguage)} className="mt-2 w-full rounded-lg border bg-transparent p-2"><option value="hinglish">Hinglish (Roman)</option><option value="roman-urdu">Roman Urdu</option><option value="urdu">Urdu</option><option value="hindi">Hindi</option><option value="punjabi">Punjabi</option><option value="english">English</option></select></label>
          <label className="mt-4 block text-xs font-bold">OUTPUT SCRIPT<select value={outputScript} onChange={(event) => setOutputScript(event.target.value as OutputScript)} className="mt-2 w-full rounded-lg border bg-transparent p-2"><option value="roman">Roman (Hinglish / Urdu)</option><option value="devanagari">Devanagari</option><option value="urdu">Urdu script</option><option value="english">English translation</option></select></label>
          <label className="mt-4 block text-xs font-bold">GLOSSARY<textarea value={glossary} onChange={(event) => setGlossary(event.target.value)} placeholder="Names, brands, slang..." className="mt-2 h-20 w-full resize-none rounded-lg border bg-transparent p-2 text-sm" /></label>
          <button onClick={runPipeline} disabled={processing || !file} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{processing ? <LoaderCircle className="animate-spin" size={18}/> : <SkipBack size={18}/>} {processing ? "Processing" : "Generate captions"}</button>
          {processing && <div className="mt-4"><div className="mb-2 flex justify-between text-xs"><span>{step}</span><span>{progress}%</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-violet-600 transition-all" style={{ width: `${progress}%` }}/></div></div>}
          {error && <button onClick={runPipeline} className="mt-4 w-full rounded-lg border border-red-300 p-3 text-left text-sm text-red-600">{error}<span className="mt-1 block font-bold">Retry</span></button>}
        </aside>

        <section className="grid min-h-[680px] gap-5 lg:grid-cols-[minmax(320px,.75fr)_1fr]">
          <div className="panel overflow-hidden p-3"><div className="aspect-video overflow-hidden rounded-xl bg-black">{file ? <video ref={mediaRef} src={URL.createObjectURL(file)} controls className="h-full w-full object-contain"/> : <div className="grid h-full place-items-center text-slate-400">Media preview</div>}</div></div>
          <div className="panel flex min-h-[600px] flex-col p-4">
            <div className="mb-3 flex flex-wrap items-center gap-2"><button onClick={undo} aria-label="Undo" className="rounded-lg border p-2"><RotateCcw size={16}/></button><button onClick={redo} aria-label="Redo" className="rounded-lg border p-2"><RotateCcw className="rotate-180" size={16}/></button><div className="ml-auto flex gap-2"><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search" className="w-28 rounded-lg border bg-transparent px-2 py-1 text-sm"/><input value={replace} onChange={(e) => setReplace(e.target.value)} placeholder="Replace" className="w-28 rounded-lg border bg-transparent px-2 py-1 text-sm"/><button onClick={searchReplace} className="rounded-lg border p-2" aria-label="Search and replace"><Search size={16}/></button></div></div>
            <div className="flex-1 space-y-2 overflow-y-auto pr-1">{captions.map((caption) => <div key={caption.id} className="caption-row grid grid-cols-[74px_1fr_32px] items-start gap-2 rounded-xl border p-2"><input value={caption.start.toFixed(2)} onChange={(e) => updateCaption(caption.id, { start: Number(e.target.value) })} className="w-full rounded bg-transparent px-1 text-xs"/><textarea value={caption.text} dir={outputScript === "urdu" ? "rtl" : "ltr"} onChange={(e) => updateCaption(caption.id, { text: e.target.value })} className="min-h-[42px] resize-none rounded bg-transparent px-2 py-1 text-sm"/><button onClick={() => { const next = captions.filter((item) => item.id !== caption.id); setCaptions(next); pushHistory(next); }} className="p-2 text-slate-400 hover:text-red-500" aria-label="Delete caption"><Trash2 size={15}/></button></div>)}</div>
            <div className="mt-3 flex flex-wrap gap-2 border-t pt-3"><button onClick={() => download("srt")} className="export-button">SRT</button><button onClick={() => download("vtt")} className="export-button">VTT</button><button onClick={() => download("txt")} className="export-button">TXT</button><button onClick={() => download("ass")} className="export-button">ASS</button><button onClick={exportMp4} disabled={!captions.length || processing} className="export-button bg-violet-600 text-white">MP4 + captions</button></div>
          </div>
        </section>
      </div>
    </main>
  );
}

async function getDuration(file: File) {
  return new Promise<number>((resolve) => {
    const video = document.createElement(file.type.startsWith("video") ? "video" : "audio");
    const url = URL.createObjectURL(file); video.src = url;
    video.onloadedmetadata = () => { URL.revokeObjectURL(url); resolve(Number.isFinite(video.duration) ? video.duration : 60); };
    video.onerror = () => { URL.revokeObjectURL(url); resolve(60); };
  });
}

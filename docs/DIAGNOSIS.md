# CaptionForge Root-Cause Diagnosis

This document captures the exact causes found by inspecting the entire CaptionForge codebase for problems **P1–P4** (plus the `Cannot find module 'blob:...'` FFmpeg worker load failure).

---

## Pre-requisite Blocker: `Cannot find module 'blob:...'` in FFmpeg.wasm Worker

- **Observed symptom**: Clicking **Generate captions** fails during `loadFfmpeg()` with `Error: Cannot find module 'blob:http://localhost:3000/...'`.
- **Root cause**:
  - `@ffmpeg/ffmpeg/dist/esm/classes.js` creates `new Worker(new URL("./worker.js", import.meta.url), { type: "module" })` when `classWorkerURL` is omitted.
  - Webpack transforms that worker into a classic worker (`{ type: undefined }`) and bundles `@ffmpeg/ffmpeg/dist/esm/worker.js`.
  - Line 19–20 of `worker.js` runs `await import(/* @vite-ignore */ _coreURL)`. Without `/* webpackIgnore: true */` (or when Turbopack / an un-restarted dev cache compiles `worker.js`), Webpack replaces `import(_coreURL)` with `webpackEmptyAsyncContext`, which rejects at runtime with `Cannot find module 'blob:...'` because `coreURL` is created via `toBlobURL(...)`.
  - Additionally, `app/upload/page.tsx` passed `/dist/esm/ffmpeg-core.js` into a classic worker, causing `importScripts(_coreURL)` to throw first and rely on the dynamic `import()` fallback.
- **Fix direction**: Keep `scripts/ffmpeg-worker-ignore-loader.cjs` in `next.config.ts`, serve a browser-safe worker/core path (or UMD core for classic workers + ESM fallback with `/* webpackIgnore: true */`), and avoid stale cached worker bundles.

---

## P1: Transcripts Have Missing Words and Wrong Wording

1. **Fixed 45-second blind slicing (`app/upload/page.tsx`)**:
   - `runPipeline()` slices `master.flac` strictly every `45s` (`offset = index * (45 - 1.5)`) with `1.5s` overlap without silence detection, cutting mid-word/mid-sentence.
   - `getDuration(file)` falls back to `60s` on metadata errors, which can truncate files longer than 60s or create empty trailing chunks.
2. **No loudness normalization (`app/upload/page.tsx`)**:
   - Audio extraction (`-vn -ac 1 -ar 16000 -c:a flac`) omits `loudnorm`, leaving quiet speakers or uneven mic levels under-amplified for Whisper.
3. **Suboptimal default STT model and aggressive timeouts (`app/api/transcribe/route.ts`, `lib/providers/groq.ts`, `app/upload/page.tsx`)**:
   - Defaults to `whisper-large-v3-turbo` (`.env.example` and `route.ts` line 35) instead of `whisper-large-v3` (with fallback to `whisper-large-v3-turbo` on rate limits/failures).
   - Client and server `AbortSignal.timeout(9000)` (9 seconds) can abort valid 30–40s audio chunks.
   - `GroqSpeechProvider.transcribe()` drops `avg_logprob` and `no_speech_prob` from Whisper `verbose_json`, leaving zero per-segment confidence or silence-hallucination telemetry.
   - No previous-chunk trailing sentence is passed in the Whisper `prompt` for cross-chunk continuity.
4. **Destructive overlap deduplication (`lib/captions/merge.ts`)**:
   - `longestSuffixPrefix()` lowercases and space-joins tokens, then executes `candidate.text.slice(overlapText.length)` on the original string — corrupting or slicing off characters whenever spacing, casing, or punctuation differs.
   - Line 16 filters `segment.start >= all[index - 1].end - overlap * 0.1` (`0.15s`), **silently deleting** any valid segment that starts earlier than `previous.end - 0.15s` even when its words are completely different. No dropped segment is ever logged.
5. **Silent text truncation in `resegment()` (`lib/captions/merge.ts` lines 40–44)**:
   - `const text = lines.slice(0, 2).join("\n");` **permanently discards every word after the first 2 wrapped lines** (~84 chars at `maxChars = 42`). Any 5–10s Whisper segment with more than ~12–14 words loses its entire tail!
   - `end` is clamped to `start + 6` without splitting overflow words into a subsequent timed segment.
6. **No coverage / VAD verification layer**:
   - There is no voice activity detection (VAD) comparing audio energy regions against merged caption intervals, and no detection/re-transcription of missing speech regions or abnormal words-per-second (WPS) segments.
7. **Unchecked LLM post-processing (`app/api/postprocess/route.ts`)**:
   - The route caps input at `.max(80)` segments (failing longer videos with HTTP 500/400), and accepts whatever JSON array the LLM returns without checking whether segment IDs, `start`/`end` timestamps, or word counts (±15%) were preserved. The LLM can silently merge, drop, or summarize segments.

---

## P2: Local-Language / Hinglish Text Is Not Written Correctly

1. **Glossary overwrites the Roman-script sample prompt (`app/api/transcribe/route.ts` lines 28–30)**:
   - Language mapping correctly avoids forcing `"en"` (`hinglish -> "hi"`, `"roman-urdu" -> "ur"`, `urdu -> "ur"`, `hindi -> "hi"`, `punjabi -> "pa"`, `english -> "en"`).
   - However, when `glossary` is non-empty, the prompt omits the Roman-script Hinglish sample (`"yaar ye video bohot mast hai"`), nudging Whisper toward Devanagari or inconsistent spellings.
   - Previous-chunk context is never included, and `prompt.slice(0, 224)` in `lib/providers/groq.ts` can cut off glossary words when prefixed by verbose instructions.
2. **Under-specified `prompts/hinglish.md`**:
   - Contains only a single generic sentence with zero few-shot examples, causing inconsistent Roman spellings, formal Hindi substitutions, or untransliterated Devanagari.

---

## P3: Captions Visible in Editor, NOT Burned Into Downloaded MP4

Checked all items in Step 0:
1. **No font file written to FFmpeg MEMFS and no `fontsdir` (`app/upload/page.tsx` lines 126–128)**:
   - `exportMp4()` writes `source` and `captions.ass`, then runs `-vf subtitles=captions.ass` **without writing any `.ttf` font into FFmpeg's virtual filesystem and without `:fontsdir=/fonts`**. Because `ffmpeg.wasm` has no OS/system fonts, `libass` finds no font matching `Arial` and renders zero text glyphs.
2. **Invalid ASS style syntax in `toAss()` (`lib/captions/formats.ts` lines 28–29)**:
   - `back` already includes `&H` (`&H80000000`), and the template adds another `&H`, producing `&H&H80000000`.
   - `OutlineColour` is `&H000000` (6 hex digits instead of 8).
   - `BorderStyle` is hardcoded to `1` (outline/shadow) instead of `3` (opaque box) when `background: true`.
   - Hex colors `#RRGGBB` are converted by naive string replace `# -> &H` without reversing RGB to ASS's `&H00BBGGRR` order.
3. **FFmpeg exit code and logs silently ignored (`app/upload/page.tsx` line 128)**:
   - `exportMp4()` calls `await ffmpeg.exec(...)` directly without checking `exitCode !== 0` (unlike `runPipeline()`'s `execFfmpeg()`).
   - `-c:a copy` fails when the input uses non-MP4-compatible audio (e.g. WebM/Opus, WAV/PCM); missing `-pix_fmt yuv420p` can also produce unplayable H.264 output in browsers/QuickTime.
   - Stale `captionforge.mp4` in MEMFS is not deleted before export.
4. **ASS file, `libass`, video codec, timestamps, COOP/COEP**:
   - `toAss()` does generate non-empty `[Events]` with `Dialogue:` lines and `H:MM:SS.cc` timestamps (`assTime()`).
   - Video is re-encoded with `-c:v libx264` (not stream-copied).
   - `@ffmpeg/core@0.12.10` single-threaded core includes `libass` (`subtitles` filter) and does not require `SharedArrayBuffer` / COOP+COEP headers.

---

## P4: No Caption Preview on the Website Video Player

1. **No overlay or `<track>` on `<video>` (`app/upload/page.tsx` line 170)**:
   - `<video ref={mediaRef} src={URL.createObjectURL(file)} controls ... />` has **no** HTML caption overlay and **no** `<track kind="captions" />` WebVTT element.
2. **Inline `URL.createObjectURL(file)` on every render (`app/upload/page.tsx` line 170)**:
   - Recreates a new object URL on every React state update, leaking memory and resetting `<video>` playback.
3. **No frame-accurate time sync, no WYSIWYG style controls, and no click-to-seek**:
   - Neither `requestVideoFrameCallback` nor `requestAnimationFrame` / `timeupdate` syncs `mediaRef.current.currentTime` to active captions.
   - Clicking a caption row does not seek the video.
   - No shared style configuration links the browser overlay with `toAss()` export.

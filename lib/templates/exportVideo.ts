import type { CaptionSegment, CaptionStyle } from "@/lib/captions/types";
import type { CaptionTemplate } from "./schema";
import { renderCaptionFrameToCanvas } from "./canvasRenderer";
import { ensureLockupFontsLoaded } from "./fonts";

export interface VerificationResult {
  beforeUrl: string;
  afterUrl: string;
  diffPercent: number;
  verified: boolean;
}

/**
 * Render video + captions (or transparent captions-only WebM) using Canvas + MediaRecorder.
 */
export async function exportViaCanvasRecorder(options: {
  sourceFile: File | null;
  captions: CaptionSegment[];
  template: CaptionTemplate;
  style: CaptionStyle;
  allTemplates?: CaptionTemplate[];
  transparentOnly?: boolean;
  targetHeight?: number;
  durationSeconds?: number;
  onProgress?: (pct: number) => void;
}): Promise<{ blob: Blob; mimeType: string; extension: string }> {
  const {
    sourceFile,
    captions,
    template,
    style,
    allTemplates,
    transparentOnly = false,
    targetHeight,
    onProgress,
  } = options;

  const mimeCandidates = transparentOnly
    ? ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"]
    : ["video/mp4;codecs=avc1", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];

  const mimeType = mimeCandidates.find((m) =>
    typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)
  );
  await ensureLockupFontsLoaded();
  if (!mimeType) {
    throw new Error(
      transparentOnly
        ? "Transparent WebM alpha export is not supported in this browser."
        : "Browser MediaRecorder fallback is unavailable."
    );
  }

  let width = 1280;
  let height = 720;
  let totalDuration =
    options.durationSeconds ??
    Math.max(2, captions.reduce((max, c) => Math.max(max, c.end), 0));

  let video: HTMLVideoElement | null = null;
  let sourceUrl: string | null = null;

  if (!transparentOnly && sourceFile) {
    video = document.createElement("video");
    sourceUrl = URL.createObjectURL(sourceFile);
    video.src = sourceUrl;
    video.playsInline = true;
    await new Promise<void>((resolve, reject) => {
      if (!video) return reject(new Error("Video unavailable"));
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("Could not load source video for canvas export"));
    });
    width = video.videoWidth || 1280;
    height = video.videoHeight || 720;
    if (Number.isFinite(video.duration) && video.duration > 0) {
      totalDuration = video.duration;
    }
  } else if (transparentOnly && targetHeight) {
    height = targetHeight;
    width = Math.round((targetHeight * 16) / 9);
  }

  if (targetHeight && height > targetHeight) {
    width = Math.round((width * targetHeight) / height);
    height = targetHeight;
  }
  width = width % 2 === 0 ? width : width - 1;
  height = height % 2 === 0 ? height : height - 1;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: transparentOnly });
  if (!ctx) throw new Error("2D canvas context unavailable");

  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 4_500_000,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  try {
    const finished = new Promise<Blob>((resolve) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    });
    recorder.start(200);

    if (video) {
      video.muted = true;
      await video.play();
      await new Promise<void>((resolve) => {
        let rafId = 0;
        const drawFrame = () => {
          if (!video || video.ended || video.currentTime >= totalDuration) {
            cancelAnimationFrame(rafId);
            resolve();
            return;
          }
          ctx.clearRect(0, 0, width, height);
          ctx.drawImage(video, 0, 0, width, height);
          renderCaptionFrameToCanvas(
            ctx,
            width,
            height,
            captions,
            video.currentTime,
            template,
            style,
            allTemplates
          );
          onProgress?.(Math.min(99, Math.round((video.currentTime / totalDuration) * 100)));
          rafId = requestAnimationFrame(drawFrame);
        };
        rafId = requestAnimationFrame(drawFrame);
      });
    } else {
      // Transparent captions-only render at 30fps
      const step = 1 / 30;
      for (let t = 0; t <= totalDuration; t += step) {
        ctx.clearRect(0, 0, width, height);
        renderCaptionFrameToCanvas(ctx, width, height, captions, t, template, style, allTemplates);
        onProgress?.(Math.min(99, Math.round((t / totalDuration) * 100)));
        await new Promise((r) => setTimeout(r, 16));
      }
    }

    recorder.stop();
    const blob = await finished;
    return {
      blob,
      mimeType,
      extension: mimeType.includes("mp4") ? "mp4" : "webm",
    };
  } finally {
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
  }
}

async function captureFrameAt(
  file: Blob,
  timeSeconds: number
): Promise<{ dataUrl: string; pixels: Uint8ClampedArray }> {
  const video = document.createElement("video");
  const url = URL.createObjectURL(file);
  video.muted = true;
  video.playsInline = true;
  video.src = url;

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error("Frame capture failed"));
    });
    const safeTime = Math.min(Math.max(0.05, timeSeconds), Math.max(0.05, (video.duration || 2) - 0.1));
    video.currentTime = safeTime;
    await new Promise<void>((resolve) => {
      video.onseeked = () => resolve();
    });

    const w = 320;
    const h = Math.max(180, Math.round(((video.videoHeight || 180) / (video.videoWidth || 320)) * w));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context unavailable");
    ctx.drawImage(video, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h).data;
    return { dataUrl: canvas.toDataURL("image/jpeg", 0.8), pixels };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Compare a mid-caption frame between original and exported video to verify captions are visibly burned in.
 */
export async function verifyExportedFrames(
  originalFile: File,
  exportedBlob: Blob,
  captions: CaptionSegment[]
): Promise<VerificationResult | null> {
  const sample = captions.find((c) => c.text.trim().length > 0);
  if (!sample) return null;
  const midTime = (sample.start + sample.end) / 2;

  try {
    const [before, after] = await Promise.all([
      captureFrameAt(originalFile, midTime),
      captureFrameAt(exportedBlob, midTime),
    ]);
    const len = Math.min(before.pixels.length, after.pixels.length);
    let changedPixels = 0;
    const totalPixels = Math.max(1, len / 4);
    for (let i = 0; i < len; i += 4) {
      const diff =
        Math.abs(before.pixels[i] - after.pixels[i]) +
        Math.abs(before.pixels[i + 1] - after.pixels[i + 1]) +
        Math.abs(before.pixels[i + 2] - after.pixels[i + 2]);
      if (diff > 36) changedPixels += 1;
    }
    const diffPercent = Number(((changedPixels / totalPixels) * 100).toFixed(2));
    return {
      beforeUrl: before.dataUrl,
      afterUrl: after.dataUrl,
      diffPercent,
      verified: diffPercent > 0.25,
    };
  } catch {
    return null;
  }
}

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
 * Preserves source audio via Web Audio API destination stream and prevents black/pixelated frames.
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

  await ensureLockupFontsLoaded();

  // Prefer VP9/VP8 WebM over Chromium's experimental H.264 Baseline (avc1.42E01E)
  // MediaRecorder, which causes severe lag and gray/green macroblock smearing on canvas captures.
  const mimeCandidates = transparentOnly
    ? ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"]
    : [
        "video/webm;codecs=vp9,opus",
        "video/webm;codecs=vp8,opus",
        "video/webm;codecs=vp9",
        "video/webm;codecs=vp8",
        "video/webm",
        "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
        "video/mp4;codecs=avc1",
      ];

  const mimeType = mimeCandidates.find(
    (m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)
  );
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
  let audioCtx: AudioContext | null = null;

  if (!transparentOnly && sourceFile) {
    video = document.createElement("video");
    sourceUrl = URL.createObjectURL(sourceFile);
    video.src = sourceUrl;
    video.playsInline = true;
    video.preload = "auto";
    await new Promise<void>((resolve, reject) => {
      if (!video) return reject(new Error("Video unavailable"));
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("Could not load source video for canvas export"));
    });

    // Ensure enough data is buffered before recording begins (prevents black/laggy start frames)
    if (video.readyState < 3) {
      await new Promise<void>((resolve) => {
        if (!video) return resolve();
        const done = () => resolve();
        video.addEventListener("canplaythrough", done, { once: true });
        video.addEventListener("canplay", done, { once: true });
        setTimeout(done, 4000);
      });
    }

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

  // Paint initial frame BEFORE starting MediaRecorder so frame 0 is never black
  if (video && video.readyState >= 2) {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(video, 0, 0, width, height);
    renderCaptionFrameToCanvas(ctx, width, height, captions, 0, template, style, allTemplates);
  } else if (!transparentOnly) {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, width, height);
  }

  const canvasStream = canvas.captureStream(0);
  const videoTrack = canvasStream.getVideoTracks()[0] as MediaStreamTrack & {
    requestFrame?: () => void;
  };
  const pushFrame = () => {
    if (typeof videoTrack?.requestFrame === "function") {
      videoTrack.requestFrame();
    }
  };
  const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

  // Capture source audio track without playing loudly through the user's speakers
  if (video && !transparentOnly) {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        audioCtx = new AudioCtx();
        const sourceNode = audioCtx.createMediaElementSource(video);
        const destNode = audioCtx.createMediaStreamDestination();
        sourceNode.connect(destNode);
        const audioTracks = destNode.stream.getAudioTracks();
        if (audioTracks.length > 0) {
          combinedTracks.push(...audioTracks);
        }
        if (audioCtx.state === "suspended") {
          await audioCtx.resume().catch(() => undefined);
        }
      }
    } catch (audioErr) {
      console.warn("[Captionist][export] Could not attach audio track:", audioErr);
    }
  }

  const stream = new MediaStream(combinedTracks);
  // Balanced bitrate keeps the browser encoder smooth with crisp captions and no buffer stalls
  const pixels = width * height;
  const videoBitsPerSecond =
    pixels >= 1920 * 1080 ? 6_000_000 : pixels >= 1280 * 720 ? 4_500_000 : 3_500_000;

  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond,
    ...(combinedTracks.length > 1 ? { audioBitsPerSecond: 128_000 } : {}),
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  try {
    const finished = new Promise<Blob>((resolve) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    });
    recorder.start(1000);
    // Emit the initial painted frame immediately
    pushFrame();

    if (video) {
      video.muted = false;
      video.volume = 1;
      video.playbackRate = 1;
      await video.play();

      const videoWithRvfc = video as HTMLVideoElement & {
        requestVideoFrameCallback?: (cb: () => void) => number;
        cancelVideoFrameCallback?: (id: number) => void;
      };

      await new Promise<void>((resolve) => {
        let rafId = 0;
        let rvfcId = 0;
        let stopped = false;

        const finish = () => {
          if (stopped) return;
          stopped = true;
          cancelAnimationFrame(rafId);
          if (rvfcId && videoWithRvfc.cancelVideoFrameCallback) {
            videoWithRvfc.cancelVideoFrameCallback(rvfcId);
          }
          video?.pause();
          resolve();
        };

        const renderNow = () => {
          if (stopped || !video) return;
          if (video.ended || video.currentTime >= totalDuration) {
            finish();
            return;
          }
          // Only push a frame when a real decoded frame is ready (avoids black flashes & smearing)
          if (video.readyState >= 2) {
            ctx.fillStyle = "#000000";
            ctx.fillRect(0, 0, width, height);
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
            pushFrame();
          }
          onProgress?.(Math.min(99, Math.round((video.currentTime / totalDuration) * 100)));
        };

        const loopRaf = () => {
          if (stopped) return;
          renderNow();
          if (!stopped) rafId = requestAnimationFrame(loopRaf);
        };

        const loopRvfc = () => {
          if (stopped) return;
          renderNow();
          if (!stopped && videoWithRvfc.requestVideoFrameCallback) {
            rvfcId = videoWithRvfc.requestVideoFrameCallback(loopRvfc);
          }
        };

        video.addEventListener("ended", finish, { once: true });
        if (typeof videoWithRvfc.requestVideoFrameCallback === "function") {
          rvfcId = videoWithRvfc.requestVideoFrameCallback(loopRvfc);
        } else {
          rafId = requestAnimationFrame(loopRaf);
        }
      });
    } else {
      // Transparent captions-only render at 30fps
      const step = 1 / 30;
      for (let t = 0; t <= totalDuration; t += step) {
        ctx.clearRect(0, 0, width, height);
        renderCaptionFrameToCanvas(ctx, width, height, captions, t, template, style, allTemplates);
        pushFrame();
        onProgress?.(Math.min(99, Math.round((t / totalDuration) * 100)));
        await new Promise((r) => setTimeout(r, 33));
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
    if (audioCtx) {
      void audioCtx.close().catch(() => undefined);
    }
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
  }
}

async function captureFrameAt(
  file: Blob,
  timeSec: number,
  maxWidth = 320
): Promise<{ dataUrl: string; pixels: Uint8ClampedArray } | null> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    const url = URL.createObjectURL(file);
    video.src = url;
    video.muted = true;
    video.playsInline = true;

    const cleanup = () => URL.revokeObjectURL(url);

    video.onloadedmetadata = () => {
      const target = Math.max(0.05, Math.min(Math.max(0.1, video.duration - 0.1), timeSec));
      video.currentTime = target;
    };

    video.onseeked = () => {
      const ratio = video.videoHeight > 0 ? video.videoWidth / video.videoHeight : 16 / 9;
      const w = Math.min(maxWidth, video.videoWidth || maxWidth);
      const h = Math.max(1, Math.round(w / ratio));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        cleanup();
        return resolve(null);
      }
      ctx.drawImage(video, 0, 0, w, h);
      const pixels = ctx.getImageData(0, 0, w, h).data;
      const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
      cleanup();
      resolve({ dataUrl, pixels });
    };

    video.onerror = () => {
      cleanup();
      resolve(null);
    };
  });
}

/**
 * Compare a frame from the original and exported video at the midpoint of the first caption
 * to confirm captions were really burned in.
 */
export async function verifyExportedFrames(
  originalFile: File,
  exportedBlob: Blob,
  captions: CaptionSegment[]
): Promise<VerificationResult | null> {
  if (!captions.length) return null;
  const sample = captions[0];
  const probeTime = sample.start + Math.min(0.6, Math.max(0.1, (sample.end - sample.start) / 2));

  const [before, after] = await Promise.all([
    captureFrameAt(originalFile, probeTime),
    captureFrameAt(exportedBlob, probeTime),
  ]);

  if (!before || !after || before.pixels.length !== after.pixels.length) {
    return null;
  }

  let changed = 0;
  const totalPixels = before.pixels.length / 4;
  for (let i = 0; i < before.pixels.length; i += 4) {
    const dr = Math.abs(before.pixels[i] - after.pixels[i]);
    const dg = Math.abs(before.pixels[i + 1] - after.pixels[i + 1]);
    const db = Math.abs(before.pixels[i + 2] - after.pixels[i + 2]);
    if (dr + dg + db > 45) changed++;
  }

  const diffPercent = Number(((changed / totalPixels) * 100).toFixed(2));
  return {
    beforeUrl: before.dataUrl,
    afterUrl: after.dataUrl,
    diffPercent,
    verified: diffPercent >= 0.4,
  };
}

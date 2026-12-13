"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CaptionSegment, CaptionStyle } from "@/lib/captions/types";
import { toVtt } from "@/lib/captions/formats";

interface CaptionVideoPlayerProps {
  file: File | null;
  captions: CaptionSegment[];
  captionStyle: CaptionStyle;
  seekRequest: { time: number; seq: number } | null;
}

type VideoWithRVFC = HTMLVideoElement & {
  requestVideoFrameCallback?: (callback: (now: number, metadata: unknown) => void) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

export default function CaptionVideoPlayer({
  file,
  captions,
  captionStyle,
  seekRequest,
}: CaptionVideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<VideoWithRVFC | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [stageHeight, setStageHeight] = useState(360);

  // Create object URL only when `file` identity changes and revoke it on cleanup.
  const mediaUrl = useMemo(() => {
    if (!file || typeof URL === "undefined") return null;
    return URL.createObjectURL(file);
  }, [file]);

  useEffect(() => {
    return () => {
      if (mediaUrl) URL.revokeObjectURL(mediaUrl);
    };
  }, [mediaUrl]);

  // Keep a WebVTT track synced as an accessible fallback track on the <video> element.
  const vttUrl = useMemo(() => {
    if (!captions.length || typeof URL === "undefined") return null;
    const blob = new Blob([toVtt(captions)], { type: "text/vtt;charset=utf-8" });
    return URL.createObjectURL(blob);
  }, [captions]);

  useEffect(() => {
    return () => {
      if (vttUrl) URL.revokeObjectURL(vttUrl);
    };
  }, [vttUrl]);

  // Measure rendered stage height so preview font sizes match 1080p ASS burn-in proportionally.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const video = videoRef.current;
      const boxWidth = el.clientWidth;
      const boxHeight = el.clientHeight;
      if (video && video.videoWidth > 0 && video.videoHeight > 0 && boxWidth > 0 && boxHeight > 0) {
        const scale = Math.min(boxWidth / video.videoWidth, boxHeight / video.videoHeight);
        setStageHeight(Math.max(120, video.videoHeight * scale));
      } else if (boxHeight > 0) {
        setStageHeight(boxHeight);
      }
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    const video = videoRef.current;
    video?.addEventListener("loadedmetadata", updateSize);
    return () => {
      observer.disconnect();
      video?.removeEventListener("loadedmetadata", updateSize);
    };
  }, [mediaUrl]);

  // Synchronize overlay time with requestVideoFrameCallback (fallback: 60fps requestAnimationFrame + timeupdate).
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !mediaUrl) return;

    let rafId: number | null = null;
    let rvfcId: number | null = null;
    let cancelled = false;

    const syncNow = () => {
      if (!cancelled && videoRef.current) {
        setCurrentTime(videoRef.current.currentTime);
      }
    };

    const scheduleRvfc = () => {
      if (cancelled || !video.requestVideoFrameCallback) return;
      rvfcId = video.requestVideoFrameCallback(() => {
        syncNow();
        if (!cancelled && !video.paused && !video.ended) {
          scheduleRvfc();
        }
      });
    };

    const scheduleRaf = () => {
      if (cancelled) return;
      rafId = window.requestAnimationFrame(() => {
        syncNow();
        if (!cancelled && !video.paused && !video.ended) {
          scheduleRaf();
        }
      });
    };

    const onPlay = () => {
      if (typeof video.requestVideoFrameCallback === "function") {
        scheduleRvfc();
      } else {
        scheduleRaf();
      }
    };

    const onPauseOrSeek = () => {
      syncNow();
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (rvfcId !== null && video.cancelVideoFrameCallback) {
        video.cancelVideoFrameCallback(rvfcId);
        rvfcId = null;
      }
    };

    video.addEventListener("play", onPlay);
    video.addEventListener("pause", onPauseOrSeek);
    video.addEventListener("ended", onPauseOrSeek);
    video.addEventListener("seeked", syncNow);
    video.addEventListener("timeupdate", syncNow);
    video.addEventListener("loadedmetadata", syncNow);

    if (!video.paused && !video.ended) onPlay();

    return () => {
      cancelled = true;
      onPauseOrSeek();
      video.removeEventListener("play", onPlay);
      video.removeEventListener("pause", onPauseOrSeek);
      video.removeEventListener("ended", onPauseOrSeek);
      video.removeEventListener("seeked", syncNow);
      video.removeEventListener("timeupdate", syncNow);
      video.removeEventListener("loadedmetadata", syncNow);
    };
  }, [mediaUrl]);

  // Handle click-to-seek from the caption editor list; `seeked`/`timeupdate` syncs `currentTime`.
  useEffect(() => {
    if (!seekRequest || !videoRef.current) return;
    videoRef.current.currentTime = Math.max(0, seekRequest.time);
  }, [seekRequest]);

  const activeCaptions = useMemo(
    () =>
      captions.filter(
        (segment) =>
          segment.text.trim().length > 0 &&
          currentTime >= segment.start &&
          currentTime <= segment.end
      ),
    [captions, currentTime]
  );

  const scaledFontPx = Math.max(12, Math.round((stageHeight / 1080) * captionStyle.fontSize));
  const scaledPaddingY = Math.max(3, Math.round((stageHeight / 1080) * 8));
  const scaledPaddingX = Math.max(6, Math.round((stageHeight / 1080) * 14));

  const positionClass =
    captionStyle.position === "top"
      ? "top-[5%]"
      : captionStyle.position === "middle"
        ? "top-1/2 -translate-y-1/2"
        : "bottom-[10%]";

  return (
    <div
      ref={containerRef}
      className="relative aspect-video overflow-hidden rounded-xl bg-black"
    >
      {mediaUrl ? (
        <>
          <video
            ref={videoRef}
            src={mediaUrl}
            controls
            playsInline
            className="h-full w-full object-contain"
          >
            {vttUrl && (
              <track
                kind="captions"
                src={vttUrl}
                srcLang="en"
                label="Captions"
              />
            )}
          </video>

          {activeCaptions.length > 0 && (
            <div
              data-testid="live-caption-overlay"
              className={`pointer-events-none absolute inset-x-0 z-10 flex flex-col items-center gap-1 px-[5%] text-center ${positionClass}`}
            >
              {activeCaptions.map((segment) => (
                <div
                  key={segment.id}
                  dir={captionStyle.rtl ? "rtl" : "ltr"}
                  style={{
                    fontFamily: `"${captionStyle.fontFamily}", "Noto Sans", "Noto Sans Devanagari", "Noto Sans Arabic", sans-serif`,
                    fontSize: `${scaledFontPx}px`,
                    lineHeight: 1.25,
                    color: captionStyle.color,
                    backgroundColor: captionStyle.background
                      ? "rgba(0, 0, 0, 0.67)"
                      : "transparent",
                    padding: captionStyle.background
                      ? `${scaledPaddingY}px ${scaledPaddingX}px`
                      : "0px 4px",
                    borderRadius: captionStyle.background ? "4px" : "0px",
                    textShadow: captionStyle.background
                      ? "none"
                      : "0 2px 4px rgba(0,0,0,0.95), 0 0 2px rgba(0,0,0,0.95)",
                    whiteSpace: "pre-line",
                    maxWidth: "90%",
                  }}
                >
                  {segment.text}
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="grid h-full place-items-center text-slate-400">
          Media preview
        </div>
      )}
    </div>
  );
}

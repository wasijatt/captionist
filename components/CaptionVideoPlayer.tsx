"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { Maximize2, Pause, Play, RefreshCw, Shield, Volume2, VolumeX } from "lucide-react";
import type { CaptionSegment, CaptionStyle } from "@/lib/captions/types";
import { toVtt } from "@/lib/captions/formats";
import type { CaptionTemplate } from "@/lib/templates/schema";
import { computePreviewFrameState } from "@/lib/templates/renderer";
import { computeScatteredCaptionLayout } from "@/lib/templates/scatterRenderer";
import { computeKathmanduRows } from "@/lib/templates/kathmanduRenderer";
import { computeMuzaffargarhState } from "@/lib/templates/muzaffargarhRenderer";
import { computeMrBeastWords } from "@/lib/templates/mrBeastRenderer";
import { computeBlackPunchWords, computeTabahiWords } from "@/lib/templates/punchTabahiRenderer";
import { computeWasiState } from "@/lib/templates/wasiRenderer";
import {
  computeDynamicState,
  computeEditorialLockupState,
  computeGoaState,
  computeIslamabadState,
  computeLiquidGlassState,
  computeSpotlightRows,
  computeTwoTierGlowState,
} from "@/lib/templates/creatorPackRenderer";
import { getActiveSegmentForTime, resolveEffectiveSegmentTemplate } from "@/lib/templates/perLine";
import { computeResponsiveFontSize } from "@/lib/templates/sizing";
import LottieTemplatePreview from "./LottieTemplatePreview";

interface CaptionVideoPlayerProps {
  file: File | null;
  captions: CaptionSegment[];
  template: CaptionTemplate;
  captionStyle: CaptionStyle;
  allTemplates?: CaptionTemplate[];
  seekRequest: { time: number; seq: number } | null;
  onTimeUpdate?: (time: number, duration: number) => void;
  onVideoDimensions?: (width: number, height: number) => void;
  onReplaceFile?: () => void;
  onCaptionStyleChange?: (style: CaptionStyle) => void;
}

type VideoWithRVFC = HTMLVideoElement & {
  requestVideoFrameCallback?: (callback: (now: number, metadata: unknown) => void) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

function hexToRgba(hexColor: string, opacity: number): string {
  const hex = hexColor.replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return `rgba(0, 0, 0, ${opacity})`;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${opacity})`;
}

function formatClock(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const cs = Math.floor((safe - Math.floor(safe)) * 100);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

export default function CaptionVideoPlayer({
  file,
  captions,
  template,
  captionStyle,
  allTemplates,
  seekRequest,
  onTimeUpdate,
  onVideoDimensions,
  onReplaceFile,
  onCaptionStyleChange,
}: CaptionVideoPlayerProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<VideoWithRVFC | null>(null);
  const trackRef = useRef<HTMLTrackElement | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [showSafeZone, setShowSafeZone] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [stageHeight, setStageHeight] = useState(360);
  const [stageWidth, setStageWidth] = useState(640);

  useEffect(() => {
    const video = videoRef.current;
    if (!file || !video) return;

    const url = URL.createObjectURL(file);
    video.src = url;
    video.load();

    return () => {
      video.pause();
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
    };
  }, [file]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || !file || !captions.length) {
      if (track) track.removeAttribute("src");
      return;
    }

    const blob = new Blob([toVtt(captions)], { type: "text/vtt;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    track.src = url;

    return () => {
      track.removeAttribute("src");
      URL.revokeObjectURL(url);
    };
  }, [captions, file]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const updateSize = () => {
      const video = videoRef.current;
      const boxWidth = el.clientWidth;
      const boxHeight = el.clientHeight;
      if (video && video.videoWidth > 0 && video.videoHeight > 0 && boxWidth > 0 && boxHeight > 0) {
        const scale = Math.min(boxWidth / video.videoWidth, boxHeight / video.videoHeight);
        setStageHeight(video.videoHeight * scale);
        setStageWidth(video.videoWidth * scale);
      } else if (boxHeight > 0) {
        setStageHeight(boxHeight);
        setStageWidth(boxWidth);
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
  }, [file]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !file) return;

    let rafId: number | null = null;
    let rvfcId: number | null = null;
    let cancelled = false;

    const syncNow = () => {
      if (!cancelled && videoRef.current) {
        const t = videoRef.current.currentTime;
        const d = Number.isFinite(videoRef.current.duration) ? videoRef.current.duration : 0;
        setCurrentTime(t);
        setDuration(d);
        onTimeUpdate?.(t, d);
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
      setPlaying(true);
      if (typeof video.requestVideoFrameCallback === "function") {
        scheduleRvfc();
      } else {
        scheduleRaf();
      }
    };

    const onPauseOrSeek = () => {
      setPlaying(false);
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

    const onLoadedData = () => {
      setMediaError(null);
      if (videoRef.current?.videoWidth && videoRef.current?.videoHeight) {
        onVideoDimensions?.(videoRef.current.videoWidth, videoRef.current.videoHeight);
      }
      syncNow();
    };

    video.addEventListener("play", onPlay);
    video.addEventListener("pause", onPauseOrSeek);
    video.addEventListener("ended", onPauseOrSeek);
    video.addEventListener("seeked", syncNow);
    video.addEventListener("timeupdate", syncNow);
    video.addEventListener("loadedmetadata", onLoadedData);

    if (!video.paused && !video.ended) onPlay();

    return () => {
      cancelled = true;
      onPauseOrSeek();
      video.removeEventListener("play", onPlay);
      video.removeEventListener("pause", onPauseOrSeek);
      video.removeEventListener("ended", onPauseOrSeek);
      video.removeEventListener("seeked", syncNow);
      video.removeEventListener("timeupdate", syncNow);
      video.removeEventListener("loadedmetadata", onLoadedData);
    };
  }, [file, onTimeUpdate]);

  useEffect(() => {
    if (!seekRequest || !videoRef.current) return;
    try {
      videoRef.current.currentTime = Math.max(0, seekRequest.time);
    } catch {
      // Ignore seek before metadata is loaded.
    }
  }, [seekRequest]);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video || !file) return;
    if (video.paused || video.ended) {
      video.play().catch((err) => {
        console.warn("[Captionist][player] Playback failed", err);
        setPlaying(false);
      });
    } else {
      video.pause();
    }
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setMuted(video.muted);
  };

  const toggleFullscreen = () => {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void el.requestFullscreen?.();
    }
  };

  const activeSegment = useMemo(
    () => getActiveSegmentForTime(captions, currentTime),
    [captions, currentTime]
  );
  const resolvedSegment = useMemo(() => {
    if (!activeSegment) return { template, style: captionStyle };
    return resolveEffectiveSegmentTemplate(
      activeSegment,
      template,
      captionStyle,
      allTemplates ?? [template]
    );
  }, [activeSegment, template, captionStyle, allTemplates]);

  const effectiveTemplate = resolvedSegment.template;
  const effectiveStyle = resolvedSegment.style;
  const activeCaptions = useMemo(
    () => (activeSegment ? [activeSegment] : []),
    [activeSegment]
  );
  const dragRef = useRef<{ pointerId: number } | null>(null);

  const startLottieDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!onCaptionStyleChange) return;
    dragRef.current = { pointerId: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveLottieDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!onCaptionStyleChange) return;
    if (!dragRef.current || dragRef.current.pointerId !== event.pointerId) return;
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const x = Math.max(5, Math.min(95, ((event.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(5, Math.min(95, ((event.clientY - rect.top) / rect.height) * 100));
    onCaptionStyleChange({
      ...captionStyle,
      positionX: Math.round(x * 10) / 10,
      positionY: Math.round(y * 10) / 10,
      position: y < 33 ? "top" : y > 66 ? "bottom" : "middle",
    });
  };

  const endLottieDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
  };

  const scaleFactor = stageHeight / 1080;
  const scaledFontPx = computeResponsiveFontSize({
    frameWidth: stageWidth,
    frameHeight: stageHeight,
    textSizePercent: effectiveStyle.textSizePercent ?? 100,
    text: activeSegment?.text,
    maxWidthRatio: 0.8,
  });
  const liveCaptionWidth = Math.min(
    88,
    Math.min(effectiveStyle.positionX, 100 - effectiveStyle.positionX) * 2
  );
  const scaledPaddingY = Math.max(3, Math.round(scaleFactor * (effectiveTemplate.boxPadding * 0.6)));
  const scaledPaddingX = Math.max(6, Math.round(scaleFactor * effectiveTemplate.boxPadding));
  const textAlign = effectiveStyle.alignment;
  const outlineShadow =
    effectiveStyle.background || (effectiveStyle.outlineWidth === 0 && effectiveStyle.shadowDepth === 0)
      ? "none"
      : `0 ${Math.max(1, effectiveStyle.shadowDepth)}px ${Math.max(2, effectiveStyle.outlineWidth * 2)}px ${effectiveTemplate.colors.outline || "#000000"}, 0 0 ${Math.max(1, effectiveStyle.outlineWidth)}px ${effectiveTemplate.colors.outline || "#000000"}`;
  const lottieRaw =
    effectiveTemplate.category === "Extraordinary" && effectiveTemplate.raw &&
    typeof effectiveTemplate.raw === "object"
      ? effectiveTemplate.raw
      : null;
  const fixedLottie = Boolean(effectiveTemplate.fixedText && lottieRaw);
  const fixedLottieDuration = lottieRaw
    ? Math.max(
        0,
        ((Number((lottieRaw as { op?: number }).op) || 0) -
          (Number((lottieRaw as { ip?: number }).ip) || 0)) /
          (Number((lottieRaw as { fr?: number }).fr) || 60)
      )
    : 0;
  const lottieNativeWidth = lottieRaw ? Number((lottieRaw as { w?: number }).w) || 545 : 1;
  const lottieNativeHeight = lottieRaw ? Number((lottieRaw as { h?: number }).h) || 959 : 1;
  const lottieScale = Math.min(stageWidth / lottieNativeWidth, stageHeight / lottieNativeHeight);
  const lottieWidth = lottieNativeWidth * lottieScale;
  const lottieHeight = lottieNativeHeight * lottieScale;

  return (
    <div className="flex h-full flex-col gap-2">
      <div
        ref={stageRef}
        className="relative flex-1 min-h-[280px] overflow-hidden rounded-xl bg-black"
        onPointerDown={(e) => {
          if (e.target === e.currentTarget || (e.target as HTMLElement).tagName === "VIDEO") {
            return;
          }
          startLottieDrag(e);
        }}
        onPointerMove={moveLottieDrag}
        onPointerUp={endLottieDrag}
        onPointerCancel={endLottieDrag}
      >
        {onReplaceFile && (
          <button
            type="button"
            onClick={onReplaceFile}
            className="absolute left-3 top-3 z-20 inline-flex items-center gap-1.5 rounded-lg bg-black/65 px-2.5 py-1.5 text-xs font-semibold text-white backdrop-blur hover:bg-black/85"
          >
            <RefreshCw size={12} /> Replace
          </button>
        )}

        {onCaptionStyleChange && activeCaptions.length > 0 && (
          <div
            className="absolute bottom-3 left-3 z-20 flex items-center gap-1.5 rounded-lg bg-black/65 px-2 py-1 text-[11px] font-semibold text-white backdrop-blur"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="hidden text-white/70 sm:inline">Drag caption •</span>
            <button
              type="button"
              aria-label="Decrease caption scale"
              onClick={() =>
                onCaptionStyleChange({
                  ...captionStyle,
                  textSizePercent: Math.max(50, (captionStyle.textSizePercent ?? 100) - 10),
                })
              }
              className="rounded bg-white/15 px-1.5 py-0.5 hover:bg-white/30"
            >
              −
            </button>
            <span className="min-w-[34px] text-center font-mono text-[10px]">
              {captionStyle.textSizePercent ?? 100}%
            </span>
            <button
              type="button"
              aria-label="Increase caption scale"
              onClick={() =>
                onCaptionStyleChange({
                  ...captionStyle,
                  textSizePercent: Math.min(200, (captionStyle.textSizePercent ?? 100) + 10),
                })
              }
              className="rounded bg-white/15 px-1.5 py-0.5 hover:bg-white/30"
            >
              +
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setShowSafeZone((v) => !v)}
          className={`absolute right-3 top-3 z-20 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold backdrop-blur ${
            showSafeZone
              ? "bg-emerald-500/80 text-slate-950"
              : "bg-black/65 text-white hover:bg-black/85"
          }`}
        >
          <Shield size={12} /> 9:16 Safe zone
        </button>

        {showSafeZone && (
          <div className="pointer-events-none absolute inset-x-[12%] inset-y-[10%] z-10 rounded-lg border border-dashed border-emerald-400/75">
            <span className="absolute right-2 top-1 text-[10px] font-bold text-emerald-300">
              9:16 Safe Area
            </span>
          </div>
        )}

        {file ? (
          <>
            <video
              ref={videoRef}
              onClick={togglePlay}
              onError={() =>
                setMediaError("Browser preview could not decode this format directly, but Generate & MP4 export still work.")
              }
              playsInline
              className="h-full w-full cursor-pointer object-contain"
            >
              <track ref={trackRef} kind="captions" srcLang="en" label="Captions" />
            </video>

            {mediaError && (
              <div className="pointer-events-none absolute inset-x-4 top-14 z-20 rounded-lg bg-amber-500/90 px-3 py-2 text-center text-xs font-semibold text-slate-950">
                {mediaError}
              </div>
            )}

            {lottieRaw && (!fixedLottie || currentTime <= fixedLottieDuration) && (
              <div
                data-testid="lottie-caption-overlay"
                className="absolute z-10 cursor-move touch-none"
                style={
                  fixedLottie
                    ? {
                        left: `${captionStyle.positionX}%`,
                        top: `${captionStyle.positionY}%`,
                        width: `${lottieWidth}px`,
                        height: `${lottieHeight}px`,
                        transform: "translate(-50%, -50%)",
                      }
                    : {
                        left: "50%",
                        top: "50%",
                        width: `${lottieWidth}px`,
                        height: `${lottieHeight}px`,
                        transform: "translate(-50%, -50%)",
                      }
                }
                onPointerDown={startLottieDrag}
                onPointerMove={moveLottieDrag}
                onPointerUp={endLottieDrag}
                onPointerCancel={endLottieDrag}
              >
                <LottieTemplatePreview
                  raw={lottieRaw}
                  text={activeCaptions[0]?.text}
                  frameSeconds={fixedLottie
                    ? currentTime
                    : activeCaptions[0]
                    ? Math.max(0, currentTime - activeCaptions[0].start)
                    : currentTime}
                  captionStyle={effectiveStyle}
                  templateFontSize={effectiveTemplate.fontSize}
                  templateFontFamily={effectiveTemplate.fontFamily}
                  layoutMode={typeof effectiveTemplate.lockup?.layoutMode === "string" ? effectiveTemplate.lockup.layoutMode : undefined}
                  fixedText={fixedLottie}
                  loop={!fixedLottie}
                  className="h-full w-full"
                />
              </div>
            )}

            {activeCaptions.length > 0 && !lottieRaw && effectiveTemplate.wordLayout === "bottom-scatter" && (
              <div
                data-testid="scattered-caption-overlay"
                aria-label="Scattered bottom caption overlay"
                className="pointer-events-none absolute left-1/2 top-1/2 z-10 overflow-hidden"
                style={{
                  width: `${stageWidth}px`,
                  height: `${stageHeight}px`,
                  transform: "translate(-50%, -50%)",
                }}
              >
                {activeCaptions.flatMap((segment) =>
                  computeScatteredCaptionLayout(
                    segment,
                    currentTime,
                    effectiveTemplate,
                    effectiveStyle,
                    stageWidth,
                    stageHeight
                  ).map((word, index) => (
                    <span
                      key={`${segment.id}-${index}`}
                      dir={effectiveStyle.rtl ? "rtl" : "ltr"}
                      style={{
                        position: "absolute",
                        left: `${word.x}%`,
                        top: `${word.y}%`,
                        transform: `translate(-50%, -50%) translate(${word.translateX}px, ${word.translateY}px) scale(${word.scale})`,
                        transformOrigin: "center",
                        fontFamily: `"${effectiveStyle.fontFamily}", "Poppins", "Noto Sans", "Noto Sans Devanagari", "Noto Sans Arabic", sans-serif`,
                        fontSize: `${word.fontSize}px`,
                        fontWeight: effectiveStyle.bold ? 800 : 400,
                        lineHeight: 1.05,
                        color: word.color,
                        opacity: word.opacity,
                        whiteSpace: "nowrap",
                        textAlign: "center",
                        textShadow: `0 2px 6px rgba(0,0,0,0.85), 0 0 14px ${effectiveTemplate.colors.outline}`,
                        WebkitTextStroke:
                          effectiveStyle.outlineWidth > 0
                            ? `${Math.max(0.5, effectiveStyle.outlineWidth * stageHeight / 1080)}px ${effectiveTemplate.colors.outline}`
                            : undefined,
                        willChange: "transform, opacity",
                        transition: "transform 90ms ease-out, opacity 90ms linear",
                      }}
                    >
                      {word.text}
                    </span>
                  ))
                )}
              </div>
            )}

            {activeCaptions.length > 0 && !lottieRaw && effectiveTemplate.wordLayout === "kathmandu-stack" && (
              <div
                data-testid="kathmandu-caption-overlay"
                aria-label="Kathmandu stacked kinetic caption overlay"
                className="pointer-events-none absolute left-1/2 top-1/2 z-10 overflow-hidden"
                style={{
                  width: `${stageWidth}px`,
                  height: `${stageHeight}px`,
                  transform: "translate(-50%, -50%)",
                }}
              >
                <div
                  className="pointer-events-none absolute flex w-[92%] flex-col items-center justify-center"
                  style={{
                    left: `${effectiveStyle.positionX}%`,
                    top: `${effectiveStyle.positionY}%`,
                    transform: "translate(-50%, -50%)",
                    lineHeight: 0.92,
                  }}
                >
                  {activeCaptions.flatMap((segment) => {
                    const rows = computeKathmanduRows(
                      segment,
                      currentTime,
                      effectiveTemplate,
                      effectiveStyle
                    );
                    const basePx = Math.max(16, Math.round(scaledFontPx * 1.15));
                    return rows.map((rowWords, rIdx) => (
                      <div
                        key={`${segment.id}-r${rIdx}`}
                        className="flex flex-wrap items-baseline justify-center gap-x-[0.22em]"
                        style={{ marginTop: rIdx > 0 ? "-0.06em" : undefined }}
                      >
                        {rowWords.map((word, wIdx) => (
                          <span
                            key={`${segment.id}-${rIdx}-${wIdx}`}
                            style={{
                              display: "inline-block",
                              fontFamily: `"${effectiveStyle.fontFamily || "Poppins"}", "Poppins", sans-serif`,
                              fontWeight: 800,
                              fontSize: `${Math.round(basePx * word.sizeMultiplier)}px`,
                              color: word.color,
                              opacity: word.opacity,
                              letterSpacing: "-0.03em",
                              transform: `translate3d(0, ${word.translateY * scaleFactor}px, 0)`,
                              textShadow: word.isHighlight
                                ? `0 0 18px ${word.color}, 0 0 36px ${word.color}66`
                                : `0 0 12px ${word.color}55, 0 2px 6px rgba(0,0,0,0.45)`,
                              willChange: "transform, opacity",
                            }}
                          >
                            {word.text}
                          </span>
                        ))}
                      </div>
                    ));
                  })}
                </div>
              </div>
            )}

            {activeCaptions.length > 0 && !lottieRaw && effectiveTemplate.wordLayout === "muzaffargarh-duo" && (
              <div
                data-testid="muzaffargarh-caption-overlay"
                aria-label="MUZAFFARGARH duo caption overlay"
                className="pointer-events-none absolute left-1/2 top-1/2 z-10 overflow-hidden"
                style={{
                  width: `${stageWidth}px`,
                  height: `${stageHeight}px`,
                  transform: "translate(-50%, -50%)",
                }}
              >
                <div
                  className="pointer-events-none absolute flex w-[92%] flex-col items-center justify-center text-center"
                  style={{
                    left: `${effectiveStyle.positionX}%`,
                    top: `${effectiveStyle.positionY}%`,
                    transform: "translate(-50%, -50%)",
                  }}
                >
                  {activeCaptions.map((segment) => {
                    const duo = computeMuzaffargarhState(
                      segment,
                      currentTime,
                      effectiveTemplate,
                      effectiveStyle
                    );
                    const topPx = Math.max(18, Math.round(scaledFontPx * 1.15));
                    const bottomPx = Math.max(20, Math.round(scaledFontPx * 1.25));
                    return (
                      <div key={segment.id} className="flex flex-col items-center">
                        {duo.topWords.length > 0 && (
                          <div className="flex flex-wrap items-center justify-center gap-x-[0.2em] leading-none">
                            {duo.topWords.map((w, idx) => (
                              <span
                                key={`top-${idx}`}
                                style={{
                                  display: "inline-block",
                                  fontFamily: `"Bebas Neue", sans-serif`,
                                  fontWeight: 700,
                                  fontSize: `${topPx}px`,
                                  letterSpacing: "0.03em",
                                  color: duo.topColor,
                                  opacity: w.opacity,
                                  transform: `translate3d(0, ${w.translateY * scaleFactor}px, 0) scale(${w.scale})`,
                                  textShadow: `0 0 ${Math.round(18 * duo.glowPulse)}px ${duo.topColor}, 0 0 ${Math.round(38 * duo.glowPulse)}px ${duo.topColor}77`,
                                  willChange: "transform, opacity",
                                }}
                              >
                                {w.text}
                              </span>
                            ))}
                          </div>
                        )}
                        {duo.bottomWords.length > 0 && (
                          <div
                            className="flex flex-wrap items-baseline justify-center gap-x-[0.22em] leading-[1.02]"
                            style={{ marginTop: "-0.18em" }}
                          >
                            {duo.bottomWords.map((w, idx) => (
                              <span
                                key={`bot-${idx}`}
                                style={{
                                  display: "inline-block",
                                  fontFamily: `"Kaushan Script", "Poppins", cursive, sans-serif`,
                                  fontWeight: 400,
                                  fontSize: `${bottomPx}px`,
                                  color: duo.bottomColor,
                                  opacity: w.opacity,
                                  transform: `translate3d(0, ${w.translateY * scaleFactor}px, 0) scale(${w.scale}) rotate(${w.rotateDeg}deg)`,
                                  textShadow: `0 2px 10px rgba(0,0,0,0.65), 0 0 10px ${duo.bottomColor}44`,
                                  willChange: "transform, opacity",
                                }}
                              >
                                {w.text}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeCaptions.length > 0 && !lottieRaw && effectiveTemplate.wordLayout === "mr-beast-pop" && (
              <div
                data-testid="mr-beast-caption-overlay"
                aria-label="Mr Beast Style 1 caption overlay"
                className="pointer-events-none absolute left-1/2 top-1/2 z-10 overflow-hidden"
                style={{
                  width: `${stageWidth}px`,
                  height: `${stageHeight}px`,
                  transform: "translate(-50%, -50%)",
                }}
              >
                <div
                  className="pointer-events-none absolute flex w-[92%] flex-wrap items-center justify-center gap-x-[0.26em] gap-y-[0.06em] text-center"
                  style={{
                    left: `${effectiveStyle.positionX}%`,
                    top: `${effectiveStyle.positionY}%`,
                    transform: "translate(-50%, -50%)",
                  }}
                >
                  {activeCaptions.flatMap((segment) => {
                    const beastWords = computeMrBeastWords(
                      segment,
                      currentTime,
                      effectiveTemplate,
                      effectiveStyle
                    );
                    const fontPx = Math.max(20, Math.round(scaledFontPx * 1.18));
                    const strokePx = Math.max(2, Math.round(fontPx * 0.14));
                    return beastWords.map((w, idx) => (
                      <span
                        key={`${segment.id}-mb-${idx}`}
                        style={{
                          display: "inline-block",
                          fontFamily: `"Luckiest Guy", "Bebas Neue", sans-serif`,
                          fontWeight: 400,
                          fontSize: `${fontPx}px`,
                          lineHeight: 1.05,
                          letterSpacing: "0.03em",
                          color: w.color,
                          opacity: w.opacity,
                          transform: `translate3d(0, ${w.translateY * scaleFactor}px, 0) scale(${w.scale}) rotate(${w.rotateDeg}deg)`,
                          WebkitTextStroke: `${strokePx}px ${effectiveTemplate.colors.outline || "#000000"}`,
                          paintOrder: "stroke fill",
                          textShadow: `0 ${Math.max(2, Math.round(fontPx * 0.08))}px 0 #000000, 0 ${Math.max(4, Math.round(fontPx * 0.14))}px ${Math.max(6, Math.round(fontPx * 0.22))}px rgba(0,0,0,0.65)`,
                          willChange: "transform, opacity",
                        }}
                      >
                        {w.text}
                      </span>
                    ));
                  })}
                </div>
              </div>
            )}

            {activeCaptions.length > 0 && !lottieRaw && (effectiveTemplate.wordLayout === "black-punch-slam" || effectiveTemplate.wordLayout === "tabahi-slam") && (
              <div
                data-testid={effectiveTemplate.wordLayout === "black-punch-slam" ? "black-punch-caption-overlay" : "tabahi-caption-overlay"}
                aria-label={`${effectiveTemplate.name} caption overlay`}
                className="pointer-events-none absolute left-1/2 top-1/2 z-10 overflow-hidden"
                style={{
                  width: `${stageWidth}px`,
                  height: `${stageHeight}px`,
                  transform: "translate(-50%, -50%)",
                }}
              >
                <div
                  className="pointer-events-none absolute flex w-[92%] flex-wrap items-center justify-center gap-x-[0.24em] gap-y-[0.06em] text-center"
                  style={{
                    left: `${effectiveStyle.positionX}%`,
                    top: `${effectiveStyle.positionY}%`,
                    transform: "translate(-50%, -50%)",
                  }}
                >
                  {activeCaptions.flatMap((segment) => {
                    const isBlackPunch = effectiveTemplate.wordLayout === "black-punch-slam";
                    const words = isBlackPunch
                      ? computeBlackPunchWords(segment, currentTime, effectiveTemplate, effectiveStyle)
                      : computeTabahiWords(segment, currentTime, effectiveTemplate, effectiveStyle);
                    const fontPx = Math.max(20, Math.round(scaledFontPx * (isBlackPunch ? 1.24 : 1.22)));
                    const strokePx = isBlackPunch
                      ? Math.max(1.5, Number((fontPx * 0.045).toFixed(1)))
                      : Math.max(2.5, Math.round(fontPx * 0.14));
                    return words.map((w, idx) => (
                      <span
                        key={`${segment.id}-pt-${idx}`}
                        style={{
                          display: "inline-block",
                          fontFamily: isBlackPunch
                            ? `"Bebas Neue", sans-serif`
                            : `"Bangers", "Bebas Neue", sans-serif`,
                          fontWeight: isBlackPunch ? 700 : 400,
                          fontSize: `${fontPx}px`,
                          lineHeight: 1.04,
                          letterSpacing: isBlackPunch ? "0.04em" : "0.05em",
                          color: w.fillColor,
                          opacity: w.opacity,
                          transform: `translate3d(${w.translateX * scaleFactor}px, ${w.translateY * scaleFactor}px, 0) scale(${w.scale}) rotate(${w.rotateDeg}deg)`,
                          WebkitTextStroke: `${strokePx}px ${w.strokeColor}`,
                          paintOrder: isBlackPunch ? "fill stroke" : "stroke fill",
                          textShadow: isBlackPunch
                            ? `0 0 ${Math.round(12 * w.glowStrength)}px rgba(255,255,255,${(0.45 * w.glowStrength).toFixed(2)}), 0 3px 10px rgba(0,0,0,0.85)`
                            : `0 ${Math.max(2, Math.round(fontPx * 0.08))}px 0 #000000, 0 ${Math.max(4, Math.round(fontPx * 0.14))}px ${Math.max(6, Math.round(fontPx * 0.2))}px rgba(0,0,0,0.65)`,
                          willChange: "transform, opacity",
                        }}
                      >
                        {w.text}
                      </span>
                    ));
                  })}
                </div>
              </div>
            )}

            {activeCaptions.length > 0 && !lottieRaw && effectiveTemplate.wordLayout === "wasi-editorial" && (
              <div
                data-testid="wasi-caption-overlay"
                aria-label="Wasi editorial caption overlay"
                className="pointer-events-none absolute left-1/2 top-1/2 z-10 overflow-hidden"
                style={{
                  width: `${stageWidth}px`,
                  height: `${stageHeight}px`,
                  transform: "translate(-50%, -50%)",
                }}
              >
                <div
                  className="pointer-events-none absolute flex max-w-[90%] flex-col items-stretch"
                  style={{
                    left: `${effectiveStyle.positionX}%`,
                    top: `${effectiveStyle.positionY}%`,
                    transform: "translate(-50%, -50%)",
                  }}
                >
                  {activeCaptions.map((segment) => {
                    const wasi = computeWasiState(
                      segment,
                      currentTime,
                      effectiveTemplate,
                      effectiveStyle
                    );
                    const heroPx = Math.max(24, Math.round(scaledFontPx * 1.45));
                    const sidePx = Math.max(12, Math.round(heroPx * 0.34));
                    return (
                      <div key={segment.id} className="inline-flex flex-col items-stretch leading-none">
                        {wasi.kicker && (
                          <span
                            className="self-start text-left"
                            style={{
                              fontFamily: `"Poppins", sans-serif`,
                              fontWeight: 700,
                              fontSize: `${sidePx}px`,
                              color: wasi.textColor,
                              opacity: wasi.kicker.opacity,
                              marginBottom: "0.08em",
                              transform: `translate3d(${wasi.kicker.translateX * scaleFactor}px, ${wasi.kicker.translateY * scaleFactor}px, 0)`,
                              textShadow: "0 2px 6px rgba(0,0,0,0.65)",
                              willChange: "transform, opacity",
                            }}
                          >
                            {wasi.kicker.text}
                          </span>
                        )}
                        <span
                          className="text-center tracking-tight"
                          style={{
                            fontFamily: `"Poppins", sans-serif`,
                            fontWeight: 800,
                            fontSize: `${heroPx}px`,
                            lineHeight: 0.92,
                            color: wasi.heroColor,
                            opacity: wasi.hero.opacity,
                            transform: `translate3d(0, ${wasi.hero.translateY * scaleFactor}px, 0) scale(${wasi.hero.scale})`,
                            textShadow: `0 0 ${Math.round(16 * wasi.glowStrength)}px ${wasi.heroColor}88, 0 3px 10px rgba(0,0,0,0.55)`,
                            willChange: "transform, opacity",
                          }}
                        >
                          {wasi.hero.text}
                        </span>
                        {wasi.tail && (
                          <span
                            className="self-end text-right"
                            style={{
                              fontFamily: `"Poppins", sans-serif`,
                              fontWeight: 700,
                              fontSize: `${sidePx}px`,
                              color: wasi.textColor,
                              opacity: wasi.tail.opacity,
                              marginTop: "0.14em",
                              transform: `translate3d(${wasi.tail.translateX * scaleFactor}px, ${wasi.tail.translateY * scaleFactor}px, 0)`,
                              textShadow: "0 2px 6px rgba(0,0,0,0.65)",
                              willChange: "transform, opacity",
                            }}
                          >
                            {wasi.tail.text}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeCaptions.length > 0 && !lottieRaw && effectiveTemplate.wordLayout === "goa-swirl" && (
              <div
                data-testid="goa-caption-overlay"
                className="pointer-events-none absolute left-1/2 top-1/2 z-10 overflow-hidden"
                style={{ width: `${stageWidth}px`, height: `${stageHeight}px`, transform: "translate(-50%, -50%)" }}
              >
                <div
                  className="pointer-events-none absolute flex w-[92%] flex-col items-center justify-center text-center"
                  style={{ left: `${effectiveStyle.positionX}%`, top: `${effectiveStyle.positionY}%`, transform: "translate(-50%, -50%)" }}
                >
                  {activeCaptions.map((segment) => {
                    const goa = computeGoaState(segment, currentTime, effectiveTemplate, effectiveStyle);
                    const basePx = Math.max(18, Math.round(scaledFontPx * 1.12));
                    const dashLen = 420;
                    return (
                      <div key={segment.id} className="flex flex-col items-center">
                        <div className="flex flex-wrap items-baseline justify-center gap-x-[0.22em] leading-tight">
                          {goa.words.map((w, idx) => (
                            <span
                              key={`goa-${idx}`}
                              style={{
                                display: "inline-block",
                                fontFamily: w.isAccent ? `"Kaushan Script", cursive` : `"Poppins", sans-serif`,
                                fontWeight: w.isAccent ? 400 : 800,
                                fontSize: `${Math.round(basePx * (w.isAccent ? 1.16 : 1))}px`,
                                color: w.color,
                                opacity: w.opacity,
                                transform: `translate3d(0, ${w.translateY * scaleFactor}px, 0) scale(${w.scale})`,
                                textShadow: w.isAccent
                                  ? `0 0 14px ${goa.accentColor}, 0 0 26px ${goa.accentColor}77`
                                  : "0 2px 8px rgba(0,0,0,0.65)",
                                willChange: "transform, opacity",
                              }}
                            >
                              {w.text}
                            </span>
                          ))}
                        </div>
                        <svg
                          viewBox="0 0 320 48"
                          className="mt-0.5 h-auto w-[72%] max-w-[280px]"
                          fill="none"
                          style={{ filter: `drop-shadow(0 0 6px ${goa.accentColor})` }}
                        >
                          <path
                            d="M8 30 C48 2, 108 4, 118 24 C126 42, 82 44, 78 24 C74 4, 152 2, 174 24 C194 42, 148 44, 146 24 C144 4, 226 4, 246 24 C264 42, 218 44, 220 22 C222 4, 286 8, 312 22"
                            stroke={goa.accentColor}
                            strokeWidth="3.5"
                            strokeLinecap="round"
                            strokeDasharray={`2 7`}
                            opacity={Math.min(1, goa.swirlProgress * 1.2)}
                            style={{
                              clipPath: `inset(0 ${Math.round((1 - goa.swirlProgress) * 100)}% 0 0)`,
                            }}
                          />
                          <path
                            d="M8 30 C48 2, 108 4, 118 24 C126 42, 82 44, 78 24 C74 4, 152 2, 174 24 C194 42, 148 44, 146 24 C144 4, 226 4, 246 24 C264 42, 218 44, 220 22 C222 4, 286 8, 312 22"
                            stroke={goa.accentColor}
                            strokeWidth="1.5"
                            strokeLinecap="round"
                            strokeDasharray={dashLen}
                            strokeDashoffset={dashLen * (1 - goa.swirlProgress)}
                            opacity={0.3}
                          />
                        </svg>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeCaptions.length > 0 && !lottieRaw && (effectiveTemplate.wordLayout === "karachi-glow" || effectiveTemplate.wordLayout === "devin-jatho-duo") && (
              <div
                data-testid={effectiveTemplate.wordLayout === "karachi-glow" ? "karachi-caption-overlay" : "devin-jatho-caption-overlay"}
                className="pointer-events-none absolute left-1/2 top-1/2 z-10 overflow-hidden"
                style={{ width: `${stageWidth}px`, height: `${stageHeight}px`, transform: "translate(-50%, -50%)" }}
              >
                <div
                  className="pointer-events-none absolute flex w-[92%] flex-col items-center justify-center text-center"
                  style={{ left: `${effectiveStyle.positionX}%`, top: `${effectiveStyle.positionY}%`, transform: "translate(-50%, -50%)" }}
                >
                  {activeCaptions.map((segment) => {
                    const isKarachi = effectiveTemplate.wordLayout === "karachi-glow";
                    const st = computeTwoTierGlowState(segment, currentTime, effectiveTemplate, effectiveStyle);
                    const topPx = Math.max(13, Math.round(scaledFontPx * (isKarachi ? 0.56 : 0.88)));
                    const botPx = Math.max(18, Math.round(scaledFontPx * (isKarachi ? 1.12 : 1.02)));
                    return (
                      <div key={segment.id} className="flex flex-col items-center leading-tight">
                        {st.topWords.length > 0 && (
                          <div className="flex flex-wrap items-center justify-center gap-x-[0.22em]">
                            {st.topWords.map((w, idx) => (
                              <span
                                key={`top-${idx}`}
                                style={{
                                  display: "inline-block",
                                  fontFamily: `"Poppins", sans-serif`,
                                  fontWeight: isKarachi ? 600 : 800,
                                  fontSize: `${topPx}px`,
                                  letterSpacing: isKarachi ? "0.06em" : "0.01em",
                                  color: st.topColor,
                                  opacity: w.opacity,
                                  transform: `translate3d(0, ${w.translateY * scaleFactor}px, 0) scale(${w.scale})`,
                                  textShadow: `0 0 ${Math.round(14 * st.glowPulse)}px ${st.topColor}aa, 0 2px 6px rgba(0,0,0,0.6)`,
                                  willChange: "transform, opacity",
                                }}
                              >
                                {w.text}
                              </span>
                            ))}
                          </div>
                        )}
                        {st.bottomWords.length > 0 && (
                          <div className="flex flex-wrap items-center justify-center gap-x-[0.22em]">
                            {st.bottomWords.map((w, idx) => (
                              <span
                                key={`bot-${idx}`}
                                style={{
                                  display: "inline-block",
                                  fontFamily: isKarachi ? `"Libre Bodoni", Georgia, serif` : `"Poppins", sans-serif`,
                                  fontWeight: isKarachi ? 700 : 800,
                                  fontSize: `${botPx}px`,
                                  letterSpacing: isKarachi ? "0.03em" : "0.01em",
                                  color: st.bottomColor,
                                  opacity: w.opacity,
                                  transform: `translate3d(0, ${w.translateY * scaleFactor}px, 0) scale(${w.scale})`,
                                  textShadow: `0 0 ${Math.round(18 * st.glowPulse)}px ${st.bottomColor}, 0 0 ${Math.round(34 * st.glowPulse)}px ${st.bottomColor}66`,
                                  willChange: "transform, opacity",
                                }}
                              >
                                {w.text}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeCaptions.length > 0 && !lottieRaw && effectiveTemplate.wordLayout === "liquid-glass-pill" && (
              <div
                data-testid="liquid-glass-caption-overlay"
                className="pointer-events-none absolute left-1/2 top-1/2 z-10 overflow-hidden"
                style={{ width: `${stageWidth}px`, height: `${stageHeight}px`, transform: "translate(-50%, -50%)" }}
              >
                <div
                  className="pointer-events-none absolute flex w-[92%] justify-center"
                  style={{ left: `${effectiveStyle.positionX}%`, top: `${effectiveStyle.positionY}%`, transform: "translate(-50%, -50%)" }}
                >
                  {activeCaptions.map((segment) => {
                    const lg = computeLiquidGlassState(segment, currentTime, effectiveTemplate, effectiveStyle);
                    const fontPx = Math.max(16, Math.round(scaledFontPx * 0.92));
                    return (
                      <div
                        key={segment.id}
                        className="flex max-w-full flex-wrap items-center justify-center gap-x-[0.26em] rounded-[18px] border border-white/25 bg-white/15 px-5 py-2.5 backdrop-blur-md"
                        style={{
                          opacity: lg.pillOpacity,
                          transform: `scale(${lg.pillScale})`,
                          boxShadow: "0 8px 32px rgba(0,0,0,0.28), inset 0 1px 0 rgba(255,255,255,0.28)",
                          willChange: "transform, opacity",
                        }}
                      >
                        {lg.words.map((w, idx) => (
                          <span
                            key={`lg-${idx}`}
                            style={{
                              fontFamily: `"Poppins", sans-serif`,
                              fontWeight: 500,
                              fontSize: `${fontPx}px`,
                              color: lg.textColor,
                              opacity: w.brightness,
                              textShadow: w.isActive ? "0 1px 8px rgba(255,255,255,0.25)" : "none",
                              transition: "opacity 140ms ease-out",
                            }}
                          >
                            {w.text}
                          </span>
                        ))}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeCaptions.length > 0 && !lottieRaw && effectiveTemplate.wordLayout === "dynamic-editorial" && (
              <div
                data-testid="dynamic-caption-overlay"
                className="pointer-events-none absolute left-1/2 top-1/2 z-10 overflow-hidden"
                style={{ width: `${stageWidth}px`, height: `${stageHeight}px`, transform: "translate(-50%, -50%)" }}
              >
                <div
                  className="pointer-events-none absolute flex w-[92%] flex-col items-center justify-center text-center"
                  style={{ left: `${effectiveStyle.positionX}%`, top: `${effectiveStyle.positionY}%`, transform: "translate(-50%, -50%)" }}
                >
                  {activeCaptions.map((segment) => {
                    const dy = computeDynamicState(segment, currentTime, effectiveTemplate, effectiveStyle);
                    const heroPx = Math.max(22, Math.round(scaledFontPx * 1.28));
                    const serifPx = Math.max(16, Math.round(heroPx * 0.72));
                    const leadPx = Math.max(12, Math.round(heroPx * 0.42));
                    return (
                      <div key={segment.id} className="flex flex-col items-center leading-[0.95]">
                        {dy.topItalic && (
                          <span
                            style={{
                              fontFamily: `"Libre Bodoni", Georgia, serif`,
                              fontStyle: "italic",
                              fontWeight: 700,
                              fontSize: `${serifPx}px`,
                              color: dy.topItalic.color,
                              opacity: dy.topItalic.opacity,
                              transform: `translate3d(0, ${dy.topItalic.translateY * scaleFactor}px, 0)`,
                              textShadow: "0 2px 8px rgba(0,0,0,0.65)",
                            }}
                          >
                            {dy.topItalic.text}
                          </span>
                        )}
                        <div className="flex items-baseline justify-center gap-x-[0.2em]">
                          {dy.midLead && (
                            <span
                              style={{
                                fontFamily: `"Poppins", sans-serif`,
                                fontWeight: 700,
                                fontSize: `${leadPx}px`,
                                color: dy.midLead.color,
                                opacity: dy.midLead.opacity,
                                transform: `translate3d(0, ${dy.midLead.translateY * scaleFactor}px, 0)`,
                                textShadow: "0 2px 6px rgba(0,0,0,0.65)",
                              }}
                            >
                              {dy.midLead.text}
                            </span>
                          )}
                          <span
                            style={{
                              fontFamily: `"Poppins", sans-serif`,
                              fontWeight: 800,
                              fontSize: `${heroPx}px`,
                              color: dy.midHero.color,
                              opacity: dy.midHero.opacity,
                              transform: `translate3d(0, ${dy.midHero.translateY * scaleFactor}px, 0) scale(${dy.midHero.scale})`,
                              textShadow: `0 0 14px ${dy.heroColor}55, 0 2px 8px rgba(0,0,0,0.55)`,
                            }}
                          >
                            {dy.midHero.text}
                          </span>
                        </div>
                        {(dy.botLead || dy.botItalic) && (
                          <div className="-mt-0.5 flex items-baseline justify-center gap-x-[0.18em]">
                            {dy.botLead && (
                              <span
                                style={{
                                  fontFamily: `"Poppins", sans-serif`,
                                  fontWeight: 700,
                                  fontSize: `${leadPx}px`,
                                  color: dy.botLead.color,
                                  opacity: dy.botLead.opacity,
                                  transform: `translate3d(0, ${dy.botLead.translateY * scaleFactor}px, 0)`,
                                  textShadow: "0 2px 6px rgba(0,0,0,0.65)",
                                }}
                              >
                                {dy.botLead.text}
                              </span>
                            )}
                            {dy.botItalic && (
                              <span
                                style={{
                                  fontFamily: `"Libre Bodoni", Georgia, serif`,
                                  fontStyle: "italic",
                                  fontWeight: 700,
                                  fontSize: `${serifPx}px`,
                                  color: dy.botItalic.color,
                                  opacity: dy.botItalic.opacity,
                                  transform: `translate3d(0, ${dy.botItalic.translateY * scaleFactor}px, 0)`,
                                  textShadow: "0 2px 8px rgba(0,0,0,0.65)",
                                }}
                              >
                                {dy.botItalic.text}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeCaptions.length > 0 && !lottieRaw && effectiveTemplate.wordLayout === "editorial-nestled-red" && (
              <div
                data-testid="editorial-nestled-red-overlay"
                aria-label="Editorial Lockup caption overlay"
                className="pointer-events-none absolute left-1/2 top-1/2 z-10 overflow-hidden"
                style={{ width: `${stageWidth}px`, height: `${stageHeight}px`, transform: "translate(-50%, -50%)" }}
              >
                <div
                  className="pointer-events-none absolute flex max-w-[92%] flex-col items-stretch"
                  style={{ left: `${effectiveStyle.positionX}%`, top: `${effectiveStyle.positionY}%`, transform: "translate(-50%, -50%)" }}
                >
                  {activeCaptions.map((segment) => {
                    const ed = computeEditorialLockupState(segment, currentTime, effectiveTemplate, effectiveStyle);
                    const heroPx = Math.max(28, Math.round(scaledFontPx * 1.55));
                    const sidePx = Math.max(12, Math.round(heroPx * 0.31));
                    const kickerWords = ed.kicker ? ed.kicker.text.split(/\s+/).filter(Boolean) : [];
                    const tailWords = ed.tail ? ed.tail.text.split(/\s+/).filter(Boolean) : [];
                    const totalWords = kickerWords.length + 1 + tailWords.length;
                    const elapsed = Math.max(0, currentTime - segment.start);
                    const segDur = Math.max(0.6, segment.end - segment.start);
                    const step = Math.min(0.26, (segDur * 0.68) / Math.max(1, totalWords));
                    const fadeDur = 0.36;
                    const wFade = (idx: number) =>
                      Math.min(1, Math.max(0, (elapsed - idx * step) / fadeDur));
                    return (
                      <div key={segment.id} className="relative inline-flex flex-col items-stretch leading-none">
                        {kickerWords.length > 0 && (
                          <div
                            className="flex flex-wrap items-baseline gap-x-[0.22em] self-start text-left"
                            style={{
                              fontFamily: `"Poppins", sans-serif`,
                              fontWeight: 500,
                              fontSize: `${sidePx}px`,
                              color: ed.textColor,
                              marginLeft: "20%",
                              marginBottom: "-0.32em",
                              zIndex: 2,
                              textShadow: "0 1px 3px rgba(0,0,0,0.8)",
                            }}
                          >
                            {kickerWords.map((kw, idx) => (
                              <span key={`edk-${idx}`} style={{ opacity: wFade(idx) }}>
                                {kw}
                              </span>
                            ))}
                          </div>
                        )}
                        <span
                          className="text-center"
                          style={{
                            fontFamily: `"Libre Bodoni", Georgia, serif`,
                            fontWeight: 700,
                            fontSize: `${heroPx}px`,
                            lineHeight: 0.9,
                            color: ed.heroColor,
                            opacity: wFade(kickerWords.length),
                            textShadow: `1px 1px 3px #510606, 0 0 ${Math.round(12 * ed.glowPulse)}px ${ed.heroColor}88`,
                          }}
                        >
                          {ed.hero.text}
                        </span>
                        {tailWords.length > 0 && (
                          <div
                            className="flex flex-wrap items-baseline justify-end gap-x-[0.22em] self-end text-right"
                            style={{
                              fontFamily: `"Poppins", sans-serif`,
                              fontWeight: 400,
                              fontSize: `${sidePx}px`,
                              color: ed.textColor,
                              marginTop: "0.08em",
                              marginRight: "2%",
                              textShadow: "0 1px 3px rgba(0,0,0,0.8)",
                            }}
                          >
                            {tailWords.map((tw, idx) => (
                              <span
                                key={`edt-${idx}`}
                                style={{ opacity: wFade(kickerWords.length + 1 + idx) }}
                              >
                                {tw}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeCaptions.length > 0 && !lottieRaw && effectiveTemplate.wordLayout === "islamabad-circle" && (
              <div
                data-testid="islamabad-caption-overlay"
                aria-label="Islamabad caption overlay"
                className="pointer-events-none absolute left-1/2 top-1/2 z-10 overflow-hidden"
                style={{ width: `${stageWidth}px`, height: `${stageHeight}px`, transform: "translate(-50%, -50%)" }}
              >
                <div
                  className="pointer-events-none absolute flex max-w-[88%] flex-col items-start text-left"
                  style={{ left: `${effectiveStyle.positionX}%`, top: `${effectiveStyle.positionY}%`, transform: "translate(-50%, -50%)" }}
                >
                  {activeCaptions.map((segment) => {
                    const isb = computeIslamabadState(segment, currentTime, effectiveTemplate, effectiveStyle);
                    const rowPx = Math.max(20, Math.round(scaledFontPx * 1.18));
                    const scriptPx = Math.max(12, Math.round(rowPx * 0.48));
                    const dashLen = 360;
                    return (
                      <div key={segment.id} className="flex flex-col items-start leading-[0.94]">
                        {isb.upperRows.map((row, idx) => (
                          <div key={`isb-${idx}`} className="relative inline-block">
                            {idx === 0 && (
                              <svg
                                viewBox="0 0 220 68"
                                preserveAspectRatio="none"
                                className="pointer-events-none absolute -left-[10%] -top-[14%] h-[128%] w-[120%]"
                                fill="none"
                              >
                                <path
                                  d="M18 36 C12 10, 198 6, 208 32 C216 56, 30 62, 12 40 C6 28, 70 10, 148 14"
                                  stroke={isb.circleColor}
                                  strokeWidth="3.5"
                                  strokeLinecap="round"
                                  strokeDasharray={dashLen}
                                  strokeDashoffset={dashLen * (1 - isb.circleProgress)}
                                  style={{ filter: `drop-shadow(0 0 6px ${isb.circleColor}88)` }}
                                />
                              </svg>
                            )}
                            <span
                              style={{
                                display: "inline-block",
                                fontFamily: `"Bebas Neue", sans-serif`,
                                fontWeight: 700,
                                fontSize: `${rowPx}px`,
                                letterSpacing: "0.03em",
                                color: row.color,
                                opacity: row.opacity,
                                transform: `translate3d(${row.translateX * scaleFactor}px, ${row.translateY * scaleFactor}px, 0) scale(${row.scale}) skewX(-10deg)`,
                                textShadow: "0 2px 10px rgba(0,0,0,0.7)",
                                willChange: "transform, opacity",
                              }}
                            >
                              {row.text}
                            </span>
                          </div>
                        ))}
                        {isb.scriptTail && (
                          <span
                            style={{
                              display: "inline-block",
                              fontFamily: `"Kaushan Script", cursive`,
                              fontWeight: 400,
                              fontSize: `${scriptPx}px`,
                              lineHeight: 1.15,
                              color: isb.scriptTail.color,
                              opacity: isb.scriptTail.opacity,
                              marginTop: "0.22em",
                              transform: `translate3d(0, ${isb.scriptTail.translateY * scaleFactor}px, 0)`,
                              textShadow: "0 2px 6px rgba(0,0,0,0.7)",
                            }}
                          >
                            {isb.scriptTail.text}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeCaptions.length > 0 && !lottieRaw && effectiveTemplate.wordLayout === "spotlight-punch" && (
              <div
                data-testid="spotlight-punch-overlay"
                aria-label="Spotlight Punch caption overlay"
                className="pointer-events-none absolute left-1/2 top-1/2 z-10 overflow-hidden"
                style={{ width: `${stageWidth}px`, height: `${stageHeight}px`, transform: "translate(-50%, -50%)" }}
              >
                <div
                  className="pointer-events-none absolute flex w-[92%] flex-col items-center justify-center text-center"
                  style={{ left: `${effectiveStyle.positionX}%`, top: `${effectiveStyle.positionY}%`, transform: "translate(-50%, -50%)" }}
                >
                  {activeCaptions.flatMap((segment) => {
                    const rows = computeSpotlightRows(segment, currentTime, effectiveTemplate, effectiveStyle);
                    const smallPx = Math.max(12, Math.round(scaledFontPx * 0.68));
                    const heroPx = Math.max(22, Math.round(smallPx * 1.9));
                    return rows.map((row, rIdx) => (
                      <div key={`${segment.id}-sp-${rIdx}`} className="flex flex-wrap items-baseline justify-center gap-x-[0.3em] leading-[1.02]">
                        {row.map((w, wIdx) => (
                          <span
                            key={`sp-${rIdx}-${wIdx}`}
                            style={{
                              display: "inline-block",
                              fontFamily: `"Poppins", sans-serif`,
                              fontWeight: w.isHero ? 800 : 700,
                              fontSize: `${w.isHero ? heroPx : smallPx}px`,
                              color: w.color,
                              opacity: w.opacity,
                              transform: `translate3d(0, ${w.translateY * scaleFactor}px, 0) scale(${w.scale})`,
                              textShadow: w.isHero
                                ? "0 3px 12px rgba(0,0,0,0.65), 0 0 12px rgba(255,255,255,0.28)"
                                : "0 2px 6px rgba(0,0,0,0.65)",
                              willChange: "transform, opacity",
                            }}
                          >
                            {w.text}
                          </span>
                        ))}
                      </div>
                    ));
                  })}
                </div>
              </div>
            )}

            {activeCaptions.length > 0 && !lottieRaw && effectiveTemplate.wordLayout === "gfxm-orange" && (
              <div
                data-testid="gfxm-caption-overlay"
                aria-label="GFXM caption overlay"
                className="pointer-events-none absolute left-1/2 top-1/2 z-10 overflow-hidden"
                style={{ width: `${stageWidth}px`, height: `${stageHeight}px`, transform: "translate(-50%, -50%)" }}
              >
                <div
                  className="pointer-events-none absolute flex w-[94%] flex-col items-center justify-center text-center"
                  style={{ left: `${effectiveStyle.positionX}%`, top: `${effectiveStyle.positionY}%`, transform: "translate(-50%, -50%)" }}
                >
                  {activeCaptions.map((segment) => {
                    const words = segment.text.trim().split(/\s+/).filter(Boolean);
                    // Put the big 2 words BEHIND, and the remaining small white serif text IN FRONT
                    let midText = "";
                    let bgWords: string[] = [];
                    if (words.length <= 2) {
                      bgWords = words.map((w) => w.toUpperCase());
                    } else if (words.length === 3) {
                      midText = words[0];
                      bgWords = words.slice(1).map((w) => w.toUpperCase());
                    } else {
                      midText = words.slice(0, words.length - 2).join(" ");
                      bgWords = words.slice(words.length - 2).map((w) => w.toUpperCase());
                    }
                    const heroPx = Math.max(32, Math.round(scaledFontPx * 1.65));
                    const midPx = Math.max(14, Math.round(heroPx * 0.3));
                    const elapsed = Math.max(0, currentTime - segment.start);
                    // 1. Small white text fades in FIRST
                    const smallFade = Math.min(1, elapsed / 0.45);
                    // 2. Behind it, two big orange words rise UP one after another
                    const bgWord1P = Math.min(1, Math.max(0, (elapsed - 0.25) / 0.52));
                    const bgWord2P = Math.min(1, Math.max(0, (elapsed - 0.4) / 0.52));
                    const bgEased1 = 1 - Math.pow(1 - bgWord1P, 3);
                    const bgEased2 = 1 - Math.pow(1 - bgWord2P, 3);
                    const orangeColor = effectiveStyle.activeWordColor || "#F97316";
                    return (
                      <div key={segment.id} className="relative inline-flex items-center justify-center px-2">
                        <div className="relative z-0 flex items-center justify-center gap-x-[0.16em]">
                          {bgWords.map((bw, idx) => {
                            const wp = idx === 0 ? bgWord1P : bgWord2P;
                            const we = idx === 0 ? bgEased1 : bgEased2;
                            return (
                              <span
                                key={`gfxm-bg-${idx}`}
                                style={{
                                  display: "inline-block",
                                  fontFamily: `"Bebas Neue", sans-serif`,
                                  fontWeight: 700,
                                  fontSize: `${heroPx}px`,
                                  lineHeight: 0.88,
                                  letterSpacing: "0.015em",
                                  background: `linear-gradient(180deg, #FFB703 0%, ${orangeColor} 58%, #C2410C 100%)`,
                                  WebkitBackgroundClip: "text",
                                  backgroundClip: "text",
                                  color: "transparent",
                                  opacity: wp,
                                  transform: `translate3d(0, ${(1 - we) * 32 * scaleFactor}px, 0)`,
                                  filter: "drop-shadow(0 4px 12px rgba(0,0,0,0.6))",
                                  whiteSpace: "nowrap",
                                  willChange: "transform, opacity",
                                }}
                              >
                                {bw}
                              </span>
                            );
                          })}
                        </div>
                        {midText && (
                          <span
                            className="absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2"
                            style={{
                              fontFamily: `"Libre Bodoni", Georgia, serif`,
                              fontStyle: "italic",
                              fontWeight: 700,
                              fontSize: `${midPx}px`,
                              color: effectiveStyle.color || "#FFFFFF",
                              opacity: smallFade,
                              textShadow: "0 2px 10px rgba(0,0,0,0.95), 0 0 14px rgba(0,0,0,0.8)",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {midText}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeCaptions.length > 0 && !lottieRaw && effectiveTemplate.wordLayout === "ij-cream" && (
              <div
                data-testid="ij-caption-overlay"
                aria-label="IJ Template caption overlay"
                className="pointer-events-none absolute left-1/2 top-1/2 z-10 overflow-hidden"
                style={{ width: `${stageWidth}px`, height: `${stageHeight}px`, transform: "translate(-50%, -50%)" }}
              >
                <div
                  className="pointer-events-none absolute flex w-[92%] flex-col items-center justify-center"
                  style={{ left: `${effectiveStyle.positionX}%`, top: `${effectiveStyle.positionY}%`, transform: "translate(-50%, -50%)" }}
                >
                  {activeCaptions.map((segment) => {
                    const words = segment.text.trim().split(/\s+/).filter(Boolean);
                    const topCount = words.length <= 2 ? 1 : Math.min(3, Math.ceil(words.length / 2));
                    const topWords = words.slice(0, topCount).map((w) => w.toUpperCase());
                    const botWords = words.slice(topCount).map((w) => w.toUpperCase());
                    const topPx = Math.max(12, Math.round(scaledFontPx * 0.56));
                    const botPx = Math.max(20, Math.round(scaledFontPx * 1.15));
                    const elapsed = Math.max(0, currentTime - segment.start);
                    const segDur = Math.max(0.6, segment.end - segment.start);
                    const perWordStep = Math.min(0.28, (segDur * 0.65) / Math.max(1, words.length));
                    const fadeDur = 0.36;
                    const cream = effectiveStyle.color || "#EAE3CA";
                    const wordOpacity = (globalIdx: number) =>
                      Math.min(1, Math.max(0, (elapsed - globalIdx * perWordStep) / fadeDur));
                    return (
                      <div
                        key={segment.id}
                        className="inline-flex flex-col items-stretch leading-none"
                        style={{
                          WebkitFontSmoothing: "antialiased",
                          textRendering: "geometricPrecision",
                        }}
                      >
                        <div
                          className="flex w-full items-center justify-between gap-3"
                          style={{
                            fontFamily: `"Poppins", sans-serif`,
                            fontWeight: 600,
                            fontSize: `${topPx}px`,
                            letterSpacing: "0.06em",
                            color: cream,
                            marginBottom: "0.16em",
                            textShadow: "0 1px 2px rgba(0,0,0,0.5)",
                          }}
                        >
                          {topWords.map((tw, idx) => (
                            <span key={`ijt-${idx}`} style={{ opacity: wordOpacity(idx) }}>
                              {tw}
                            </span>
                          ))}
                        </div>
                        {botWords.length > 0 && (
                          <div
                            className="flex items-center justify-center gap-x-[0.22em] whitespace-nowrap"
                            style={{
                              fontFamily: `"Poppins", sans-serif`,
                              fontWeight: 800,
                              fontSize: `${botPx}px`,
                              letterSpacing: "0.01em",
                              lineHeight: 0.94,
                              color: cream,
                              textShadow: "0 1px 2px rgba(0,0,0,0.55)",
                            }}
                          >
                            {botWords.map((bw, idx) => (
                              <span key={`ijb-${idx}`} style={{ opacity: wordOpacity(topCount + idx) }}>
                                {bw}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeCaptions.length > 0 && !lottieRaw && effectiveTemplate.wordLayout === "usman-script" && (
              <div
                data-testid="usman-caption-overlay"
                aria-label="Usman caption overlay"
                className="pointer-events-none absolute left-1/2 top-1/2 z-10 overflow-hidden"
                style={{ width: `${stageWidth}px`, height: `${stageHeight}px`, transform: "translate(-50%, -50%)" }}
              >
                <div
                  className="pointer-events-none absolute flex w-[92%] flex-col items-center justify-center text-center"
                  style={{ left: `${effectiveStyle.positionX}%`, top: `${effectiveStyle.positionY}%`, transform: "translate(-50%, -50%)" }}
                >
                  {activeCaptions.map((segment) => {
                    const words = segment.text.trim().split(/\s+/).filter(Boolean);
                    const topCount = words.length <= 2 ? 0 : Math.min(3, Math.ceil(words.length / 2));
                    const topLine = topCount > 0 ? words.slice(0, topCount).join(" ") : "";
                    const mainLine = words.slice(topCount).join(" ");
                    const mainPx = Math.max(22, Math.round(scaledFontPx * 1.18));
                    const topPx = Math.max(13, Math.round(mainPx * 0.56));
                    const elapsed = Math.max(0, currentTime - segment.start);
                    const p = Math.min(1, elapsed / 0.55);
                    const eased = 1 - Math.pow(1 - p, 3);
                    const accent = effectiveStyle.activeWordColor || "#FF5A36";
                    const ink = effectiveStyle.color || "#234E52";
                    return (
                      <div
                        key={segment.id}
                        className="inline-flex flex-col items-center rounded-[12px] px-5 py-2.5 leading-tight"
                        style={{
                          background: effectiveStyle.background ? "rgba(250, 246, 240, 0.94)" : "transparent",
                          boxShadow: effectiveStyle.background ? "0 8px 24px rgba(0,0,0,0.28)" : "none",
                        }}
                      >
                        {topLine && (
                          <span
                            style={{
                              fontFamily: `"Caveat", "Kaushan Script", cursive`,
                              fontWeight: 700,
                              fontSize: `${Math.round(topPx * 1.18)}px`,
                              color: ink,
                              opacity: p,
                              transform: `translate3d(0, ${(1 - eased) * -8 * scaleFactor}px, 0)`,
                            }}
                          >
                            {topLine}
                          </span>
                        )}
                        <span
                          style={{
                            fontFamily: `"Caveat", "Kaushan Script", cursive`,
                            fontWeight: 700,
                            fontSize: `${Math.round(mainPx * 1.24)}px`,
                            lineHeight: 0.9,
                            color: ink,
                            opacity: p,
                            transform: `translate3d(0, ${(1 - eased) * 14 * scaleFactor}px, 0)`,
                          }}
                        >
                          {mainLine}
                        </span>
                        <svg viewBox="0 0 240 16" className="mt-0.5 h-3 w-[82%] max-w-[260px]" fill="none">
                          <path
                            d="M4 11 C72 2, 168 2, 236 9"
                            stroke={accent}
                            strokeWidth="4.5"
                            strokeLinecap="round"
                            strokeDasharray={240}
                            strokeDashoffset={240 * (1 - eased)}
                          />
                        </svg>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeCaptions.length > 0 && !lottieRaw && effectiveTemplate.wordLayout !== "bottom-scatter" && effectiveTemplate.wordLayout !== "kathmandu-stack" && effectiveTemplate.wordLayout !== "muzaffargarh-duo" && effectiveTemplate.wordLayout !== "mr-beast-pop" && effectiveTemplate.wordLayout !== "black-punch-slam" && effectiveTemplate.wordLayout !== "tabahi-slam" && effectiveTemplate.wordLayout !== "wasi-editorial" && effectiveTemplate.wordLayout !== "goa-swirl" && effectiveTemplate.wordLayout !== "karachi-glow" && effectiveTemplate.wordLayout !== "liquid-glass-pill" && effectiveTemplate.wordLayout !== "dynamic-editorial" && effectiveTemplate.wordLayout !== "devin-jatho-duo" && effectiveTemplate.wordLayout !== "editorial-nestled-red" && effectiveTemplate.wordLayout !== "islamabad-circle" && effectiveTemplate.wordLayout !== "spotlight-punch" && effectiveTemplate.wordLayout !== "gfxm-orange" && effectiveTemplate.wordLayout !== "ij-cream" && effectiveTemplate.wordLayout !== "usman-script" && (
              <div
                className="pointer-events-none absolute left-1/2 top-1/2 z-10"
                style={{
                  width: `${stageWidth}px`,
                  height: `${stageHeight}px`,
                  transform: "translate(-50%, -50%)",
                }}
              >
                <div
                  data-testid="live-caption-overlay"
                  style={{
                    left: `${effectiveStyle.positionX}%`,
                    top: `${effectiveStyle.positionY}%`,
                    transform: "translate(-50%, -50%)",
                    width: `${liveCaptionWidth}%`,
                    textAlign,
                  }}
                  className="pointer-events-none absolute z-10 flex flex-col items-center gap-1"
                >
                  {activeCaptions.map((segment) => {
                    const frame = computePreviewFrameState(segment, currentTime, effectiveTemplate, effectiveStyle);
                    return (
                      <div
                        key={segment.id}
                        dir={effectiveStyle.rtl ? "rtl" : "ltr"}
                        style={{
                        fontFamily: `"${effectiveStyle.fontFamily}", "Poppins", "Noto Sans", "Noto Sans Devanagari", "Noto Sans Arabic", sans-serif`,
                        fontSize: `${scaledFontPx}px`,
                        fontWeight: effectiveStyle.bold ? 700 : 400,
                        fontStyle: effectiveStyle.italic ? "italic" : "normal",
                        letterSpacing: effectiveTemplate.letterSpacing ? `${effectiveTemplate.letterSpacing}px` : undefined,
                        lineHeight: 1.25,
                        opacity: frame.containerOpacity,
                        transform: `translateY(${frame.containerTranslateY}px)`,
                        backgroundColor: effectiveStyle.background
                          ? hexToRgba(effectiveStyle.backgroundColor, effectiveStyle.backgroundOpacity)
                          : "transparent",
                        padding: effectiveStyle.background
                          ? `${scaledPaddingY}px ${scaledPaddingX}px`
                          : "0px 4px",
                        borderRadius: effectiveStyle.background ? `${effectiveTemplate.boxRadius}px` : "0px",
                        textShadow: outlineShadow,
                        maxWidth: "100%",
                        }}
                      >
                        {frame.lines.map((line, lIdx) => (
                          <div key={lIdx} className="flex flex-wrap justify-center gap-x-[0.28em]">
                            {line.words.map((w, wIdx) => (
                              <span
                                key={`${lIdx}-${wIdx}`}
                                style={{
                                  display: "inline-block",
                                  color: w.color,
                                  opacity: w.opacity,
                                  transform: `translate(${w.translateX}px, ${w.translateY}px) scale(${w.scale})`,
                                  backgroundColor: w.pillBackground,
                                  padding: w.pillBackground ? "0.05em 0.28em" : undefined,
                                  borderRadius: w.pillBackground ? "6px" : undefined,
                                  borderBottom:
                                    w.underlineProgress > 0
                                      ? `3px solid ${captionStyle.activeWordColor}`
                                      : undefined,
                                  transition: "transform 60ms linear, color 60ms linear",
                                }}
                              >
                                {w.text}
                              </span>
                            ))}
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="grid h-full place-items-center text-sm text-slate-400">
            Upload a video or audio file to preview
          </div>
        )}
      </div>

      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs  ">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={togglePlay}
            disabled={!file}
            aria-label={playing ? "Pause" : "Play"}
            className="grid h-7 w-7 place-items-center rounded-lg bg-emerald-500 text-slate-950 disabled:opacity-40"
          >
            {playing ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <button
            type="button"
            onClick={toggleMute}
            disabled={!file}
            aria-label={muted ? "Unmute" : "Mute"}
            className="grid h-7 w-7 place-items-center rounded-lg border border-slate-200  disabled:opacity-40"
          >
            {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
          </button>
          <span className="font-mono text-[11px] text-slate-600 ">
            {formatClock(currentTime)} / {formatClock(duration)}
          </span>
        </div>
        <button
          type="button"
          onClick={toggleFullscreen}
          disabled={!file}
          aria-label="Fullscreen"
          className="grid h-7 w-7 place-items-center rounded-lg border border-slate-200  disabled:opacity-40"
        >
          <Maximize2 size={14} />
        </button>
      </div>
    </div>
  );
}

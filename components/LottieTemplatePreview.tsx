"use client";

import { useEffect, useRef, useState } from "react";
import type { CaptionStyle } from "@/lib/captions/types";
import { cloneLottieWithCaption } from "@/lib/templates/lottieText";
import { DEFAULT_CAPTION_STYLE } from "@/lib/captions/types";
import { computeViralCaptionLayout } from "@/lib/templates/viralCaptionRenderer";
import { ensureLockupFontsLoaded } from "@/lib/templates/fonts";

interface LottieTemplatePreviewProps {
  raw: unknown;
  text?: string;
  frameSeconds?: number;
  className?: string;
  loop?: boolean;
  captionStyle?: CaptionStyle;
  templateFontSize?: number;
  fixedText?: boolean;
  templateFontFamily?: string;
  thumbnail?: boolean;
  layoutMode?: string;
}

export default function LottieTemplatePreview({
  raw,
  text,
  frameSeconds,
  className,
  loop = true,
  captionStyle,
  templateFontSize = 37,
  fixedText = false,
  templateFontFamily = "Poppins",
  thumbnail = false,
  layoutMode,
}: LottieTemplatePreviewProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const animationRef = useRef<any>(null);
  const [boxSize, setBoxSize] = useState({ width: 0, height: 0 });
  const rawData = raw as any;
  const dynamicLayout =
    !fixedText &&
    Array.isArray(rawData?.layers) &&
    rawData.layers.some((layer: any) => layer?.ty === 5 && String(layer?.nm || "").trim() === "Content");

  useEffect(() => {
    void ensureLockupFontsLoaded();
  }, []);

  useEffect(() => {
    if (!dynamicLayout) return;
    const host = hostRef.current;
    if (!host) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) setBoxSize({ width: rect.width, height: rect.height });
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, [dynamicLayout]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || dynamicLayout) return;

    let animation: any = null;
    let cancelled = false;

    void import("lottie-web").then(({ default: lottie }) => {
      if (cancelled || !host) return;
      host.replaceChildren();
      const data = cloneLottieWithCaption(
        raw,
        text ?? "",
        captionStyle,
        templateFontSize,
        !fixedText
      ) as any;
      animation = lottie.loadAnimation({
        container: host,
        renderer: "svg",
        loop,
        autoplay: frameSeconds === undefined,
        animationData: data,
        rendererSettings: {
          preserveAspectRatio: "xMidYMid meet",
          progressiveLoad: false,
        },
      });
      if (frameSeconds !== undefined) {
        const frame = Math.max(
          Number(data.ip) || 0,
          Math.min(Number(data.op) || 0, (Number(data.ip) || 0) + frameSeconds * (Number(data.fr) || 60))
        );
        animation.goToAndStop(frame, true);
      }
      animationRef.current = animation;
    });

    return () => {
      cancelled = true;
      animation?.destroy();
    };
  }, [raw, text, loop, captionStyle, templateFontSize, fixedText, dynamicLayout, templateFontFamily]);

  useEffect(() => {
    const animation = animationRef.current;
    const data = raw as any;
    if (!animation || frameSeconds === undefined || dynamicLayout) return;
    const frame = Math.max(
      Number(data?.ip) || 0,
      Math.min(Number(data?.op) || 0, (Number(data?.ip) || 0) + frameSeconds * (Number(data?.fr) || 60))
    );
    animation.goToAndStop(frame, true);
  }, [frameSeconds, raw, dynamicLayout]);

  if (dynamicLayout) {
    const fw = boxSize.width > 0 ? boxSize.width : thumbnail ? 160 : 545;
    const fh = boxSize.height > 0 ? boxSize.height : thumbnail ? 90 : 959;
    const styleForLayout: CaptionStyle = thumbnail
      ? { ...(captionStyle ?? DEFAULT_CAPTION_STYLE), positionX: 50, positionY: 50 }
      : (captionStyle ?? DEFAULT_CAPTION_STYLE);

    const layout = computeViralCaptionLayout(
      raw,
      text ?? "",
      frameSeconds ?? (thumbnail ? 0 : 1.6),
      styleForLayout,
      templateFontSize,
      templateFontFamily,
      { frameWidth: fw, frameHeight: fh, layoutMode }
    );

    return (
      <div
        ref={hostRef}
        className={className}
        aria-label="Animated caption preview"
        style={{ position: "relative", overflow: "hidden", pointerEvents: "none" }}
      >
        {layout.layers.map((layer, index) => (
          <span
            key={`${layer.role}-${index}`}
            aria-label={layer.text}
            style={{
              position: "absolute",
              left: `${(layer.left / layout.width) * 100}%`,
              top: `${(layer.top / layout.height) * 100}%`,
              width: `${((layer.right - layer.left) / layout.width) * 100}%`,
              textAlign:
                layer.role === "lead"
                  ? (captionStyle?.kickerAlignment ?? "left")
                  : layer.role === "headline"
                    ? (captionStyle?.headlineAlignment ?? "center")
                    : (captionStyle?.tailAlignment ?? "right"),
              whiteSpace: "nowrap",
              lineHeight: 1.05,
              fontFamily: `"${layer.fontFamily}", ${layer.role === "headline" ? "Georgia, serif" : "Arial, sans-serif"}`,
              fontWeight: layer.fontWeight,
              fontSize: `${layer.fontSize}px`,
              color: layer.color,
              opacity: layer.opacity,
              textShadow: layer.shadow === "headline"
                ? `1px 1px 3px #510606, 0 0 7px ${layer.color}`
                : "0 1px 3px rgba(0,0,0,0.65)",
            }}
          >
            {layer.text}
          </span>
        ))}
      </div>
    );
  }

  return <div ref={hostRef} className={className} aria-label="Extraordinary animated caption preview" />;
}

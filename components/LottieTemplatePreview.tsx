"use client";

import { useEffect, useRef, useState } from "react";
import type { CaptionStyle } from "@/lib/captions/types";
import { cloneLottieWithCaption } from "@/lib/templates/lottieText";
import { DEFAULT_CAPTION_STYLE } from "@/lib/captions/types";
import { computeViralCaptionLayout } from "@/lib/templates/viralCaptionRenderer";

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
    const layout = computeViralCaptionLayout(
      raw,
      text ?? "",
      frameSeconds ?? 1.6,
      captionStyle ?? DEFAULT_CAPTION_STYLE,
      templateFontSize,
      templateFontFamily
    );
    const baseScale = boxSize.width > 0 && boxSize.height > 0
      ? Math.min(boxSize.width / layout.width, boxSize.height / layout.height)
      : 0;
    const scale = thumbnail ? baseScale * 2.35 : baseScale;
    const displayWidth = layout.width * scale;
    const displayHeight = layout.height * scale;
    return (
      <div
        ref={hostRef}
        className={className}
        aria-label="Animated caption preview"
        style={{ position: "relative", overflow: "hidden", pointerEvents: "none" }}
      >
        <div
          style={{
            position: "absolute",
            width: `${displayWidth}px`,
            height: `${displayHeight}px`,
            left: "50%",
            top: thumbnail ? "66%" : "50%",
            transform: thumbnail ? "translate(-50%, -66%)" : "translate(-50%, -50%)",
          }}
        >
          {layout.layers.map((layer, index) => (
            <span
              key={`${layer.role}-${index}`}
              aria-label={layer.text}
              style={{
                position: "absolute",
                left: `${(layer.x / layout.width) * 100}%`,
                top: `${(layer.y / layout.height) * 100}%`,
                transform: "translate(-50%, -50%)",
                whiteSpace: "nowrap",
                fontFamily: `"${layer.fontFamily}", ${layer.role === "headline" ? "Georgia, serif" : "Arial, sans-serif"}`,
                fontWeight: layer.fontWeight,
                fontSize: `${layer.fontSize * scale}px`,
                color: layer.color,
                opacity: layer.opacity,
                textShadow: layer.shadow === "headline"
                  ? `1px 1px 3px #510606, 0 0 7px ${layer.color}`
                  : undefined,
              }}
            >
              {layer.text}
            </span>
          ))}
        </div>
      </div>
    );
  }

  return <div ref={hostRef} className={className} aria-label="Extraordinary animated caption preview" />;
}

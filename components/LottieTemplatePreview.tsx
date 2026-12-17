"use client";

import { useEffect, useRef } from "react";
import type { CaptionStyle } from "@/lib/captions/types";
import { cloneLottieWithCaption } from "@/lib/templates/lottieText";

interface LottieTemplatePreviewProps {
  raw: unknown;
  text?: string;
  frameSeconds?: number;
  className?: string;
  loop?: boolean;
  captionStyle?: CaptionStyle;
  templateFontSize?: number;
  fixedText?: boolean;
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
}: LottieTemplatePreviewProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const animationRef = useRef<any>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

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
  }, [raw, text, loop, captionStyle, templateFontSize, fixedText]);

  useEffect(() => {
    const animation = animationRef.current;
    const data = raw as any;
    if (!animation || frameSeconds === undefined) return;
    const frame = Math.max(
      Number(data?.ip) || 0,
      Math.min(Number(data?.op) || 0, (Number(data?.ip) || 0) + frameSeconds * (Number(data?.fr) || 60))
    );
    animation.goToAndStop(frame, true);
  }, [frameSeconds, raw]);

  return <div ref={hostRef} className={className} aria-label="Extraordinary animated caption preview" />;
}

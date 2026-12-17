"use client";

import { useEffect, useRef } from "react";

interface LottieTemplatePreviewProps {
  raw: unknown;
  text?: string;
  frameSeconds?: number;
  className?: string;
  loop?: boolean;
}

function cloneWithCaption(raw: unknown, text?: string): unknown {
  if (!text) return raw;
  const cloned = JSON.parse(JSON.stringify(raw));
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!cloned || !Array.isArray(cloned.layers)) return cloned;

  const textLayers = cloned.layers.filter((layer: { ty?: number }) => layer?.ty === 5);
  textLayers.forEach((layer: any, index: number) => {
    const source = layer?.t?.d?.k?.[0]?.s;
    if (!source) return;
    if (textLayers.length === 1) {
      source.t = text;
    } else if (words.length <= textLayers.length) {
      source.t = words[index] ?? "";
    } else {
      const chunkSize = Math.ceil(words.length / textLayers.length);
      source.t = words.slice(index * chunkSize, (index + 1) * chunkSize).join(" ");
    }
  });
  return cloned;
}

export default function LottieTemplatePreview({
  raw,
  text,
  frameSeconds,
  className,
  loop = true,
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
      const data = cloneWithCaption(raw, text) as any;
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
  }, [raw, text, loop]);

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

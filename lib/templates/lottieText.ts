import type { CaptionStyle } from "@/lib/captions/types";

export function hexToLottieRgb(hex: string): [number, number, number] {
  const value = hex.replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/i.test(value)) return [1, 1, 1];
  return [
    parseInt(value.slice(0, 2), 16) / 255,
    parseInt(value.slice(2, 4), 16) / 255,
    parseInt(value.slice(4, 6), 16) / 255,
  ];
}

function logicalTextLayers(layers: any[]): any[] {
  return layers.filter((layer) =>
    layer?.ty === 5 &&
    !/shadow|glow|blur/i.test(String(layer?.nm || ""))
  );
}

export function distributeCaptionWords(words: string[], layerCount: number): string[] {
  if (!words.length) return Array.from({ length: layerCount }, () => "");
  if (layerCount === 1) return [words.join(" ")];

  if (words.length <= layerCount) {
    return Array.from({ length: layerCount }, (_, index) => words[index] ?? "");
  }

  const counts = [1, 1, 1, 1, 1];
  let remaining = words.length - counts.length;

  // Keep the large "Content" emphasis dominant, then spread overflow evenly
  // across the three short-word groups instead of clipping or enlarging the canvas.
  const contentTarget = Math.max(1, Math.ceil(words.length * 0.35));
  const extraContent = Math.min(remaining, contentTarget - 1);
  counts[1] += extraContent;
  remaining -= extraContent;

  let index = 2;
  while (remaining > 0) {
    counts[index] += 1;
    remaining--;
    index++;
    if (index >= counts.length) index = 2;
  }

  const groups: string[] = [];
  let cursor = 0;
  for (const count of counts) {
    groups.push(words.slice(cursor, cursor + count).join(" "));
    cursor += count;
  }
  return groups;
}

export function cloneLottieWithCaption(
  raw: unknown,
  text: string,
  style?: CaptionStyle,
  templateFontSize = 37,
  replaceText = true
): unknown {
  const cloned = JSON.parse(JSON.stringify(raw));
  if (!cloned || !Array.isArray(cloned.layers)) return cloned;

  const words = replaceText ? text.trim().split(/\s+/).filter(Boolean) : [];
  const allTextLayers = cloned.layers.filter((layer: any) => layer?.ty === 5);
  const logicalLayers = logicalTextLayers(allTextLayers);
  const duplicateLayers = allTextLayers.filter((layer: any) =>
    /shadow|glow|blur/i.test(String(layer?.nm || ""))
  );
  const textLayers = [...logicalLayers, ...duplicateLayers];
  const suppliedTextLayerCount = logicalLayers.length;
  const distributed = distributeCaptionWords(words, suppliedTextLayerCount);

  textLayers.forEach((layer: any) => {
    const source = layer?.t?.d?.k?.[0]?.s;
    if (!source) return;
    const originalText = String(source.t || "");

    const name = String(layer?.nm || "");
    const shadowOrGlow = /shadow|glow|blur/i.test(name);
    const logicalIndex = logicalLayers.findIndex((logical) =>
      !shadowOrGlow &&
      String(logical.nm || "") === name
    );

    if (shadowOrGlow) {
      const matchName = name.replace(/\s*(shadow|glow|blur)[^]*$/i, "").trim();
      const match = logicalLayers.find((logical) =>
        String(logical.nm || "").trim().startsWith(matchName)
      );
      if (match) {
        const matchSource = match.t?.d?.k?.[0]?.s;
        if (matchSource?.t) source.t = matchSource.t;
      }
    } else if (replaceText) {
      let replacement = source.t;
      if (suppliedTextLayerCount === 5) {
        replacement = distributed[logicalIndex] ?? "";
      } else {
        replacement = distributed[logicalIndex] ?? "";
      }
      source.t = replacement;
    }

    if (style) {
      const fontScale = Math.max(0.65, Math.min(1.8, style.fontSize / templateFontSize));
      const replacementLength = String(source.t || "").length;
      const fitScale = originalText
        ? Math.max(0.58, Math.min(1, Math.sqrt(originalText.length / Math.max(1, replacementLength))))
        : 1;
      source.s = Math.max(8, Number(source.s || templateFontSize) * fontScale * fitScale);

      const isAccent = /content/i.test(name) && !/shadow|glow|blur/i.test(name);
      const color = hexToLottieRgb(isAccent ? style.activeWordColor : style.color);
      source.fc = color;

      if (/glow/i.test(name)) source.fc = hexToLottieRgb(style.activeWordColor);
      if (/shadow|blur/i.test(name)) source.fc = [0, 0, 0];
    }
  });

  return cloned;
}

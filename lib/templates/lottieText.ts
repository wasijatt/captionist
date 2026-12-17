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

function wordsForLayer(words: string[], layerIndex: number, layerCount: number): string {
  if (!words.length) return "";
  if (layerCount === 1) return words.join(" ");

  // The supplied Extraordinary design has separate, deliberately positioned
  // groups ("Creat", "Content", "for", "viral", "reels"). Keep that layout.
  if (layerCount > 1 && words.length === 1) {
    const logical = logicalTextLayersFromAllCount(layerCount);
    if (logical === 5) {
      if (layerIndex === 0) return words[0];
      return "";
    }
  }

  if (words.length <= layerCount) return words[layerIndex] ?? "";

  const chunkSize = Math.ceil(words.length / layerCount);
  return words.slice(layerIndex * chunkSize, (layerIndex + 1) * chunkSize).join(" ");
}

function logicalTextLayersFromAllCount(count: number): number {
  return count;
}

export function cloneLottieWithCaption(
  raw: unknown,
  text: string,
  style?: CaptionStyle,
  templateFontSize = 37
): unknown {
  const cloned = JSON.parse(JSON.stringify(raw));
  if (!cloned || !Array.isArray(cloned.layers)) return cloned;

  const words = text.trim().split(/\s+/).filter(Boolean);
  const allTextLayers = cloned.layers.filter((layer: any) => layer?.ty === 5);
  const logicalLayers = logicalTextLayers(allTextLayers);
  const duplicateLayers = allTextLayers.filter((layer: any) =>
    /shadow|glow|blur/i.test(String(layer?.nm || ""))
  );
  const textLayers = [...logicalLayers, ...duplicateLayers];
  const suppliedTextLayerCount = logicalLayers.length;

  textLayers.forEach((layer: any) => {
    const source = layer?.t?.d?.k?.[0]?.s;
    if (!source) return;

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
    } else {
      let replacement = source.t;
      if (suppliedTextLayerCount === 5) {
        if (logicalIndex === 0) replacement = words[0] ?? "";
        else if (logicalIndex === 1) replacement = words.slice(1, 3).join(" ") || "";
        else if (logicalIndex === 2) replacement = words[3] ?? "";
        else if (logicalIndex === 3) replacement = words[4] ?? "";
        else if (logicalIndex === 4) replacement = words.slice(5).join(" ") || "";
      } else {
        replacement = wordsForLayer(words, logicalIndex, suppliedTextLayerCount);
      }
      source.t = replacement;
    }

    if (style) {
      const fontScale = Math.max(0.65, Math.min(1.8, style.fontSize / templateFontSize));
      source.s = Math.max(8, Number(source.s || templateFontSize) * fontScale);

      const isAccent = /content/i.test(name) && !/shadow|glow|blur/i.test(name);
      const color = hexToLottieRgb(isAccent ? style.activeWordColor : style.color);
      source.fc = color;

      if (/glow/i.test(name)) source.fc = hexToLottieRgb(style.activeWordColor);
      if (/shadow|blur/i.test(name)) source.fc = [0, 0, 0];
    }
  });

  return cloned;
}

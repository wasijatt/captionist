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

export function splitViralCaption(text: string): {
  lead: string;
  headline: string;
  subtitle: string[];
} {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return { lead: "", headline: "", subtitle: ["", "", ""] };
  if (words.length === 1) return { lead: "", headline: words[0], subtitle: ["", "", ""] };

  const lead = words[0];
  const rest = words.slice(1);
  const headlineWords: string[] = [];
  let headlineLength = 0;
  const headlineLimit = 10;

  while (rest.length && (headlineWords.length === 0 || headlineLength + rest[0].length + 1 <= headlineLimit)) {
    const word = rest.shift()!;
    headlineWords.push(word);
    headlineLength += word.length + (headlineWords.length > 1 ? 1 : 0);
  }

  const subtitle = ["", "", ""];
  rest.forEach((word, index) => {
    const group = Math.min(subtitle.length - 1, Math.floor(index * subtitle.length / rest.length));
    subtitle[group] = `${subtitle[group]}${subtitle[group] ? " " : ""}${word}`;
  });

  return { lead, headline: headlineWords.join(" "), subtitle };
}

function setStaticLayerX(layer: any, x: number) {
  const position = layer?.ks?.p?.k;
  if (Array.isArray(position) && typeof position[0] === "number") {
    position[0] = x;
  }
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

  if (replaceText && Array.isArray(cloned.chars)) {
    // Outlined glyphs in the source only cover its original sample phrase.
    // Dynamic caption text must use the declared font instead of those stale paths.
    cloned.chars = [];
  }

  const words = replaceText ? text.trim().split(/\s+/).filter(Boolean) : [];
  const allTextLayers = cloned.layers.filter((layer: any) => layer?.ty === 5);
  const logicalLayers = logicalTextLayers(allTextLayers);
  const duplicateLayers = allTextLayers.filter((layer: any) =>
    /shadow|glow|blur/i.test(String(layer?.nm || ""))
  );
  const textLayers = [...logicalLayers, ...duplicateLayers];
  const suppliedTextLayerCount = logicalLayers.length;
  const dynamicCaption = suppliedTextLayerCount === 5 && replaceText
    ? splitViralCaption(text)
    : null;
  const distributed = distributeCaptionWords(words, suppliedTextLayerCount);
  const subtitleLayers = logicalLayers.filter((layer) =>
    /^(for|viral|reels)$/i.test(String(layer?.nm || "").trim())
  );
  const subtitleGroups = dynamicCaption?.subtitle ?? [];
  const originalSubtitleCenter = subtitleLayers.length
    ? subtitleLayers.reduce((sum, layer) => sum + (Number(layer?.ks?.p?.k?.[0]) || 0), 0) / subtitleLayers.length
    : 0;

  if (dynamicCaption && subtitleGroups.some((group) => group.includes(" "))) {
    const fontSize = Number(subtitleLayers[0]?.t?.d?.k?.[0]?.s?.s) || 35;
    const widths = subtitleGroups.map((group) => Math.max(0, group.length * fontSize * 0.34));
    const gap = fontSize * 0.65;
    const totalWidth = widths.reduce((sum, width) => sum + width, 0) + gap * Math.max(0, widths.length - 1);
    let cursor = originalSubtitleCenter - totalWidth / 2;
    subtitleLayers.forEach((layer, index) => {
      const center = cursor + widths[index] / 2;
      const layerPosition = layer?.ks?.p?.k;
      const originalX = Array.isArray(layerPosition) ? Number(layerPosition[0]) || 0 : 0;
      const delta = center - originalX;
      setStaticLayerX(layer, center);
      const relatedShadow = allTextLayers.find((candidate: any) => {
        const name = String(candidate?.nm || "");
        return /shadow|glow|blur/i.test(name) &&
          name.replace(/\s*(shadow|glow|blur)[^]*$/i, "").trim() === String(layer?.nm || "").trim();
      });
      if (relatedShadow) {
        const shadowX = Number(relatedShadow?.ks?.p?.k?.[0]) || originalX;
        setStaticLayerX(relatedShadow, shadowX + delta);
      }
      cursor += widths[index] + gap;
    });
  }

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
      if (dynamicCaption && logicalIndex >= 0) {
        const name = String(layer?.nm || "").trim().toLowerCase();
        if (name === "creat") replacement = dynamicCaption.lead;
        else if (name === "content") replacement = dynamicCaption.headline;
        else if (name === "for") replacement = dynamicCaption.subtitle[0];
        else if (name === "viral") replacement = dynamicCaption.subtitle[1];
        else if (name === "reels") replacement = dynamicCaption.subtitle[2];
        else replacement = distributed[logicalIndex] ?? "";
      } else {
        replacement = distributed[logicalIndex] ?? "";
      }
      source.t = replacement;
    }

    if (style) {
      const fontScale = Math.max(0.65, Math.min(1.8, style.fontSize / templateFontSize));
      const replacementLength = String(source.t || "").length;
      const fitScale = originalText
        ? Math.max(0.4, Math.min(1, originalText.length / Math.max(1, replacementLength)))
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

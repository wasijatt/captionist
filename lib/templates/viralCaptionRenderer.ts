import type { CaptionStyle } from "@/lib/captions/types";
import { splitViralCaption } from "./lottieText";

export interface ViralCaptionLayer {
  role: "lead" | "headline" | "subtitle";
  text: string;
  x: number;
  y: number;
  fontSize: number;
  fontFamily: string;
  fontWeight: number;
  color: string;
  opacity: number;
  shadow: "none" | "headline";
}

export interface ViralCaptionLayout {
  width: number;
  height: number;
  layers: ViralCaptionLayer[];
}

function findTextLayer(raw: any, exactName: string): any {
  return raw?.layers?.find(
    (layer: any) => layer?.ty === 5 && String(layer?.nm || "").trim().toLowerCase() === exactName
  );
}

function textStyle(layer: any): any {
  return layer?.t?.d?.k?.[0]?.s ?? {};
}

function fontFamily(raw: any, layer: any, style: CaptionStyle, templateFontFamily: string): string {
  if (style.fontFamily && style.fontFamily !== templateFontFamily) return style.fontFamily;
  const styleName = textStyle(layer)?.f;
  const listed = raw?.fonts?.list?.find((font: any) => font.fName === styleName);
  return listed?.fFamily || styleName || templateFontFamily || "sans-serif";
}

function basePosition(layer: any): [number, number] {
  const position = layer?.ks?.p?.k;
  if (Array.isArray(position) && typeof position[0] === "number") {
    return [Number(position[0]), Number(position[1]) || 0];
  }
  const firstKeyframe = Array.isArray(position) ? position.find((frame: any) => Array.isArray(frame?.s)) : null;
  const value = firstKeyframe?.s;
  return Array.isArray(value) ? [Number(value[0]) || 0, Number(value[1]) || 0] : [0, 0];
}

function fittedFontSize(
  baseSize: number,
  text: string,
  widthFactor: number,
  maxWidth: number,
  scaleFactor: number
): number {
  if (!text) return baseSize * scaleFactor;
  const estimatedWidth = text.length * baseSize * widthFactor;
  const fitting = estimatedWidth > maxWidth ? maxWidth / estimatedWidth : 1;
  return Math.max(8, baseSize * scaleFactor * Math.min(1, fitting));
}

export function computeViralCaptionLayout(
  raw: unknown,
  text: string,
  currentTime: number,
  style: CaptionStyle,
  templateFontSize: number,
  templateFontFamily: string
): ViralCaptionLayout {
  const data = raw as any;
  const width = Number(data?.w) || 545;
  const height = Number(data?.h) || 959;
  const parts = splitViralCaption(text);
  const leadLayer = findTextLayer(data, "creat");
  const headlineLayer = findTextLayer(data, "content");
  const subtitleNames = ["for", "viral", "reels"];
  const subtitleLayers = subtitleNames.map((name) => findTextLayer(data, name));
  const speed = Math.max(0.25, style.animationSpeed || 1);
  const time = Math.max(0, currentTime) * speed;
  const sizeScale = Math.max(0.35, Math.min(2, style.fontSize / Math.max(1, templateFontSize)));

  const leadPosition = basePosition(leadLayer);
  const leadSource = textStyle(leadLayer);
  const leadText = parts.lead;
  const leadSize = fittedFontSize(
    Number(leadSource.s) || 37,
    leadText,
    0.48,
    width * 0.4,
    sizeScale
  );

  const headlineSource = textStyle(headlineLayer);
  const headlinePosition = basePosition(headlineLayer);
  const headlineText = parts.headline;
  const headlineSize = fittedFontSize(
    Number(headlineSource.s) || 132,
    headlineText,
    0.38,
    width * 0.9,
    sizeScale
  );
  const motionStart = Number(headlineLayer?.ip ?? 30) / (Number(data?.fr) || 60);
  const motionEnd = Math.min(
    Number(headlineLayer?.op ?? 60) / (Number(data?.fr) || 60),
    motionStart + 0.5
  );
  const progress = Math.max(0, Math.min(1, (time - motionStart) / Math.max(0.01, motionEnd - motionStart)));
  const eased = 1 - Math.pow(1 - progress, 3);
  const headlinePositionKeys = headlineLayer?.ks?.p?.k;
  const keyedPositions = Array.isArray(headlinePositionKeys)
    ? headlinePositionKeys.filter((key: any) => Array.isArray(key?.s)).map((key: any) => key.s)
    : [];
  const startY = Number(keyedPositions[0]?.[1]) || headlinePosition[1];
  const endY = Number(keyedPositions[keyedPositions.length - 1]?.[1]) || startY;
  const headlineOpacity = time < motionStart ? 0 : eased;

  const subtitleTexts = parts.subtitle;
  const originalSubtitlePositions = subtitleLayers.map((layer) => basePosition(layer));
  const originalCenter = originalSubtitlePositions.reduce((sum, position) => sum + position[0], 0) /
    Math.max(1, originalSubtitlePositions.length);
  const subtitleBaseSizes = subtitleLayers.map((layer) => Number(textStyle(layer).s) || 35);
  const subtitleSizes = subtitleLayers.map((layer, index) =>
    fittedFontSize(
      subtitleBaseSizes[index],
      subtitleTexts[index],
      0.36,
      width * 0.8,
      sizeScale
    )
  );
  const estimateWidths = subtitleTexts.map((value, index) => value.length * subtitleSizes[index] * 0.36);
  const subtitleHasLongGroup = subtitleTexts.some((value) => value.includes(" "));
  let subtitlePositions = originalSubtitlePositions.map((position) => position[0]);
  if (subtitleHasLongGroup) {
    const gap = 18 * sizeScale;
    const visibleIndexes = subtitleTexts.map((value, index) => value ? index : -1).filter((index) => index >= 0);
    const total = visibleIndexes.reduce((sum, index) => sum + estimateWidths[index], 0) +
      gap * Math.max(0, visibleIndexes.length - 1);
    const cap = width * 0.82;
    const fitting = total > cap ? cap / total : 1;
    const widths = estimateWidths.map((value) => value * fitting);
    let cursor = originalCenter - Math.min(total, cap) / 2;
    for (const index of visibleIndexes) {
      subtitlePositions[index] = cursor + widths[index] / 2;
      subtitleSizes[index] *= fitting;
      cursor += widths[index] + gap;
    }
  }

  const layers: ViralCaptionLayer[] = [];
  const frameRate = Number(data?.fr) || 60;
  const leadStart = Number(leadLayer?.ip ?? 20) / frameRate;
  if (leadText) {
    layers.push({
      role: "lead",
      text: leadText,
      x: leadPosition[0],
      y: leadPosition[1],
      fontSize: leadSize,
      fontFamily: fontFamily(data, leadLayer, style, templateFontFamily),
      fontWeight: 500,
      color: style.color,
      opacity: time >= leadStart ? 1 : 0,
      shadow: "none",
    });
  }

  if (headlineText) {
    layers.push({
      role: "headline",
      text: headlineText,
      x: headlinePosition[0],
      y: startY + (endY - startY) * eased,
      fontSize: headlineSize,
      fontFamily: fontFamily(data, headlineLayer, style, templateFontFamily),
      fontWeight: 700,
      color: style.activeWordColor,
      opacity: headlineOpacity,
      shadow: "headline",
    });
  }

  subtitleLayers.forEach((layer, index) => {
    const subtitleText = subtitleTexts[index];
    if (!subtitleText) return;
    const source = textStyle(layer);
    const shownAt = Number(layer?.ip ?? (58 + index * 11)) / frameRate;
    layers.push({
      role: "subtitle",
      text: subtitleText,
      x: subtitlePositions[index],
      y: originalSubtitlePositions[index][1],
      fontSize: subtitleSizes[index],
      fontFamily: fontFamily(data, layer, style, templateFontFamily),
      fontWeight: /medium|bold/i.test(String(source.f || "")) ? 500 : 400,
      color: style.color,
      opacity: time >= shownAt ? 1 : 0,
      shadow: "none",
    });
  });

  return { width, height, layers };
}

export function drawViralCaptionToCanvas(
  ctx: CanvasRenderingContext2D,
  raw: unknown,
  text: string,
  currentTime: number,
  style: CaptionStyle,
  templateFontSize: number,
  templateFontFamily: string
) {
  const data = raw as any;
  const layout = computeViralCaptionLayout(
    raw,
    text,
    currentTime,
    style,
    templateFontSize,
    templateFontFamily
  );
  const width = Number(data?.w) || 545;
  const height = Number(data?.h) || 959;
  const fontScale = Math.min(ctx.canvas.width / width, ctx.canvas.height / height);
  const drawWidth = width * fontScale;
  const drawHeight = height * fontScale;
  const x = (style.positionX / 100) * ctx.canvas.width - drawWidth / 2;
  const y = (style.positionY / 100) * ctx.canvas.height - drawHeight / 2;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(fontScale, fontScale);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (const layer of layout.layers) {
    if (!layer.opacity) continue;
    ctx.save();
    ctx.globalAlpha = layer.opacity;
    ctx.font = `${layer.fontWeight} ${layer.fontSize}px "${layer.fontFamily}", ${layer.role === "headline" ? "Georgia, serif" : "Arial, sans-serif"}`;
    if (layer.shadow === "headline") {
      ctx.shadowColor = "#510606";
      ctx.shadowBlur = 5.5;
      ctx.fillStyle = "#510606";
      ctx.fillText(layer.text, layer.x + 1.5, layer.y + 1.5);
      ctx.shadowColor = layer.color;
      ctx.shadowBlur = 8.1;
    } else {
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
    }
    ctx.fillStyle = layer.color;
    ctx.fillText(layer.text, layer.x, layer.y);
    ctx.restore();
  }
  ctx.restore();
}

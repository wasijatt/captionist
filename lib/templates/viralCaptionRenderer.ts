import type { CaptionStyle } from "@/lib/captions/types";
import { splitViralCaption } from "./lottieText";
import { DEFAULT_ANIMATION_CONFIG, evaluateTierMotion } from "./animation";

export interface TextMetricsBox {
  width: number;
  ascent: number;
  descent: number;
}

export type MeasureTextFn = (
  text: string,
  fontSize: number,
  fontWeight: number,
  fontFamily: string
) => TextMetricsBox;

export interface ViralCaptionLayer {
  role: "lead" | "headline" | "subtitle";
  text: string;
  x: number;
  y: number; // baseline Y in frame coordinates
  top: number;
  bottom: number;
  left: number;
  right: number;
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
  scaleApplied: number;
  layers: ViralCaptionLayer[];
}

export interface LockupOptions {
  frameWidth?: number;
  frameHeight?: number;
  measureText?: MeasureTextFn;
  layoutMode?: string;
}

function findTextLayer(raw: any, exactName: string): any {
  return raw?.layers?.find(
    (layer: any) => layer?.ty === 5 && String(layer?.nm || "").trim().toLowerCase() === exactName
  );
}

function textStyle(layer: any): any {
  return layer?.t?.d?.k?.[0]?.s ?? {};
}

function resolveFontFamily(
  raw: any,
  layer: any,
  style: CaptionStyle,
  templateFontFamily: string,
  tierFontFamily?: string
): string {
  if (tierFontFamily) return tierFontFamily;
  if (style.fontFamily && style.fontFamily !== templateFontFamily) return style.fontFamily;
  const styleName = textStyle(layer)?.f;
  const listed = raw?.fonts?.list?.find((font: any) => font.fName === styleName);
  return listed?.fFamily || styleName || templateFontFamily || "Poppins";
}

let cachedMeasureCtx: CanvasRenderingContext2D | null | undefined;

function getBrowserMeasureCtx(): CanvasRenderingContext2D | null {
  if (cachedMeasureCtx !== undefined) return cachedMeasureCtx;
  if (typeof document === "undefined") {
    cachedMeasureCtx = null;
    return null;
  }
  const canvas = document.createElement("canvas");
  cachedMeasureCtx = canvas.getContext("2d");
  return cachedMeasureCtx;
}

/**
 * Default text measurement using real Canvas 2D actualBoundingBox metrics when available,
 * with conservative fallback metrics for headless Node tests.
 */
export function defaultMeasureText(
  text: string,
  fontSize: number,
  fontWeight: number,
  fontFamily: string
): TextMetricsBox {
  const ctx = getBrowserMeasureCtx();
  if (ctx) {
    ctx.font = `${fontWeight} ${fontSize}px "${fontFamily}", sans-serif`;
    const m = ctx.measureText(text);
    const ascent = Number.isFinite(m.actualBoundingBoxAscent) && m.actualBoundingBoxAscent > 0
      ? m.actualBoundingBoxAscent
      : fontSize * 0.78;
    const descent = Number.isFinite(m.actualBoundingBoxDescent) && m.actualBoundingBoxDescent > 0
      ? m.actualBoundingBoxDescent
      : /[pqygj,;_]/.test(text)
        ? fontSize * 0.26
        : fontSize * 0.14;
    return {
      width: Math.max(1, m.width),
      ascent,
      descent,
    };
  }

  // Headless fallback: conservative width/ascent/descent estimates
  const avgCharFactor = fontWeight >= 700 ? 0.62 : 0.56;
  const hasDescender = /[pqygj]/.test(text);
  return {
    width: Math.max(1, text.length * fontSize * avgCharFactor),
    ascent: fontSize * 0.82,
    descent: hasDescender ? fontSize * 0.28 : fontSize * 0.14,
  };
}

function wrapTokensToSafeWidth(
  tokens: string[],
  fontSize: number,
  fontWeight: number,
  fontFamily: string,
  safeWidth: number,
  measure: MeasureTextFn
): string[] {
  if (!tokens.length) return [];
  const lines: string[] = [];
  let current = "";
  for (const token of tokens) {
    const candidate = current ? `${current} ${token}` : token;
    const width = measure(candidate, fontSize, fontWeight, fontFamily).width;
    if (width > safeWidth && current) {
      lines.push(current);
      current = token;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function targetHeroWidthRatio(frameWidth: number, frameHeight: number): number {
  const aspect = frameWidth / Math.max(1, frameHeight);
  if (aspect <= 0.85) return 0.62; // 9:16 and 4:5
  if (aspect <= 1.2) return 0.50; // 1:1
  return 0.38; // 16:9
}

const EDITORIAL_STOP_WORDS = new Set([
  "a", "an", "the", "is", "are", "was", "were", "in", "on", "of", "to", "for",
  "at", "by", "or", "and", "ka", "ki", "ke", "ko", "se", "ne", "me", "mein",
  "main", "ye", "wo", "hai", "hain", "ho", "tha", "thi", "bhi", "hi", "ya",
  "par", "pe", "ab", "aur",
]);

function pickEditorialHeroIndex(words: string[]): number {
  if (words.length <= 1) return 0;
  if (words.length === 2) return 1;

  // Pick the longest meaningful word as the big red hero.
  // Keep original reading order: words before hero = kicker, words after = tail.
  let bestIdx = 1;
  let bestScore = -1;
  for (let i = 0; i < words.length; i++) {
    const clean = words[i].replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    const lower = clean.toLowerCase();
    const isStop = EDITORIAL_STOP_WORDS.has(lower);
    // Prefer words inside the middle of the line slightly on ties so kicker & tail stay balanced.
    const balanceBonus = i > 0 && i < words.length - 1 ? 0.5 : 0;
    const score = (isStop ? clean.length * 0.25 : clean.length) + balanceBonus;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function computeEditorialLockupLayout(
  text: string,
  currentTime: number,
  style: CaptionStyle,
  templateFontSize: number,
  options: LockupOptions = {}
): ViralCaptionLayout {
  const frameWidth = Math.max(120, options.frameWidth ?? 545);
  const frameHeight = Math.max(120, options.frameHeight ?? 959);
  const measure = options.measureText ?? defaultMeasureText;

  // Pick the biggest meaningful word as the red hero while preserving reading order.
  const words = text.trim().split(/\s+/).filter(Boolean);
  const heroIdx = pickEditorialHeroIndex(words);
  const leadText = heroIdx > 0 ? words.slice(0, heroIdx).join(" ") : "";
  const heroText = words[heroIdx] ?? "";
  const tailTokens = heroIdx < words.length - 1 ? words.slice(heroIdx + 1) : [];

  const heroFont = style.headlineFontFamily || "Libre Bodoni";
  const leadFont = style.kickerFontFamily || "Poppins";
  const tailFont = style.tailFontFamily || "Poppins";

  const userSizeMultiplier = Math.max(0.4, Math.min(2.2, style.fontSize / Math.max(1, templateFontSize)));
  const smallTextMultiplier = Math.max(0.6, Math.min(2.2, (style.smallTextScale ?? 100) / 100));
  const headlineScale = Math.max(0.4, Math.min(2.2, (style.headlineSizeScale ?? 100) / 100));
  const safeWidth = frameWidth * 0.92;
  const marginX = frameWidth * 0.04;
  const marginY = frameHeight * 0.05;
  const safeHeight = frameHeight - marginY * 2;

  // FIXED, consistent base font sizes across every line in the video
  // (derived from frame dimensions — never blown up for short words!).
  // Reference 545x959: Libre Bodoni Bold 110.88px = 0.1156 * frameHeight.
  const aspect = frameWidth / Math.max(1, frameHeight);
  const heroBaseRatio = aspect <= 0.85 ? 0.115 : aspect <= 1.2 ? 0.135 : 0.14;
  const heroBaseSize = Math.max(20, frameHeight * heroBaseRatio * userSizeMultiplier * headlineScale);

  // Only shrink if a single very long hero word actually overflows safeWidth.
  let heroSize = heroBaseSize;
  if (heroText) {
    const probe = measure(heroText, heroSize, 700, heroFont);
    if (probe.width > safeWidth && probe.width > 0) {
      heroSize = Math.max(18, heroSize * (safeWidth / probe.width));
    }
  }

  // Constant kicker & tail sizes tied to heroBaseSize so shape stays identical across lines.
  const kickerSizeMultiplier = Math.max(0.4, Math.min(2.2, (style.kickerSizeScale ?? 100) / 100));
  const tailSizeMultiplier = Math.max(0.4, Math.min(2.2, (style.tailSizeScale ?? 100) / 100));
  let leadSize = Math.max(10, heroBaseSize * 0.334 * smallTextMultiplier * kickerSizeMultiplier);
  let tailSize = Math.max(10, heroBaseSize * 0.316 * smallTextMultiplier * tailSizeMultiplier);

  // Measure and compute nestled positions inside the hero's notch
  const buildGeometry = (scale: number) => {
    const hSize = heroSize * scale;
    const lSize = leadSize * scale;
    const tSize = tailSize * scale;

    const hBox = heroText
      ? measure(heroText, hSize, 700, heroFont)
      : { width: 0, ascent: hSize * 0.78, descent: hSize * 0.14 };
    const firstChar = heroText ? heroText[0] : "";
    const firstCharWidth = firstChar
      ? measure(firstChar, hSize, 700, heroFont).width
      : 0;
    const lBox = leadText
      ? measure(leadText, lSize, 500, leadFont)
      : { width: 0, ascent: 0, descent: 0 };

    const tailMaxW = Math.max(hBox.width * 1.15, safeWidth * 0.65);
    const tailLines = wrapTokensToSafeWidth(
      tailTokens,
      tSize,
      400,
      tailFont,
      Math.min(safeWidth, tailMaxW),
      measure
    );
    const tBoxes = tailLines.map((line) => measure(line, tSize, 400, tailFont));

    // Kicker sits directly after the big first letter (about 80px on a 415px "Content" word)
    const kickerOffsetX = Math.max(firstCharWidth * 1.04, hBox.width * 0.193);
    // Kicker baseline sits above the lowercase x-height (~0.54 * hSize above hero baseline)
    const kickerBaselineAboveHero = hSize * 0.54;
    // Tail baseline sits snugly below hero baseline, clearing descenders
    const tailBaselineBelowHero = Math.max(
      hSize * 0.293,
      hBox.descent + (tBoxes[0]?.ascent ?? tSize * 0.75) + Math.max(2, hSize * 0.04)
    );
    const tailLineGap = Math.max(2, tSize * 0.24);
    const tailRightInset = hSize * 0.02;

    const heroLeftRel = -hBox.width / 2;
    const heroRightRel = hBox.width / 2;
    const leadLeftRel = heroLeftRel + kickerOffsetX;
    const leadRightRel = leadLeftRel + lBox.width;
    const maxTailWidth = tBoxes.reduce((m, b) => Math.max(m, b.width), 0);
    const tailRightRel = heroRightRel - tailRightInset;
    const tailLeftRel = tailRightRel - maxTailWidth;

    const minX = Math.min(heroLeftRel, leadText ? leadLeftRel : heroLeftRel, tailLines.length ? tailLeftRel : heroLeftRel);
    const maxX = Math.max(heroRightRel, leadText ? leadRightRel : heroRightRel, tailLines.length ? tailRightRel : heroRightRel);
    const lockupWidth = Math.max(1, maxX - minX);

    const leadTopRel = leadText ? -(kickerBaselineAboveHero + lBox.ascent) : -hBox.ascent;
    const topRel = Math.min(-hBox.ascent, leadTopRel);
    let bottomRel = hBox.descent;
    if (tBoxes.length > 0) {
      let tailBaselineRel = tailBaselineBelowHero;
      tBoxes.forEach((b, idx) => {
        bottomRel = Math.max(bottomRel, tailBaselineRel + b.descent);
        if (idx < tBoxes.length - 1) {
          tailBaselineRel += b.descent + tBoxes[idx + 1].ascent + tailLineGap;
        }
      });
    }
    const lockupHeight = Math.max(1, bottomRel - topRel);

    return {
      hSize,
      lSize,
      tSize,
      hBox,
      lBox,
      tBoxes,
      tailLines,
      kickerOffsetX,
      kickerBaselineAboveHero,
      tailBaselineBelowHero,
      tailLineGap,
      tailRightInset,
      minX,
      maxX,
      topRel,
      bottomRel,
      lockupWidth,
      lockupHeight,
    };
  };

  let scale = 1;
  let geo = buildGeometry(scale);
  if (geo.lockupWidth > safeWidth || geo.lockupHeight > safeHeight) {
    const fitW = safeWidth / Math.max(1, geo.lockupWidth);
    const fitH = safeHeight / Math.max(1, geo.lockupHeight);
    scale = Math.max(0.35, Math.min(fitW, fitH));
    geo = buildGeometry(scale);
  }

  const desiredCenterX = (style.positionX / 100) * frameWidth;
  const desiredBaselineY = (style.positionY / 100) * frameHeight;

  const heroCenterX = Math.max(
    marginX - geo.minX,
    Math.min(frameWidth - marginX - geo.maxX, desiredCenterX)
  );
  const heroBaselineY = Math.max(
    marginY - geo.topRel,
    Math.min(frameHeight - marginY - geo.bottomRel, desiredBaselineY)
  );

  const heroLeft = heroCenterX - geo.hBox.width / 2;
  const heroRight = heroCenterX + geo.hBox.width / 2;

  const anim = style.animationConfig ?? DEFAULT_ANIMATION_CONFIG;
  const elapsedMs = Math.max(0, currentTime * 1000);
  const isStaticThumbnail = currentTime === 0;
  const speed = Math.max(0.25, style.animationSpeed || 1);
  const t = currentTime * speed;

  // Frame-accurate timing from reference (60 fps):
  // kicker instant at frame 20 (0.333s) when using design timing (0s default delay)
  // hero rises 30px from frame 30->60 (0.5s) with fade
  // tail words appear at frames 58, 69, 81
  const layers: ViralCaptionLayer[] = [];

  if (leadText) {
    const motion = isStaticThumbnail
      ? { opacity: 1, translateX: 0, translateY: 0, scale: 1 }
      : evaluateTierMotion(anim.kicker, elapsedMs, 3500, anim);
    const leadLeft = heroLeft + geo.kickerOffsetX + motion.translateX;
    const leadRight = leadLeft + geo.lBox.width;
    const leadBaseline = heroBaselineY - geo.kickerBaselineAboveHero + motion.translateY;
    layers.push({
      role: "lead",
      text: leadText,
      x: leadLeft,
      y: leadBaseline,
      top: leadBaseline - geo.lBox.ascent,
      bottom: leadBaseline + geo.lBox.descent,
      left: leadLeft,
      right: leadRight,
      fontSize: geo.lSize * motion.scale,
      fontFamily: leadFont,
      fontWeight: 500,
      color: style.kickerColor || style.color || "#FFFFFF",
      opacity: motion.opacity,
      shadow: "none",
    });
  }

  if (heroText) {
    const motion = isStaticThumbnail
      ? { opacity: 1, translateX: 0, translateY: 0, scale: 1 }
      : evaluateTierMotion(anim.hero, elapsedMs, 3500, anim);
    const hBaseline = heroBaselineY + motion.translateY;
    const hCenterX = heroCenterX + motion.translateX;
    layers.push({
      role: "headline",
      text: heroText,
      x: hCenterX,
      y: hBaseline,
      top: hBaseline - geo.hBox.ascent,
      bottom: hBaseline + geo.hBox.descent,
      left: hCenterX - geo.hBox.width / 2,
      right: hCenterX + geo.hBox.width / 2,
      fontSize: geo.hSize * motion.scale,
      fontFamily: heroFont,
      fontWeight: 700,
      color: style.headlineColor || "#D90002",
      opacity: motion.opacity,
      shadow: "headline",
    });
  }

  let tailBaseline = heroBaselineY + geo.tailBaselineBelowHero;
  geo.tailLines.forEach((lineText, idx) => {
    const box = geo.tBoxes[idx];
    const motion = isStaticThumbnail
      ? { opacity: 1, translateX: 0, translateY: 0, scale: 1 }
      : evaluateTierMotion(
          { ...anim.tail, delayMs: anim.tail.delayMs + idx * anim.wordStaggerMs },
          elapsedMs,
          3500,
          anim
        );
    const tRight = heroRight - geo.tailRightInset + motion.translateX;
    const tLeft = tRight - box.width;
    const tBase = tailBaseline + motion.translateY;
    // Ensure opacity is visible cleanly in preview/export
    const opacity = t < 0 ? 0 : motion.opacity;
    layers.push({
      role: "subtitle",
      text: lineText,
      x: tRight,
      y: tBase,
      top: tBase - box.ascent,
      bottom: tBase + box.descent,
      left: tLeft,
      right: tRight,
      fontSize: geo.tSize * motion.scale,
      fontFamily: tailFont,
      fontWeight: 400,
      color: style.tailColor || style.color || "#FFFFFF",
      opacity,
      shadow: "none",
    });
    if (idx < geo.tailLines.length - 1) {
      tailBaseline += box.descent + geo.tBoxes[idx + 1].ascent + geo.tailLineGap;
    }
  });

  return { width: frameWidth, height: frameHeight, scaleApplied: scale, layers };
}

/**
 * Compute collision-free, aspect-aware, overflow-protected Red Lockup layout
 * directly from corrected caption text.
 */
export function computeViralCaptionLayout(
  raw: unknown,
  text: string,
  currentTime: number,
  style: CaptionStyle,
  templateFontSize: number,
  templateFontFamily: string,
  options: LockupOptions = {}
): ViralCaptionLayout {
  if (options.layoutMode === "editorial-nestled") {
    return computeEditorialLockupLayout(text, currentTime, style, templateFontSize, options);
  }
  const data = raw as any;
  const frameWidth = Math.max(120, options.frameWidth ?? (Number(data?.w) || 545));
  const frameHeight = Math.max(120, options.frameHeight ?? (Number(data?.h) || 959));
  const measure = options.measureText ?? defaultMeasureText;

  const parts = splitViralCaption(text);
  const leadLayer = findTextLayer(data, "creat");
  const headlineLayer = findTextLayer(data, "content");
  const subtitleLayer = findTextLayer(data, "viral") ?? findTextLayer(data, "for");

  const speed = Math.max(0.25, style.animationSpeed || 1);
  const time = Math.max(0, currentTime) * speed;
  const userSizeMultiplier = Math.max(0.4, Math.min(2.2, style.fontSize / Math.max(1, templateFontSize)));
  const smallTextMultiplier = Math.max(0.6, Math.min(2.2, (style.smallTextScale ?? 100) / 100));

  const safeWidth = frameWidth * 0.92;
  const marginX = frameWidth * 0.04;
  const marginY = frameHeight * 0.05;
  const safeHeight = frameHeight - marginY * 2;

  const leadFont = resolveFontFamily(data, leadLayer, style, templateFontFamily, style.kickerFontFamily);
  const heroFont = resolveFontFamily(data, headlineLayer, style, templateFontFamily, style.headlineFontFamily);
  const tailFont = resolveFontFamily(data, subtitleLayer, style, templateFontFamily, style.tailFontFamily);

  const leadText = parts.lead;
  const heroText = parts.headline;
  const tailTokens = parts.subtitle.join(" ").trim().split(/\s+/).filter(Boolean);

  // 1. Aspect-aware hero font size targeting 62% (9:16, 4:5), 50% (1:1), or 38% (16:9) of frame width
  const desiredHeroWidth = Math.min(
    safeWidth,
    frameWidth * targetHeroWidthRatio(frameWidth, frameHeight) * userSizeMultiplier
  );
  let heroSize = Math.max(24, frameHeight * 0.11 * userSizeMultiplier);
  if (heroText) {
    const probe = measure(heroText, heroSize, 700, heroFont);
    if (probe.width > 0) {
      heroSize = heroSize * (desiredHeroWidth / probe.width);
    }
    // Clamp reasonable bounds and ensure single wide word still fits inside safeWidth
    heroSize = Math.max(frameHeight * 0.055, Math.min(frameHeight * 0.24, heroSize));
    const reProbe = measure(heroText, heroSize, 700, heroFont);
    if (reProbe.width > safeWidth) {
      heroSize = heroSize * (safeWidth / reProbe.width);
    }
  }

  heroSize *= Math.max(0.4, Math.min(2.2, (style.headlineSizeScale ?? 100) / 100));

  // 2. Kicker & tail sizes: +25% kicker ratio over original (37/132 * 1.25 = 0.35), with strict frame-height minimums
  const minLeadSize = frameHeight * 0.034;
  const minTailSize = frameHeight * 0.032;
  const kickerSizeMultiplier = Math.max(0.4, Math.min(2.2, (style.kickerSizeScale ?? 100) / 100));
  const tailSizeMultiplier = Math.max(0.4, Math.min(2.2, (style.tailSizeScale ?? 100) / 100));
  let leadSize = Math.max(minLeadSize, heroSize * 0.35 * smallTextMultiplier) * kickerSizeMultiplier;
  let tailSize = Math.max(minTailSize, heroSize * 0.28 * smallTextMultiplier) * tailSizeMultiplier;

  if (leadText) {
    const leadProbe = measure(leadText, leadSize, 500, leadFont);
    if (leadProbe.width > safeWidth) {
      leadSize = Math.max(10, leadSize * (safeWidth / leadProbe.width));
    }
  }

  // Wrap tail lines to safeWidth; if a single tail word exceeds safeWidth, shrink tailSize to fit
  let tailLines = wrapTokensToSafeWidth(tailTokens, tailSize, 500, tailFont, safeWidth, measure);
  for (const line of tailLines) {
    const w = measure(line, tailSize, 500, tailFont).width;
    if (w > safeWidth) {
      tailSize = Math.max(10, tailSize * (safeWidth / w));
    }
  }
  tailLines = wrapTokensToSafeWidth(tailTokens, tailSize, 500, tailFont, safeWidth, measure);

  // 3. Measure actual bounding boxes and stack with guaranteed non-overlapping gaps
  const buildMeasuredStack = (scale: number) => {
    const hSize = heroSize * scale;
    const lSize = leadSize * scale;
    const tSize = tailSize * scale;
    const gapAboveHero = Math.max(4, hSize * 0.08);
    const gapBelowHero = Math.max(4, hSize * 0.06);
    const tailLineGap = Math.max(2, tSize * 0.22);

    const hBox = heroText
      ? measure(heroText, hSize, 700, heroFont)
      : { width: 0, ascent: hSize * 0.78, descent: hSize * 0.14 };
    const lBox = leadText
      ? measure(leadText, lSize, 500, leadFont)
      : { width: 0, ascent: 0, descent: 0 };
    const tBoxes = tailLines.map((line) => measure(line, tSize, 500, tailFont));

    const totalLeadHeight = leadText ? lBox.ascent + lBox.descent + gapAboveHero : 0;
    const heroHeight = hBox.ascent + hBox.descent;
    const totalTailHeight = tBoxes.length
      ? gapBelowHero +
        tBoxes.reduce((sum, b, i) => sum + b.ascent + b.descent + (i > 0 ? tailLineGap : 0), 0)
      : 0;

    const totalHeight = totalLeadHeight + heroHeight + totalTailHeight;
    const maxWidth = Math.max(
      hBox.width,
      lBox.width,
      ...tBoxes.map((b) => b.width),
      1
    );

    return {
      hSize,
      lSize,
      tSize,
      hBox,
      lBox,
      tBoxes,
      gapAboveHero,
      gapBelowHero,
      tailLineGap,
      totalHeight,
      maxWidth,
    };
  };

  let scale = 1;
  let stack = buildMeasuredStack(scale);
  if (stack.maxWidth > safeWidth || stack.totalHeight > safeHeight) {
    const fitW = safeWidth / Math.max(1, stack.maxWidth);
    const fitH = safeHeight / Math.max(1, stack.totalHeight);
    scale = Math.max(0.35, Math.min(fitW, fitH));
    stack = buildMeasuredStack(scale);
  }

  // Position lockup center within safe frame bounds
  const desiredCenterX = (style.positionX / 100) * frameWidth;
  const desiredCenterY = (style.positionY / 100) * frameHeight;
  const halfW = stack.maxWidth / 2;
  const halfH = stack.totalHeight / 2;
  const centerX = Math.max(marginX + halfW, Math.min(frameWidth - marginX - halfW, desiredCenterX));
  const centerY = Math.max(marginY + halfH, Math.min(frameHeight - marginY - halfH, desiredCenterY));

  const topEdge = centerY - halfH;
  const layers: ViralCaptionLayer[] = [];

  const anim = style.animationConfig ?? DEFAULT_ANIMATION_CONFIG;
  const elapsedMs = Math.max(0, currentTime * 1000);
  const segDurMs = 3500;
  const isStaticThumbnail = currentTime === 0;

  let cursorTop = topEdge;

  if (leadText) {
    const motion = isStaticThumbnail
      ? { opacity: 1, translateX: 0, translateY: 0, scale: 1, rotateDeg: 0, blurPx: 0, revealRatio: 1 }
      : evaluateTierMotion(anim.kicker, elapsedMs, segDurMs, anim);
    const leadAlignment = style.kickerAlignment ?? "left";
    const leadYOffset = ((style.kickerY ?? 50) - 50) / 100 * safeHeight * 0.35;
    const leadAnchor =
      Math.max(marginX, Math.min(frameWidth - marginX, ((style.kickerX ?? 4) / 100) * frameWidth));
    const animatedLeadX = leadAnchor + motion.translateX;
    const leadLeft =
      leadAlignment === "left"
        ? animatedLeadX
        : leadAlignment === "right"
          ? animatedLeadX - stack.lBox.width
          : animatedLeadX - stack.lBox.width / 2;
    const leadRight =
      leadAlignment === "left"
        ? animatedLeadX + stack.lBox.width
        : leadAlignment === "right"
          ? animatedLeadX
          : animatedLeadX + stack.lBox.width / 2;
    const leadTop = cursorTop + leadYOffset + motion.translateY;
    const baselineY = leadTop + stack.lBox.ascent;
    const bottom = leadTop + stack.lBox.ascent + stack.lBox.descent;
    layers.push({
      role: "lead",
      text: leadText,
      x: animatedLeadX,
      y: baselineY,
      top: leadTop,
      bottom,
      left: leadLeft,
      right: leadRight,
      fontSize: stack.lSize * motion.scale,
      fontFamily: leadFont,
      fontWeight: 500,
      color: style.kickerColor || style.color,
      opacity: motion.opacity,
      shadow: "none",
    });
    cursorTop = bottom + stack.gapAboveHero;
  }

  if (heroText) {
    const motion = isStaticThumbnail
      ? { opacity: 1, translateX: 0, translateY: 0, scale: 1, rotateDeg: 0, blurPx: 0, revealRatio: 1 }
      : evaluateTierMotion(anim.hero, elapsedMs, segDurMs, anim);
    const headlineAlignment = style.headlineAlignment ?? "center";
    const headlineYOffset = ((style.headlineY ?? 50) - 50) / 100 * safeHeight * 0.35;
    const headlineAnchor =
      Math.max(marginX, Math.min(frameWidth - marginX, ((style.headlineX ?? 50) / 100) * frameWidth));
    const animatedHeadlineX = headlineAnchor + motion.translateX;
    const headlineLeft =
      headlineAlignment === "left"
        ? animatedHeadlineX
        : headlineAlignment === "right"
          ? animatedHeadlineX - stack.hBox.width
          : animatedHeadlineX - stack.hBox.width / 2;
    const headlineRight =
      headlineAlignment === "left"
        ? animatedHeadlineX + stack.hBox.width
        : headlineAlignment === "right"
          ? animatedHeadlineX
          : animatedHeadlineX + stack.hBox.width / 2;
    const top = cursorTop + headlineYOffset + motion.translateY;
    const baselineY = top + stack.hBox.ascent;
    const bottom = top + stack.hBox.ascent + stack.hBox.descent;
    layers.push({
      role: "headline",
      text: heroText,
      x: animatedHeadlineX,
      y: baselineY,
      top: top + motion.translateY,
      bottom,
      left: headlineLeft,
      right: headlineRight,
      fontSize: stack.hSize * motion.scale,
      fontFamily: heroFont,
      fontWeight: 700,
      color: style.headlineColor || style.activeWordColor,
      opacity: motion.opacity,
      shadow: "headline",
    });
    cursorTop = bottom + stack.gapBelowHero;
  }

  tailLines.forEach((lineText, idx) => {
    const box = stack.tBoxes[idx];
    const tierWithStagger = {
      ...anim.tail,
      delayMs: anim.tail.delayMs + idx * anim.wordStaggerMs,
    };
    const motion = isStaticThumbnail
      ? { opacity: 1, translateX: 0, translateY: 0, scale: 1, rotateDeg: 0, blurPx: 0, revealRatio: 1 }
      : evaluateTierMotion(tierWithStagger, elapsedMs, segDurMs, anim);
    const tailAlignment = style.tailAlignment ?? "right";
    const tailYOffset = ((style.tailY ?? 50) - 50) / 100 * safeHeight * 0.35;
    const tailAnchor =
      Math.max(marginX, Math.min(frameWidth - marginX, ((style.tailX ?? 96) / 100) * frameWidth));
    const animatedTailX = tailAnchor + motion.translateX;
    const tailLeft =
      tailAlignment === "left"
        ? animatedTailX
        : tailAlignment === "right"
          ? animatedTailX - box.width
          : animatedTailX - box.width / 2;
    const tailRight =
      tailAlignment === "left"
        ? animatedTailX + box.width
        : tailAlignment === "right"
          ? animatedTailX
          : animatedTailX + box.width / 2;
    const tailTop = cursorTop + tailYOffset + motion.translateY;
    const baselineY = tailTop + box.ascent;
    const bottom = tailTop + box.ascent + box.descent;
    layers.push({
      role: "subtitle",
      text: lineText,
      x: animatedTailX,
      y: baselineY,
      top: tailTop,
      bottom,
      left: tailLeft,
      right: tailRight,
      fontSize: stack.tSize * motion.scale,
      fontFamily: tailFont,
      fontWeight: 500,
      color: style.tailColor || style.color,
      opacity: motion.opacity,
      shadow: "none",
    });
    cursorTop = bottom + stack.tailLineGap;
  });

  return { width: frameWidth, height: frameHeight, scaleApplied: scale, layers };
}

export function drawViralCaptionToCanvas(
  ctx: CanvasRenderingContext2D,
  raw: unknown,
  text: string,
  currentTime: number,
  style: CaptionStyle,
  templateFontSize: number,
  templateFontFamily: string,
  layoutMode?: string
) {
  const frameWidth = ctx.canvas.width;
  const frameHeight = ctx.canvas.height;

  const measureWithCtx: MeasureTextFn = (t, fontSize, fontWeight, fontFamily) => {
    ctx.save();
    ctx.font = `${fontWeight} ${fontSize}px "${fontFamily}", sans-serif`;
    const m = ctx.measureText(t);
    ctx.restore();
    return {
      width: Math.max(1, m.width),
      ascent: Number.isFinite(m.actualBoundingBoxAscent) && m.actualBoundingBoxAscent > 0
        ? m.actualBoundingBoxAscent
        : fontSize * 0.78,
      descent: Number.isFinite(m.actualBoundingBoxDescent) && m.actualBoundingBoxDescent > 0
        ? m.actualBoundingBoxDescent
        : /[pqygj,;_]/.test(t)
          ? fontSize * 0.26
          : fontSize * 0.14,
    };
  };

  const layout = computeViralCaptionLayout(
    raw,
    text,
    currentTime,
    style,
    templateFontSize,
    templateFontFamily,
    { frameWidth, frameHeight, measureText: measureWithCtx, layoutMode }
  );

  ctx.save();
  ctx.textBaseline = "alphabetic";

  for (const layer of layout.layers) {
    if (!layer.opacity) continue;
    ctx.save();
    ctx.textAlign =
      layer.role === "lead"
        ? (style.kickerAlignment ?? "left")
        : layer.role === "headline"
          ? (style.headlineAlignment ?? "center")
          : (style.tailAlignment ?? "right");
    ctx.globalAlpha = layer.opacity;
    ctx.font = `${layer.fontWeight} ${layer.fontSize}px "${layer.fontFamily}", ${layer.role === "headline" ? "Georgia, serif" : "Arial, sans-serif"}`;
    if (layer.shadow === "headline") {
      ctx.shadowColor = "#510606";
      ctx.shadowBlur = Math.max(3, layer.fontSize * 0.045);
      ctx.fillStyle = "#510606";
      ctx.fillText(layer.text, layer.x + 1.5, layer.y + 1.5);
      ctx.shadowColor = layer.color;
      ctx.shadowBlur = Math.max(4, layer.fontSize * 0.065);
    } else {
      ctx.shadowColor = "rgba(0,0,0,0.65)";
      ctx.shadowBlur = 4;
    }
    ctx.fillStyle = layer.color;
    ctx.fillText(layer.text, layer.x, layer.y);
    ctx.restore();
  }
  ctx.restore();
}

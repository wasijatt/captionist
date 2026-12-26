import type { CaptionSegment, CaptionStyle } from "@/lib/captions/types";
import type { CaptionTemplate } from "./schema";
import { computePreviewFrameState } from "./renderer";
import { cloneLottieWithCaption } from "./lottieText";
import { drawViralCaptionToCanvas } from "./viralCaptionRenderer";
import { computeScatteredCaptionLayout } from "./scatterRenderer";
import { computeKathmanduRows } from "./kathmanduRenderer";
import { computeMuzaffargarhState } from "./muzaffargarhRenderer";
import { computeMrBeastWords } from "./mrBeastRenderer";
import { computeBlackPunchWords, computeTabahiWords } from "./punchTabahiRenderer";
import { computeWasiState } from "./wasiRenderer";
import {
  computeDynamicState,
  computeEditorialLockupState,
  computeGoaState,
  computeIslamabadState,
  computeLiquidGlassState,
  computeSpotlightRows,
  computeTwoTierGlowState,
} from "./creatorPackRenderer";
import { getActiveSegmentForTime, resolveEffectiveSegmentTemplate } from "./perLine";
import { computeResponsiveFontSize } from "./sizing";

const lottieCanvasCache = new Map<string, { canvas: HTMLCanvasElement; animation: any }>();

function hexToRgba(hexColor: string, opacity: number): string {
  const hex = hexColor.replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return `rgba(0, 0, 0, ${opacity})`;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${opacity})`;
}

/**
 * Shared Canvas 2D renderer used for fallback MP4/WebM export and transparent captions-only export.
 */
export function renderCaptionFrameToCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  segments: CaptionSegment[],
  currentTime: number,
  template: CaptionTemplate,
  style: CaptionStyle,
  allTemplates: CaptionTemplate[] = [template]
) {
  const activeSegment = getActiveSegmentForTime(segments, currentTime);
  if (!activeSegment && !template.fixedText) return;

  const resolved = activeSegment
    ? resolveEffectiveSegmentTemplate(activeSegment, template, style, allTemplates)
    : { template, style };
  const effectiveTemplate = resolved.template;
  const effectiveStyle = resolved.style;

  if (effectiveTemplate.category === "Extraordinary" && effectiveTemplate.raw) {
    const fixedText = Boolean(effectiveTemplate.fixedText);
    if (!fixedText) {
      if (activeSegment) {
        drawViralCaptionToCanvas(
          ctx,
          effectiveTemplate.raw,
          activeSegment.text,
          Math.max(0, currentTime - activeSegment.start),
          effectiveStyle,
          effectiveTemplate.fontSize,
          effectiveTemplate.fontFamily,
          typeof effectiveTemplate.lockup?.layoutMode === "string"
            ? effectiveTemplate.lockup.layoutMode
            : undefined
        );
      }
      return;
    }

    const raw = effectiveTemplate.raw as any;
    const animationDuration = Math.max(
      0,
      ((Number(raw.op) || 0) - (Number(raw.ip) || 0)) / (Number(raw.fr) || 60)
    );
    if (fixedText && currentTime > animationDuration) return;
    if (!fixedText && !activeSegment) return;

    const activeText = activeSegment?.text ?? "";
    const cacheKey = `${effectiveTemplate.id}:${fixedText ? "fixed" : activeText}:${effectiveStyle.color}:${effectiveStyle.activeWordColor}:${effectiveStyle.fontSize}`;
    let cached = lottieCanvasCache.get(cacheKey);

    if (!cached) {
      const canvas = document.createElement("canvas");
      canvas.width = Number(raw.w) || 545;
      canvas.height = Number(raw.h) || 959;
      cached = { canvas, animation: null };
      lottieCanvasCache.set(cacheKey, cached);
      void import("lottie-web").then(({ default: lottie }) => {
        const animation = lottie.loadAnimation({
          container: canvas,
          renderer: "canvas",
          loop: false,
          autoplay: false,
          animationData: cloneLottieWithCaption(
            raw,
            activeText,
            effectiveStyle,
            effectiveTemplate.fontSize,
            !fixedText
          ),
          rendererSettings: { preserveAspectRatio: "xMidYMid meet" },
        });
        const entry = lottieCanvasCache.get(cacheKey);
        if (entry) entry.animation = animation;
      });
    }

    if (cached.animation) {
      const localTime = fixedText
        ? currentTime
        : activeSegment
          ? Math.max(0, currentTime - activeSegment.start)
          : currentTime;
      const frame = Math.max(
        Number(raw.ip) || 0,
        Math.min(Number(raw.op) || 0, (Number(raw.ip) || 0) + localTime * (Number(raw.fr) || 60))
      );
      cached.animation.goToAndStop(frame, true);
      const lottieWidth = Number(raw.w) || 545;
      const lottieHeight = Number(raw.h) || 959;
      const scale = Math.min(width / lottieWidth, height / lottieHeight);
      const drawWidth = lottieWidth * scale;
      const drawHeight = lottieHeight * scale;
      const drawX = (effectiveStyle.positionX / 100) * width - drawWidth / 2;
      const drawY = (effectiveStyle.positionY / 100) * height - drawHeight / 2;
      ctx.drawImage(cached.canvas, drawX, drawY, drawWidth, drawHeight);
    }
    return;
  }

  if (effectiveTemplate.wordLayout === "bottom-scatter" && activeSegment) {
    const scale = height / 1080;
    const fontWeight = effectiveStyle.bold ? 800 : 400;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.direction = effectiveStyle.rtl ? "rtl" : "ltr";

    const words = computeScatteredCaptionLayout(
      activeSegment,
      currentTime,
      effectiveTemplate,
      effectiveStyle,
      width,
      height
    );
    for (const word of words) {
      ctx.save();
      ctx.globalAlpha = word.opacity;
      ctx.font = `${fontWeight} ${word.fontSize}px "${effectiveStyle.fontFamily}", "Poppins", "Noto Sans", "Noto Sans Devanagari", "Noto Sans Arabic", sans-serif`;
      ctx.translate(
        (word.x / 100) * width + word.translateX,
        (word.y / 100) * height + word.translateY
      );
      ctx.scale(word.scale, word.scale);

      const metrics = ctx.measureText(word.text);
      const padX = word.fontSize * 0.22;
      const padY = word.fontSize * 0.12;
      if (effectiveStyle.background) {
        ctx.fillStyle = hexToRgba(effectiveStyle.backgroundColor, effectiveStyle.backgroundOpacity);
        ctx.beginPath();
        ctx.roundRect(
          -metrics.width / 2 - padX,
          -word.fontSize * 0.6 - padY,
          metrics.width + padX * 2,
          word.fontSize * 1.2 + padY * 2,
          effectiveTemplate.boxRadius * scale
        );
        ctx.fill();
      } else if (effectiveStyle.outlineWidth > 0) {
        ctx.lineWidth = Math.max(1, effectiveStyle.outlineWidth * 2 * scale);
        ctx.strokeStyle = effectiveTemplate.colors.outline;
        ctx.lineJoin = "round";
        ctx.strokeText(word.text, 0, 0);
      }

      ctx.shadowColor = effectiveTemplate.colors.shadow || "rgba(0,0,0,0.85)";
      ctx.shadowBlur = Math.max(2, effectiveStyle.shadowDepth * 2 * scale);
      ctx.fillStyle = word.color;
      ctx.fillText(word.text, 0, 0);
      ctx.restore();
    }

    ctx.restore();
    return;
  }

  if (effectiveTemplate.wordLayout === "kathmandu-stack" && activeSegment) {
    const scale = height / 1080;
    const basePx = Math.max(
      24,
      Math.round(
        computeResponsiveFontSize({
          frameWidth: width,
          frameHeight: height,
          textSizePercent: effectiveStyle.textSizePercent ?? 100,
        }) * 1.18
      )
    );
    const rows = computeKathmanduRows(activeSegment, currentTime, effectiveTemplate, effectiveStyle);
    const centerX = (effectiveStyle.positionX / 100) * width;
    const centerY = (effectiveStyle.positionY / 100) * height;
    const lineStep = basePx * 0.92;
    const startY = centerY - ((rows.length - 1) * lineStep) / 2;

    ctx.save();
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";

    rows.forEach((rowWords, rIdx) => {
      const yBase = startY + rIdx * lineStep + basePx * 0.35;
      const measured = rowWords.map((w) => {
        const px = Math.round(basePx * w.sizeMultiplier);
        ctx.font = `800 ${px}px "${effectiveStyle.fontFamily || "Poppins"}", "Poppins", sans-serif`;
        return { w, px, width: ctx.measureText(w.text).width };
      });
      const gap = basePx * 0.22;
      const totalRowW =
        measured.reduce((sum, item) => sum + item.width, 0) +
        Math.max(0, measured.length - 1) * gap;
      let cursorX = centerX - totalRowW / 2;

      for (const item of measured) {
        if (item.w.opacity > 0.01) {
          ctx.save();
          ctx.globalAlpha = item.w.opacity;
          ctx.font = `800 ${item.px}px "${effectiveStyle.fontFamily || "Poppins"}", "Poppins", sans-serif`;
          ctx.shadowColor = item.w.isHighlight ? item.w.color : "rgba(255,255,255,0.4)";
          ctx.shadowBlur = Math.max(6, (item.w.isHighlight ? 24 : 10) * scale);
          ctx.fillStyle = item.w.color;
          ctx.fillText(item.w.text, cursorX, yBase + item.w.translateY * scale);
          ctx.restore();
        }
        cursorX += item.width + gap;
      }
    });

    ctx.restore();
    return;
  }

  if (effectiveTemplate.wordLayout === "muzaffargarh-duo" && activeSegment) {
    const scale = height / 1080;
    const basePx = Math.max(
      26,
      computeResponsiveFontSize({
        frameWidth: width,
        frameHeight: height,
        textSizePercent: effectiveStyle.textSizePercent ?? 100,
      })
    );
    const duo = computeMuzaffargarhState(activeSegment, currentTime, effectiveTemplate, effectiveStyle);
    const centerX = (effectiveStyle.positionX / 100) * width;
    const centerY = (effectiveStyle.positionY / 100) * height;
    const topPx = Math.round(basePx * 1.15);
    const bottomPx = Math.round(basePx * 1.25);

    ctx.save();
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";

    // Draw top line (Bebas Neue, glowing neon lime-yellow)
    if (duo.topWords.length > 0) {
      ctx.font = `700 ${topPx}px "Bebas Neue", sans-serif`;
      const gap = topPx * 0.2;
      const widths = duo.topWords.map((w) => ctx.measureText(w.text).width);
      const totalW = widths.reduce((a, b) => a + b, 0) + Math.max(0, widths.length - 1) * gap;
      let cursorX = centerX - totalW / 2;
      const topY = centerY - bottomPx * 0.42;

      duo.topWords.forEach((w, i) => {
        if (w.opacity > 0.01) {
          ctx.save();
          ctx.globalAlpha = w.opacity;
          ctx.translate(cursorX + widths[i] / 2, topY + w.translateY * scale);
          ctx.scale(w.scale, w.scale);
          ctx.shadowColor = duo.topColor;
          ctx.shadowBlur = Math.max(8, 26 * duo.glowPulse * scale);
          ctx.fillStyle = duo.topColor;
          ctx.fillText(w.text, -widths[i] / 2, 0);
          ctx.restore();
        }
        cursorX += widths[i] + gap;
      });
    }

    // Draw bottom brush script line (Kaushan Script, crisp white)
    if (duo.bottomWords.length > 0) {
      ctx.font = `400 ${bottomPx}px "Kaushan Script", "Poppins", cursive, sans-serif`;
      const gap = bottomPx * 0.22;
      const widths = duo.bottomWords.map((w) => ctx.measureText(w.text).width);
      const totalW = widths.reduce((a, b) => a + b, 0) + Math.max(0, widths.length - 1) * gap;
      let cursorX = centerX - totalW / 2;
      const botY = centerY + bottomPx * 0.34;

      duo.bottomWords.forEach((w, i) => {
        if (w.opacity > 0.01) {
          ctx.save();
          ctx.globalAlpha = w.opacity;
          ctx.translate(cursorX + widths[i] / 2, botY + w.translateY * scale);
          ctx.rotate((w.rotateDeg * Math.PI) / 180);
          ctx.scale(w.scale, w.scale);
          ctx.shadowColor = "rgba(0,0,0,0.65)";
          ctx.shadowBlur = Math.max(4, 10 * scale);
          ctx.fillStyle = duo.bottomColor;
          ctx.fillText(w.text, -widths[i] / 2, 0);
          ctx.restore();
        }
        cursorX += widths[i] + gap;
      });
    }

    ctx.restore();
    return;
  }

  if (effectiveTemplate.wordLayout === "mr-beast-pop" && activeSegment) {
    const scale = height / 1080;
    const fontPx = Math.max(
      28,
      Math.round(
        computeResponsiveFontSize({
          frameWidth: width,
          frameHeight: height,
          textSizePercent: effectiveStyle.textSizePercent ?? 100,
        }) * 1.18
      )
    );
    const strokePx = Math.max(4, Math.round(fontPx * 0.14));
    const beastWords = computeMrBeastWords(
      activeSegment,
      currentTime,
      effectiveTemplate,
      effectiveStyle
    );
    const centerX = (effectiveStyle.positionX / 100) * width;
    const centerY = (effectiveStyle.positionY / 100) * height;
    const maxRowWidth = width * 0.9;

    ctx.save();
    ctx.font = `400 ${fontPx}px "Luckiest Guy", "Bebas Neue", sans-serif`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.lineJoin = "round";
    ctx.miterLimit = 2;

    const spaceW = ctx.measureText(" ").width + fontPx * 0.08;
    const rows: Array<typeof beastWords> = [];
    let currentRow: typeof beastWords = [];
    let currentW = 0;

    for (const w of beastWords) {
      const ww = ctx.measureText(w.text).width;
      const nextW = currentRow.length ? currentW + spaceW + ww : ww;
      if (currentRow.length && nextW > maxRowWidth) {
        rows.push(currentRow);
        currentRow = [w];
        currentW = ww;
      } else {
        currentRow.push(w);
        currentW = nextW;
      }
    }
    if (currentRow.length) rows.push(currentRow);

    const rowHeight = fontPx * 1.15;
    const startY = centerY - ((rows.length - 1) * rowHeight) / 2;

    rows.forEach((row, rIdx) => {
      const y = startY + rIdx * rowHeight;
      const widths = row.map((w) => ctx.measureText(w.text).width);
      const totalW = widths.reduce((a, b) => a + b, 0) + Math.max(0, row.length - 1) * spaceW;
      let cursorX = centerX - totalW / 2;

      row.forEach((w, i) => {
        if (w.opacity > 0.01) {
          ctx.save();
          ctx.globalAlpha = w.opacity;
          ctx.translate(cursorX + widths[i] / 2, y + w.translateY * scale);
          ctx.rotate((w.rotateDeg * Math.PI) / 180);
          ctx.scale(w.scale, w.scale);
          ctx.shadowColor = "rgba(0,0,0,0.75)";
          ctx.shadowBlur = Math.max(4, 10 * scale);
          ctx.shadowOffsetY = Math.max(2, 5 * scale);
          ctx.lineWidth = strokePx;
          ctx.strokeStyle = effectiveTemplate.colors.outline || "#000000";
          ctx.strokeText(w.text, 0, 0);
          ctx.shadowColor = "transparent";
          ctx.fillStyle = w.color;
          ctx.fillText(w.text, 0, 0);
          ctx.restore();
        }
        cursorX += widths[i] + spaceW;
      });
    });

    ctx.restore();
    return;
  }

  if ((effectiveTemplate.wordLayout === "black-punch-slam" || effectiveTemplate.wordLayout === "tabahi-slam") && activeSegment) {
    const scale = height / 1080;
    const isBlackPunch = effectiveTemplate.wordLayout === "black-punch-slam";
    const fontPx = Math.max(
      28,
      Math.round(
        computeResponsiveFontSize({
          frameWidth: width,
          frameHeight: height,
          textSizePercent: effectiveStyle.textSizePercent ?? 100,
        }) * (isBlackPunch ? 1.24 : 1.22)
      )
    );
    const strokePx = isBlackPunch
      ? Math.max(2, fontPx * 0.045)
      : Math.max(4, Math.round(fontPx * 0.14));
    const words = isBlackPunch
      ? computeBlackPunchWords(activeSegment, currentTime, effectiveTemplate, effectiveStyle)
      : computeTabahiWords(activeSegment, currentTime, effectiveTemplate, effectiveStyle);
    const centerX = (effectiveStyle.positionX / 100) * width;
    const centerY = (effectiveStyle.positionY / 100) * height;
    const maxRowWidth = width * 0.9;

    ctx.save();
    ctx.font = isBlackPunch
      ? `700 ${fontPx}px "Bebas Neue", sans-serif`
      : `400 ${fontPx}px "Bangers", "Bebas Neue", sans-serif`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.lineJoin = "round";
    ctx.miterLimit = 2;

    const spaceW = ctx.measureText(" ").width + fontPx * 0.08;
    const rows: Array<typeof words> = [];
    let currentRow: typeof words = [];
    let currentW = 0;

    for (const w of words) {
      const ww = ctx.measureText(w.text).width;
      const nextW = currentRow.length ? currentW + spaceW + ww : ww;
      if (currentRow.length && nextW > maxRowWidth) {
        rows.push(currentRow);
        currentRow = [w];
        currentW = ww;
      } else {
        currentRow.push(w);
        currentW = nextW;
      }
    }
    if (currentRow.length) rows.push(currentRow);

    const rowHeight = fontPx * 1.15;
    const startY = centerY - ((rows.length - 1) * rowHeight) / 2;

    rows.forEach((row, rIdx) => {
      const y = startY + rIdx * rowHeight;
      const widths = row.map((w) => ctx.measureText(w.text).width);
      const totalW = widths.reduce((a, b) => a + b, 0) + Math.max(0, row.length - 1) * spaceW;
      let cursorX = centerX - totalW / 2;

      row.forEach((w, i) => {
        if (w.opacity > 0.01) {
          ctx.save();
          ctx.globalAlpha = w.opacity;
          ctx.translate(cursorX + widths[i] / 2 + w.translateX * scale, y + w.translateY * scale);
          ctx.rotate((w.rotateDeg * Math.PI) / 180);
          ctx.scale(w.scale, w.scale);
          if (isBlackPunch) {
            ctx.fillStyle = w.fillColor;
            ctx.fillText(w.text, 0, 0);
            ctx.shadowColor = `rgba(255,255,255,${(0.45 * w.glowStrength).toFixed(2)})`;
            ctx.shadowBlur = Math.max(4, 12 * w.glowStrength * scale);
            ctx.lineWidth = strokePx;
            ctx.strokeStyle = w.strokeColor;
            ctx.strokeText(w.text, 0, 0);
          } else {
            ctx.shadowColor = "rgba(0,0,0,0.75)";
            ctx.shadowBlur = Math.max(4, 10 * scale);
            ctx.shadowOffsetY = Math.max(2, 5 * scale);
            ctx.lineWidth = strokePx;
            ctx.strokeStyle = w.strokeColor;
            ctx.strokeText(w.text, 0, 0);
            ctx.shadowColor = "transparent";
            ctx.fillStyle = w.fillColor;
            ctx.fillText(w.text, 0, 0);
          }
          ctx.restore();
        }
        cursorX += widths[i] + spaceW;
      });
    });

    ctx.restore();
    return;
  }

  if (effectiveTemplate.wordLayout === "wasi-editorial" && activeSegment) {
    const scale = height / 1080;
    const basePx = computeResponsiveFontSize({
      frameWidth: width,
      frameHeight: height,
      textSizePercent: effectiveStyle.textSizePercent ?? 100,
    });
    const wasi = computeWasiState(activeSegment, currentTime, effectiveTemplate, effectiveStyle);
    let heroPx = Math.max(32, Math.round(basePx * 1.48));
    const maxW = width * 0.88;

    ctx.save();
    ctx.font = `800 ${heroPx}px "Poppins", sans-serif`;
    const rawHeroW = ctx.measureText(wasi.hero.text).width;
    if (rawHeroW > maxW && rawHeroW > 0) {
      heroPx = Math.max(24, Math.round(heroPx * (maxW / rawHeroW)));
      ctx.font = `800 ${heroPx}px "Poppins", sans-serif`;
    }
    const heroW = ctx.measureText(wasi.hero.text).width;
    const sidePx = Math.max(16, Math.round(heroPx * 0.34));
    const centerX = (effectiveStyle.positionX / 100) * width;
    const centerY = (effectiveStyle.positionY / 100) * height;
    const leftEdge = centerX - heroW / 2;
    const rightEdge = centerX + heroW / 2;

    ctx.textBaseline = "middle";

    // Kicker flush-left above hero
    if (wasi.kicker && wasi.kicker.opacity > 0.01) {
      ctx.save();
      ctx.globalAlpha = wasi.kicker.opacity;
      ctx.font = `700 ${sidePx}px "Poppins", sans-serif`;
      ctx.textAlign = "left";
      ctx.shadowColor = "rgba(0,0,0,0.65)";
      ctx.shadowBlur = Math.max(3, 6 * scale);
      ctx.fillStyle = wasi.textColor;
      ctx.fillText(
        wasi.kicker.text,
        leftEdge + wasi.kicker.translateX * scale,
        centerY - heroPx * 0.56 + wasi.kicker.translateY * scale
      );
      ctx.restore();
    }

    // Center bold neon-lime hero
    if (wasi.hero.opacity > 0.01) {
      ctx.save();
      ctx.globalAlpha = wasi.hero.opacity;
      ctx.font = `800 ${heroPx}px "Poppins", sans-serif`;
      ctx.textAlign = "center";
      ctx.translate(centerX, centerY + wasi.hero.translateY * scale);
      ctx.scale(wasi.hero.scale, wasi.hero.scale);
      ctx.shadowColor = wasi.heroColor;
      ctx.shadowBlur = Math.max(6, 18 * wasi.glowStrength * scale);
      ctx.fillStyle = wasi.heroColor;
      ctx.fillText(wasi.hero.text, 0, 0);
      ctx.restore();
    }

    // Tail flush-right below hero
    if (wasi.tail && wasi.tail.opacity > 0.01) {
      ctx.save();
      ctx.globalAlpha = wasi.tail.opacity;
      ctx.font = `700 ${sidePx}px "Poppins", sans-serif`;
      ctx.textAlign = "right";
      ctx.shadowColor = "rgba(0,0,0,0.65)";
      ctx.shadowBlur = Math.max(3, 6 * scale);
      ctx.fillStyle = wasi.textColor;
      ctx.fillText(
        wasi.tail.text,
        rightEdge + wasi.tail.translateX * scale,
        centerY + heroPx * 0.58 + wasi.tail.translateY * scale
      );
      ctx.restore();
    }

    ctx.restore();
    return;
  }

  if (effectiveTemplate.wordLayout === "goa-swirl" && activeSegment) {
    const scale = height / 1080;
    const basePx = Math.max(24, Math.round(computeResponsiveFontSize({ frameWidth: width, frameHeight: height, textSizePercent: effectiveStyle.textSizePercent ?? 100 }) * 1.12));
    const goa = computeGoaState(activeSegment, currentTime, effectiveTemplate, effectiveStyle);
    const centerX = (effectiveStyle.positionX / 100) * width;
    const centerY = (effectiveStyle.positionY / 100) * height;
    ctx.save();
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    const gap = basePx * 0.22;
    const measured = goa.words.map((w) => {
      const px = Math.round(basePx * (w.isAccent ? 1.16 : 1));
      ctx.font = w.isAccent ? `400 ${px}px "Kaushan Script", cursive` : `800 ${px}px "Poppins", sans-serif`;
      return { w, px, width: ctx.measureText(w.text).width };
    });
    const totalW = measured.reduce((s, m) => s + m.width, 0) + Math.max(0, measured.length - 1) * gap;
    let cursorX = centerX - totalW / 2;
    for (const m of measured) {
      if (m.w.opacity > 0.01) {
        ctx.save();
        ctx.globalAlpha = m.w.opacity;
        ctx.font = m.w.isAccent ? `400 ${m.px}px "Kaushan Script", cursive` : `800 ${m.px}px "Poppins", sans-serif`;
        ctx.translate(cursorX + m.width / 2, centerY + m.w.translateY * scale);
        ctx.scale(m.w.scale, m.w.scale);
        ctx.shadowColor = m.w.isAccent ? goa.accentColor : "rgba(0,0,0,0.65)";
        ctx.shadowBlur = Math.max(4, (m.w.isAccent ? 18 : 8) * scale);
        ctx.fillStyle = m.w.color;
        ctx.fillText(m.w.text, -m.width / 2, 0);
        ctx.restore();
      }
      cursorX += m.width + gap;
    }
    if (goa.swirlProgress > 0.02) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, goa.swirlProgress * 1.1);
      ctx.strokeStyle = goa.accentColor;
      ctx.shadowColor = goa.accentColor;
      ctx.shadowBlur = Math.max(4, 10 * scale);
      ctx.lineWidth = Math.max(2, 4 * scale);
      ctx.setLineDash([Math.max(2, 3 * scale), Math.max(6, 9 * scale)]);
      ctx.beginPath();
      const sw = Math.min(totalW * 0.9, width * 0.6);
      const startX = centerX - sw / 2;
      const baseY = centerY + basePx * 0.85;
      const steps = Math.max(2, Math.floor(60 * goa.swirlProgress));
      for (let i = 0; i <= steps; i++) {
        const t = i / 60;
        const px = startX + t * sw;
        const py = baseY + Math.sin(t * Math.PI * 6) * (10 * scale);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
    return;
  }

  if ((effectiveTemplate.wordLayout === "karachi-glow" || effectiveTemplate.wordLayout === "devin-jatho-duo") && activeSegment) {
    const scale = height / 1080;
    const isKarachi = effectiveTemplate.wordLayout === "karachi-glow";
    const basePx = computeResponsiveFontSize({ frameWidth: width, frameHeight: height, textSizePercent: effectiveStyle.textSizePercent ?? 100 });
    const st = computeTwoTierGlowState(activeSegment, currentTime, effectiveTemplate, effectiveStyle);
    const centerX = (effectiveStyle.positionX / 100) * width;
    const centerY = (effectiveStyle.positionY / 100) * height;
    const topPx = Math.max(18, Math.round(basePx * (isKarachi ? 0.56 : 0.88)));
    const botPx = Math.max(24, Math.round(basePx * (isKarachi ? 1.12 : 1.02)));
    const drawRow = (list: typeof st.topWords, font: string, px: number, y: number, glowColor: string, blurBase: number) => {
      if (!list.length) return;
      ctx.font = font;
      const gap = px * 0.22;
      const widths = list.map((w) => ctx.measureText(w.text).width);
      const totalW = widths.reduce((a, b) => a + b, 0) + Math.max(0, widths.length - 1) * gap;
      let cx = centerX - totalW / 2;
      list.forEach((w, i) => {
        if (w.opacity > 0.01) {
          ctx.save();
          ctx.globalAlpha = w.opacity;
          ctx.translate(cx + widths[i] / 2, y + w.translateY * scale);
          ctx.scale(w.scale, w.scale);
          ctx.shadowColor = glowColor;
          ctx.shadowBlur = Math.max(6, blurBase * st.glowPulse * scale);
          ctx.fillStyle = w.color;
          ctx.fillText(w.text, -widths[i] / 2, 0);
          ctx.restore();
        }
        cx += widths[i] + gap;
      });
    };
    ctx.save();
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    drawRow(st.topWords, `${isKarachi ? 600 : 800} ${topPx}px "Poppins", sans-serif`, topPx, centerY - botPx * 0.55, st.topColor, 16);
    drawRow(st.bottomWords, isKarachi ? `700 ${botPx}px "Libre Bodoni", Georgia, serif` : `800 ${botPx}px "Poppins", sans-serif`, botPx, centerY + botPx * 0.35, st.bottomColor, 26);
    ctx.restore();
    return;
  }

  if (effectiveTemplate.wordLayout === "liquid-glass-pill" && activeSegment) {
    const scale = height / 1080;
    const fontPx = Math.max(20, Math.round(computeResponsiveFontSize({ frameWidth: width, frameHeight: height, textSizePercent: effectiveStyle.textSizePercent ?? 100 }) * 0.92));
    const lg = computeLiquidGlassState(activeSegment, currentTime, effectiveTemplate, effectiveStyle);
    const centerX = (effectiveStyle.positionX / 100) * width;
    const centerY = (effectiveStyle.positionY / 100) * height;
    ctx.save();
    ctx.font = `500 ${fontPx}px "Poppins", sans-serif`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    const gap = fontPx * 0.26;
    const widths = lg.words.map((w) => ctx.measureText(w.text).width);
    const totalW = widths.reduce((a, b) => a + b, 0) + Math.max(0, widths.length - 1) * gap;
    const padX = Math.round(28 * scale);
    const padY = Math.round(16 * scale);
    ctx.translate(centerX, centerY);
    ctx.scale(lg.pillScale, lg.pillScale);
    ctx.globalAlpha = lg.pillOpacity;
    ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
    ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
    ctx.lineWidth = Math.max(1, 1.5 * scale);
    ctx.beginPath();
    ctx.roundRect(-totalW / 2 - padX, -fontPx * 0.65 - padY, totalW + padX * 2, fontPx * 1.3 + padY * 2, Math.round(18 * scale));
    ctx.fill();
    ctx.stroke();
    let cx = -totalW / 2;
    lg.words.forEach((w, i) => {
      ctx.globalAlpha = lg.pillOpacity * w.brightness;
      ctx.fillStyle = lg.textColor;
      ctx.fillText(w.text, cx, 0);
      cx += widths[i] + gap;
    });
    ctx.restore();
    return;
  }

  if (effectiveTemplate.wordLayout === "dynamic-editorial" && activeSegment) {
    const scale = height / 1080;
    const basePx = computeResponsiveFontSize({ frameWidth: width, frameHeight: height, textSizePercent: effectiveStyle.textSizePercent ?? 100 });
    const dy = computeDynamicState(activeSegment, currentTime, effectiveTemplate, effectiveStyle);
    const heroPx = Math.max(28, Math.round(basePx * 1.28));
    const serifPx = Math.max(20, Math.round(heroPx * 0.72));
    const leadPx = Math.max(14, Math.round(heroPx * 0.42));
    const centerX = (effectiveStyle.positionX / 100) * width;
    const centerY = (effectiveStyle.positionY / 100) * height;
    ctx.save();
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    if (dy.topItalic && dy.topItalic.opacity > 0.01) {
      ctx.globalAlpha = dy.topItalic.opacity;
      ctx.font = `italic 700 ${serifPx}px "Libre Bodoni", Georgia, serif`;
      ctx.fillStyle = dy.topItalic.color;
      ctx.fillText(dy.topItalic.text, centerX, centerY - heroPx * 0.8 + dy.topItalic.translateY * scale);
    }
    if (dy.midHero.opacity > 0.01) {
      ctx.globalAlpha = dy.midHero.opacity;
      ctx.font = `800 ${heroPx}px "Poppins", sans-serif`;
      ctx.fillStyle = dy.midHero.color;
      const hw = ctx.measureText(dy.midHero.text).width;
      ctx.fillText(dy.midHero.text, centerX + (dy.midLead ? leadPx * 0.6 : 0), centerY + dy.midHero.translateY * scale);
      if (dy.midLead && dy.midLead.opacity > 0.01) {
        ctx.globalAlpha = dy.midLead.opacity;
        ctx.font = `700 ${leadPx}px "Poppins", sans-serif`;
        ctx.textAlign = "right";
        ctx.fillStyle = dy.midLead.color;
        ctx.fillText(dy.midLead.text, centerX - hw / 2 + (dy.midLead ? leadPx * 0.45 : 0), centerY + leadPx * 0.15 + dy.midLead.translateY * scale);
      }
    }
    if (dy.botItalic && dy.botItalic.opacity > 0.01) {
      ctx.globalAlpha = dy.botItalic.opacity;
      ctx.textAlign = "center";
      const line = dy.botLead ? `${dy.botLead.text} ${dy.botItalic.text}` : dy.botItalic.text;
      ctx.font = `italic 700 ${serifPx}px "Libre Bodoni", Georgia, serif`;
      ctx.fillStyle = dy.botItalic.color;
      ctx.fillText(line, centerX, centerY + heroPx * 0.68 + dy.botItalic.translateY * scale);
    }
    ctx.restore();
    return;
  }

  if (effectiveTemplate.wordLayout === "editorial-nestled-red" && activeSegment) {
    const scale = height / 1080;
    const basePx = computeResponsiveFontSize({
      frameWidth: width,
      frameHeight: height,
      textSizePercent: effectiveStyle.textSizePercent ?? 100,
    });
    const ed = computeEditorialLockupState(activeSegment, currentTime, effectiveTemplate, effectiveStyle);
    let heroPx = Math.max(36, Math.round(basePx * 1.6));
    const maxW = width * 0.88;

    ctx.save();
    ctx.font = `700 ${heroPx}px "Libre Bodoni", Georgia, serif`;
    const rawW = ctx.measureText(ed.hero.text).width;
    if (rawW > maxW && rawW > 0) {
      heroPx = Math.max(24, Math.round(heroPx * (maxW / rawW)));
      ctx.font = `700 ${heroPx}px "Libre Bodoni", Georgia, serif`;
    }
    const heroW = ctx.measureText(ed.hero.text).width;
    const sidePx = Math.max(16, Math.round(heroPx * 0.31));
    const centerX = (effectiveStyle.positionX / 100) * width;
    const centerY = (effectiveStyle.positionY / 100) * height;
    const heroLeft = centerX - heroW / 2;
    const heroRight = centerX + heroW / 2;
    ctx.textBaseline = "middle";

    // Draw hero word with dark crimson shadow + soft red glow
    if (ed.hero.opacity > 0.01) {
      ctx.save();
      ctx.globalAlpha = ed.hero.opacity;
      ctx.font = `700 ${heroPx}px "Libre Bodoni", Georgia, serif`;
      ctx.textAlign = "center";
      ctx.translate(centerX, centerY + ed.hero.translateY * scale);
      ctx.scale(ed.hero.scale, ed.hero.scale);
      ctx.shadowColor = "#510606";
      ctx.shadowOffsetX = 2 * scale;
      ctx.shadowOffsetY = 2 * scale;
      ctx.shadowBlur = Math.max(3, 6 * scale);
      ctx.fillStyle = ed.heroColor;
      ctx.fillText(ed.hero.text, 0, 0);
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
      ctx.shadowColor = ed.heroColor;
      ctx.shadowBlur = Math.max(6, 16 * ed.glowPulse * scale);
      ctx.fillText(ed.hero.text, 0, 0);
      ctx.restore();
    }

    // Kicker nestled in the notch right after the hero's first capital letter
    if (ed.kicker && ed.kicker.opacity > 0.01) {
      ctx.save();
      ctx.globalAlpha = ed.kicker.opacity;
      ctx.font = `500 ${sidePx}px "Poppins", sans-serif`;
      ctx.textAlign = "left";
      ctx.shadowColor = "rgba(0,0,0,0.8)";
      ctx.shadowBlur = Math.max(2, 5 * scale);
      ctx.fillStyle = ed.textColor;
      ctx.fillText(
        ed.kicker.text,
        heroLeft + heroW * 0.2 + ed.kicker.translateX * scale,
        centerY - heroPx * 0.34 + ed.kicker.translateY * scale
      );
      ctx.restore();
    }

    // Tail right-aligned directly under hero's right edge
    if (ed.tail && ed.tail.opacity > 0.01) {
      ctx.save();
      ctx.globalAlpha = ed.tail.opacity;
      ctx.font = `400 ${sidePx}px "Poppins", sans-serif`;
      ctx.textAlign = "right";
      ctx.shadowColor = "rgba(0,0,0,0.8)";
      ctx.shadowBlur = Math.max(2, 5 * scale);
      ctx.fillStyle = ed.textColor;
      ctx.fillText(
        ed.tail.text,
        heroRight - heroW * 0.02 + ed.tail.translateX * scale,
        centerY + heroPx * 0.48 + ed.tail.translateY * scale
      );
      ctx.restore();
    }

    ctx.restore();
    return;
  }

  if (effectiveTemplate.wordLayout === "islamabad-circle" && activeSegment) {
    const scale = height / 1080;
    const basePx = computeResponsiveFontSize({ frameWidth: width, frameHeight: height, textSizePercent: effectiveStyle.textSizePercent ?? 100 });
    const isb = computeIslamabadState(activeSegment, currentTime, effectiveTemplate, effectiveStyle);
    const rowPx = Math.max(28, Math.round(basePx * 1.18));
    const scriptPx = Math.max(16, Math.round(rowPx * 0.48));
    const lineStep = rowPx * 0.92;
    const startX = (effectiveStyle.positionX / 100) * width - width * 0.18;
    const startY = (effectiveStyle.positionY / 100) * height - ((isb.upperRows.length - 1) * lineStep) / 2;

    ctx.save();
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    isb.upperRows.forEach((row, idx) => {
      if (row.opacity <= 0.01) return;
      const y = startY + idx * lineStep;
      ctx.save();
      ctx.globalAlpha = row.opacity;
      ctx.font = `700 ${rowPx}px "Bebas Neue", sans-serif`;
      const rw = ctx.measureText(row.text).width;
      ctx.translate(startX + row.translateX * scale, y + row.translateY * scale);
      ctx.transform(row.scale, 0, -0.17, row.scale, 0, 0);
      ctx.shadowColor = "rgba(0,0,0,0.7)";
      ctx.shadowBlur = Math.max(4, 10 * scale);
      ctx.fillStyle = row.color;
      ctx.fillText(row.text, 0, 0);
      ctx.restore();

      if (idx === 0 && isb.circleProgress > 0.02) {
        ctx.save();
        ctx.strokeStyle = isb.circleColor;
        ctx.shadowColor = isb.circleColor;
        ctx.shadowBlur = Math.max(3, 8 * scale);
        ctx.lineWidth = Math.max(2, 4 * scale);
        ctx.beginPath();
        ctx.ellipse(
          startX + rw / 2,
          y,
          rw * 0.62,
          rowPx * 0.56,
          -0.06,
          -Math.PI * 0.15,
          -Math.PI * 0.15 + Math.PI * 2.08 * isb.circleProgress
        );
        ctx.stroke();
        ctx.restore();
      }
    });
    if (isb.scriptTail && isb.scriptTail.opacity > 0.01) {
      ctx.save();
      ctx.globalAlpha = isb.scriptTail.opacity;
      ctx.font = `400 ${scriptPx}px "Kaushan Script", cursive`;
      ctx.fillStyle = isb.scriptTail.color;
      ctx.shadowColor = "rgba(0,0,0,0.7)";
      ctx.shadowBlur = Math.max(3, 6 * scale);
      ctx.fillText(isb.scriptTail.text, startX, startY + isb.upperRows.length * lineStep + scriptPx * 0.35 + isb.scriptTail.translateY * scale);
      ctx.restore();
    }
    ctx.restore();
    return;
  }

  if (effectiveTemplate.wordLayout === "spotlight-punch" && activeSegment) {
    const scale = height / 1080;
    const basePx = computeResponsiveFontSize({ frameWidth: width, frameHeight: height, textSizePercent: effectiveStyle.textSizePercent ?? 100 });
    const rows = computeSpotlightRows(activeSegment, currentTime, effectiveTemplate, effectiveStyle);
    const smallPx = Math.max(18, Math.round(basePx * 0.7));
    const heroPx = Math.max(30, Math.round(smallPx * 1.88));
    const lineStep = heroPx * 0.96;
    const centerX = (effectiveStyle.positionX / 100) * width;
    const startY = (effectiveStyle.positionY / 100) * height - ((rows.length - 1) * lineStep) / 2;

    ctx.save();
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    rows.forEach((row, rIdx) => {
      const y = startY + rIdx * lineStep + heroPx * 0.32;
      const gap = smallPx * 0.42;
      const measured = row.map((w) => {
        const px = w.isHero ? heroPx : smallPx;
        ctx.font = `${w.isHero ? 800 : 700} ${px}px "Poppins", sans-serif`;
        return { w, px, width: ctx.measureText(w.text).width };
      });
      const totalW = measured.reduce((s, m) => s + m.width, 0) + Math.max(0, measured.length - 1) * gap;
      let cx = centerX - totalW / 2;
      for (const m of measured) {
        if (m.w.opacity > 0.01) {
          ctx.save();
          ctx.globalAlpha = m.w.opacity;
          ctx.font = `${m.w.isHero ? 800 : 700} ${m.px}px "Poppins", sans-serif`;
          ctx.translate(cx + m.width / 2, y + m.w.translateY * scale);
          ctx.scale(m.w.scale, m.w.scale);
          ctx.shadowColor = "rgba(0,0,0,0.68)";
          ctx.shadowBlur = Math.max(4, (m.w.isHero ? 12 : 6) * scale);
          ctx.fillStyle = m.w.color;
          ctx.fillText(m.w.text, -m.width / 2, 0);
          ctx.restore();
        }
        cx += m.width + gap;
      }
    });
    ctx.restore();
    return;
  }

  if ((effectiveTemplate.wordLayout === "gfxm-orange" || effectiveTemplate.wordLayout === "ij-cream" || effectiveTemplate.wordLayout === "usman-script") && activeSegment) {
    const scale = height / 1080;
    const basePx = computeResponsiveFontSize({ frameWidth: width, frameHeight: height, textSizePercent: effectiveStyle.textSizePercent ?? 100 });
    const centerX = (effectiveStyle.positionX / 100) * width;
    const centerY = (effectiveStyle.positionY / 100) * height;
    const words = activeSegment.text.trim().split(/\s+/).filter(Boolean);
    const elapsed = Math.max(0, currentTime - activeSegment.start);
    const p = Math.min(1, elapsed / 0.55);
    const eased = 1 - Math.pow(1 - p, 3);

    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.globalAlpha = p;

    if (effectiveTemplate.wordLayout === "gfxm-orange") {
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
      const heroPx = Math.max(38, Math.round(basePx * 1.65));
      const midPx = Math.max(18, Math.round(heroPx * 0.3));
      const orangeColor = effectiveStyle.activeWordColor || "#F97316";
      const smallFade = Math.min(1, elapsed / 0.45);
      const grad = ctx.createLinearGradient(0, centerY - heroPx * 0.5, 0, centerY + heroPx * 0.5);
      grad.addColorStop(0, "#FFB703");
      grad.addColorStop(0.58, orangeColor);
      grad.addColorStop(1, "#C2410C");

      // Draw 2 big orange words rising UP behind the small white serif text
      ctx.font = `700 ${heroPx}px "Bebas Neue", sans-serif`;
      const gap = heroPx * 0.16;
      const bwWidths = bgWords.map((bw) => ctx.measureText(bw).width);
      const totalBgW = bwWidths.reduce((a, b) => a + b, 0) + Math.max(0, bgWords.length - 1) * gap;
      let cx = centerX - totalBgW / 2;
      ctx.textAlign = "left";
      ctx.shadowColor = "rgba(0,0,0,0.6)";
      ctx.shadowBlur = Math.max(4, 12 * scale);
      ctx.fillStyle = grad;
      bgWords.forEach((bw, idx) => {
        const delay = idx === 0 ? 0.25 : 0.4;
        const wp = Math.min(1, Math.max(0, (elapsed - delay) / 0.52));
        const we = 1 - Math.pow(1 - wp, 3);
        if (wp > 0.01) {
          ctx.save();
          ctx.globalAlpha = wp;
          ctx.fillText(bw, cx, centerY + (1 - we) * 32 * scale);
          ctx.restore();
        }
        cx += bwWidths[idx] + gap;
      });

      // Draw small white serif text FIRST in front with pure fade
      if (midText && smallFade > 0.01) {
        ctx.save();
        ctx.globalAlpha = smallFade;
        ctx.textAlign = "center";
        ctx.font = `italic 700 ${midPx}px "Libre Bodoni", Georgia, serif`;
        ctx.shadowColor = "rgba(0,0,0,0.95)";
        ctx.shadowBlur = Math.max(4, 10 * scale);
        ctx.fillStyle = effectiveStyle.color || "#FFFFFF";
        ctx.fillText(midText, centerX, centerY);
        ctx.restore();
      }
    } else if (effectiveTemplate.wordLayout === "ij-cream") {
      const topCount = words.length <= 2 ? 1 : Math.min(3, Math.ceil(words.length / 2));
      const topWords = words.slice(0, topCount).map((w) => w.toUpperCase());
      const botWords = words.slice(topCount).map((w) => w.toUpperCase());
      const topPx = Math.max(16, Math.round(basePx * 0.56));
      const botPx = Math.max(26, Math.round(basePx * 1.15));
      const cream = effectiveStyle.color || "#EAE3CA";
      const segDur = Math.max(0.6, activeSegment.end - activeSegment.start);
      const perWordStep = Math.min(0.28, (segDur * 0.65) / Math.max(1, words.length));
      const wordFade = (globalIdx: number) =>
        Math.min(1, Math.max(0, (elapsed - globalIdx * perWordStep) / 0.36));

      ctx.fillStyle = cream;
      ctx.shadowColor = "rgba(0,0,0,0.48)";
      ctx.shadowBlur = Math.max(1, 3 * scale);

      // Measure bottom line width for justifying top line
      ctx.font = `800 ${botPx}px "Poppins", sans-serif`;
      const botGap = botPx * 0.22;
      const bwWidths = botWords.map((bw) => ctx.measureText(bw).width);
      const botW = botWords.length
        ? bwWidths.reduce((a, b) => a + b, 0) + Math.max(0, botWords.length - 1) * botGap
        : width * 0.4;

      if (botWords.length > 0) {
        let bx = centerX - botW / 2;
        ctx.textAlign = "left";
        botWords.forEach((bw, idx) => {
          const op = wordFade(topCount + idx);
          if (op > 0.01) {
            ctx.save();
            ctx.globalAlpha = op;
            ctx.fillText(bw, bx, centerY + botPx * 0.25);
            ctx.restore();
          }
          bx += bwWidths[idx] + botGap;
        });
      }

      // Justify topWords word-by-word fade across the exact width of the bottom line
      ctx.font = `500 ${topPx}px "Poppins", sans-serif`;
      const twWidths = topWords.map((tw) => ctx.measureText(tw).width);
      const totalTwW = twWidths.reduce((a, b) => a + b, 0);
      const gap =
        topWords.length > 1
          ? Math.max(8 * scale, (botW - totalTwW) / (topWords.length - 1))
          : 0;
      let cx =
        topWords.length > 1
          ? centerX - (totalTwW + gap * (topWords.length - 1)) / 2
          : centerX - twWidths[0] / 2;
      ctx.textAlign = "left";
      topWords.forEach((tw, i) => {
        const op = wordFade(i);
        if (op > 0.01) {
          ctx.save();
          ctx.globalAlpha = op;
          ctx.fillText(tw, cx, centerY - botPx * 0.55);
          ctx.restore();
        }
        cx += twWidths[i] + gap;
      });
    } else {
      const topCount = words.length <= 2 ? 0 : Math.min(3, Math.ceil(words.length / 2));
      const topLine = topCount > 0 ? words.slice(0, topCount).join(" ") : "";
      const mainLine = words.slice(topCount).join(" ");
      const mainPx = Math.max(34, Math.round(basePx * 1.42));
      const topPx = Math.max(22, Math.round(mainPx * 0.56));
      const ink = effectiveStyle.color || "#234E52";

      ctx.font = `700 ${mainPx}px "Caveat", "Kaushan Script", cursive`;
      const mainW = ctx.measureText(mainLine).width;
      ctx.font = `700 ${topPx}px "Caveat", "Kaushan Script", cursive`;
      const topW = topLine ? ctx.measureText(topLine).width : 0;
      const boxW = Math.max(mainW, topW) + 48 * scale;
      const boxH = mainPx * (topLine ? 2.05 : 1.45);

      if (effectiveStyle.background) {
        ctx.save();
        ctx.fillStyle = "rgba(250, 246, 240, 0.94)";
        ctx.shadowColor = "rgba(0,0,0,0.28)";
        ctx.shadowBlur = Math.max(8, 22 * scale);
        ctx.beginPath();
        ctx.roundRect(centerX - boxW / 2, centerY - boxH / 2, boxW, boxH, Math.round(14 * scale));
        ctx.fill();
        ctx.restore();
      }

      ctx.fillStyle = ink;
      ctx.shadowColor = "transparent";
      if (topLine) {
        ctx.font = `700 ${topPx}px "Caveat", "Kaushan Script", cursive`;
        ctx.fillText(topLine, centerX, centerY - mainPx * 0.42);
      }
      ctx.font = `700 ${mainPx}px "Caveat", "Kaushan Script", cursive`;
      ctx.fillText(mainLine, centerX, centerY + (topLine ? mainPx * 0.14 : 0) + (1 - eased) * 14 * scale);

      const sw = Math.min(boxW * 0.78, mainW * 0.95);
      const uy = centerY + (topLine ? mainPx * 0.68 : mainPx * 0.52);
      ctx.strokeStyle = effectiveStyle.activeWordColor || "#FF5A36";
      ctx.lineWidth = Math.max(3, 5 * scale);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(centerX - sw / 2, uy);
      ctx.quadraticCurveTo(centerX, uy - 8 * scale, centerX - sw / 2 + sw * eased, uy - 2 * scale);
      ctx.stroke();
    }

    ctx.restore();
    return;
  }

  if (!activeSegment) return;

  const scale = height / 1080;
  const weight = effectiveStyle.bold ? "700" : "400";
  const fontStyle = effectiveStyle.italic ? "italic" : "normal";
  const buildFont = (px: number) =>
    `${fontStyle} ${weight} ${px}px "${effectiveStyle.fontFamily}", "Poppins", "Noto Sans", "Noto Sans Devanagari", "Noto Sans Arabic", sans-serif`;

  const fontSize = computeResponsiveFontSize({
    frameWidth: width,
    frameHeight: height,
    textSizePercent: effectiveStyle.textSizePercent ?? 100,
    text: activeSegment.text,
    maxWidthRatio: 0.8,
    measureWidth: (px, sample) => {
      ctx.save();
      ctx.font = buildFont(px);
      const w = ctx.measureText(sample).width;
      ctx.restore();
      return w;
    },
  });
  const fontStack = buildFont(fontSize);

  ctx.save();
  ctx.font = fontStack;
  ctx.textBaseline = "middle";
  ctx.direction = effectiveStyle.rtl ? "rtl" : "ltr";

  const centerX = (effectiveStyle.positionX / 100) * width;
  const baseY = (effectiveStyle.positionY / 100) * height;
  const lineHeight = fontSize * 1.3;

  const frame = computePreviewFrameState(activeSegment, currentTime, effectiveTemplate, effectiveStyle);
  ctx.globalAlpha = frame.containerOpacity;

  const totalLines = frame.lines.length;
  const startY = baseY - ((totalLines - 1) * lineHeight) / 2 + frame.containerTranslateY * scale;

  frame.lines.forEach((line, lineIdx) => {
    const y = startY + lineIdx * lineHeight;
    const spaceWidth = ctx.measureText(" ").width;
    const wordWidths = line.words.map((w) => ctx.measureText(w.text).width);
    const totalWidth =
      wordWidths.reduce((sum, w) => sum + w, 0) + Math.max(0, line.words.length - 1) * spaceWidth;

    if (effectiveStyle.background) {
      const padX = Math.round((effectiveTemplate.boxPadding || 10) * scale);
      const padY = Math.round(((effectiveTemplate.boxPadding || 10) * 0.6) * scale);
      const boxX =
        effectiveStyle.alignment === "left"
          ? centerX - width * 0.44 - padX
          : effectiveStyle.alignment === "right"
            ? centerX + width * 0.44 - totalWidth - padX
            : centerX - totalWidth / 2 - padX;
      ctx.fillStyle = hexToRgba(effectiveStyle.backgroundColor, effectiveStyle.backgroundOpacity);
      ctx.beginPath();
      ctx.roundRect(boxX, y - fontSize * 0.65 - padY, totalWidth + padX * 2, fontSize * 1.3 + padY * 2, Math.round(effectiveTemplate.boxRadius * scale));
      ctx.fill();
    }

    let cursorX =
      effectiveStyle.alignment === "left"
        ? centerX - width * 0.44
        : effectiveStyle.alignment === "right"
          ? centerX + width * 0.44 - totalWidth
          : centerX - totalWidth / 2;

    line.words.forEach((w, wIdx) => {
      const wWidth = wordWidths[wIdx];
      ctx.save();
      ctx.globalAlpha = frame.containerOpacity * w.opacity;
      const wordCenterX = cursorX + wWidth / 2 + w.translateX * scale;
      const wordCenterY = y + w.translateY * scale;
      ctx.translate(wordCenterX, wordCenterY);
      ctx.scale(w.scale, w.scale);

      if (w.pillBackground) {
        const px = 8 * scale;
        const py = 4 * scale;
        ctx.fillStyle = w.pillBackground;
        ctx.beginPath();
        ctx.roundRect(-wWidth / 2 - px, -fontSize * 0.65 - py, wWidth + px * 2, fontSize * 1.3 + py * 2, 6 * scale);
        ctx.fill();
      }

      if (!effectiveStyle.background && effectiveStyle.outlineWidth > 0) {
        ctx.lineWidth = Math.max(1, effectiveStyle.outlineWidth * 2 * scale);
        ctx.strokeStyle = effectiveTemplate.colors.outline || "#000000";
        ctx.lineJoin = "round";
        ctx.strokeText(w.text, -wWidth / 2, 0);
      }

      ctx.fillStyle = w.color;
      ctx.fillText(w.text, -wWidth / 2, 0);

      if (w.underlineProgress > 0) {
        ctx.fillStyle = effectiveStyle.activeWordColor;
        ctx.fillRect(-wWidth / 2, fontSize * 0.58, wWidth * w.underlineProgress, Math.max(2, 4 * scale));
      }

      ctx.restore();
      cursorX += wWidth + spaceWidth;
    });
  });

  ctx.restore();
}

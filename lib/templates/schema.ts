import { z } from "zod";
import type { CaptionStyle } from "@/lib/captions/types";

export const templateAnimationTypeSchema = z.enum([
  "none",
  "word-highlight",
  "pop-word",
  "karaoke-fill",
  "box-highlight",
  "fade",
  "slide-up",
  "typewriter",
  "bounce",
  "shake",
  "underline-sweep",
  "dual-color",
  "gradient-pop",
]);

export type TemplateAnimationType = z.infer<typeof templateAnimationTypeSchema>;

const lockupShadowSchema = z.object({
  color: z.string(),
  offsetX: z.number(),
  offsetY: z.number(),
  blur: z.number().min(0),
});

const lockupGlowSchema = z.object({
  color: z.string(),
  blur: z.number().min(0),
  opacity: z.number().min(0).max(1),
});

const lockupTierSpecSchema = z.object({
  fontFamily: z.string(),
  fontWeight: z.number().int().min(100).max(900),
  fontSize: z.number().positive(),
  renderFontSize: z.number().positive().optional(),
  color: z.string(),
  inkCenterRatio: z.number().optional(),
  baselineDesign: z.number(),
  gapDesign: z.number().optional(),
  shadow: lockupShadowSchema.optional(),
  glow: lockupGlowSchema.optional(),
});

export const redLockupSpecSchema = z.object({
  canvas: z.object({
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    fps: z.number().positive(),
  }).optional(),
  tiers: z.object({
    kicker: lockupTierSpecSchema,
    hero: lockupTierSpecSchema,
    tail: lockupTierSpecSchema,
  }).optional(),
  animation: z.object({
    kickerFrame: z.number().min(0),
    heroStartFrame: z.number().min(0),
    heroEndFrame: z.number().min(0),
    heroRiseDesign: z.number(),
    tailFrames: z.array(z.number().min(0)).min(1),
    easing: z.tuple([z.number(), z.number(), z.number(), z.number()]),
    defaultStartDelayMs: z.number().min(0).default(0),
    originalStartDelayFrames: z.number().min(0).default(20),
  }).optional(),
  layout: z.object({
    safeWidthRatio: z.number().positive().max(1),
    safeMarginRatio: z.number().min(0).max(0.5),
    kickerNestleGapDesign: z.number(),
    kickerBaselineGapDesign: z.number(),
    tailBaselineGapDesign: z.number(),
    tailRightInsetDesign: z.number(),
    tailClearanceDesign: z.number(),
    stackGapDesign: z.number(),
    minimumUniformScale: z.number().positive().max(1),
  }).optional(),
  heroWordChoice: z.enum(["second", "longest", "last", "emphasis"]).optional(),
  kickerPlacement: z.enum(["nestle", "above"]).optional(),
  wordsPerCaption: z.number().int().min(1).max(12).optional(),
}).passthrough();

const lockupTextTierStyleSchema = z.object({
  fontFamily: z.string().optional(),
  sizeScale: z.number().min(40).max(220).optional(),
  color: z.string().optional(),
  x: z.number().min(0).max(100).optional(),
  y: z.number().min(0).max(100).optional(),
  alignment: z.enum(["left", "center", "right"]).optional(),
});

export const captionTemplateSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: z.enum(["standard", "lockup"]).optional(),
  wordLayout: z
    .enum([
      "standard",
      "bottom-scatter",
      "kathmandu-stack",
      "muzaffargarh-duo",
      "mr-beast-pop",
      "black-punch-slam",
      "tabahi-slam",
      "wasi-editorial",
      "goa-swirl",
      "karachi-glow",
      "liquid-glass-pill",
      "dynamic-editorial",
      "devin-jatho-duo",
      "editorial-nestled-red",
      "islamabad-circle",
      "spotlight-punch",
      "gfxm-orange",
      "ij-cream",
      "usman-script",
    ])
    .optional(),
  thumbnailImage: z.string().optional(),
  scatter: z.object({
    horizontalSpread: z.number().min(50).max(90),
    verticalSpread: z.number().min(18).max(40),
    sizeVariation: z.number().min(0).max(25),
    minFontSize: z.number().min(18).max(55).optional(),
    maxFontSize: z.number().min(18).max(55).optional(),
    groupSize: z.union([z.literal(3), z.literal(4)]).optional(),
    colorVariation: z.number().min(0).max(100).optional(),
    motionDistance: z.number().min(0).max(120),
    motionDurationMs: z.number().min(180).max(1000),
  }).optional(),
  supportedScripts: z.array(z.enum(["latin", "urdu", "devanagari", "english"])).optional(),
  lockup: redLockupSpecSchema.optional(),
  notes: z.string().optional(),
  category: z.enum(["Bold", "Creator", "Minimal", "Kinetic", "Social", "Urdu & Roman", "Extraordinary"]),
  fontFamily: z.string().min(1),
  fontWeight: z.union([z.literal(400), z.literal(600), z.literal(700), z.literal(800)]).default(700),
  fontSize: z.number().min(20).max(96),
  colors: z.object({
    text: z.string(),
    highlight: z.string(),
    outline: z.string(),
    shadow: z.string(),
    background: z.string(),
  }),
  backgroundEnabled: z.boolean().default(false),
  backgroundOpacity: z.number().min(0).max(1).default(0.75),
  outlineWidth: z.number().min(0).max(10).default(2),
  shadow: z.number().min(0).max(8).default(1),
  boxPadding: z.number().min(0).max(32).default(10),
  boxRadius: z.number().min(0).max(32).default(8),
  position: z.object({
    x: z.number().min(10).max(90).default(50),
    y: z.number().min(8).max(92).default(80),
    alignment: z.enum(["left", "center", "right"]).default("center"),
  }),
  maxWordsPerLine: z.number().int().min(1).max(10).default(4),
  uppercase: z.boolean().default(false),
  animation: z.object({
    type: templateAnimationTypeSchema,
    speed: z.number().min(0.25).max(3).default(1),
    intensity: z.number().min(0.25).max(2.5).default(1),
    fallback: z.enum(["ass", "canvas"]).default("ass"),
  }),
  rtl: z.boolean().default(false),
  urduFriendly: z.boolean().default(false),
  exportsViaCanvas: z.boolean().default(false),
  featured: z.boolean().default(false),
  italic: z.boolean().default(false),
  letterSpacing: z.number().min(0).max(12).default(0),
  raw: z.unknown().optional(),
  lockupTextStyles: z.object({
    kicker: lockupTextTierStyleSchema.optional(),
    headline: lockupTextTierStyleSchema.optional(),
    tail: lockupTextTierStyleSchema.optional(),
  }).optional(),
  fixedText: z.boolean().optional(),
  imported: z.boolean().optional(),
  baseId: z.string().optional(),
  overrides: z.record(z.string(), z.unknown()).optional(),
}).passthrough();

export type CaptionTemplate = z.infer<typeof captionTemplateSchema>;

/**
 * Convert a template spec into editable CaptionStyle overrides for the inspector.
 */
export function templateToCaptionStyle(template: CaptionTemplate): CaptionStyle {
  const y = template.position.y;
  const tiers = template.lockupTextStyles;
  const configuredWordsPerCaption = template.lockup?.wordsPerCaption;
  return {
    fontFamily: template.fontFamily,
    fontSize: template.fontSize,
    textSizePercent: 100,
    bold: template.fontWeight >= 700,
    italic: template.italic,
    uppercase: template.uppercase,
    color: template.colors.text,
    activeWordHighlight:
      template.animation.type !== "none" &&
      template.animation.type !== "fade" &&
      template.animation.type !== "slide-up",
    activeWordColor: template.colors.highlight,
    background: template.backgroundEnabled,
    backgroundColor: template.colors.background,
    backgroundOpacity: template.backgroundOpacity,
    outlineWidth: template.outlineWidth,
    shadowDepth: template.shadow,
    position: y < 33 ? "top" : y > 66 ? "bottom" : "middle",
    alignment: template.position.alignment,
    marginV: Math.max(16, Math.round(((100 - y) / 100) * 1080 * 0.45)),
    positionX: template.position.x,
    positionY: y,
    kickerAlignment: tiers?.kicker?.alignment ?? "left",
    headlineAlignment: tiers?.headline?.alignment ?? "center",
    tailAlignment: tiers?.tail?.alignment ?? "right",
    kickerX: tiers?.kicker?.x ?? 4,
    kickerY: tiers?.kicker?.y ?? 50,
    headlineX: tiers?.headline?.x ?? 50,
    headlineY: tiers?.headline?.y ?? 50,
    tailX: tiers?.tail?.x ?? 96,
    tailY: tiers?.tail?.y ?? 50,
    kickerFontFamily: tiers?.kicker?.fontFamily,
    headlineFontFamily: tiers?.headline?.fontFamily,
    tailFontFamily: tiers?.tail?.fontFamily,
    kickerSizeScale: tiers?.kicker?.sizeScale ?? 100,
    headlineSizeScale: tiers?.headline?.sizeScale ?? 100,
    tailSizeScale: tiers?.tail?.sizeScale ?? 100,
    kickerColor: tiers?.kicker?.color,
    headlineColor: tiers?.headline?.color,
    tailColor: tiers?.tail?.color,
    scatterHorizontalSpread: template.scatter?.horizontalSpread ?? 86,
    scatterVerticalSpread: template.scatter?.verticalSpread ?? 28,
    scatterSizeVariation: template.scatter?.sizeVariation ?? 18,
    scatterMinFontSize: template.scatter?.minFontSize ?? 18,
    scatterMaxFontSize: template.scatter?.maxFontSize ?? 55,
    scatterGroupSize: template.scatter?.groupSize ?? 4,
    scatterColorVariation: template.scatter?.colorVariation ?? 35,
    scatterMotionDistance: template.scatter?.motionDistance ?? 32,
    scatterMotionDurationMs: template.scatter?.motionDurationMs ?? 420,
    maxWordsPerLine: template.maxWordsPerLine,
    wordsPerCaption:
      typeof configuredWordsPerCaption === "number" && Number.isFinite(configuredWordsPerCaption)
        ? Math.max(2, Math.min(10, Math.round(configuredWordsPerCaption)))
        : 5,
    smallTextScale: 100,
    animationEnabled: template.animation.type !== "none",
    animationSpeed: template.animation.speed,
    animationIntensity: template.animation.intensity,
    autoEmphasis: false,
    rtl: template.rtl,
  };
}

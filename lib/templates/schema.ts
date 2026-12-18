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

export const captionTemplateSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: z.enum(["standard", "lockup"]).optional(),
  supportedScripts: z.array(z.enum(["latin", "urdu", "devanagari", "english"])).optional(),
  lockup: z.record(z.string(), z.unknown()).optional(),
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
  return {
    fontFamily: template.fontFamily,
    fontSize: template.fontSize,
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
    kickerAlignment: "left",
    headlineAlignment: "center",
    tailAlignment: "right",
    kickerX: 4,
    kickerY: 50,
    headlineX: 50,
    headlineY: 50,
    tailX: 96,
    tailY: 50,
    maxWordsPerLine: template.maxWordsPerLine,
    wordsPerCaption: 5,
    smallTextScale: 100,
    animationEnabled: template.animation.type !== "none",
    animationSpeed: template.animation.speed,
    animationIntensity: template.animation.intensity,
    autoEmphasis: false,
    rtl: template.rtl,
  };
}

import { captionTemplateSchema, type CaptionTemplate } from "./schema";

import boldHighlight from "../../templates/bold-highlight.json";
import blackPunch from "../../templates/black-punch.json";
import bounce from "../../templates/bounce.json";
import boxHighlight from "../../templates/box-highlight.json";
import cinematic from "../../templates/cinematic.json";
import classicSubtitle from "../../templates/classic-subtitle.json";
import comicMeme from "../../templates/comic-meme.json";
import dualColor from "../../templates/dual-color.json";
import dynamicTemplate from "../../templates/dynamic.json";
import editorialLockup from "../../templates/editorial-lockup.json";
import devinJatho2 from "../../templates/devin-jatho-2.json";
import goa from "../../templates/goa.json";
import gfxm from "../../templates/gfxm.json";
import ijTemplate from "../../templates/ij-template.json";
import karachi from "../../templates/karachi.json";
import islamabad from "../../templates/islamabad.json";
import liquidGlass from "../../templates/liquid-glass.json";
import emojiAccent from "../../templates/emoji-accent.json";
import gradientPop from "../../templates/gradient-pop.json";
import karaokeFill from "../../templates/karaoke-fill.json";
import kathmandu from "../../templates/kathmandu.json";
import minimalClean from "../../templates/minimal-clean.json";
import mrBeastStyle1 from "../../templates/mr-beast-style-1.json";
import muzaffargarh from "../../templates/muzaffargarh.json";
import neonGlow from "../../templates/neon-glow.json";
import newsTicker from "../../templates/news-ticker.json";
import outlineOnly from "../../templates/outline-only.json";
import popWord from "../../templates/pop-word.json";
import pixelatedWord from "../../templates/pixelated-word.json";
import shakeEmphasis from "../../templates/shake-emphasis.json";
import slideUp from "../../templates/slide-up.json";
import spotlightPunch from "../../templates/spotlight-punch.json";
import tabahi from "../../templates/tabahi.json";
import socialStory from "../../templates/social-story.json";
import bottomScatter from "../../templates/bottom-scatter.json";
import typewriter from "../../templates/typewriter.json";
import underlineSweep from "../../templates/underline-sweep.json";
import hookPop from "../../templates/hook-pop.json";
import neonPulse from "../../templates/neon-pulse.json";
import viralPunch from "../../templates/viral-punch.json";
import urduGoldHighlight from "../../templates/urdu-gold-highlight.json";
import urduNastaliqClassic from "../../templates/urdu-nastaliq-classic.json";
import usman from "../../templates/usman.json";
import wasi from "../../templates/wasi.json";
import { EXTRAORDINARY_TEMPLATES } from "./extraordinary.generated";

const RAW_TEMPLATES: unknown[] = [
  boldHighlight,
  pixelatedWord,
  popWord,
  karaokeFill,
  kathmandu,
  muzaffargarh,
  mrBeastStyle1,
  blackPunch,
  tabahi,
  wasi,
  goa,
  karachi,
  liquidGlass,
  dynamicTemplate,
  devinJatho2,
  editorialLockup,
  islamabad,
  spotlightPunch,
  gfxm,
  ijTemplate,
  usman,
  boxHighlight,
  minimalClean,
  cinematic,
  neonGlow,
  gradientPop,
  typewriter,
  slideUp,
  bounce,
  shakeEmphasis,
  underlineSweep,
  outlineOnly,
  socialStory,
  newsTicker,
  comicMeme,
  dualColor,
  emojiAccent,
  classicSubtitle,
  viralPunch,
  hookPop,
  neonPulse,
  urduNastaliqClassic,
  urduGoldHighlight,
];

export const BUILTIN_TEMPLATES: CaptionTemplate[] = RAW_TEMPLATES.map((raw) =>
  captionTemplateSchema.parse(raw)
).concat(
  EXTRAORDINARY_TEMPLATES.map((raw) => captionTemplateSchema.parse(raw)).filter(Boolean)
).concat(captionTemplateSchema.parse(bottomScatter));

export const DEFAULT_TEMPLATE_ID = "bold-highlight";

export function getTemplateById(
  id: string,
  customTemplates: CaptionTemplate[] = []
): CaptionTemplate {
  return (
    customTemplates.find((t) => t.id === id) ??
    BUILTIN_TEMPLATES.find((t) => t.id === id) ??
    BUILTIN_TEMPLATES[0]
  );
}

const CUSTOM_KEY = "captionist-custom-templates";
const FAVORITES_KEY = "captionist-favorite-templates";
const FEATURED_KEY = "captionist-featured-templates";

function migrateOldTemplateKeys() {
  if (typeof window === "undefined") return;
  const pairs = [
    ["captionforge-custom-templates", CUSTOM_KEY],
    ["captionforge-favorite-templates", FAVORITES_KEY],
    ["captionforge-featured-templates", FEATURED_KEY],
  ] as const;
  for (const [oldKey, newKey] of pairs) {
    if (window.localStorage.getItem(newKey) === null) {
      const oldValue = window.localStorage.getItem(oldKey);
      if (oldValue !== null) window.localStorage.setItem(newKey, oldValue);
    }
  }
}

export function loadCustomTemplates(): CaptionTemplate[] {
  if (typeof window === "undefined") return [];
  migrateOldTemplateKeys();
  try {
    const raw = window.localStorage.getItem(CUSTOM_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => captionTemplateSchema.safeParse(item))
      .filter((r): r is { success: true; data: CaptionTemplate } => r.success)
      .map((r) => r.data);
  } catch {
    return [];
  }
}

export function saveCustomTemplates(list: CaptionTemplate[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(CUSTOM_KEY, JSON.stringify(list));
}

export function loadFavoriteTemplateIds(): string[] {
  if (typeof window === "undefined") return [];
  migrateOldTemplateKeys();
  try {
    const raw = window.localStorage.getItem(FAVORITES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function saveFavoriteTemplateIds(ids: string[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(ids));
}

export function loadFeaturedOverrideIds(): string[] {
  if (typeof window === "undefined") return [];
  migrateOldTemplateKeys();
  try {
    const raw = window.localStorage.getItem(FEATURED_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function saveFeaturedOverrideIds(ids: string[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(FEATURED_KEY, JSON.stringify(ids));
}

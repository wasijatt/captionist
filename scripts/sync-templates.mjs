import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const sourceDir = path.join(root, "templates", "extraordinary");
const outputFile = path.join(root, "lib", "templates", "extraordinary.generated.ts");

function slug(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "extraordinary-template";
}

function rgbToHex(rgb) {
  if (!Array.isArray(rgb) || rgb.length < 3) return "#FFFFFF";
  return `#${rgb.slice(0, 3).map((value) => {
    const channel = Math.max(0, Math.min(255, Math.round(Number(value) * 255)));
    return channel.toString(16).padStart(2, "0");
  }).join("").toUpperCase()}`;
}

function findTextStyle(raw) {
  const layers = Array.isArray(raw?.layers) ? raw.layers : [];
  const textLayers = layers.filter((layer) => layer?.ty === 5);
  const style = textLayers
    .map((layer) => layer?.t?.d?.k?.[0]?.s)
    .find((value) => value?.t) ?? {};
  return { textLayers, style };
}

function importer(raw, fileStem, index) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (raw.kind === "lockup") {
    return {
      ...raw,
      fontFamily: raw.tiers?.kicker?.fontFamily || raw.fontFamily || "Poppins",
      raw: raw.source?.lottie
        ? (() => {
            try {
              return JSON.parse(fs.readFileSync(path.join(root, "templates", "extraordinary", "source", path.basename(raw.source.lottie)), "utf8"));
            } catch {
              return undefined;
            }
          })()
        : undefined,
      imported: true,
      fixedText: false,
    };
  }
  const { textLayers, style } = findTextStyle(raw);
  if (!textLayers.length && raw.v && raw.fr) return null;

  const width = Number(raw.w) || 1080;
  const height = Number(raw.h) || 1920;
  const textLayer = textLayers.find((layer) => layer?.p && layer?.t?.d?.k?.[0]?.s?.t) ?? textLayers[0];
  const layerStyle = textLayer?.t?.d?.k?.[0]?.s ?? style;
  const mainTextLayer = textLayers
    .filter((layer) => !/shadow|glow|blur/i.test(layer?.nm || ""))
    .sort((left, right) => {
      const leftSize = Number(left?.t?.d?.k?.[0]?.s?.s) || 0;
      const rightSize = Number(right?.t?.d?.k?.[0]?.s?.s) || 0;
      return rightSize - leftSize;
    })[0];
  const mainTextStyle = mainTextLayer?.t?.d?.k?.[0]?.s ?? layerStyle;
  const position = textLayer?.ks?.p?.k;
  const positionArray = Array.isArray(position) ? position : [width * 0.5, height * 0.5, 0];
  const fontFamily = layerStyle?.f || raw?.fonts?.list?.[0]?.fFamily || "Poppins";
  const textColor = rgbToHex(layerStyle?.fc);
  const shadowLayer = textLayers.find((layer) => /shadow|blur|glow/i.test(layer?.nm || ""));
  const shadowStyle = shadowLayer?.t?.d?.k?.[0]?.s;
  const animated = textLayers.some((layer) =>
    typeof layer?.ks?.o?.k !== "number" ||
    (Array.isArray(layer?.ks?.p?.k) && typeof layer.ks.p.k[0] === "object")
  );

  const id = slug(fileStem);
  return {
    id,
    name: fileStem === "caption-templete"
      ? "Viral Content Intro"
      : String(raw.nm || fileStem).replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
    category: "Extraordinary",
    fontFamily,
    fontWeight: /bold/i.test(layerStyle?.f || "") ? 700 : 400,
    fontSize: Math.min(96, Math.max(20, Number(layerStyle?.s) || 44)),
    colors: {
      text: textColor,
      highlight: mainTextStyle?.fc ? rgbToHex(mainTextStyle.fc) : textColor,
      outline: "#000000",
      shadow: shadowStyle?.fc ? rgbToHex(shadowStyle.fc) : "#000000",
      background: "#000000",
    },
    backgroundEnabled: false,
    backgroundOpacity: 0.75,
    outlineWidth: 1,
    shadow: shadowLayer ? 3 : 1,
    boxPadding: 10,
    boxRadius: 8,
    position: {
      x: 50,
      y: 50,
      alignment: layerStyle?.j === 0 ? "left" : layerStyle?.j === 1 ? "right" : "center",
    },
    maxWordsPerLine: 4,
    uppercase: false,
    animation: {
      type: animated ? "slide-up" : "none",
      speed: 1,
      intensity: 1,
      fallback: "canvas",
    },
    rtl: false,
    urduFriendly: /urdu|nastaliq|devanagari/i.test(fontFamily),
    exportsViaCanvas: true,
    featured: false,
    italic: false,
    letterSpacing: Number(layerStyle?.tr) || 0,
    raw,
    imported: true,
  };
}

fs.mkdirSync(sourceDir, { recursive: true });
fs.mkdirSync(path.dirname(outputFile), { recursive: true });

const templates = [];
const imports = [];
const files = fs.existsSync(sourceDir)
  ? fs.readdirSync(sourceDir).filter((name) => name.toLowerCase().endsWith(".json")).sort()
  : [];

for (const file of files) {
  const fullPath = path.join(sourceDir, file);
  try {
    const parsed = JSON.parse(fs.readFileSync(fullPath, "utf8"));
    const rawObjects = Array.isArray(parsed) ? parsed : [parsed];
    rawObjects.forEach((raw, index) => {
      const stem = path.basename(file, path.extname(file));
      const template = importer(raw, stem, index);
      if (template) templates.push(template);
      else console.warn(`[templates:sync] Skipped unsupported template in ${file}`);
    });
  } catch (error) {
    console.warn(`[templates:sync] Invalid JSON skipped: ${file} (${error.message})`);
  }
}

const output = `// Generated by scripts/sync-templates.mjs. Do not edit manually.\n\nexport const EXTRAORDINARY_TEMPLATES: unknown[] = ${JSON.stringify(templates, null, 2)};\n`;
fs.writeFileSync(outputFile, output, "utf8");
console.log(`[templates:sync] Registered ${templates.length} Extraordinary template(s)`);

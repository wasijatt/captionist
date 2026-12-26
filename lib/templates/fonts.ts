let loadPromise: Promise<void> | null = null;

const LOCKUP_FONTS = [
  { family: "Libre Bodoni", url: "/fonts/LibreBodoni-Bold.ttf", weight: "700", style: "normal" },
  { family: "Caveat", url: "/fonts/Caveat.ttf", weight: "700", style: "normal" },
  { family: "Kaushan Script", url: "/fonts/KaushanScript-Regular.ttf", weight: "400", style: "normal" },
  { family: "Poppins", url: "/fonts/Poppins-Medium.ttf", weight: "500", style: "normal" },
  { family: "Poppins", url: "/fonts/Poppins-Regular.ttf", weight: "400", style: "normal" },
  { family: "Poppins", url: "/fonts/Poppins-Bold.ttf", weight: "700", style: "normal" },
] as const;

/**
 * Load bundled Red Lockup fonts via the browser FontFace API so Canvas 2D
 * renders Libre Bodoni Bold and Poppins Medium/Regular identically to CSS.
 */
export function ensureLockupFontsLoaded(): Promise<void> {
  if (typeof window === "undefined" || typeof FontFace === "undefined") {
    return Promise.resolve();
  }
  if (loadPromise) return loadPromise;

  loadPromise = Promise.all(
    LOCKUP_FONTS.map(async ({ family, url, weight, style }) => {
      try {
        const face = new FontFace(family, `url(${url})`, { weight, style });
        const loaded = await face.load();
        document.fonts.add(loaded);
      } catch {
        // Ignore font load errors in headless/test environments
      }
    })
  ).then(() => undefined);

  return loadPromise;
}

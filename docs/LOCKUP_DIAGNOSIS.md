# Red Lockup (`caption-templete` / Viral Content Intro) Diagnosis

## Inspected Files
- [lib/templates/viralCaptionRenderer.ts](file:///c:/Users/Pc/Desktop/captionist/lib/templates/viralCaptionRenderer.ts)
- [lib/templates/lottieText.ts](file:///c:/Users/Pc/Desktop/captionist/lib/templates/lottieText.ts)
- [components/LottieTemplatePreview.tsx](file:///c:/Users/Pc/Desktop/captionist/components/LottieTemplatePreview.tsx)
- [lib/templates/canvasRenderer.ts](file:///c:/Users/Pc/Desktop/captionist/lib/templates/canvasRenderer.ts)
- [components/CaptionVideoPlayer.tsx](file:///c:/Users/Pc/Desktop/captionist/components/CaptionVideoPlayer.tsx)
- [lib/templates/renderer.ts](file:///c:/Users/Pc/Desktop/captionist/lib/templates/renderer.ts)

## Root Causes Found

### (a) Wrong Spelling / Stale Words
- In `lib/templates/renderer.ts`, `getEffectiveWords()` returned `segment.words` directly when `segment.words.length > 0` without verifying that `segment.words.map(w => w.text)` matched the tokens of `segment.text`. Whenever `segment.text` was updated (e.g. by canonical lexicon post-fix or user edits) without rebuilding `words[]`, the renderer displayed old Whisper tokens instead of `segment.text`.
- **Rule**: All renderers (Red Lockup, HTML/CSS preview, Canvas export, ASS export) MUST derive rendered tokens from `caption.text` and only borrow timestamps from `words[]` via `alignWordsToText`.

### (b) & (d) Wrong Layout Size & Tiny First Line on Landscape/1080p
- `computeViralCaptionLayout()` hardcodes the Lottie composition dimensions (`545x959`, 9:16 vertical) and uses `Math.min(frameWidth / 545, frameHeight / 959)`.
- On a `16:9` (1920x1080) or `1:1` (1080x1080) frame, fitting `959px` vertically shrinks the entire coordinate system, making the `37px` kicker (`Creat`) and `35px` tail (`for viral reels`) tiny (~1.8–2.1% of frame height) and leaving the red hero word much narrower than intended.
- **Fix**: Size directly from the actual target frame (`frameWidth x frameHeight`) using aspect-aware hero ink-width targets (62% for 9:16 and 4:5, 50% for 1:1, 38% for 16:9), enforce minimum 3.4% frame height for kicker and 3.2% for tail, and increase default kicker ratio by +25% (with a 60–220% `Small text size` slider).

### (c) Last Line Overlapping the Red Hero Text (and Kicker Touching Tall Letters)
- `computeViralCaptionLayout()` uses static Lottie Y coordinates (`585.5`, `640–660`, `710`) regardless of actual font size, ascenders, or descenders (`p, y, g, q`).
- **Fix**: Measure actual glyph bounds via `ctx.measureText()` (`actualBoundingBoxAscent`, `actualBoundingBoxDescent`, `width`) — with deterministic fallback metrics only when running in headless Node without Canvas — and stack vertically so:
  - Tail top >= hero bottom (`heroBaseline + heroDescent`) + `0.06 * heroFontSize`.
  - Kicker bottom <= hero x-height / top (`heroBaseline - heroAscent` or above x-height when no tall ascender overlaps, moving cleanly above hero top if tall letters would collide).

### (e) Long Words & Long Captions Overflowing / Disappearing
- `fittedFontSize()` estimates width as `text.length * baseSize * widthFactor` (`0.38`/`0.48`), which underestimates wide glyphs (`M, W, G`) and bold/Bodoni fonts.
- `subtitle` places all remaining words on a single horizontal row without wrapping, causing overflow or invisible clipped text on long words (`"Istehsaalpasandaana"`, `"Mutassirkunnandgan"`, `"Intihaapasandi-aur-badtameezi"`) and 12-word captions.
- **Fix**: Define a 92% safe width (4% left/right, 5% top/bottom margins), wrap the tail into multiple lines when needed, shrink the hero word if a single word exceeds 92% width, and uniformly scale down the entire lockup (min 35% of normal size) if total height/width still exceeds the safe area.

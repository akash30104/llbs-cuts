---
name: ref-rounded-career
description: Rounded-Window 9:16 Reel style matched to "Experience is the basement for a career" (1440x2560, 30fps, -14.9 LUFS). Features a centered rounded-corner video window on pure black, 2-line bold italic header (White line 1 + #EA8207 Orange line 2), contextual B-rolls inside the rounded window, and clean -14 LUFS audio with ducked BGM.
---

# Rounded-Window Career / Story Reel Style

## Reference Specs
- **Source Reference:** `D:\app referance\savefromins.com Experience is the basement for a career 0 1440P.mp4`
- **Canvas:** `1080x1920` (9:16), `30 fps`, pure `#000000` background.
- **Loudness:** `-14.9 LUFS` dialogue-first mix, soft ducked BGM (`-18 dB` under speech), **zero interrupting SFX**.

## Visual Layout & Framing
- **Centered Rounded Video Window:** `980x940` centered (`x=50, y=540`) with smooth rounded corners (`radius=64px`) masked over pure `#000000` black.
- **2-Line Bold Italic Header (above window, y=280..480):**
  - Line 1: `#FFFFFF` uppercase bold italic with crisp `#000000` stroke.
  - Line 2: `#EA8207` / `#FF8400` uppercase bold italic with `#000000` stroke.
- **B-Roll Cutaways:** Contextual B-roll clips rendered **inside the exact same rounded-corner window** (`980x940` with `64px` rounded corners) so visual framing stays seamless.

## Subtitles & Audio
- Clean dialogue noise reduction (`highpass=f=85,afftdn=nf=-22`) + `-14 LUFS` normalization + `-1 dBTP` limiter.
- Word-by-word / short-phrase captions inside the lower safe zone (`y=1530`, `#FFFFFF` + `#EA8207` keyword highlight).

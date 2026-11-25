---
name: ffmpeg-transitions
description: Professional FFmpeg video and audio transitions engine. Applies 50+ native xfade transitions (fade, wipe, slide, smooth, circlecrop, pixelize, zoomin, fadewhite, etc.), dynamic viral creator transitions (whip pan, crash zoom, B&W hook flash, chromatic glitch, J/L cuts), and audio acrossfades with exact offset math. Use when the user asks for video transitions, xfade, transition effects, scene blending, or multi-clip stitching.
license: MIT
metadata:
  version: "1.0"
---

# FFmpeg Transitions Engine

A comprehensive transitions system for video editing, social media reels, and programmatic montages using FFmpeg's `xfade`, `acrossfade`, and custom filter graph expressions.

## Capabilities

1. **Native `xfade` Transitions (50 Supported Types)**:
   - **Dissolves**: `fade`, `fadeblack`, `fadewhite`, `dissolve`, `pixelize`
   - **Wipes**: `wipeleft`, `wiperight`, `wipeup`, `wipedown`, `wipetl`, `wipetr`, `wipebl`, `wipebr`
   - **Slides & Pushes**: `slideleft`, `slideright`, `slideup`, `slidedown`, `coverleft`, `revealleft`
   - **Smooth Feathered**: `smoothleft`, `smoothright`, `smoothup`, `smoothdown`
   - **Iris & Geometric**: `circlecrop`, `rectcrop`, `circleopen`, `circleclose`, `distance`, `radial`
   - **Slices & Zooms**: `hlslice`, `hrslice`, `vuslice`, `vdslice`, `zoomin`

2. **Creator & Social Media Transitions**:
   - **B&W Hook Flash**: 0.6s grayscale-to-color attention snap
   - **White Glow / Exposure Burst**: `fadewhite` at 0.25s
   - **Crash Zoom**: High-speed dynamic scaling punch-in
   - **Chromatic Aberration Glitch**: RGB split channel displacement
   - **J-Cut & L-Cut**: Audio leading or lingering across scene cuts

3. **Audio Crossfades (`acrossfade`)**:
   - Equal-power, sine wave, logarithmic, and triangular curves to eliminate audio pops and clicks.

---

## Quick Start CLI

Use the bundled transition tool to join clips with zero manual math:

```bash
# Apply a smooth wipe transition between two clips
python3 /Users/pgi/.gemini/config/skills/ffmpeg-transitions/scripts/apply_transition.py \
  clip1.mp4 clip2.mp4 -o output.mp4 -t wipeleft -d 0.5

# Vertical 9:16 Reel transition with white flash
python3 /Users/pgi/.gemini/config/skills/ffmpeg-transitions/scripts/apply_transition.py \
  sceneA.mp4 sceneB.mp4 -o reel.mp4 -t fadewhite -d 0.3 -s 1080x1920

# 4K UHD transition
python3 /Users/pgi/.gemini/config/skills/ffmpeg-transitions/scripts/apply_transition.py \
  cut1.mp4 cut2.mp4 -o out4k.mp4 -t smoothleft -d 0.4 -s 2160x3840
```

---

## Core Filter Graph Recipe

```sh
# Calculate offset = duration(clip1) - transition_duration
ffmpeg -i clip1.mp4 -i clip2.mp4 -filter_complex \
  "[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,fps=30[v0]; \
   [1:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,fps=30[v1]; \
   [v0][v1]xfade=transition=smoothleft:duration=0.5:offset=3.5[vout]; \
   [0:a][1:a]acrossfade=d=0.5:c1=tri:c2=tri[aout]" \
  -map "[vout]" -map "[aout]" \
  -c:v libx264 -preset veryfast -crf 18 -pix_fmt yuv420p \
  -c:a aac -b:a 192k \
  output.mp4
```

---

## References

- [xfade-transitions.md](file:///Users/pgi/.gemini/config/skills/ffmpeg-transitions/references/xfade-transitions.md): Complete list of 50 transitions, cumulative multi-clip offset math, and performance guidelines.
- [dynamic-reels-transitions.md](file:///Users/pgi/.gemini/config/skills/ffmpeg-transitions/references/dynamic-reels-transitions.md): Punch-in zoom, whip pan, hook flash, and glitch recipes for short-form video.
- [audio-transitions.md](file:///Users/pgi/.gemini/config/skills/ffmpeg-transitions/references/audio-transitions.md): `acrossfade` curve shapes, dialogue ducking, and J/L cut audio techniques.

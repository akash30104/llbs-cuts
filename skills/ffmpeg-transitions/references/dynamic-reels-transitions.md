# Dynamic Creator & Social Media Transitions in FFmpeg

Beyond linear `xfade`, high-retention short-form video (Reels, TikTok, YouTube Shorts) relies on dynamic motion transitions that reset visual attention.

---

## 1. Opening Hook Flash (B&W to High-Saturation Color)
Resets viewer attention within the first 0.6 seconds of a video.

```sh
ffmpeg -i input.mp4 -filter_complex \
  "[0:v]split[v1][v2]; \
   [v1]trim=0:0.6,hue=s=0,setpts=PTS-STARTPTS[vbw]; \
   [v2]trim=0.6,setpts=PTS-STARTPTS[vcol]; \
   [vbw][vcol]concat=n=2:v=1:a=0[vout]" \
  -map "[vout]" -map 0:a -c:v libx264 -crf 18 -c:a copy output.mp4
```

---

## 2. White Glow / Exposure Flash Transition
A high-intensity white light burst between two clips (0.3s duration).

```sh
ffmpeg -i clip1.mp4 -i clip2.mp4 -filter_complex \
  "[0:v][1:v]xfade=transition=fadewhite:duration=0.3:offset=OFFSET[vout]; \
   [0:a][1:a]acrossfade=d=0.3:c1=tri:c2=tri[aout]" \
  -map "[vout]" -map "[aout]" output.mp4
```

---

## 3. Crash Zoom / Punch-in Transition
Uses dynamic sub-second scaling to simulate camera slamming in or out.

```sh
# Zoom in rapidly on clip 1 tail, cut into normal clip 2
ffmpeg -i clip1.mp4 -i clip2.mp4 -filter_complex \
  "[0:v][1:v]xfade=transition=zoomin:duration=0.25:offset=OFFSET[vout]; \
   [0:a][1:a]acrossfade=d=0.25[aout]" \
  -map "[vout]" -map "[aout]" output.mp4
```

---

## 4. Chromatic Aberration & Glitch Cut
Splits video channels into Red, Green, and Blue, offsets them horizontally by 8–16 pixels during the cut window, and recombines.

```sh
ffmpeg -i clip1.mp4 -filter_complex \
  "[0:v]split=3[r][g][b]; \
   [r]lutrgb=g=0:b=0,crop=iw-16:ih:16:0,pad=iw+16:ih:0:0[red]; \
   [g]lutrgb=r=0:b=0[green]; \
   [b]lutrgb=r=0:g=0,crop=iw-16:ih:0:0,pad=iw+16:ih:16:0[blue]; \
   [red][green]blend=all_mode=addition[rg]; \
   [rg][blue]blend=all_mode=addition[vout]" \
  -map "[vout]" -map 0:a output.mp4
```

---

## 5. J-Cut & L-Cut (Split Audio / Video)
- **J-Cut**: Audio of Clip 2 starts 0.5s–1.0s *before* the video of Clip 2 cuts in (listener hears incoming speaker before seeing them).
- **L-Cut**: Video cuts to Clip 2 while audio of Clip 1 continues lingering.

### J-Cut Implementation:
```sh
# Clip 1 video: 0 to 4.0s
# Clip 2 video: cuts in at 4.0s
# Clip 2 audio: pre-rolls at 3.2s (0.8s J-lead)
ffmpeg -i clip1.mp4 -i clip2.mp4 -filter_complex \
  "[0:v]trim=0:4.0,setpts=PTS-STARTPTS[v0]; \
   [1:v]trim=0:5.0,setpts=PTS-STARTPTS[v1]; \
   [v0][v1]concat=n=2:v=1:a=0[vout]; \
   [0:a]atrim=0:3.2,asetpts=PTS-STARTPTS[a0]; \
   [0:a]atrim=3.2:4.0,asetpts=PTS-STARTPTS[a0_fade]; \
   [1:a]atrim=0:0.8,asetpts=PTS-STARTPTS[a1_fade]; \
   [a0_fade][a1_fade]acrossfade=d=0.8[a_cross]; \
   [1:a]atrim=0.8:5.0,asetpts=PTS-STARTPTS[a1_tail]; \
   [a0][a_cross][a1_tail]concat=n=3:v=0:a=1[aout]" \
  -map "[vout]" -map "[aout]" output_jcut.mp4
```

# FFmpeg Audio Transitions & Crossfading Reference

Audio transitions prevent clicks, pops, and sudden room tone cuts when stitching dialogue, voiceovers, or background music.

---

## 1. The acrossfade Filter

```sh
[0:a][1:a]acrossfade=d=DURATION:c1=CURVE1:c2=CURVE2[aout]
```

### Fade Curve Options (`c1` and `c2`)
| Curve | Name | Character | Best Use |
| :--- | :--- | :--- | :--- |
| `tri` | Triangular / Linear | Equal power drop/rise | General speech, clean edits |
| `qsin` | Quarter of sine wave | Smooth start, accelerating end | Ambient room tone transitions |
| `hsin` | Half of sine wave | S-curve, very natural | Musical track crossfades |
| `esin` | Exponential sine | Subtle transition | Soft acoustic transitions |
| `log` | Logarithmic | Fast initial dip | Ducking under sudden speech |
| `ipar` | Inverted parabola | Slow initial drop | Dialogue continuity |
| `nofade` | No fade | Instant switch | Punchy sound effects |

---

## 2. Background Music Ducking with Speech

When dialogue begins, duck music by -20 dB to -24 dB with smooth 0.5s ramps:

```sh
# Speech on [0:a], Music on [1:a]
ffmpeg -i speech.wav -i music.mp3 -filter_complex \
  "[1:a]volume=-20dB,afade=t=in:st=0:d=1,afade=t=out:st=28.5:d=1.5[bgm]; \
   [0:a][bgm]amix=inputs=2:duration=first:dropout_transition=2, \
   loudnorm=I=-14.0:TP=-1.5:LRA=9.0[aout]" \
  -map "[aout]" output_mastered.wav
```

---

## 3. Sidechain Compression (Dynamic Auto-Ducking)

Dynamically lowers music volume **only** while the speaker talks, and brings it back up during pauses:

```sh
ffmpeg -i speech.wav -i music.mp3 -filter_complex \
  "[1:a][0:a]sidechaincompress=threshold=0.03:ratio=4:attack=50:release=300[ducked]; \
   [0:a][ducked]amix=inputs=2:duration=first[aout]" \
  -map "[aout]" output.wav
```

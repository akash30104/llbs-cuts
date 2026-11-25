# FFmpeg Native xfade Transitions Reference

The `xfade` filter applies smooth video crossfades and transition patterns between two video streams.

## Syntax & Core Math

```sh
ffmpeg -i clip1.mp4 -i clip2.mp4 -filter_complex \
  "[0:v][1:v]xfade=transition=TRANSITION_NAME:duration=DUR:offset=OFFSET[vout]" \
  -map "[vout]" output.mp4
```

### Critical Offset Equation
The transition begins at `offset` seconds from the start of clip 1:
$$\text{offset} = \text{duration}(\text{clip}_1) - \text{duration}(\text{transition})$$

> [!IMPORTANT]
> - `offset` cannot be negative (clip 1 duration must be greater than transition duration).
> - Both clips must have matching resolution, pixel format (`yuv420p`), and frame rate (`fps=30`).
> - The total duration of the merged clip is:
>   $$\text{total\_duration} = \text{duration}(\text{clip}_1) + \text{duration}(\text{clip}_2) - \text{duration}(\text{transition})$$

---

## Complete Catalog of 50 Native xfade Transitions

### 1. Fades & Dissolves
| Transition | Description | Best For |
| :--- | :--- | :--- |
| `fade` | Classic linear cross dissolve | Natural dialogue, time lapse |
| `fadeblack` | Fade clip 1 to black, then fade up clip 2 | Scene closure, dramatic pause |
| `fadewhite` | Fade clip 1 to pure white flash, then reveal clip 2 | High energy hook, shock value |
| `dissolve` | Dithered random particle dissolve | Sci-fi, artistic montage |
| `pixelize` | Block pixelation transition | Tech, gaming, digital themes |

### 2. Wipes & Directional Reveals
| Transition | Description |
| :--- | :--- |
| `wipeleft` | Wipes horizontally from right to left |
| `wiperight` | Wipes horizontally from left to right |
| `wipeup` | Wipes vertically from bottom to top |
| `wipedown` | Wipes vertically from top to bottom |
| `wipetl` | Wipes diagonally from top-left |
| `wipetr` | Wipes diagonally from top-right |
| `wipebl` | Wipes diagonally from bottom-left |
| `wipebr` | Wipes diagonally from bottom-right |

### 3. Slides & Pushes
| Transition | Description |
| :--- | :--- |
| `slideleft` | Clip 2 pushes Clip 1 out to the left |
| `slideright` | Clip 2 pushes Clip 1 out to the right |
| `slideup` | Clip 2 pushes Clip 1 upward (vertical swipe) |
| `slidedown` | Clip 2 pushes Clip 1 downward |

### 4. Smooth Wipes (Soft Boundary)
| Transition | Description |
| :--- | :--- |
| `smoothleft` | Soft feathered wipe from right to left |
| `smoothright` | Soft feathered wipe from left to right |
| `smoothup` | Soft feathered wipe from bottom to top |
| `smoothdown` | Soft feathered wipe from top to bottom |

### 5. Shapes & Geometry
| Transition | Description |
| :--- | :--- |
| `circlecrop` | Expanding circular iris reveal |
| `rectcrop` | Expanding rectangular box reveal |
| `circleopen` | Iris open |
| `circleclose`| Iris close |
| `radial` | Clockwise radial sweep |
| `distance` | Voronoi distance map dissolve |

### 6. Slices & Venetian Blinds
| Transition | Description |
| :--- | :--- |
| `hlslice` | Horizontal lines slicing in left |
| `hrslice` | Horizontal lines slicing in right |
| `vuslice` | Vertical blinds slicing up |
| `vdslice` | Vertical blinds slicing down |

### 7. Zooms
| Transition | Description |
| :--- | :--- |
| `zoomin` | Clip 2 zooms in from center to replace Clip 1 |
| `zoomout` | Clip 1 zooms out into background while Clip 2 reveals |

---

## Multi-Clip Chain (3+ Clips)
To chain $N$ clips, calculate cumulative offsets:

$$\text{offset}_1 = D_1 - T$$
$$\text{offset}_2 = \text{offset}_1 + D_2 - T = D_1 + D_2 - 2T$$
$$\text{offset}_k = \text{offset}_{k-1} + D_k - T$$

```sh
ffmpeg -i c1.mp4 -i c2.mp4 -i c3.mp4 -filter_complex \
  "[0:v][1:v]xfade=transition=fade:duration=0.5:offset=3.5[v01]; \
   [v01][2:v]xfade=transition=slideleft:duration=0.5:offset=7.0[vout]; \
   [0:a][1:a]acrossfade=d=0.5[a01]; \
   [a01][2:a]acrossfade=d=0.5[aout]" \
  -map "[vout]" -map "[aout]" output.mp4
```

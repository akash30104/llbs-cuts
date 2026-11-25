#!/usr/bin/env python3
"""
apply_transition.py - Professional FFmpeg Transition Engine
Stitches video clips with seamless video transitions (xfade / dynamic motion) and audio crossfades (acrossfade).
"""

import os
import sys
import argparse
import subprocess
from pathlib import Path
from typing import List, Optional

os.environ["PATH"] = "/Users/pgi/.local/bin:" + os.environ.get("PATH", "")

def get_media_info(filepath: str) -> dict:
    """Returns width, height, fps, and duration of media file using ffprobe."""
    cmd = [
        "ffprobe", "-v", "error",
        "-show_entries", "stream=width,height,r_frame_rate,duration",
        "-show_entries", "format=duration",
        "-of", "json",
        filepath
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, check=True)
    import json
    data = json.loads(res.stdout)
    
    # Extract duration
    dur = None
    if "format" in data and "duration" in data["format"]:
        try:
            dur = float(data["format"]["duration"])
        except (ValueError, TypeError):
            pass
            
    # Extract video stream info
    width, height, fps = 1920, 1080, 30.0
    for s in data.get("streams", []):
        if "width" in s and "height" in s:
            width = int(s["width"])
            height = int(s["height"])
            if dur is None and "duration" in s:
                try:
                    dur = float(s["duration"])
                except Exception:
                    pass
            if "r_frame_rate" in s:
                num, den = s["r_frame_rate"].split("/")
                fps = float(num) / float(den) if float(den) > 0 else 30.0
            break
            
    return {
        "width": width,
        "height": height,
        "fps": fps,
        "duration": dur or 0.0
    }

def join_two_clips(
    clip1: str,
    clip2: str,
    output: str,
    transition: str = "fade",
    duration: float = 0.5,
    target_width: Optional[int] = None,
    target_height: Optional[int] = None,
    fps: int = 30,
    crf: int = 18,
    preset: str = "veryfast"
) -> str:
    """
    Applies xfade transition between two video clips and acrossfade between their audio streams.
    """
    info1 = get_media_info(clip1)
    info2 = get_media_info(clip2)
    dur1 = info1["duration"]
    dur2 = info2["duration"]

    if dur1 <= duration:
        raise ValueError(f"Clip 1 duration ({dur1:.2f}s) is shorter than transition duration ({duration:.2f}s)!")

    # Calculate exact xfade offset
    offset = dur1 - duration

    tw = target_width or info1["width"]
    th = target_height or info1["height"]

    # Normalize dimensions and frame rates for both clips
    v_norm1 = f"[0:v]scale={tw}:{th}:force_original_aspect_ratio=increase,crop={tw}:{th},setsar=1,fps={fps}[v0]"
    v_norm2 = f"[1:v]scale={tw}:{th}:force_original_aspect_ratio=increase,crop={tw}:{th},setsar=1,fps={fps}[v1]"

    # Video transition
    v_trans = f"[v0][v1]xfade=transition={transition}:duration={duration:.2f}:offset={offset:.2f}[vout]"

    # Audio transition
    a_trans = f"[0:a][1:a]acrossfade=d={duration:.2f}:c1=tri:c2=tri[aout]"

    filter_complex = f"{v_norm1};{v_norm2};{v_trans};{a_trans}"

    cmd = [
        "ffmpeg", "-y",
        "-i", clip1,
        "-i", clip2,
        "-filter_complex", filter_complex,
        "-map", "[vout]", "-map", "[aout]",
        "-c:v", "libx264", "-preset", preset, "-crf", str(crf), "-pix_fmt", "yuv420p", "-r", str(fps),
        "-c:a", "aac", "-b:a", "192k",
        "-movflags", "+faststart",
        output
    ]

    subprocess.run(cmd, check=True)
    return output

def join_sequence(
    clips: List[str],
    output: str,
    transition: str = "fade",
    duration: float = 0.5,
    target_width: Optional[int] = None,
    target_height: Optional[int] = None,
    fps: int = 30,
    crf: int = 18,
    preset: str = "veryfast"
) -> str:
    """
    Stitches a list of N video clips using chained xfade and acrossfade filters.
    """
    if len(clips) == 1:
        # Just copy or remux
        subprocess.run(["ffmpeg", "-y", "-i", clips[0], "-c", "copy", output], check=True)
        return output

    if len(clips) == 2:
        return join_two_clips(clips[0], clips[1], output, transition, duration, target_width, target_height, fps, crf, preset)

    durations = [get_media_info(c)["duration"] for c in clips]
    tw = target_width or 1080
    th = target_height or 1920

    inputs = []
    for c in clips:
        inputs.extend(["-i", c])

    filter_parts = []
    # 1. Normalize all inputs
    for idx in range(len(clips)):
        filter_parts.append(f"[{idx}:v]scale={tw}:{th}:force_original_aspect_ratio=increase,crop={tw}:{th},setsar=1,fps={fps}[v{idx}]")

    # 2. Chain xfades
    # Initial offset
    accum_offset = durations[0] - duration
    last_v = "v0"
    last_a = "0:a"

    for idx in range(1, len(clips)):
        cur_v = f"v{idx}"
        cur_a = f"{idx}:a"
        out_v = f"vx{idx}" if idx < len(clips) - 1 else "vout"
        out_a = f"ax{idx}" if idx < len(clips) - 1 else "aout"

        filter_parts.append(f"[{last_v}][{cur_v}]xfade=transition={transition}:duration={duration:.2f}:offset={accum_offset:.2f}[{out_v}]")
        filter_parts.append(f"[{last_a}][{cur_a}]acrossfade=d={duration:.2f}:c1=tri:c2=tri[{out_a}]")

        last_v = out_v
        last_a = out_a
        accum_offset += durations[idx] - duration

    filter_complex = ";".join(filter_parts)

    cmd = [
        "ffmpeg", "-y",
        *inputs,
        "-filter_complex", filter_complex,
        "-map", "[vout]", "-map", "[aout]",
        "-c:v", "libx264", "-preset", preset, "-crf", str(crf), "-pix_fmt", "yuv420p", "-r", str(fps),
        "-c:a", "aac", "-b:a", "192k",
        "-movflags", "+faststart",
        output
    ]

    subprocess.run(cmd, check=True)
    return output

def main():
    parser = argparse.ArgumentParser(description="FFmpeg Video Transition Tool")
    parser.add_argument("clips", nargs="+", help="Video clip paths to join with transition")
    parser.add_argument("-o", "--output", required=True, help="Output MP4 file path")
    parser.add_argument("-t", "--transition", default="fade", help="Transition type (fade, wipeleft, slideup, circlecrop, smoothleft, etc.)")
    parser.add_argument("-d", "--duration", type=float, default=0.5, help="Transition duration in seconds (default: 0.5)")
    parser.add_argument("-s", "--size", default=None, help="Output resolution WxH (e.g. 1080x1920 or 2160x3840)")
    parser.add_argument("--crf", type=int, default=18, help="CRF quality (default: 18)")
    args = parser.parse_args()

    tw, th = None, None
    if args.size:
        tw, th = map(int, args.size.lower().split("x"))

    print(f"🎬 Applying '{args.transition}' transition across {len(args.clips)} clip(s)...")
    join_sequence(
        clips=args.clips,
        output=args.output,
        transition=args.transition,
        duration=args.duration,
        target_width=tw,
        target_height=th,
        crf=args.crf
    )
    print(f"✅ Successfully rendered transition video: {args.output}")

if __name__ == "__main__":
    main()

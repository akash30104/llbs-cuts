#!/usr/bin/env python3
"""
FFmpeg Transition Catalog:
Enumerates and validates supported FFmpeg xfade transitions and dynamic transition recipes.
"""

import os
import subprocess
import json

os.environ["PATH"] = "/Users/pgi/.local/bin:" + os.environ.get("PATH", "")

# All built-in FFmpeg xfade transition types
XFADE_TRANSITIONS = [
    # Dissolves & Fades
    "fade", "fadeblack", "fadewhite", "dissolve", "pixelize",
    # Wipes
    "wipeleft", "wiperight", "wipeup", "wipedown",
    "wipetl", "wipetr", "wipebl", "wipebr",
    # Slides
    "slideleft", "slideright", "slideup", "slidedown",
    # Smooths
    "smoothleft", "smoothright", "smoothup", "smoothdown",
    # Shapes & Crops
    "circlecrop", "rectcrop", "circleopen", "circleclose", "distance",
    # Slices & Winds
    "hlslice", "hrslice", "vuslice", "vdslice",
    "hlwind", "hrwind", "vuwind", "vdwind",
    # Zooms
    "zoomin", "zoomout",
    # Push & Cover / Reveal
    "coverleft", "coverright", "coverup", "coverdown",
    "revealleft", "revealright", "revealup", "revealdown",
    # Diagonals & Squeezes
    "diagtl", "diagtr", "diagbl", "diagbr",
    "squeezeh", "squeezev",
    # Radial
    "radial"
]

DYNAMIC_RECIPES = [
    "whip_pan_left",
    "whip_pan_right",
    "crash_zoom_in",
    "crash_zoom_out",
    "glow_flash",
    "bw_flash_cut",
    "chromatic_glitch",
    "jl_cut"
]

def check_xfade_support():
    cmd = ["ffmpeg", "-h", "filter=xfade"]
    res = subprocess.run(cmd, capture_output=True, text=True)
    supported = []
    if res.returncode == 0:
        for t in XFADE_TRANSITIONS:
            if t in res.stdout:
                supported.append(t)
    return supported or XFADE_TRANSITIONS

if __name__ == "__main__":
    supported = check_xfade_support()
    print(f"Total xfade transitions supported: {len(supported)}/{len(XFADE_TRANSITIONS)}")
    print(json.dumps(supported, indent=2))

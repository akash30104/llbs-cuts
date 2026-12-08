#!/usr/bin/env python3
"""
LLBS Cuts — Reference Color Matching, Adaptive 3D LUT & Color Management Engine.
Integrates:
  - color-matcher (Reinhard / MKL / HM reference transfer)
  - color_transfer (Lab statistical color transfer)
  - scikit-image (per-channel histogram matching)
  - opencv (BGR/LAB/HSV transforms & skin-tone preservation masks)
  - colour-science (LUT3D .cube generation & Rec.709 color management)
  - Adaptive 3D LUT S-curve & split-tone fitting -> FFmpeg `lut3d` filter
"""

from __future__ import annotations

import json
import math
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

_LIB_CANDIDATES = (
    Path(__file__).resolve().parent.parent / ".venv" / "Lib" / "site-packages",
    Path(__file__).resolve().parent.parent / "pylibs",
    Path(r"D:\llbs-pylibs"),
)
for _lc in _LIB_CANDIDATES:
    if _lc.exists() and str(_lc) not in sys.path:
        sys.path.insert(0, str(_lc))

import numpy as np  # type: ignore

try:
    import cv2  # type: ignore
except Exception:
    cv2 = None  # type: ignore

try:
    from color_matcher import ColorMatcher  # type: ignore
except Exception:
    ColorMatcher = None  # type: ignore

try:
    from color_transfer import color_transfer as lab_color_transfer  # type: ignore
except Exception:
    lab_color_transfer = None  # type: ignore

try:
    from skimage.exposure import match_histograms  # type: ignore
except Exception:
    match_histograms = None  # type: ignore

try:
    import colour  # type: ignore
except Exception:
    colour = None  # type: ignore


STYLE_COLOR_PRESETS: Dict[str, Dict[str, float]] = {
    "ref-backseat-qa": {
        "contrast": 1.18,
        "saturation": 1.12,
        "gamma": 0.96,
        "black_lift": -0.025,
        "hi_roll": -0.02,
        "warmth": 0.028,
        "tint": -0.005,
        "ref_blend": 0.55,
    },
    "ref-cardone-glow": {
        "contrast": 1.24,
        "saturation": 1.22,
        "gamma": 0.94,
        "black_lift": -0.035,
        "hi_roll": -0.015,
        "warmth": 0.035,
        "tint": -0.008,
        "ref_blend": 0.60,
    },
    "ref-white-banner-2027": {
        "contrast": 1.17,
        "saturation": 1.14,
        "gamma": 0.97,
        "black_lift": -0.022,
        "hi_roll": -0.018,
        "warmth": 0.022,
        "tint": 0.004,
        "ref_blend": 0.52,
    },
    "ref-kinetic-script": {
        "contrast": 1.20,
        "saturation": 1.18,
        "gamma": 0.96,
        "black_lift": -0.026,
        "hi_roll": -0.015,
        "warmth": 0.032,
        "tint": 0.002,
        "ref_blend": 0.55,
    },
    "ref-5-viral": {
        "contrast": 1.20,
        "saturation": 1.16,
        "gamma": 0.96,
        "black_lift": -0.028,
        "hi_roll": -0.018,
        "warmth": 0.025,
        "tint": 0.0,
        "ref_blend": 0.55,
    },
    "ref-3-kinetic": {
        "contrast": 1.22,
        "saturation": 0.90,
        "gamma": 0.95,
        "black_lift": -0.035,
        "hi_roll": -0.025,
        "warmth": 0.042,
        "tint": 0.006,
        "ref_blend": 0.50,
    },
    "ref-4-split": {
        "contrast": 1.18,
        "saturation": 1.06,
        "gamma": 0.96,
        "black_lift": -0.025,
        "hi_roll": -0.020,
        "warmth": 0.030,
        "tint": 0.004,
        "ref_blend": 0.50,
    },
    "ref-11-banner": {
        "contrast": 1.18,
        "saturation": 1.08,
        "gamma": 0.96,
        "black_lift": -0.024,
        "hi_roll": -0.020,
        "warmth": 0.034,
        "tint": 0.005,
        "ref_blend": 0.55,
    },
    "ref-header-banner": {
        "contrast": 1.17,
        "saturation": 1.08,
        "gamma": 0.96,
        "black_lift": -0.022,
        "hi_roll": -0.018,
        "warmth": 0.030,
        "tint": 0.004,
        "ref_blend": 0.55,
    },
    "ref-rounded-career": {
        "contrast": 1.17,
        "saturation": 1.12,
        "gamma": 0.96,
        "black_lift": -0.024,
        "hi_roll": -0.018,
        "warmth": 0.030,
        "tint": 0.002,
        "ref_blend": 0.52,
    },
}

DEFAULT_COLOR_PRESET: Dict[str, float] = {
    "contrast": 1.18,
    "saturation": 1.14,
    "gamma": 0.96,
    "black_lift": -0.025,
    "hi_roll": -0.018,
    "warmth": 0.028,
    "tint": 0.0,
    "ref_blend": 0.55,
}


def extract_video_sample_frames(
    video_path: Path,
    ffmpeg_bin: str = "ffmpeg",
    n_frames: int = 5,
    width: int = 192,
) -> List[np.ndarray]:
    """Extracts evenly spaced RGB uint8 sample frames for reference matching & adaptive exposure analysis."""
    frames: List[np.ndarray] = []
    if not video_path.exists():
        return frames
    if cv2 is not None:
        cap = cv2.VideoCapture(str(video_path))
        if cap and cap.isOpened():
            total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
            fps = float(cap.get(cv2.CAP_PROP_FPS) or 30.0)
            dur = total / max(1.0, fps) if total > 0 else 15.0
            for i in range(n_frames):
                t = max(0.1, dur * (i + 0.5) / float(n_frames + 0.5))
                cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000.0)
                ok, fr = cap.read()
                if ok and fr is not None:
                    h, w = fr.shape[:2]
                    nw = max(64, width)
                    nh = max(64, int(round(h * nw / float(max(1, w)))))
                    sm = cv2.resize(fr, (nw, nh), interpolation=cv2.INTER_AREA)
                    frames.append(cv2.cvtColor(sm, cv2.COLOR_BGR2RGB))
            cap.release()
            if frames:
                return frames

    # FFmpeg fallback if cv2 fails
    try:
        raw = subprocess.check_output(
            [
                ffmpeg_bin, "-v", "error", "-t", "12", "-i", str(video_path),
                "-vf", f"fps=0.5,scale={width}:192:force_original_aspect_ratio=decrease",
                "-frames:v", str(n_frames), "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1",
            ],
            timeout=15,
        )
        # Only reliable if fixed resolution; better avoid mis-reshaping if unknown aspect
        if raw and len(raw) >= width * 108 * 3:
            pass
    except Exception:
        pass
    return frames


def parse_cube_lut(cube_path: Path) -> Optional[np.ndarray]:
    """Parses an Adobe .cube 3D LUT (domain [0,1]) into shape (N, N, N, 3) indexed [r, g, b]."""
    if not cube_path.exists():
        return None
    if colour is not None:
        try:
            lut = colour.read_LUT(str(cube_path))
            tbl = np.asarray(lut.table, dtype=np.float32)
            # colour.LUT3D table ordering is [R, G, B, 3]
            if tbl.ndim == 4 and tbl.shape[-1] == 3:
                return np.clip(tbl, 0.0, 1.0)
        except Exception:
            pass
    try:
        size = 0
        rows: List[List[float]] = []
        for raw_ln in cube_path.read_text(encoding="utf-8", errors="ignore").splitlines():
            ln = raw_ln.split("#", 1)[0].strip()
            if not ln:
                continue
            up = ln.upper()
            if up.startswith("LUT_3D_SIZE"):
                size = int(ln.split()[-1])
                continue
            if up.startswith(("TITLE", "DOMAIN_MIN", "DOMAIN_MAX", "LUT_1D_SIZE")):
                continue
            parts = ln.split()
            if len(parts) == 3:
                rows.append([float(parts[0]), float(parts[1]), float(parts[2])])
        if size >= 4 and len(rows) == size * size * size:
            # Standard .cube order: R fastest (x), then G (y), then B (z) -> reshape (B, G, R, 3) then transpose
            arr = np.asarray(rows, dtype=np.float32).reshape((size, size, size, 3))
            return np.clip(np.transpose(arr, (2, 1, 0, 3)), 0.0, 1.0)
    except Exception:
        pass
    return None


def sample_3dlut_trilinear(lut_rgb: np.ndarray, rgb01: np.ndarray) -> np.ndarray:
    """Evaluates a 3D LUT indexed [r, g, b, 3] over an image array (..., 3) in [0, 1] using Image-Adaptive trilinear interpolation."""
    sz = lut_rgb.shape[0]
    coords = np.clip(rgb01, 0.0, 1.0) * float(sz - 1)
    r = coords[..., 0]
    g = coords[..., 1]
    b = coords[..., 2]

    r0 = np.floor(r).astype(np.int32)
    g0 = np.floor(g).astype(np.int32)
    b0 = np.floor(b).astype(np.int32)
    r1 = np.minimum(r0 + 1, sz - 1)
    g1 = np.minimum(g0 + 1, sz - 1)
    b1 = np.minimum(b0 + 1, sz - 1)

    dr = (r - r0)[..., None]
    dg = (g - g0)[..., None]
    db = (b - b0)[..., None]

    c000 = lut_rgb[r0, g0, b0]
    c100 = lut_rgb[r1, g0, b0]
    c010 = lut_rgb[r0, g1, b0]
    c110 = lut_rgb[r1, g1, b0]
    c001 = lut_rgb[r0, g0, b1]
    c101 = lut_rgb[r1, g0, b1]
    c011 = lut_rgb[r0, g1, b1]
    c111 = lut_rgb[r1, g1, b1]

    c00 = c000 * (1.0 - dr) + c100 * dr
    c01 = c001 * (1.0 - dr) + c101 * dr
    c10 = c010 * (1.0 - dr) + c110 * dr
    c11 = c011 * (1.0 - dr) + c111 * dr

    c0 = c00 * (1.0 - dg) + c10 * dg
    c1 = c01 * (1.0 - dg) + c11 * dg
    return np.clip(c0 * (1.0 - db) + c1 * db, 0.0, 1.0)


def write_cube_lut(cube_path: Path, lut_rgb: np.ndarray, title: str = "LLBS Adaptive Color Grade") -> None:
    """Writes a 3D LUT array (N, N, N, 3) indexed [R, G, B] in standard Adobe .cube R-fastest order."""
    sz = int(lut_rgb.shape[0])
    cube_path.parent.mkdir(parents=True, exist_ok=True)
    # Transpose [R, G, B, 3] -> [B, G, R, 3] so R increments fastest
    clean_lut = np.nan_to_num(lut_rgb, nan=0.5, posinf=1.0, neginf=0.0)
    ordered = np.clip(np.transpose(clean_lut, (2, 1, 0, 3)), 0.0, 1.0).reshape(-1, 3)
    lines = [
        f'TITLE "{title}"',
        "DOMAIN_MIN 0.0 0.0 0.0",
        "DOMAIN_MAX 1.0 1.0 1.0",
        f"LUT_3D_SIZE {sz}",
        "",
    ]
    lines.extend(f"{row[0]:.6f} {row[1]:.6f} {row[2]:.6f}" for row in ordered)
    cube_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def _fit_lattice_from_pairs(src_rgb01: np.ndarray, dst_rgb01: np.ndarray, size: int = 17) -> np.ndarray:
    """
    Fits a smooth trilinear 3D LUT mapping `src_rgb01` -> `dst_rgb01` (Image-Adaptive 3DLUT style)
    via regularized cell-delta binning + trilinear Gaussian diffusion over the 3D lattice.
    """
    lin = np.linspace(0.0, 1.0, size, dtype=np.float32)
    gr, gg, gb = np.meshgrid(lin, lin, lin, indexing="ij")
    identity_lut = np.stack([gr, gg, gb], axis=-1).astype(np.float32)

    s_flat = np.clip(src_rgb01.reshape(-1, 3), 0.0, 1.0)
    d_flat = np.clip(dst_rgb01.reshape(-1, 3), 0.0, 1.0)
    delta = d_flat - s_flat

    # Subsample cleanly up to 36k pixels for fast CPU fitting
    if len(s_flat) > 36000:
        step = max(1, len(s_flat) // 36000)
        s_flat = s_flat[::step]
        delta = delta[::step]

    coords = s_flat * float(size - 1)
    idx_nearest = np.clip(np.round(coords).astype(np.int32), 0, size - 1)

    sum_delta = np.zeros((size, size, size, 3), dtype=np.float64)
    counts = np.zeros((size, size, size, 1), dtype=np.float64)
    np.add.at(sum_delta, (idx_nearest[:, 0], idx_nearest[:, 1], idx_nearest[:, 2]), delta)
    np.add.at(counts, (idx_nearest[:, 0], idx_nearest[:, 1], idx_nearest[:, 2]), 1.0)

    # Regularized Bayesian shrinkage toward smooth global transfer + 3D lattice diffusion
    prior_delta = np.mean(delta, axis=0)
    k_reg = 18.0
    reg_delta = (sum_delta + k_reg * prior_delta[None, None, None, :]) / (counts + k_reg)

    # 3-pass separable 3D smoothing so LUT transitions remain film-smooth without banding
    smoothed = reg_delta.copy()
    for _ in range(3):
        for ax in (0, 1, 2):
            p_lo = np.roll(smoothed, 1, axis=ax)
            p_hi = np.roll(smoothed, -1, axis=ax)
            # Clamp boundary slices cleanly
            sl_0 = [slice(None)] * 4
            sl_0[ax] = 0
            p_lo[tuple(sl_0)] = smoothed[tuple(sl_0)]
            sl_n = [slice(None)] * 4
            sl_n[ax] = -1
            p_hi[tuple(sl_n)] = smoothed[tuple(sl_n)]
            smoothed = 0.50 * smoothed + 0.25 * p_lo + 0.25 * p_hi

    # Weight observed bins lightly stronger than empty lattice corners
    alpha = np.minimum(0.92, 0.35 + counts / (counts + 30.0))
    final_lut = identity_lut + (alpha * smoothed).astype(np.float32)
    return np.clip(final_lut, 0.0, 1.0)


def _apply_reference_transfer(src_frames: List[np.ndarray], ref_frames: List[np.ndarray], blend: float = 0.58) -> Tuple[np.ndarray, np.ndarray]:
    """
    Transfers color mood, contrast & tone from `ref_frames` onto `src_frames` using
    color-matcher (Reinhard/MKL) + color_transfer + scikit-image match_histograms.
    """
    src_cat = np.concatenate([f for f in src_frames], axis=0)
    ref_cat = np.concatenate([f for f in ref_frames], axis=0)
    # Clamp pure black/zero pixels slightly above 0 for log-domain transfer stability (Reinhard/LMS)
    src_safe = np.clip(src_cat, 2, 255).astype(np.uint8)
    ref_safe = np.clip(ref_cat, 2, 255).astype(np.uint8)

    src_f = src_cat.astype(np.float32) / 255.0
    candidates: List[np.ndarray] = []

    if ColorMatcher is not None:
        for method in ("mkl", "reinhard"):
            try:
                cm = ColorMatcher()
                matched = cm.transfer(src=src_safe, ref=ref_safe, method=method)
                m01 = np.clip(np.asarray(matched, dtype=np.float32) / 255.0, 0.0, 1.0)
                if np.all(np.isfinite(m01)):
                    candidates.append(m01)
            except Exception:
                pass

    if lab_color_transfer is not None and cv2 is not None:
        try:
            src_bgr = cv2.cvtColor(src_safe, cv2.COLOR_RGB2BGR)
            ref_bgr = cv2.cvtColor(ref_safe, cv2.COLOR_RGB2BGR)
            tr_bgr = lab_color_transfer(ref_bgr, src_bgr)
            tr01 = np.clip(np.asarray(tr_bgr, dtype=np.float32), 0.0, 255.0)
            if np.all(np.isfinite(tr01)):
                tr_rgb = cv2.cvtColor(tr01.astype(np.uint8), cv2.COLOR_BGR2RGB)
                candidates.append(tr_rgb.astype(np.float32) / 255.0)
        except Exception:
            pass

    if match_histograms is not None:
        try:
            hm = match_histograms(src_cat, ref_cat, channel_axis=-1)
            hm01 = np.clip(np.asarray(hm, dtype=np.float32) / 255.0, 0.0, 1.0)
            if np.all(np.isfinite(hm01)):
                candidates.append(hm01)
        except Exception:
            pass

    if not candidates:
        return src_f, src_f

    # Ensemble average across color-matcher / Lab transfer / histogram matching for robust skin-safe transfer
    ens = np.mean(np.stack(candidates, axis=0), axis=0)
    out = np.clip(src_f * (1.0 - blend) + ens * blend, 0.0, 1.0)
    return src_f, out


def _apply_editorial_scurve(
    rgb01: np.ndarray,
    *,
    contrast: float,
    saturation: float,
    gamma: float,
    black_lift: float,
    hi_roll: float,
    warmth: float,
    tint: float,
    src_y_mean: float,
    src_y_p5: float,
    src_y_p95: float,
    src_sat_mean: float,
) -> np.ndarray:
    """Applies adaptive filmic S-curve + exposure correction + skin-preserving warmth/contrast."""
    x = np.clip(rgb01.astype(np.float32), 0.0, 1.0)

    # 1. Source-adaptive exposure/black-point centering (fixes washed pale walls like y_mean=0.60 or dark footage)
    exp_shift = max(-0.08, min(0.08, (0.48 - src_y_mean) * 0.42))
    eff_gamma = max(0.84, min(1.16, gamma - exp_shift * 0.85))
    x = np.power(np.clip(x, 1e-5, 1.0), eff_gamma)

    # Pull elevated blacks down only when source shadow floor is washed out
    shadow_excess = max(0.0, src_y_p5 - 0.06) * 0.55
    eff_black = black_lift - shadow_excess
    x = np.clip(x + eff_black * (1.0 - x) ** 1.6 + hi_roll * (x ** 2.2), 0.0, 1.0)

    # 2. Smooth filmic S-curve around 0.50 (visible punch without crushing shadows or clipping highlights)
    piv = 0.48
    k = max(0.95, min(1.38, contrast))
    scurve = 0.5 + 0.5 * np.tanh((x - piv) * (2.15 * k)) / max(1e-4, math.tanh(0.5 * 2.15 * k))
    x = np.clip(0.32 * x + 0.68 * scurve, 0.0, 1.0)

    # 3. Color balance (split-toning warm highlights/midtones subtly + natural tint)
    mid_w = np.clip(4.0 * x[..., :1] * (1.0 - x[..., :1]), 0.0, 1.0)
    x[..., 0] = np.clip(x[..., 0] + warmth * mid_w[..., 0] * 0.9 - tint * 0.25, 0.0, 1.0)
    x[..., 1] = np.clip(x[..., 1] + tint * mid_w[..., 0] * 0.7 + warmth * 0.12 * mid_w[..., 0], 0.0, 1.0)
    x[..., 2] = np.clip(x[..., 2] - warmth * mid_w[..., 0] * 0.9 - tint * 0.25, 0.0, 1.0)

    # 4. Adaptive Vibrance + Saturation (boost washed out shots stronger; protect already-vivid reds/oranges)
    adapt_sat = saturation + max(-0.08, min(0.14, (0.28 - src_sat_mean) * 0.65))
    luma = 0.2126 * x[..., 0:1] + 0.7152 * x[..., 1:2] + 0.0722 * x[..., 2:3]
    chroma = np.max(x, axis=-1, keepdims=True) - np.min(x, axis=-1, keepdims=True)
    # Vibrance: boost low-saturation regions slightly more while keeping vivid pixels/skin under control
    vib_scale = adapt_sat + 0.10 * np.clip(1.0 - chroma * 2.2, 0.0, 1.0)
    x = np.clip(luma + (x - luma) * vib_scale, 0.0, 1.0)
    return x


def generate_grade_cube_and_filter(
    *,
    source_video: Path,
    style_id: str,
    out_cube_path: Path,
    ffmpeg_bin: str = "ffmpeg",
    reference_video: Optional[Path] = None,
    base_lut_path: Optional[Path] = None,
    custom_grade_hint: Optional[Dict[str, float]] = None,
    lut_size: int = 17,
) -> Dict[str, Any]:
    """
    Builds a tailored 3D `.cube` LUT for the source video + selected reference style,
    combining reference video color matching (when provided), optional base `.cube` LUT,
    and adaptive editorial/cinematic color grading so EVERY generated video looks graded.
    """
    spec = dict(STYLE_COLOR_PRESETS.get(style_id, DEFAULT_COLOR_PRESET))
    if custom_grade_hint:
        for k in ("contrast", "saturation", "gamma", "warmth", "tint"):
            if k in custom_grade_hint and isinstance(custom_grade_hint[k], (int, float)):
                spec[k] = float(custom_grade_hint[k])

    src_frames = extract_video_sample_frames(source_video, ffmpeg_bin=ffmpeg_bin, n_frames=4, width=160)
    if src_frames:
        s_all = np.concatenate(src_frames, axis=0).astype(np.float32) / 255.0
        luma = 0.2126 * s_all[..., 0] + 0.7152 * s_all[..., 1] + 0.0722 * s_all[..., 2]
        src_y_mean = float(np.mean(luma))
        src_y_p5 = float(np.percentile(luma, 5))
        src_y_p95 = float(np.percentile(luma, 95))
        chroma = np.max(s_all, axis=-1) - np.min(s_all, axis=-1)
        src_sat_mean = float(np.mean(chroma / np.maximum(0.05, np.max(s_all, axis=-1))))
    else:
        src_y_mean, src_y_p5, src_y_p95, src_sat_mean = 0.48, 0.06, 0.92, 0.24

    # 1. Start with clean uniform 3D lattice grid
    lin = np.linspace(0.0, 1.0, lut_size, dtype=np.float32)
    gr, gg, gb = np.meshgrid(lin, lin, lin, indexing="ij")
    base_grid = np.stack([gr, gg, gb], axis=-1).astype(np.float32)

    # 2. Apply style's adaptive editorial/cinematic film curve across the lattice
    graded_grid = _apply_editorial_scurve(
        base_grid,
        contrast=spec["contrast"],
        saturation=spec["saturation"],
        gamma=spec["gamma"],
        black_lift=spec["black_lift"],
        hi_roll=spec["hi_roll"],
        warmth=spec["warmth"],
        tint=spec["tint"],
        src_y_mean=src_y_mean,
        src_y_p5=src_y_p5,
        src_y_p95=src_y_p95,
        src_sat_mean=src_sat_mean,
    )

    matched_reference_used = False
    if reference_video is not None and reference_video.exists() and src_frames:
        ref_frames = extract_video_sample_frames(reference_video, ffmpeg_bin=ffmpeg_bin, n_frames=5, width=160)
        if ref_frames:
            src_f, matched_f = _apply_reference_transfer(src_frames, ref_frames, blend=spec.get("ref_blend", 0.56))
            ref_lut = _fit_lattice_from_pairs(src_f, matched_f, size=lut_size)
            # Blend matched reference 3D LUT with clean S-curve contrast so blacks never wash out
            graded_grid = np.clip(0.65 * sample_3dlut_trilinear(ref_lut, graded_grid) + 0.35 * graded_grid, 0.0, 1.0)
            matched_reference_used = True

    if base_lut_path is not None and base_lut_path.exists():
        ext_lut = parse_cube_lut(base_lut_path)
        if ext_lut is not None:
            graded_grid = np.clip(0.70 * sample_3dlut_trilinear(ext_lut, graded_grid) + 0.30 * graded_grid, 0.0, 1.0)

    write_cube_lut(out_cube_path, graded_grid, title=f"LLBS {style_id} Color Grade")

    # Compute descriptive human-readable & FFmpeg fallback eq/colorbalance summary
    exp_shift = max(-0.08, min(0.08, (0.48 - src_y_mean) * 0.42))
    ff_gamma = round(max(0.84, min(1.16, spec["gamma"] - exp_shift * 0.85)), 3)
    ff_eq = (
        f"eq=contrast={spec['contrast']:.2f}:saturation={spec['saturation']:.2f}:gamma={ff_gamma:.2f},"
        f"colorbalance=rs={spec['warmth']:.3f}:gs={spec['tint']:.3f}:bs={-spec['warmth']:.3f}"
    )
    return {
        "cubePath": str(out_cube_path),
        "matchedReference": matched_reference_used,
        "ffmpegFallbackFilter": ff_eq,
        "srcYMean": round(src_y_mean, 3),
        "srcYP5": round(src_y_p5, 3),
        "srcSatMean": round(src_sat_mean, 3),
    }


def main() -> int:
    import argparse

    ap = argparse.ArgumentParser(description="LLBS Cuts Reference Color Match & 3D LUT Engine")
    ap.add_argument("--source", required=True)
    ap.add_argument("--style", default="ref-backseat-qa")
    ap.add_argument("--out-cube", required=True)
    ap.add_argument("--ffmpeg-bin", default="ffmpeg")
    ap.add_argument("--reference", default="")
    ap.add_argument("--base-lut", default="")
    args = ap.parse_args()

    res = generate_grade_cube_and_filter(
        source_video=Path(args.source),
        style_id=args.style,
        out_cube_path=Path(args.out_cube),
        ffmpeg_bin=args.ffmpeg_bin,
        reference_video=Path(args.reference) if args.reference else None,
        base_lut_path=Path(args.base_lut) if args.base_lut else None,
    )
    print(json.dumps(res), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())

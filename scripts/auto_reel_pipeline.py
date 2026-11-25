#!/usr/bin/env python3
"""
Full Auto-Analyze & Style Edit Pipeline for LLBS Cuts.
Uses the user's Whisper environment, indic-viral-hooks lexicon/archetypes,
Reel Editor templates (Ref 3, Ref 4, Ref 5, Ref 11, Dual Banner), B-roll library,
fonts, and BGM assets to analyze a raw video and render a complete stylized reel.
"""

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


TRIGGER_KEYWORDS = {
    # English & Tanglish viral triggers
    "why", "never", "secret", "truth", "mistake", "stop", "don't", "cant", "can't",
    "always", "life", "love", "relationship", "career", "money", "business", "company",
    "founder", "startup", "job", "success", "failure", "fear", "trust", "respect",
    "dream", "pain", "ego", "lesson", "question", "problem", "profit", "zero",
    "crore", "lakh", "first", "only", "real", "actually", "literally", "bro",
    # Tamil / Tanglish colloquial emotional triggers
    "amma", "wife", "husband", "kadhal", "anbu", "thappu", "bayam", "kaasu",
    "vaazhkai", "nambikkai", "vetri", "kashtam", "unga", "epdi", "yen", "enna",
}

BROLL_KEYWORD_MAP: List[Tuple[List[str], List[str]]] = [
    (["business", "company", "startup", "founder", "investor", "profit", "office", "market", "venture"],
     ["broll_business.mp4", "broll_startup_team.mp4", "broll_investor_handshake.mp4", "broll_stock_growth.mp4"]),
    (["job", "career", "interview", "offer", "student", "college", "work", "laptop", "code"],
     ["broll_students.mp4", "broll_contract_signing.mp4", "broll_laptop_coding.mp4"]),
    (["love", "couple", "relationship", "wife", "husband", "girl", "boy", "dating", "breakup", "heart"],
     ["broll_couple.mp4", "broll_peaceful_couple_ending.mp4", "broll_phone_dating.mp4", "broll_breakup.mp4"]),
    (["family", "mother", "amma", "home", "child", "house"],
     ["broll_family.mp4", "broll_mother_child.mp4", "broll_empty_room.mp4"]),
    (["time", "clock", "day", "year", "watch", "wait", "late"],
     ["broll_clock.mp4", "broll_watch_repair.mp4"]),
    (["temple", "god", "rama", "ramayan", "hanuman", "spirit", "book", "scripture"],
     ["broll_temple.mp4", "broll_scripture.mp4", "broll_hanuman_power.mp4"]),
    (["fire", "burn", "anger", "stress", "pressure", "pain"],
     ["broll_fire.mp4", "broll_night_fire.mp4"]),
    (["city", "future", "dream", "goal", "win", "growth", "success", "sunrise"],
     ["broll_city_skyline.mp4", "broll_sunrise.mp4", "broll_golden_sunrise.mp4"]),
]


def emit_progress(percent: int, stage: str) -> None:
    print(f"PROGRESS {max(0, min(100, int(percent)))} {stage}", flush=True)


def run_cmd(cmd: List[str], check: bool = True) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, check=check)


def probe_media(ffmpeg_bin: str, video_path: str) -> Dict[str, Any]:
    res = subprocess.run(
        [ffmpeg_bin, "-hide_banner", "-i", video_path],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    stderr = res.stderr
    dur_m = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", stderr)
    duration = 0.0
    if dur_m:
        duration = int(dur_m.group(1)) * 3600 + int(dur_m.group(2)) * 60 + float(dur_m.group(3))

    vid_m = re.search(r"Stream\s+#\d+:\d+[^\n]*Video:\s*([^\n]+)", stderr)
    width, height, fps = 1920, 1080, 30.0
    if vid_m:
        vline = vid_m.group(1)
        dim_m = re.search(r"\b(\d{2,5})x(\d{2,5})\b", vline)
        if dim_m:
            width, height = int(dim_m.group(1)), int(dim_m.group(2))
        fps_m = re.search(r"(\d+(?:\.\d+)?)\s*(?:fps|tbr)\b", vline)
        if fps_m:
            fps = float(fps_m.group(1))

    rot_m = re.search(r"rotation of\s+(-?\d+(?:\.\d+)?)\s+degrees", stderr, re.IGNORECASE)
    if rot_m and abs(round(float(rot_m.group(1)))) % 360 in (90, 270):
        width, height = height, width

    has_audio = bool(re.search(r"Stream\s+#\d+:\d+[^\n]*Audio:", stderr))
    return {
        "duration": max(0.1, duration),
        "width": width,
        "height": height,
        "fps": fps,
        "has_audio": has_audio,
    }


def detect_silences(ffmpeg_bin: str, video_path: str, duration: float) -> List[Tuple[float, float]]:
    res = subprocess.run(
        [
            ffmpeg_bin, "-hide_banner", "-i", video_path,
            "-af", "silencedetect=noise=-32dB:d=0.45",
            "-f", "null", "-",
        ],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    silences: List[Tuple[float, float]] = []
    cur_start: Optional[float] = None
    for line in res.stderr.splitlines():
        sm = re.search(r"silence_start:\s*([0-9.]+)", line)
        if sm:
            cur_start = float(sm.group(1))
        em = re.search(r"silence_end:\s*([0-9.]+)", line)
        if em and cur_start is not None:
            silences.append((cur_start, float(em.group(1))))
            cur_start = None
    if cur_start is not None:
        silences.append((cur_start, duration))
    return silences


def transcribe_with_whisper(wav_path: str, model_name: str = "base") -> Dict[str, Any]:
    import whisper  # type: ignore

    model = whisper.load_model(model_name)
    result = model.transcribe(
        wav_path,
        word_timestamps=True,
        fp16=False,
        condition_on_previous_text=False,
        no_speech_threshold=0.8,
    )
    return result


def score_segment(seg: Dict[str, Any]) -> float:
    text = (seg.get("text") or "").strip()
    dur = max(0.2, float(seg.get("end", 0)) - float(seg.get("start", 0)))
    if not text:
        return 0.0
    words = re.findall(r"[A-Za-z0-9'\u0B80-\u0BFF]+", text.lower())
    score = 0.0
    if "?" in text:
        score += 12.0
    if "!" in text:
        score += 6.0
    # Ideal hook length 2.5s - 7.5s
    if 2.2 <= dur <= 7.5:
        score += 10.0
    elif dur < 1.2:
        score -= 4.0
    # Trigger keyword matches
    for w in words:
        if w in TRIGGER_KEYWORDS:
            score += 7.0
    # Speech rate bonus
    wps = len(words) / dur
    score += min(8.0, wps * 2.0)
    return score


def pick_editorial_plan(
    segments: List[Dict[str, Any]],
    silences: List[Tuple[float, float]],
    duration: float,
    style_id: str,
    user_clips: Optional[List[Dict[str, float]]] = None,
) -> Tuple[List[Dict[str, Any]], str]:
    """
    Chooses hook clip (placed first if video > 14s) + main non-silent speech segments,
    capped to the style target window (60s or 90s).
    Returns (ordered_segments, auto_hook_title).
    """
    max_dur = 60.0 if style_id == "ref-header-banner" else 88.0

    # If user already manually trimmed/split multiple clips, respect their clip boundaries
    if user_clips and (
        len(user_clips) > 1
        or (len(user_clips) == 1 and (user_clips[0]["start"] > 0.25 or user_clips[0]["end"] < duration - 0.5))
    ):
        chosen = []
        for idx, uc in enumerate(user_clips):
            chosen.append({
                "role": "hook" if idx == 0 else "main",
                "start": float(uc["start"]),
                "end": float(uc["end"]),
                "words": [],
                "text": "",
            })
        # Attach Whisper words falling into these windows
        for seg in segments:
            s_t = float(seg.get("start", 0))
            e_t = float(seg.get("end", 0))
            for ch in chosen:
                if e_t > ch["start"] and s_t < ch["end"]:
                    ch["text"] = (ch["text"] + " " + seg.get("text", "")).strip()
                    for w in seg.get("words") or []:
                        ws, we = float(w.get("start", 0)), float(w.get("end", 0))
                        if ws >= ch["start"] - 0.05 and we <= ch["end"] + 0.05:
                            ch["words"].append({
                                "word": str(w.get("word", "")).strip(),
                                "start": max(ch["start"], ws),
                                "end": min(ch["end"], we),
                            })
        hook_title = derive_hook_title(chosen[0]["text"] if chosen else "", "Viral Reel Highlight")
        return chosen, hook_title

    valid_segs = [s for s in segments if float(s.get("end", 0)) - float(s.get("start", 0)) >= 0.4]

    # Short video <= 14s or no Whisper speech: split into clean speech/non-silent chunks
    if not valid_segs:
        # Build non-silent spans from silencedetect
        spans: List[Tuple[float, float]] = []
        cursor = 0.0
        for s_start, s_end in sorted(silences):
            if s_start - cursor >= 0.5:
                spans.append((cursor, s_start))
            cursor = max(cursor, s_end)
        if duration - cursor >= 0.5:
            spans.append((cursor, duration))
        if not spans:
            spans = [(0.0, min(duration, max_dur))]

        chosen = []
        acc = 0.0
        for idx, (a, b) in enumerate(spans):
            if acc >= max_dur:
                break
            b_clamped = min(b, a + (max_dur - acc))
            if b_clamped - a < 0.4:
                continue
            chosen.append({"role": "hook" if idx == 0 else "main", "start": round(a, 3), "end": round(b_clamped, 3), "words": [], "text": ""})
            acc += b_clamped - a
        return chosen, "Featured Reel Edit"

    # Find highest scoring hook segment when duration > 14s
    hook_idx = 0
    if duration > 14.0 and len(valid_segs) > 1:
        scored = [(score_segment(s), i) for i, s in enumerate(valid_segs)]
        scored.sort(reverse=True)
        hook_idx = scored[0][1]

    hook_seg = valid_segs[hook_idx]
    hook_start = max(0.0, float(hook_seg["start"]) - 0.08)
    hook_end = min(duration, float(hook_seg["end"]) + 0.08)

    # Extend short hook to at least 2.5s if adjacent speech exists
    if hook_end - hook_start < 2.5 and hook_idx + 1 < len(valid_segs):
        nxt = valid_segs[hook_idx + 1]
        if float(nxt["start"]) - hook_end < 1.0:
            hook_end = min(duration, float(nxt["end"]) + 0.08)

    def collect_words(t0: float, t1: float) -> Tuple[List[Dict[str, Any]], str]:
        words_out: List[Dict[str, Any]] = []
        txt_parts: List[str] = []
        for s in valid_segs:
            if float(s["end"]) <= t0 or float(s["start"]) >= t1:
                continue
            txt_parts.append(str(s.get("text", "")).strip())
            for w in s.get("words") or []:
                ws, we = float(w.get("start", 0)), float(w.get("end", 0))
                if we > t0 and ws < t1:
                    words_out.append({
                        "word": str(w.get("word", "")).strip(),
                        "start": max(t0, ws),
                        "end": min(t1, we),
                    })
        return words_out, " ".join(txt_parts).strip()

    hook_words, hook_text = collect_words(hook_start, hook_end)
    ordered: List[Dict[str, Any]] = [{
        "role": "hook",
        "start": round(hook_start, 3),
        "end": round(hook_end, 3),
        "words": hook_words,
        "text": hook_text,
    }]

    total_acc = hook_end - hook_start
    # Also include non-silent audio spans > 1.2s so active speech is never dropped
    raw_spans: List[Tuple[float, float]] = []
    for i, s in enumerate(valid_segs):
        if i == hook_idx:
            continue
        raw_spans.append((max(0.0, float(s["start"]) - 0.06), min(duration, float(s["end"]) + 0.06)))

    cur_ns = 0.0
    for s_st, s_en in sorted(silences):
        if s_st - cur_ns >= 1.2:
            raw_spans.append((cur_ns, s_st))
        cur_ns = max(cur_ns, s_en)
    if duration - cur_ns >= 1.2:
        raw_spans.append((cur_ns, duration))

    merged_spans: List[Tuple[float, float]] = []
    for ss, ee in sorted(raw_spans):
        # Skip overlap with hook
        if ee <= hook_end and ss >= hook_start:
            continue
        if ss < hook_end and ee > hook_start:
            if ss < hook_start:
                ee = hook_start
            else:
                ss = hook_end
        if ee - ss < 0.45:
            continue
        if merged_spans and ss - merged_spans[-1][1] <= 0.45:
            merged_spans[-1] = (merged_spans[-1][0], max(merged_spans[-1][1], ee))
        else:
            merged_spans.append((ss, ee))

    for a, b in merged_spans:
        if total_acc >= max_dur:
            break
        b_clamped = min(b, a + (max_dur - total_acc))
        if b_clamped - a < 0.45:
            continue
        w_list, txt = collect_words(a, b_clamped)
        ordered.append({
            "role": "main",
            "start": round(a, 3),
            "end": round(b_clamped, 3),
            "words": w_list,
            "text": txt,
        })
        total_acc += b_clamped - a

    hook_title = derive_hook_title(hook_text, "Viral Reel Highlight")
    return ordered, hook_title


def derive_hook_title(hook_text: str, fallback: str) -> str:
    clean = re.sub(r"\s+", " ", hook_text).strip()
    if not clean:
        return fallback
    words = clean.split(" ")
    snippet = " ".join(words[:6]).strip(",.;:")
    if len(snippet) > 38:
        snippet = snippet[:35].rstrip() + "..."
    return snippet or fallback


def pick_brolls_for_timeline(
    brolls_dir: Path,
    text_blob: str,
    style_id: str,
    total_duration: float,
    ffmpeg_bin: str,
) -> List[Dict[str, Any]]:
    if style_id == "ref-3-kinetic" or not brolls_dir.exists() or total_duration < 8.0:
        return []

    available = sorted(
        [p for p in brolls_dir.iterdir() if p.suffix.lower() in (".mp4", ".mov") and p.is_file()],
        key=lambda p: p.name,
    )
    if not available:
        return []
    by_name = {p.name: p for p in available}

    lower = text_blob.lower()
    matched_files: List[Path] = []
    for kws, filenames in BROLL_KEYWORD_MAP:
        if any(k in lower for k in kws):
            for fn in filenames:
                if fn in by_name and by_name[fn] not in matched_files:
                    matched_files.append(by_name[fn])

    # Fallback thematic b-rolls from library if no keyword matched
    for fallback_name in [
        "broll_city_skyline.mp4",
        "broll_laptop_coding.mp4",
        "broll_sunrise.mp4",
        "broll_clock.mp4",
        "mixkit_coffee_1.mp4",
    ]:
        if fallback_name in by_name and by_name[fallback_name] not in matched_files:
            matched_files.append(by_name[fallback_name])
    if not matched_files:
        matched_files = available[:5]

    # Insert B-roll windows starting after opening hook (at t >= 4.5s), every ~6s (more often in ref-5)
    interval = 5.0 if style_id == "ref-5-viral" else 7.0
    broll_dur = 2.6 if style_id == "ref-5-viral" else 2.8
    slots: List[Dict[str, Any]] = []
    t = 4.5
    idx = 0
    while t + broll_dur < total_duration - 1.5 and idx < 10:
        clip_path = matched_files[idx % len(matched_files)]
        meta = probe_media(ffmpeg_bin, str(clip_path))
        if meta["duration"] >= 1.5:
            actual_dur = min(broll_dur, meta["duration"] - 0.2)
            slots.append({
                "path": str(clip_path),
                "timeline_start": round(t, 3),
                "timeline_end": round(t + actual_dur, 3),
                "dur": round(actual_dur, 3),
            })
        t += interval
        idx += 1
    return slots


def ass_time(sec: float) -> str:
    sec = max(0.0, sec)
    h = int(sec // 3600)
    m = int((sec % 3600) // 60)
    s = int(sec % 60)
    cs = int(round((sec - int(sec)) * 100)) % 100
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def build_ass_subtitles(
    timeline_words: List[Dict[str, Any]],
    style_id: str,
    ass_path: Path,
) -> bool:
    if not timeline_words:
        return False

    has_indic = any(
        re.search(r"[\u0900-\u0DFF]", str(w.get("word", ""))) for w in timeline_words
    )
    indic_font = "Noto Sans Tamil"

    # Build ASS header per Reference Style
    if style_id == "ref-3-kinetic":
        # Impact (or Noto Sans Tamil for Tamil script) pure white #FFFFFF, 3.5px black outline
        f_name = indic_font if has_indic else "Impact"
        style_line = f"Style: Main,{f_name},62,&H00FFFFFF,&H00FFFFFF,&H00000000,&HAA000000,-1,0,0,0,100,100,0,0,1,3.5,3,2,40,40,740,1"
        chunk_size = 2
    elif style_id == "ref-11-banner":
        # MyHandwriting (or Noto Sans Tamil for Tamil script) orange #FF8400, 7px black outline
        f_name = indic_font if has_indic else "MyHandwriting"
        style_line = f"Style: Main,{f_name},74,&H000084FF,&H000084FF,&H00000000,&HAA000000,-1,0,0,0,100,100,0,0,1,6,3,2,40,40,540,1"
        chunk_size = 1
    elif style_id == "ref-header-banner":
        f_name = indic_font if has_indic else "Montserrat"
        style_line = f"Style: Main,{f_name},58,&H00FFFFFF,&H000782EA,&H00000000,&HAA000000,-1,0,0,0,100,100,0,0,1,5,3,2,40,40,520,1"
        chunk_size = 3
    elif style_id == "ref-4-split":
        f_name = indic_font if has_indic else "Montserrat"
        style_line = f"Style: Main,{f_name},62,&H0000D7FF,&H00FFFFFF,&H00000000,&HCC000000,-1,0,0,0,100,100,0,0,1,4,4,5,50,50,0,1"
        chunk_size = 3
    else:
        # Ref 5: Strict 3-color palette (#FFF200 Bright Yellow, #FFFFFF White, #0A0A0A Box)
        f_name = indic_font if has_indic else "Montserrat"
        style_line = f"Style: Main,{f_name},60,&H00FFFFFF,&H0000F2FF,&H000A0A0A,&H000A0A0A,-1,0,0,0,100,100,0,0,3,8,0,2,50,50,360,1"
        chunk_size = 3

    header = "\n".join([
        "[Script Info]",
        "ScriptType: v4.00+",
        "PlayResX: 1080",
        "PlayResY: 1920",
        "ScaledBorderAndShadow: yes",
        "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
        style_line,
        "",
        "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ])

    events: List[str] = []
    i = 0
    while i < len(timeline_words):
        group = timeline_words[i : i + chunk_size]
        st = float(group[0]["t_start"])
        et = float(group[-1]["t_end"])
        if i + chunk_size < len(timeline_words):
            next_st = float(timeline_words[i + chunk_size]["t_start"])
            et = min(et + 0.12, max(et, next_st - 0.02))
        if et - st < 0.12:
            et = st + 0.18

        words_txt = [str(w["word"]).strip() for w in group if str(w["word"]).strip()]
        if words_txt:
            if style_id == "ref-5-viral":
                # Highlight trigger / last word in Bright Yellow (#FFF200 -> BGR &H0000F2FF)
                styled_words = []
                for wi, wt in enumerate(words_txt):
                    clean_w = re.sub(r"[^a-z]", "", wt.lower())
                    if clean_w in TRIGGER_KEYWORDS or wi == len(words_txt) - 1:
                        styled_words.append(r"{\c&H0000F2FF&}" + wt.upper() + r"{\c&H00FFFFFF&}")
                    else:
                        styled_words.append(wt.upper())
                line_text = " ".join(styled_words)
            elif style_id == "ref-header-banner":
                styled_words = []
                for wi, wt in enumerate(words_txt):
                    clean_w = re.sub(r"[^a-z]", "", wt.lower())
                    if clean_w in TRIGGER_KEYWORDS or wi == len(words_txt) - 1:
                        styled_words.append(r"{\c&H000782EA&}" + wt + r"{\c&H00FFFFFF&}")
                    else:
                        styled_words.append(wt)
                line_text = " ".join(styled_words)
            else:
                line_text = " ".join(words_txt).upper() if style_id in ("ref-3-kinetic", "ref-11-banner") else " ".join(words_txt)

            line_text = line_text.replace("{", "{").replace("\n", " ")
            events.append(f"Dialogue: 0,{ass_time(st)},{ass_time(et)},Main,,0,0,0,,{line_text}")
        i += chunk_size

    if not events:
        return False
    ass_path.write_text(header + "\n" + "\n".join(events) + "\n", encoding="utf-8")
    return True


def esc_ffmpeg(path_or_text: str) -> str:
    return (
        path_or_text.replace("\\", "\\\\")
        .replace(":", "\\:")
        .replace("'", "\\'")
        .replace("%", "\\%")
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="LLBS Cuts Auto Analyze & Full Style Reel Pipeline")
    parser.add_argument("--input", required=True)
    parser.add_argument("--style", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--ffmpeg-bin", required=True)
    parser.add_argument("--reel-dir", required=True)
    parser.add_argument("--title", default="")
    parser.add_argument("--clips-json", default="[]")
    parser.add_argument("--crop-json", default="null")
    parser.add_argument("--whisper-model", default="base")
    args = parser.parse_args()

    input_path = Path(args.input).resolve()
    output_path = Path(args.output).resolve()
    reel_dir = Path(args.reel_dir).resolve()
    ffmpeg_bin = args.ffmpeg_bin
    style_id = args.style

    if not input_path.exists():
        print(f"Input file not found: {input_path}", file=sys.stderr)
        return 1

    output_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_dir = Path(tempfile.mkdtemp(prefix="llbs_auto_reel_"))

    try:
        emit_progress(5, "Probing video & audio...")
        meta = probe_media(ffmpeg_bin, str(input_path))
        duration = meta["duration"]
        has_audio = meta["has_audio"]

        user_clips = json.loads(args.clips_json) if args.clips_json else []
        user_crop = json.loads(args.crop_json) if args.crop_json and args.crop_json != "null" else None

        segments: List[Dict[str, Any]] = []
        silences: List[Tuple[float, float]] = []

        if has_audio:
            emit_progress(15, "Extracting audio for Whisper speech analysis...")
            wav_path = tmp_dir / "audio_16k.wav"
            run_cmd([ffmpeg_bin, "-y", "-i", str(input_path), "-vn", "-ac", "1", "-ar", "16000", str(wav_path)])
            silences = detect_silences(ffmpeg_bin, str(input_path), duration)

            emit_progress(28, "Transcribing dialogue & word timestamps (Whisper)...")
            try:
                transcript = transcribe_with_whisper(str(wav_path), args.whisper_model)
                segments = transcript.get("segments") or []
            except Exception as exc:
                print(f"Whisper warning: {exc}", file=sys.stderr)
                segments = []

        emit_progress(48, "Analyzing viral hook & speech cuts...")
        ordered_segs, auto_title = pick_editorial_plan(segments, silences, duration, style_id, user_clips)
        banner_title = args.title.strip() or auto_title

        # Compute exact output timeline mapping for words & B-roll cutaways
        timeline_words: List[Dict[str, Any]] = []
        cur_t = 0.0
        insert_reset_pause = style_id == "ref-5-viral" and len(ordered_segs) >= 2 and sum(s["end"] - s["start"] for s in ordered_segs) > 12.0
        pause_after_idx = 0 if insert_reset_pause else -1

        for idx, seg in enumerate(ordered_segs):
            seg_dur = seg["end"] - seg["start"]
            for w in seg["words"]:
                rel_s = max(0.0, float(w["start"]) - seg["start"])
                rel_e = min(seg_dur, max(rel_s + 0.08, float(w["end"]) - seg["start"]))
                timeline_words.append({
                    "word": w["word"],
                    "t_start": round(cur_t + rel_s, 3),
                    "t_end": round(cur_t + rel_e, 3),
                })
            cur_t += seg_dur
            if idx == pause_after_idx:
                cur_t += 1.0  # 1-second #0A0A0A Ref5 attention reset pause

        total_timeline_dur = max(0.5, cur_t)
        full_text = " ".join(s.get("text", "") for s in ordered_segs)

        emit_progress(58, "Selecting contextual B-roll cutaways...")
        broll_slots = pick_brolls_for_timeline(
            reel_dir / "assets" / "brolls",
            full_text,
            style_id,
            total_timeline_dur,
            ffmpeg_bin,
        )

        # Build ASS subtitles file
        ass_path = tmp_dir / "subtitles.ass"
        has_ass = build_ass_subtitles(timeline_words, style_id, ass_path)

        # Resolve BGM asset per style
        audio_dir = reel_dir / "assets" / "audio"
        bgm_file_map = {
            "ref-5-viral": ("ref5_bgm.mp3", -23),
            "ref-3-kinetic": ("ramayan_flute_bgm.mp3", -23),
            "ref-4-split": ("ramayan_flute_bgm.mp3", -23),
            "ref-11-banner": ("ramayan_flute_bgm.mp3", -23),
            "ref-header-banner": ("bgm_bed.mp3", -20),
        }
        bgm_name, bgm_db = bgm_file_map.get(style_id, ("ramayan_flute_bgm.mp3", -23))
        bgm_path = audio_dir / bgm_name
        use_bgm = has_audio and bgm_path.exists()

        # Render assembled base clip cleanly into tmp_dir/assembled_base.mp4
        emit_progress(68, f"Assembling cuts & framing in {style_id}...")
        ff_inputs: List[str] = ["-y", "-i", str(input_path)]
        for slot in broll_slots:
            ff_inputs.extend(["-stream_loop", "-1", "-i", slot["path"]])
        if use_bgm:
            ff_inputs.extend(["-stream_loop", "-1", "-i", str(bgm_path)])

        filter_parts: List[str] = []
        v_concat_labels: List[str] = []
        a_concat_labels: List[str] = []

        # 1. Trim + concat editorial segments
        crop_chain = ""
        if user_crop and all(k in user_crop for k in ("x", "y", "width", "height")):
            crop_chain = f"crop={int(user_crop['width'])}:{int(user_crop['height'])}:{int(user_crop['x'])}:{int(user_crop['y'])},"

        # Base frame formatting per style (before overlay B-rolls & subtitles)
        if style_id == "ref-3-kinetic":
            base_v_fmt = (
                f"{crop_chain}eq=contrast=1.12:saturation=0.85:brightness=-0.02,colorbalance=rs=0.04:gs=0.02:bs=-0.04,"
                "scale=1080:608:force_original_aspect_ratio=increase,crop=1080:608,setsar=1,pad=1080:1920:0:656:color=black"
            )
            broll_v_fmt = "scale=1080:608:force_original_aspect_ratio=increase,crop=1080:608,setsar=1"
            broll_y = 656
        elif style_id in ("ref-11-banner", "ref-header-banner"):
            base_v_fmt = (
                f"{crop_chain}eq=contrast=1.08:saturation=0.92:brightness=-0.01,colorbalance=rs=0.03:gs=0.01:bs=-0.03,"
                "scale=1080:940:force_original_aspect_ratio=increase,crop=1080:940,setsar=1,pad=1080:1920:0:558:color=black"
            )
            broll_v_fmt = "scale=1080:940:force_original_aspect_ratio=increase,crop=1080:940,setsar=1"
            broll_y = 558
        elif style_id == "ref-4-split":
            if not crop_chain and meta["width"] >= meta["height"] * 1.45:
                # True 50/50 vertical split screen for widescreen dual-speaker video
                half_w = (meta["width"] // 2) & ~1
                half_h = meta["height"] & ~1
                base_v_fmt = (
                    "split=2[splL][splR];"
                    f"[splL]crop={half_w}:{half_h}:0:0,scale=1080:960:force_original_aspect_ratio=increase,crop=1080:960,setsar=1[topH];"
                    f"[splR]crop={half_w}:{half_h}:{half_w}:0,scale=1080:960:force_original_aspect_ratio=increase,crop=1080:960,setsar=1[botH];"
                    "[topH][botH]vstack=inputs=2,eq=contrast=1.08:saturation=0.92:brightness=-0.01,colorbalance=rs=0.03:gs=0.01:bs=-0.03,drawbox=x=0:y=959:w=1080:h=2:color=black:t=fill"
                )
            else:
                base_v_fmt = (
                    f"{crop_chain}eq=contrast=1.08:saturation=0.92:brightness=-0.01,colorbalance=rs=0.03:gs=0.01:bs=-0.03,"
                    "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1"
                )
            broll_v_fmt = "scale=1080:608:force_original_aspect_ratio=increase,crop=1080:608,setsar=1,pad=1080:1920:0:656:color=black"
            broll_y = 0
        else:
            # ref-5-viral
            base_v_fmt = (
                f"{crop_chain}eq=contrast=1.08:saturation=1.05,"
                "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1"
            )
            broll_v_fmt = "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1"
            broll_y = 0

        for idx, seg in enumerate(ordered_segs):
            filter_parts.append(
                f"[0:v]trim=start={seg['start']:.3f}:end={seg['end']:.3f},setpts=PTS-STARTPTS,fps=30[vseg{idx}]"
            )
            v_concat_labels.append(f"[vseg{idx}]")
            if has_audio:
                filter_parts.append(
                    f"[0:a]atrim=start={seg['start']:.3f}:end={seg['end']:.3f},asetpts=PTS-STARTPTS,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[aseg{idx}]"
                )
                a_concat_labels.append(f"[aseg{idx}]")
            if idx == pause_after_idx:
                filter_parts.append("color=c=#0A0A0A:s=1080x1920:r=30:d=1.0[vpause]")
                v_concat_labels.append("[vpause]")
                if has_audio:
                    filter_parts.append("anullsrc=r=48000:cl=stereo:d=1.0[apause]")
                    a_concat_labels.append("[apause]")

        if style_id == "ref-4-split" and "split=2" in base_v_fmt:
            # Concat source clips at native resolution, then split top/bottom
            if len(v_concat_labels) == 1:
                filter_parts.append(f"{v_concat_labels[0]}copy[vrawcat]")
            else:
                filter_parts.append(f"{''.join(v_concat_labels)}concat=n={len(v_concat_labels)}:v=1:a=0[vrawcat]")
            filter_parts.append(f"[vrawcat]{base_v_fmt}[vstyled]")
        else:
            if len(v_concat_labels) == 1:
                filter_parts.append(f"{v_concat_labels[0]}{base_v_fmt}[vstyled]")
            else:
                filter_parts.append(f"{''.join(v_concat_labels)}concat=n={len(v_concat_labels)}:v=1:a=0,{base_v_fmt}[vstyled]")

        if has_audio:
            if len(a_concat_labels) == 1:
                filter_parts.append(f"{a_concat_labels[0]}loudnorm=I=-14:TP=-1.0:LRA=11,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[dialog]")
            else:
                filter_parts.append(f"{''.join(a_concat_labels)}concat=n={len(a_concat_labels)}:v=0:a=1,loudnorm=I=-14:TP=-1.0:LRA=11,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[dialog]")

        # 2. Overlay contextual B-rolls onto active video window (audio continues uninterrupted!)
        cur_v = "[vstyled]"
        for b_idx, slot in enumerate(broll_slots):
            in_idx = 1 + b_idx
            filter_parts.append(
                f"[{in_idx}:v]trim=0:{slot['dur']:.3f},setpts=PTS-STARTPTS+{slot['timeline_start']:.3f}/TB,fps=30,{broll_v_fmt}[vb{b_idx}]"
            )
            next_v = f"[vov{b_idx}]"
            filter_parts.append(
                f"{cur_v}[vb{b_idx}]overlay=x=0:y={broll_y}:enable='between(t,{slot['timeline_start']:.3f},{slot['timeline_end']:.3f})'{next_v}"
            )
            cur_v = next_v

        # 3. Persistent Banners, 0.6s B&W Flash, and ASS Word-Synced Subtitles
        fonts_dir = reel_dir / "assets" / "fonts"
        has_indic_title = bool(re.search(r"[\u0900-\u0DFF]", banner_title))
        font_mont = fonts_dir / ("NotoSansTamil-Bold.ttf" if has_indic_title else "Montserrat-Regular.ttf")
        if not font_mont.exists():
            font_mont = fonts_dir / "Montserrat-Regular.ttf"
        font_arg = f":fontfile='{esc_ffmpeg(str(font_mont))}'" if font_mont.exists() else ""
        safe_title = esc_ffmpeg(banner_title)

        post_filters: List[str] = []
        if style_id in ("ref-11-banner", "ref-header-banner"):
            banner_hex = "0xFF8400" if style_id == "ref-11-banner" else "0xEA8207"
            post_filters.append("hue=s=0:enable='lt(t,0.6)'")
            post_filters.append(f"drawbox=x=0:y=408:w=1080:h=150:color={banner_hex}:t=fill")
            post_filters.append("drawbox=x=0:y=408:w=1080:h=3:color=black:t=fill")
            post_filters.append("drawbox=x=0:y=555:w=1080:h=3:color=black:t=fill")
            post_filters.append(
                f"drawtext=text='{safe_title}'{font_arg}:fontsize=44:fontcolor=black:x=(w-text_w)/2:y=408+(150-text_h)/2"
            )
        elif style_id == "ref-4-split":
            post_filters.append("drawbox=x=0:y=820:w=1080:h=280:color=0x0A0A0A@0.85:t=fill")
            post_filters.append("drawbox=x=0:y=820:w=1080:h=3:color=white:t=fill")
            post_filters.append("drawbox=x=0:y=1097:w=1080:h=3:color=white:t=fill")
        elif style_id == "ref-5-viral" and safe_title:
            post_filters.append("drawbox=x=90:y=220:w=900:h=110:color=0xFFF200@0.95:t=fill")
            post_filters.append(
                f"drawtext=text='{safe_title}'{font_arg}:fontsize=44:fontcolor=0x0A0A0A:x=(w-text_w)/2:y=220+(110-text_h)/2"
            )

        if has_ass:
            fonts_arg = f":fontsdir='{esc_ffmpeg(str(fonts_dir))}'" if fonts_dir.exists() else ""
            post_filters.append(f"ass='{esc_ffmpeg(str(ass_path))}'{fonts_arg}")

        post_filters.extend(["fps=30", "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709", "format=yuv420p"])
        filter_parts.append(f"{cur_v}{','.join(post_filters)}[vout]")

        # 4. Audio mix (-14 LUFS dialogue + ducked BGM)
        if has_audio:
            if use_bgm:
                bgm_idx = 1 + len(broll_slots)
                fade_out_st = max(0.0, total_timeline_dur - 2.0)
                filter_parts.append(
                    f"[{bgm_idx}:a]atrim=0:{total_timeline_dur:.3f},asetpts=PTS-STARTPTS,volume={bgm_db}dB,afade=t=in:st=0:d=1.0,afade=t=out:st={fade_out_st:.3f}:d=2.0,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[bgm]"
                )
                filter_parts.append("[dialog][bgm]amix=inputs=2:duration=first:dropout_transition=2:normalize=0,alimiter=limit=0.95[aout]")
            else:
                filter_parts.append("[dialog]acopy[aout]")

        emit_progress(75, "Rendering styled 9:16 reel with subtitles & mastered audio...")
        ff_cmd = [
            ffmpeg_bin,
            *ff_inputs,
            "-progress", "pipe:1",
            "-nostats",
            "-filter_complex", ";".join(filter_parts),
            "-map", "[vout]",
            *(["-map", "[aout]"] if has_audio else ["-an"]),
            "-t", f"{total_timeline_dur:.3f}",
            "-c:v", "libx264",
            "-preset", "fast",
            "-crf", "19",
            "-pix_fmt", "yuv420p",
            "-color_primaries", "bt709",
            "-color_trc", "bt709",
            "-colorspace", "bt709",
            *(["-c:a", "aac", "-b:a", "192k"] if has_audio else []),
            "-movflags", "+faststart",
            str(output_path),
        ]

        proc = subprocess.Popen(ff_cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        assert proc.stdout is not None and proc.stderr is not None
        stderr_chunks: List[str] = []

        def drain_stderr() -> None:
            assert proc.stderr is not None
            for err_line in proc.stderr:
                stderr_chunks.append(err_line)
                if len(stderr_chunks) > 200:
                    stderr_chunks.pop(0)

        err_thread = threading.Thread(target=drain_stderr, daemon=True)
        err_thread.start()

        for line in proc.stdout:
            m = re.match(r"^out_time_us=(\d+)", line.strip())
            if m and total_timeline_dur > 0:
                sec = int(m.group(1)) / 1_000_000.0
                pct = 75 + min(24, int((sec / total_timeline_dur) * 24))
                emit_progress(pct, "Rendering styled 9:16 reel...")
        ret = proc.wait()
        err_thread.join(timeout=2.0)
        stderr_out = "".join(stderr_chunks)
        if ret != 0:
            print(f"FFmpeg render failed (code {ret}): {stderr_out[-600:]}", file=sys.stderr)
            return ret

        emit_progress(100, "Complete")
        summary = {
            "outputPath": str(output_path),
            "styleId": style_id,
            "title": banner_title,
            "duration": round(total_timeline_dur, 2),
            "clips": [{"start": s["start"], "end": s["end"], "role": s["role"]} for s in ordered_segs],
            "wordCount": len(timeline_words),
            "brollCount": len(broll_slots),
            "usedWhisper": len(segments) > 0,
            "usedBgm": use_bgm,
        }
        print("RESULT " + json.dumps(summary), flush=True)
        return 0
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())

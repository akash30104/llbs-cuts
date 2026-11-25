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
import signal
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
    # Romance / Attraction / Dating / Marriage
    (["love", "romantic", "romance", "attraction", "infatuation", "crush", "kiss", "hug", "couple", "chemistry", "oxytocin", "dopamine", "feel", "feeling", "girlfriend", "boyfriend", "kadhal", "காதல்", "ஆசை", "மயக்கம்"],
     ["broll_couple.mp4", "broll_chemical_couple.mp4", "broll_peaceful_couple_ending.mp4"]),
    (["phone", "text", "chat", "message", "swiping", "dating", "app", "situationship", "instagram", "reel", "social", "media", "scroll", "online", "influencer", "viral", "content", "போன்", "மெசேஜ்", "ஆன்லைன்"],
     ["broll_phone_dating.mp4", "mixkit_smartphone_1.mp4", "mixkit_smartphone_2.mp4", "mixkit_social_media_1.mp4", "mixkit_influencer_1.mp4"]),
    (["breakup", "fight", "argue", "arguing", "drama", "toxic", "cheat", "leave", "alone", "lonely", "pain", "hurt", "cry", "heartbreak", "divorce", "ex", "red flag", "conflict", "problem", "mistake", "சண்டை", "வலி", "பிரிவு", "தப்பு", "பிரச்சனை", "கோபம்"],
     ["broll_breakup.mp4", "broll_empty_room.mp4", "broll_crowd_promenade.mp4"]),
    # Family / Marriage / Home
    (["family", "mother", "mom", "amma", "wife", "husband", "marriage", "married", "home", "house", "parent", "child", "kid", "comfort", "respect", "trust", "அம்மா", "குடும்பம்", "வீடு", "மனைவி", "கணவன்", "கல்யாணம்", "குழந்தை", "நம்பிக்கை"],
     ["broll_family.mp4", "broll_mother_child.mp4", "broll_peaceful_couple_ending.mp4", "broll_couple.mp4"]),
    # Wellness / Sleep / Looks / Fitness / Coffee
    (["sleep", "serotonin", "relax", "rest", "night", "bed", "tired", "peace", "calm", "stress", "தூக்கம்", "அமைதி", "நிம்மதி"],
     ["mixkit_sleep_1.mp4", "mixkit_sleep_2.mp4", "broll_peaceful_couple_ending.mp4"]),
    (["hair", "curls", "curly", "skin", "glow", "beauty", "look", "woman", "women", "girl", "girls", "முடி", "பெண்", "அழகு"],
     ["broll_curly_hair_v2.mp4", "broll_curly_hair.mp4"]),
    (["weight", "gym", "workout", "fitness", "exercise", "health", "body", "muscle", "fit", "diet", "உடம்பு", "ஆரோக்கியம்"],
     ["mixkit_gym_1.mp4", "mixkit_fitness_1.mp4", "mixkit_gym_2.mp4"]),
    (["coffee", "tea", "drink", "morning", "break", "talk", "conversation", "காபி", "டீ"],
     ["mixkit_coffee_1.mp4", "mixkit_coffee_2.mp4"]),
    # Friends / Travel / Car / Sunset / Nature
    (["friend", "friends", "chill", "hangout", "party", "group", "laugh", "smile", "happy", "joy", "நண்பன்", "நண்பர்கள்", "சந்தோஷம்"],
     ["mixkit_friends_1.mp4", "mixkit_friends_2.mp4", "mixkit_coffee_1.mp4"]),
    (["car", "drive", "driving", "road", "trip", "travel", "journey", "speed", "கார்", "பயணம்"],
     ["mixkit_driving_1.mp4", "mixkit_car_1.mp4", "mixkit_driving_2.mp4"]),
    (["nature", "sunset", "sunrise", "forest", "river", "mountain", "beach", "morning", "sky", "fresh", "freedom", "இயற்கை", "காலை"],
     ["mixkit_sunset_1.mp4", "mixkit_nature_1.mp4", "broll_golden_sunrise.mp4", "broll_sunrise.mp4", "broll_mountains.mp4", "broll_forest.mp4", "broll_river.mp4"]),
    # Business / Money / Career / Study / Tech
    (["business", "company", "startup", "founder", "investor", "profit", "money", "rupee", "lakh", "crore", "salary", "rich", "wealth", "finance", "market", "growth", "pitch", "பணம்", "காசு", "தொழில்", "வியாபாரம்"],
     ["broll_business.mp4", "broll_startup_team.mp4", "broll_investor_handshake.mp4", "broll_stock_growth.mp4", "broll_city_skyline.mp4"]),
    (["job", "career", "interview", "offer", "office", "contract", "sign", "work", "boss", "employee", "hire", "வேலை", "ஆபீஸ்", "சம்பளம்"],
     ["broll_contract_signing.mp4", "broll_investor_handshake.mp4", "broll_business.mp4", "broll_startup_team.mp4"]),
    (["student", "students", "college", "school", "degree", "exam", "book", "read", "study", "learn", "education", "படிப்பு", "புத்தகம்", "கல்லூரி"],
     ["broll_students.mp4", "broll_book.mp4"]),
    (["laptop", "code", "coding", "software", "developer", "ai", "tech", "computer", "programming"],
     ["broll_laptop_coding.mp4"]),
    # Time / Mind / Fire / Success
    (["time", "clock", "watch", "hour", "minute", "year", "wait", "late", "delay", "age", "repair", "old", "நேரம்", "வயசு", "காலம்"],
     ["broll_clock.mp4", "broll_watch_repair.mp4"]),
    (["think", "thinking", "thought", "why", "question", "confused", "confusion", "mind", "mindset", "decision", "purpose", "direction", "choice", "யோசனை", "மனசு", "கேள்வி", "ஏன்"],
     ["mixkit_thinking_1.mp4", "mixkit_thinking_2.mp4", "broll_purpose_direction.mp4"]),
    (["success", "win", "winner", "goal", "dream", "achieve", "champion", "top", "best", "vetri", "வெற்றி", "லட்சியம்"],
     ["mixkit_success_1.mp4", "mixkit_success_2.mp4", "broll_golden_sunrise.mp4", "broll_city_skyline.mp4"]),
    (["fire", "burn", "rage", "intensity", "fear", "pressure", "hard", "struggle", "பயம்", "நெருப்பு"],
     ["broll_fire.mp4", "broll_night_fire.mp4", "broll_raging_fire.mp4"]),
    # Mythology / Devotion (only triggered when explicitly spoken)
    (["rama", "ramayan", "hanuman", "sita", "ravana", "temple", "god", "scripture", "jatayu", "lanka", "bharat", "spiritual", "ராமன்", "கோவில்", "கடவுள்"],
     ["broll_temple.mp4", "broll_scripture.mp4", "broll_hanuman_power.mp4", "broll_rama_bow.mp4", "broll_rama_sugriva_friendship.mp4"]),
]


def load_indic_hook_engine(reel_dir: Path) -> Any:
    try:
        if str(reel_dir) not in sys.path:
            sys.path.insert(0, str(reel_dir))
        from indic_viral_hook_analyzer import IndicViralHookEngine  # type: ignore

        return IndicViralHookEngine()
    except Exception:
        return None


def resolve_lut_path(skills_dir: Optional[Path], lut_id: str, vendor_dir: Optional[Path] = None) -> Optional[Path]:
    if not lut_id or lut_id == "none":
        return None
    slug = lut_id.strip().lower().replace(" ", "-")
    vdir = vendor_dir
    if vdir is None:
        env_v = os.environ.get("LLBS_VENDOR_REPOS_DIR", "").strip()
        if env_v:
            vdir = Path(env_v)
    candidates: List[Path] = []
    if skills_dir:
        candidates.extend([
            skills_dir / "color-correct" / "luts" / "subtle" / f"{slug}.cube",
            skills_dir / "color-correct" / "luts" / "full" / f"{slug}.cube",
            skills_dir / "video-kit" / "assets" / "luts" / f"{slug}.cube",
        ])
    if vdir and vdir.exists():
        candidates.extend([
            vdir / "color-correct" / "luts" / "subtle" / f"{slug}.cube",
            vdir / "color-correct" / "luts" / "full" / f"{slug}.cube",
            vdir / "video-Kit" / "assets" / "luts" / f"{slug}.cube",
        ])
    for cand in candidates:
        if cand.exists():
            return cand
    return None


def clean_audio_with_demucs(win_wav: Path, tmp_dir: Path, ffmpeg_bin: str) -> Optional[Path]:
    try:
        demucs_out = tmp_dir / "demucs_out"
        demucs_out.mkdir(parents=True, exist_ok=True)
        res = subprocess.run(
            [sys.executable, "-m", "demucs", "--two-stems=vocals", "-o", str(demucs_out), str(win_wav)],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=180,
        )
        if res.returncode != 0:
            return None
        vocals_candidates = list(demucs_out.rglob("vocals.wav"))
        if vocals_candidates and vocals_candidates[0].exists():
            fixed = tmp_dir / f"vocals_48k_{win_wav.stem}.wav"
            run_cmd([ffmpeg_bin, "-y", "-i", str(vocals_candidates[0]), "-ac", "2", "-ar", "48000", str(fixed)])
            return fixed
    except Exception:
        return None
    return None


def _word_boundary_match(text_lower: str, kw: str) -> bool:
    if any("\u0900" <= ch <= "\u0DFF" for ch in kw):
        return kw in text_lower
    if " " in kw:
        return kw in text_lower
    return bool(re.search(rf"\b{re.escape(kw)}\b", text_lower))


class PersonTracker:
    """Finds active speaker / person face centers in raw video frames using macOS Apple Vision."""

    def __init__(self, video_path: Path, width: int, height: int, tmp_dir: Path):
        self.width = max(1, int(width))
        self.height = max(1, int(height))
        self.tmp_dir = tmp_dir
        self.cap = None
        self.available = False
        self.last_cx: float = self.width / 2.0
        self.last_cy: float = self.height / 2.0
        self.cache: Dict[int, List[Tuple[float, float, float, float, float]]] = {}

        try:
            import cv2  # type: ignore
            import objc  # type: ignore
            from Foundation import NSURL  # type: ignore

            objc.loadBundle("Vision", globals(), bundle_path="/System/Library/Frameworks/Vision.framework")
            self._cv2 = cv2
            self._NSURL = NSURL
            self.cap = cv2.VideoCapture(str(video_path))
            self.available = bool(self.cap and self.cap.isOpened())
        except Exception:
            self.available = False

    def close(self) -> None:
        if self.cap is not None:
            try:
                self.cap.release()
            except Exception:
                pass
            self.cap = None

    def _detect_faces_at_with_motion(self, t1: float, t2: Optional[float]) -> List[Tuple[float, float, float, float, float]]:
        bucket = int(round(t1 * 2.0))
        if bucket in self.cache:
            return self.cache[bucket]
        if not self.available or self.cap is None:
            return []

        import numpy as np  # type: ignore

        self.cap.set(self._cv2.CAP_PROP_POS_MSEC, max(0.0, t1 * 1000.0))
        ok1, f1 = self.cap.read()
        if not ok1 or f1 is None:
            return []

        f2 = None
        if t2 is not None and t2 > t1:
            self.cap.set(self._cv2.CAP_PROP_POS_MSEC, max(0.0, t2 * 1000.0))
            ok2, frame2 = self.cap.read()
            if ok2 and frame2 is not None and frame2.shape == f1.shape:
                f2 = frame2

        scale_w = 960.0
        scale = min(1.0, scale_w / float(f1.shape[1]))
        small1 = self._cv2.resize(f1, (int(f1.shape[1] * scale), int(f1.shape[0] * scale))) if scale < 1.0 else f1
        tmp_jpg = self.tmp_dir / f"face_probe_{bucket}.jpg"
        self._cv2.imwrite(str(tmp_jpg), small1)

        try:
            handler = VNImageRequestHandler.alloc().initWithURL_options_(  # type: ignore[name-defined]
                self._NSURL.fileURLWithPath_(str(tmp_jpg)), None
            )
            req = VNDetectFaceRectanglesRequest.alloc().init()  # type: ignore[name-defined]
            handler.performRequests_error_([req], None)
            results = req.results() or []
        except Exception:
            results = []
        finally:
            try:
                tmp_jpg.unlink(missing_ok=True)
            except Exception:
                pass

        motion_map = None
        if f2 is not None:
            small2 = self._cv2.resize(f2, (small1.shape[1], small1.shape[0])) if scale < 1.0 else f2
            motion_map = np.abs(small2.astype(np.float32) - small1.astype(np.float32)).mean(axis=2)

        faces: List[Tuple[float, float, float, float, float]] = []
        sh, sw = small1.shape[:2]
        for obs in results:
            bb = obs.boundingBox()
            cx = (float(bb.origin.x) + float(bb.size.width) / 2.0) * self.width
            cy = (1.0 - (float(bb.origin.y) + float(bb.size.height) / 2.0)) * self.height
            fw = float(bb.size.width) * self.width
            fh = float(bb.size.height) * self.height
            motion_score = fw * fh * 0.0001
            if motion_map is not None:
                x_a = max(0, int((float(bb.origin.x) - 0.04) * sw))
                x_b = min(sw, int((float(bb.origin.x) + float(bb.size.width) + 0.04) * sw))
                y_top = 1.0 - (float(bb.origin.y) + float(bb.size.height))
                y_bot = 1.0 - max(0.0, float(bb.origin.y) - 0.12)
                y_a = max(0, int(y_top * sh))
                y_b = min(sh, int(y_bot * sh))
                if x_b > x_a and y_b > y_a:
                    motion_score = float(motion_map[y_a:y_b, x_a:x_b].mean()) + (fw / self.width) * 1.5
            faces.append((cx, cy, fw, fh, motion_score))

        self.cache[bucket] = faces
        return faces

    def pick_subject_center(
        self, abs_start: float, abs_end: float, focus_mode: str = "auto"
    ) -> Optional[Tuple[float, float]]:
        if focus_mode == "center":
            return (self.width / 2.0, self.height / 2.0)

        mid = (abs_start + abs_end) / 2.0
        t1 = max(abs_start, mid - 0.16)
        t2 = min(abs_end, mid + 0.16)
        faces = self._detect_faces_at_with_motion(t1, t2 if t2 - t1 >= 0.08 else None)
        if not faces:
            faces = self._detect_faces_at_with_motion(abs_start + min(0.5, (abs_end - abs_start) * 0.25), None)
        if not faces:
            return (self.last_cx, self.last_cy) if self.last_cx != self.width / 2.0 else None

        if focus_mode == "left":
            chosen = min(faces, key=lambda f: f[0])
        elif focus_mode == "right":
            chosen = max(faces, key=lambda f: f[0])
        else:
            # Prefer active moving/speaking face when multiple faces are present
            chosen = max(faces, key=lambda f: (f[4], f[2] * f[3]))

        self.last_cx, self.last_cy = chosen[0], chosen[1]
        return (chosen[0], chosen[1])

    def detect_two_speakers(self, abs_start: float, abs_end: float) -> Optional[Tuple[Tuple[float, float], Tuple[float, float]]]:
        for t in (abs_start + (abs_end - abs_start) * 0.2, (abs_start + abs_end) * 0.5, abs_start + (abs_end - abs_start) * 0.8):
            faces = self._detect_faces_at_with_motion(t, None)
            if len(faces) >= 2:
                by_x = sorted(faces, key=lambda f: f[0])
                left_f, right_f = by_x[0], by_x[-1]
                if abs(right_f[0] - left_f[0]) > self.width * 0.2:
                    return ((left_f[0], left_f[1]), (right_f[0], right_f[1]))
        return None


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


def _clean_whisper_token(tok: str) -> str:
    # Remove stray non-ASCII/non-Tamil Whisper hallucinations (e.g. CJK chars from code-switched audio)
    cleaned = re.sub(r"[^\x20-\x7E\u0B80-\u0BFF]+", "", tok)
    # Collapse Whisper repetition loops like HAPEHAPEHAPE -> HAPE
    cleaned = re.sub(r"([A-Za-z\u0B80-\u0BFF]{3,}?)\1{2,}", r"\1", cleaned)
    # Drop garbled glued Latin noise attached inside a Tamil word (e.g. "கFANCIER")
    if re.search(r"[\u0B80-\u0BFF]", cleaned) and re.search(r"[A-Za-z`]", cleaned):
        cleaned = re.sub(r"[A-Za-z`]+", "", cleaned)
    return cleaned.strip()


def transcribe_with_whisper(wav_path: str, model_name: str = "base") -> Dict[str, Any]:
    import whisper  # type: ignore

    model = whisper.load_model(model_name)
    result = model.transcribe(
        wav_path,
        word_timestamps=True,
        fp16=False,
        condition_on_previous_text=False,
        no_speech_threshold=0.8,
        compression_ratio_threshold=2.2,
    )
    segs = result.get("segments") or []
    for s in segs:
        s["text"] = " ".join(filter(None, (_clean_whisper_token(t) for t in str(s.get("text", "")).split())))
        cleaned_words = []
        for w in s.get("words") or []:
            cw = _clean_whisper_token(str(w.get("word", "")))
            if cw:
                w["word"] = cw
                cleaned_words.append(w)
        s["words"] = cleaned_words

    full_txt = " ".join(str(s.get("text", "")) for s in segs)
    has_indic = bool(re.search(r"[\u0900-\u0DFF]", full_txt))
    # If Whisper emitted Tamil/Indic script, get an English translation pass for accurate semantic B-roll matching
    if has_indic and segs:
        try:
            tr_en = model.transcribe(
                wav_path,
                task="translate",
                word_timestamps=False,
                fp16=False,
                condition_on_previous_text=False,
                no_speech_threshold=0.8,
                compression_ratio_threshold=2.2,
            )
            en_segs = tr_en.get("segments") or []
            for s in segs:
                s0, s1 = float(s.get("start", 0)), float(s.get("end", 0))
                en_parts = [
                    _clean_whisper_token(str(es.get("text", "")))
                    for es in en_segs
                    if float(es.get("end", 0)) > s0 and float(es.get("start", 0)) < s1
                ]
                s["en_text"] = " ".join(p for p in en_parts if p).strip()
        except Exception:
            pass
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
            "en_text": " ".join(
                str(s.get("en_text", "")).strip()
                for s in valid_segs
                if float(s.get("end", 0)) > a and float(s.get("start", 0)) < b_clamped and s.get("en_text")
            ).strip(),
        })
        total_acc += b_clamped - a

    # Also attach en_text to hook segment and prefer concise English hook banner if translated
    hook_en = " ".join(
        str(s.get("en_text", "")).strip()
        for s in valid_segs
        if float(s.get("end", 0)) > hook_start and float(s.get("start", 0)) < hook_end and s.get("en_text")
    ).strip()
    if ordered and hook_en:
        ordered[0]["en_text"] = hook_en

    title_source = hook_en if (hook_en and len(hook_en.split()) >= 3) else hook_text
    hook_title = derive_hook_title(title_source, "Viral Reel Highlight")
    return ordered, hook_title


def derive_hook_title(hook_text: str, fallback: str) -> str:
    clean = re.sub(r"\s+", " ", hook_text).strip()
    if not clean:
        return fallback
    words = [w for w in clean.split(" ") if w]
    chosen = words[:5]
    # Avoid leaving a dangling article/preposition like "We have to do a"
    dangling = {"a", "an", "the", "to", "of", "in", "on", "for", "and", "or", "is", "are", "with"}
    while len(chosen) < min(len(words), 7) and chosen and chosen[-1].lower().strip(",.;:") in dangling:
        chosen.append(words[len(chosen)])
    while len(chosen) > 2 and chosen[-1].lower().strip(",.;:") in dangling:
        chosen.pop()
    snippet = " ".join(chosen).strip(",.;:")
    if len(snippet) > 34:
        snippet = " ".join(chosen[:4]).strip(",.;:")
    return snippet or fallback


def pick_brolls_for_timeline(
    broll_dirs: List[Path],
    ordered_segs: List[Dict[str, Any]],
    pause_after_idx: int,
    text_blob: str,
    style_id: str,
    total_duration: float,
    ffmpeg_bin: str,
) -> List[Dict[str, Any]]:
    if style_id == "ref-3-kinetic" or not broll_dirs or total_duration < 8.0:
        return []

    available: List[Path] = []
    seen_fn: set = set()
    for d in broll_dirs:
        if not d.exists():
            continue
        for p in sorted(d.iterdir(), key=lambda x: x.name):
            if p.suffix.lower() in (".mp4", ".mov") and p.is_file() and p.name not in seen_fn:
                seen_fn.add(p.name)
                available.append(p)
    if not available:
        return []
    by_name = {p.name: p for p in available}

    # Pre-build token index from filenames in brolls & brolls_6596 (mk_student_*, mk_money_*, etc.)
    stop_tokens = {"broll", "mixkit", "and", "the", "for", "with", "his", "her", "from", "over", "into", "seen", "close", "up", "mp4"}
    file_tokens: Dict[str, List[str]] = {}
    for p in available:
        toks = [t for t in re.split(r"[_\-.]+", p.stem.lower()) if len(t) >= 3 and not t.isdigit() and t not in stop_tokens]
        file_tokens[p.name] = toks

    seg_timeline: List[Tuple[float, float, str]] = []
    cur_t = 0.0
    for idx, seg in enumerate(ordered_segs):
        dur = max(0.1, float(seg["end"]) - float(seg["start"]))
        combined = f"{seg.get('text', '')} {seg.get('en_text', '')}".strip()
        seg_timeline.append((cur_t, cur_t + dur, combined))
        cur_t += dur
        if idx == pause_after_idx:
            cur_t += 1.0

    def rank_files_for_text(query_text: str, exclude_names: set) -> List[Tuple[float, Path]]:
        low = query_text.lower()
        scores: Dict[str, float] = {}
        # 1. Explicit multilingual keyword rules (Tamil + Tanglish + English)
        for kws, filenames in BROLL_KEYWORD_MAP:
            hits = sum(1 for kw in kws if _word_boundary_match(low, kw))
            if hits > 0:
                for rank_idx, fn in enumerate(filenames):
                    if fn in by_name and fn not in exclude_names:
                        scores[fn] = scores.get(fn, 0.0) + hits * 12.0 - rank_idx * 0.5
        # 2. Direct semantic filename token matches across all 140+ clips (including brolls_6596 mk_* clips)
        q_words = set(re.findall(r"[a-z]{3,}", low))
        for fn, toks in file_tokens.items():
            if fn in exclude_names:
                continue
            ov = sum(1 for t in toks if t in q_words)
            if ov > 0:
                scores[fn] = scores.get(fn, 0.0) + ov * 9.0
        ranked = sorted(((sc, by_name[fn]) for fn, sc in scores.items()), key=lambda x: (-x[0], x[1].name))
        return ranked

    global_text = f"{text_blob} " + " ".join(s.get("en_text", "") for s in ordered_segs)
    global_ranked = rank_files_for_text(global_text, set())
    neutral_lifestyle = [
        by_name[n] for n in [
            "mixkit_thinking_1.mp4",
            "mixkit_friends_1.mp4",
            "mixkit_coffee_1.mp4",
            "broll_couple.mp4",
            "mixkit_sunset_1.mp4",
            "broll_family.mp4",
            "broll_purpose_direction.mp4",
            "mixkit_driving_1.mp4",
        ]
        if n in by_name
    ]
    global_fallback_pool = [p for _sc, p in global_ranked] + [p for p in neutral_lifestyle if p not in [q for _, q in global_ranked]]
    if not global_fallback_pool:
        global_fallback_pool = available

    # Place contextual B-roll beats (~60-70% density on post-hook segments in Ref5)
    interval = 3.8 if style_id == "ref-5-viral" else 5.8
    broll_dur = 2.6 if style_id == "ref-5-viral" else 2.8
    slots: List[Dict[str, Any]] = []
    used_names: set = set()
    t = 3.4 if style_id == "ref-5-viral" else 4.5

    pause_window: Optional[Tuple[float, float]] = None
    if pause_after_idx >= 0 and pause_after_idx < len(seg_timeline):
        p_st = seg_timeline[pause_after_idx][1]
        pause_window = (p_st - 0.15, p_st + 1.15)

    meta_cache: Dict[str, float] = {}
    while t + broll_dur < total_duration - 1.2 and len(slots) < 14:
        if pause_window and not (t + broll_dur <= pause_window[0] or t >= pause_window[1]):
            t = pause_window[1] + 0.4
            continue

        local_text = " ".join(
            txt for (s0, s1, txt) in seg_timeline
            if s1 >= t - 1.2 and s0 <= t + broll_dur + 1.0
        )
        local_ranked = rank_files_for_text(local_text, used_names)
        chosen_path: Optional[Path] = local_ranked[0][1] if local_ranked else None
        if chosen_path is None:
            for cand in global_fallback_pool:
                if cand.name not in used_names:
                    chosen_path = cand
                    break
        if chosen_path is None:
            used_names.clear()
            chosen_path = global_fallback_pool[len(slots) % len(global_fallback_pool)]

        key = str(chosen_path)
        if key not in meta_cache:
            meta_cache[key] = probe_media(ffmpeg_bin, key)["duration"]
        cdur = meta_cache[key]
        if cdur >= 1.5:
            actual_dur = min(broll_dur, cdur - 0.4)
            seek_ss = 0.8 if cdur > actual_dur + 1.2 else 0.0
            used_names.add(chosen_path.name)
            slots.append({
                "path": key,
                "name": chosen_path.name,
                "broll_ss": round(seek_ss, 2),
                "timeline_start": round(t, 3),
                "timeline_end": round(t + actual_dur, 3),
                "dur": round(actual_dur, 3),
            })
        t += interval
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


def _compute_subject_crop(
    src_w: int,
    src_h: int,
    target_w: int,
    target_h: int,
    cx: Optional[float],
    cy: Optional[float],
    zoom: float = 1.0,
) -> Tuple[int, int, int, int]:
    sw = max(2, src_w & ~1)
    sh = max(2, src_h & ~1)
    t_aspect = target_w / float(target_h)
    s_aspect = sw / float(sh)
    z = max(1.0, min(1.5, float(zoom)))

    if s_aspect > t_aspect + 0.02:
        ch = max(240, int(round(sh / z)) & ~1)
        cw = min(sw, max(320, int(round(ch * t_aspect)) & ~1))
        center_x = sw / 2.0 if cx is None else cx
        center_y = sh * 0.45 if cy is None else cy
        x0 = max(0, min(sw - cw, int(round(center_x - cw / 2.0)) & ~1))
        y0 = max(0, min(sh - ch, int(round(center_y - ch * 0.42)) & ~1))
    elif s_aspect < t_aspect - 0.02:
        cw = max(240, int(round(sw / z)) & ~1)
        ch = min(sh, max(240, int(round(cw / t_aspect)) & ~1))
        center_x = sw / 2.0 if cx is None else cx
        center_y = sh * 0.42 if cy is None else cy
        x0 = max(0, min(sw - cw, int(round(center_x - cw / 2.0)) & ~1))
        y0 = max(0, min(sh - ch, int(round(center_y - ch * 0.38)) & ~1))
    else:
        cw = max(240, int(round(sw / z)) & ~1)
        ch = max(240, int(round(sh / z)) & ~1)
        center_x = sw / 2.0 if cx is None else cx
        center_y = sh / 2.0 if cy is None else cy
        x0 = max(0, min(sw - cw, int(round(center_x - cw / 2.0)) & ~1))
        y0 = max(0, min(sh - ch, int(round(center_y - ch * 0.42)) & ~1))
    return cw, ch, x0, y0


def build_style_overlay_pngs(
    *,
    style_id: str,
    banner_title: str,
    total_timeline_dur: float,
    hook_end_t: float,
    reel_dir: Path,
    tmp_dir: Path,
    reel_index: int,
) -> Tuple[List[Tuple[Path, float, float]], Optional[float]]:
    """
    Creates authentic high-resolution RGBA PNG overlays using reel-engine PIL/fonts/emojis/stickers.
    Returns ([(png_path, t_start, t_end), ...], optional_sticker_pop_time).
    """
    overlays: List[Tuple[Path, float, float]] = []
    sticker_pop_t: Optional[float] = None
    try:
        from PIL import Image, ImageDraw, ImageFont  # type: ignore
    except Exception:
        return overlays, None

    fonts_dir = reel_dir / "assets" / "fonts"
    emojis_dir = reel_dir / "assets" / "emojis"
    stickers_dir = reel_dir / "assets" / "stickers"
    has_indic = bool(re.search(r"[\u0900-\u0DFF]", banner_title))

    font_sans_path = fonts_dir / ("NotoSansTamil-Bold.ttf" if has_indic else "Montserrat-Regular.ttf")
    if not font_sans_path.exists():
        font_sans_path = fonts_dir / "Montserrat-Regular.ttf"
    font_serif_it_path = fonts_dir / "PlayfairDisplay-Italic.ttf"
    if has_indic or not font_serif_it_path.exists():
        font_serif_it_path = font_sans_path
    font_bold_path = Path("/System/Library/Fonts/Supplemental/Arial Bold.ttf")
    if has_indic or not font_bold_path.exists():
        font_bold_path = font_sans_path

    def load_font(p: Path, sz: int) -> Any:
        try:
            return ImageFont.truetype(str(p), sz)
        except Exception:
            return ImageFont.load_default()

    # Pick thematic emoji file from bundled assets/emojis/
    title_low = banner_title.lower()
    emoji_name = "fire.png"
    if any(k in title_low for k in ("love", "heart", "couple", "wife", "kiss", "attraction")):
        emoji_name = "red_heart.png"
    elif any(k in title_low for k in ("breakup", "pain", "ex", "toxic")):
        emoji_name = "broken_heart.png"
    elif any(k in title_low for k in ("think", "why", "question", "confused", "how")):
        emoji_name = "thinking.png"
    elif any(k in title_low for k in ("business", "money", "job", "career", "success", "goal")):
        emoji_name = "target.png"
    elif any(k in title_low for k in ("watch", "time", "casio")):
        emoji_name = "watch.png"
    elif any(k in title_low for k in ("mother", "home", "family", "house")):
        emoji_name = "house.png"
    emoji_file = emojis_dir / emoji_name
    if not emoji_file.exists():
        emoji_file = emojis_dir / "fire.png"

    if style_id == "ref-3-kinetic":
        # Soft 90px black bottom gradient fade across Y=1174..1264 (matching render_ref3_kinetic.py)
        grad_p = tmp_dir / f"ov_ref3_grad_{reel_index}.png"
        gim = Image.new("RGBA", (1080, 1920), (0, 0, 0, 0))
        gdraw = ImageDraw.Draw(gim)
        for y in range(1174, 1265):
            alpha = int(255 * ((y - 1174) / 90.0))
            gdraw.line([(0, y), (1080, y)], fill=(0, 0, 0, alpha))
        gim.save(grad_p)
        overlays.append((grad_p, 0.0, total_timeline_dur))
        return overlays, None

    if style_id in ("ref-11-banner", "ref-header-banner"):
        # Authentic persistent #FF8400 / #EA8207 banner at Y=408..558 with 3px borders + Twemoji
        bg_rgba = (255, 132, 0, 255) if style_id == "ref-11-banner" else (234, 130, 7, 255)
        ban_p = tmp_dir / f"ov_banner_{reel_index}.png"
        bim = Image.new("RGBA", (1080, 1920), (0, 0, 0, 0))
        bdraw = ImageDraw.Draw(bim)
        bdraw.rectangle([(0, 408), (1080, 558)], fill=bg_rgba)
        bdraw.rectangle([(0, 408), (1080, 411)], fill=(0, 0, 0, 255))
        bdraw.rectangle([(0, 555), (1080, 558)], fill=(0, 0, 0, 255))

        emoji_img = None
        if emoji_file.exists():
            try:
                emoji_img = Image.open(emoji_file).convert("RGBA").resize((52, 52), Image.Resampling.LANCZOS)
            except Exception:
                emoji_img = None

        txt = banner_title.strip() or "Featured Reel Edit"
        chosen_font = load_font(font_bold_path, 48)
        tw, th = 0, 40
        for sz in range(54, 28, -2):
            f_try = load_font(font_bold_path, sz)
            bb = bdraw.textbbox((0, 0), txt, font=f_try)
            tw, th = bb[2] - bb[0], bb[3] - bb[1]
            e_extra = 64 if emoji_img else 0
            if tw + e_extra <= 980:
                chosen_font = f_try
                break

        e_extra = 64 if emoji_img else 0
        sx = max(36, (1080 - (tw + e_extra)) // 2)
        ty = 408 + (150 - th) // 2 - 4
        bdraw.text((sx, ty), txt, font=chosen_font, fill=(0, 0, 0, 255))
        if emoji_img is not None:
            bim.alpha_composite(emoji_img, (min(1080 - 68, sx + tw + 14), 408 + (150 - 52) // 2))
        bim.save(ban_p)
        overlays.append((ban_p, 0.0, total_timeline_dur))
        return overlays, None

    if style_id == "ref-4-split":
        # Center-seam #0A0A0A@0.88 callout strip with white 3px borders & golden highlight
        split_p = tmp_dir / f"ov_split_{reel_index}.png"
        sim = Image.new("RGBA", (1080, 1920), (0, 0, 0, 0))
        sdraw = ImageDraw.Draw(sim)
        sdraw.rectangle([(0, 845), (1080, 1075)], fill=(10, 10, 10, 224))
        sdraw.rectangle([(0, 845), (1080, 848)], fill=(255, 255, 255, 255))
        sdraw.rectangle([(0, 1072), (1080, 1075)], fill=(255, 255, 255, 255))
        txt = banner_title.strip()
        if txt:
            chosen_font = load_font(font_bold_path, 46)
            for sz in range(52, 28, -2):
                f_try = load_font(font_bold_path, sz)
                bb = sdraw.textbbox((0, 0), txt, font=f_try)
                if (bb[2] - bb[0]) <= 960:
                    chosen_font = f_try
                    break
            bb = sdraw.textbbox((0, 0), txt, font=chosen_font)
            tw, th = bb[2] - bb[0], bb[3] - bb[1]
            sx = (1080 - tw) // 2
            sy = 845 + (230 - th) // 2 - 4
            sdraw.text((sx, sy), txt, font=chosen_font, fill=(255, 215, 0, 255))
        sim.save(split_p)
        overlays.append((split_p, 0.0, min(total_timeline_dur, max(4.5, hook_end_t + 1.0))))
        return overlays, None

    # Ref 5: Tier A Kinetic Title Card (White spaced Sans + huge Playfair Italic #FFF200 Hero) during hook + Sticker Pop
    words = [w for w in banner_title.strip().split(" ") if w]
    if words:
        split_idx = max(1, len(words) // 2) if len(words) >= 3 else 0
        setup_str = " ".join(words[:split_idx]).upper() if split_idx > 0 else "REAL TALK"
        hero_str = " ".join(words[split_idx:]) if split_idx > 0 else " ".join(words)
        if len(hero_str) > 22:
            hero_str = hero_str[:20].rstrip() + "…"

        hook_png = tmp_dir / f"ov_ref5_hook_{reel_index}.png"
        him = Image.new("RGBA", (1080, 1920), (0, 0, 0, 0))
        hdraw = ImageDraw.Draw(him)

        f_setup = load_font(font_bold_path, 44)
        for sz in range(44, 28, -2):
            fs_try = load_font(font_bold_path, sz)
            bb = hdraw.textbbox((0, 0), setup_str, font=fs_try)
            if (bb[2] - bb[0]) <= 940:
                f_setup = fs_try
                break
        f_hero = load_font(font_serif_it_path, 112)
        for sz in range(116, 56, -6):
            ft = load_font(font_serif_it_path, sz)
            bb = hdraw.textbbox((0, 0), hero_str, font=ft)
            if (bb[2] - bb[0]) <= 940:
                f_hero = ft
                break

        # Setup bold white line with crisp outline + shadow so it pops over dark or bright rooms
        bb_s = hdraw.textbbox((0, 0), setup_str, font=f_setup)
        sw_t = bb_s[2] - bb_s[0]
        sx_s = max(40, (1080 - sw_t) // 2)
        hdraw.text((sx_s + 2, 255 + 4), setup_str, font=f_setup, fill=(10, 10, 10, 220))
        hdraw.text(
            (sx_s, 255),
            setup_str,
            font=f_setup,
            fill=(255, 255, 255, 255),
            stroke_width=3,
            stroke_fill=(10, 10, 10, 240),
        )

        # Hero Serif Italic Bright Yellow (#FFF200) with crisp outline + drop shadow
        bb_h = hdraw.textbbox((0, 0), hero_str, font=f_hero)
        hw_t = bb_h[2] - bb_h[0]
        sx_h = max(40, (1080 - hw_t) // 2)
        hdraw.text((sx_h + 4, 315 + 6), hero_str, font=f_hero, fill=(10, 10, 10, 235))
        hdraw.text(
            (sx_h, 315),
            hero_str,
            font=f_hero,
            fill=(255, 242, 0, 255),
            stroke_width=3,
            stroke_fill=(10, 10, 10, 240),
        )

        if emoji_file.exists():
            try:
                em = Image.open(emoji_file).convert("RGBA").resize((76, 76), Image.Resampling.LANCZOS)
                him.alpha_composite(em, (min(960, sx_h + hw_t + 16), 330))
            except Exception:
                pass

        him.save(hook_png)
        overlays.append((hook_png, 0.0, min(total_timeline_dur, max(2.8, min(4.2, hook_end_t)))))

    # Floating PNG Sticker pop from bundled assets/stickers/ on long Ref5 reels
    if total_timeline_dur >= 14.0 and stickers_dir.exists():
        sticker_files = sorted(p for p in stickers_dir.glob("*.png") if p.is_file())
        if sticker_files:
            chosen_st = sticker_files[0]
            for stf in sticker_files:
                if any(k in stf.stem.lower() for k in ("no_stress", "dopamine", "oxytocin", "serotonin") if k.replace("_", " ") in title_low or k.replace("_", "") in title_low):
                    chosen_st = stf
                    break
            try:
                st_im = Image.open(chosen_st).convert("RGBA")
                scale_h = 180
                st_w = max(80, int(st_im.width * (scale_h / float(max(1, st_im.height)))))
                st_im = st_im.resize((st_w, scale_h), Image.Resampling.LANCZOS)
                st_png = tmp_dir / f"ov_ref5_sticker_{reel_index}.png"
                canvas = Image.new("RGBA", (1080, 1920), (0, 0, 0, 0))
                canvas.alpha_composite(st_im, (max(40, 1080 - st_w - 60), 260))
                canvas.save(st_png)
                st_t0 = round(min(total_timeline_dur - 3.0, max(5.0, total_timeline_dur * 0.55)), 3)
                st_t1 = round(min(total_timeline_dur - 0.8, st_t0 + 2.4), 3)
                if st_t1 - st_t0 >= 1.2:
                    overlays.append((st_png, st_t0, st_t1))
                    sticker_pop_t = st_t0
            except Exception:
                pass

    return overlays, sticker_pop_t


def render_single_reel(
    *,
    input_path: Path,
    style_id: str,
    output_path: Path,
    ffmpeg_bin: str,
    reel_dir: Path,
    skills_dir: Optional[Path],
    broll_dirs: List[Path],
    custom_title: str,
    user_crop: Optional[Dict[str, Any]],
    user_clips: Optional[List[Dict[str, float]]],
    has_audio: bool,
    meta: Dict[str, Any],
    win_start: float,
    win_end: float,
    segments: List[Dict[str, Any]],
    silences: List[Tuple[float, float]],
    used_whisper: bool,
    reel_index: int,
    reel_total: int,
    prog_start: int,
    prog_span: int,
    tmp_dir: Path,
    music_mode: str = "auto",
    transitions_on: bool = True,
    person_focus: str = "auto",
    person_tracker: Optional[PersonTracker] = None,
    lut_id: str = "none",
    dialog_wav_override: Optional[Path] = None,
) -> Tuple[int, Dict[str, Any]]:
    win_dur = max(0.5, win_end - win_start)
    ordered_segs, auto_title = pick_editorial_plan(segments, silences, win_dur, style_id, user_clips)
    banner_title = custom_title.strip() or auto_title
    if reel_total > 1 and custom_title.strip():
        banner_title = f"{custom_title.strip()} #{reel_index}"

    timeline_words: List[Dict[str, Any]] = []
    cut_times: List[float] = []
    cur_t = 0.0
    insert_reset_pause = (
        style_id == "ref-5-viral"
        and len(ordered_segs) >= 2
        and sum(s["end"] - s["start"] for s in ordered_segs) > 12.0
    )
    pause_after_idx = 0 if insert_reset_pause else -1

    for idx, seg in enumerate(ordered_segs):
        if idx > 0:
            cut_times.append(round(cur_t, 3))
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
            cur_t += 1.0

    total_timeline_dur = max(0.5, cur_t)
    full_text = " ".join(s.get("text", "") for s in ordered_segs)
    hook_end_t = round(ordered_segs[0]["end"] - ordered_segs[0]["start"], 3) if ordered_segs else 3.0

    broll_slots = pick_brolls_for_timeline(
        broll_dirs,
        ordered_segs,
        pause_after_idx,
        full_text,
        style_id,
        total_timeline_dur,
        ffmpeg_bin,
    )

    overlay_pngs, sticker_pop_t = build_style_overlay_pngs(
        style_id=style_id,
        banner_title=banner_title,
        total_timeline_dur=total_timeline_dur,
        hook_end_t=hook_end_t,
        reel_dir=reel_dir,
        tmp_dir=tmp_dir,
        reel_index=reel_index,
    )

    ass_path = tmp_dir / f"subtitles_{reel_index}.ass"
    has_ass = build_ass_subtitles(timeline_words, style_id, ass_path)

    audio_dir = reel_dir / "assets" / "audio"
    style_bgm_map = {
        "ref-5-viral": "ref5_bgm.mp3",
        "ref-3-kinetic": "ramayan_flute_bgm.mp3",
        "ref-4-split": "ramayan_flute_bgm.mp3",
        "ref-11-banner": "ramayan_flute_bgm.mp3",
        "ref-header-banner": "bgm_bed.mp3",
    }
    explicit_bgm_map = {
        "ref5": "ref5_bgm.mp3",
        "flute": "ramayan_flute_bgm.mp3",
        "epic": "ramayan_epic_bgm.mp3",
        "bed": "bgm_bed.mp3",
    }
    bgm_name = explicit_bgm_map.get(music_mode, style_bgm_map.get(style_id, "ref5_bgm.mp3"))
    bgm_path = audio_dir / bgm_name
    use_bgm = has_audio and music_mode != "none" and bgm_path.exists()

    whoosh_path = audio_dir / "whoosh.mp3"
    hit_path = audio_dir / "hit.wav"
    pop_path = audio_dir / "pop.wav"
    whoosh_times = [round(slot["timeline_start"], 3) for slot in broll_slots[:6]] if (has_audio and transitions_on and whoosh_path.exists()) else []
    hit_times = [hook_end_t] if (has_audio and transitions_on and hit_path.exists() and len(ordered_segs) > 1) else []
    pop_times = [sticker_pop_t] if (has_audio and sticker_pop_t is not None and pop_path.exists()) else []

    label_prefix = f"Reel {reel_index}/{reel_total}: " if reel_total > 1 else ""
    emit_progress(prog_start + int(prog_span * 0.15), f"{label_prefix}Tracking subject, applying skills & rendering...")

    ff_inputs: List[str] = ["-y"]
    if win_start > 0.05:
        ff_inputs.extend(["-ss", f"{win_start:.3f}"])
    if win_end < meta["duration"] - 0.1:
        ff_inputs.extend(["-t", f"{win_dur + 0.5:.3f}"])
    ff_inputs.extend(["-i", str(input_path)])

    for slot in broll_slots:
        if slot.get("broll_ss", 0.0) > 0.05:
            ff_inputs.extend(["-ss", f"{slot['broll_ss']:.2f}"])
        ff_inputs.extend(["-stream_loop", "-1", "-i", slot["path"]])

    next_in_idx = 1 + len(broll_slots)
    overlay_in_indices: List[Tuple[int, float, float]] = []
    for ov_path, ov_t0, ov_t1 in overlay_pngs:
        ff_inputs.extend(["-loop", "1", "-framerate", "30", "-t", f"{total_timeline_dur:.3f}", "-i", str(ov_path)])
        overlay_in_indices.append((next_in_idx, ov_t0, ov_t1))
        next_in_idx += 1

    dialog_override_in_idx: Optional[int] = None
    if has_audio and dialog_wav_override is not None and dialog_wav_override.exists():
        dialog_override_in_idx = next_in_idx
        ff_inputs.extend(["-i", str(dialog_wav_override)])
        next_in_idx += 1

    bgm_in_idx: Optional[int] = None
    if use_bgm:
        bgm_in_idx = next_in_idx
        ff_inputs.extend(["-stream_loop", "-1", "-i", str(bgm_path)])
        next_in_idx += 1

    whoosh_in_idx: Optional[int] = None
    if whoosh_times:
        whoosh_in_idx = next_in_idx
        ff_inputs.extend(["-i", str(whoosh_path)])
        next_in_idx += 1

    hit_in_idx: Optional[int] = None
    if hit_times:
        hit_in_idx = next_in_idx
        ff_inputs.extend(["-i", str(hit_path)])
        next_in_idx += 1

    pop_in_idx: Optional[int] = None
    if pop_times:
        pop_in_idx = next_in_idx
        ff_inputs.extend(["-i", str(pop_path)])
        next_in_idx += 1

    filter_parts: List[str] = []
    v_concat_labels: List[str] = []
    a_concat_labels: List[str] = []

    crop_chain = ""
    if user_crop and all(k in user_crop for k in ("x", "y", "width", "height")):
        crop_chain = f"crop={int(user_crop['width'])}:{int(user_crop['height'])}:{int(user_crop['x'])}:{int(user_crop['y'])},"

    lut_path = resolve_lut_path(skills_dir, lut_id)
    lut_suffix = f",lut3d='{esc_ffmpeg(str(lut_path))}'" if lut_path is not None else ""

    if style_id == "ref-3-kinetic":
        target_w, target_h = 1080, 608
        pad_after = ",pad=1080:1920:0:656:color=black"
        color_grade = f"eq=contrast=1.12:saturation=0.85:brightness=-0.02,colorbalance=rs=0.04:gs=0.02:bs=-0.04{lut_suffix}"
        broll_v_fmt = "scale=1080:608:force_original_aspect_ratio=increase,crop=1080:608,setsar=1"
        broll_y = 656
    elif style_id in ("ref-11-banner", "ref-header-banner"):
        target_w, target_h = 1080, 940
        pad_after = ",pad=1080:1920:0:558:color=black"
        color_grade = f"eq=contrast=1.08:saturation=0.92:brightness=-0.01,colorbalance=rs=0.03:gs=0.01:bs=-0.03{lut_suffix}"
        broll_v_fmt = "scale=1080:940:force_original_aspect_ratio=increase,crop=1080:940,setsar=1"
        broll_y = 558
    elif style_id == "ref-4-split":
        target_w, target_h = 1080, 1920
        pad_after = ""
        color_grade = f"eq=contrast=1.08:saturation=0.92:brightness=-0.01,colorbalance=rs=0.03:gs=0.01:bs=-0.03{lut_suffix}"
        broll_v_fmt = "scale=1080:608:force_original_aspect_ratio=increase,crop=1080:608,setsar=1,pad=1080:1920:0:656:color=black"
        broll_y = 0
    else:
        target_w, target_h = 1080, 1920
        pad_after = ""
        color_grade = f"curves=master='0/0.02 0.5/0.52 1/0.98',eq=contrast=1.12:saturation=1.18:brightness=0.015,colorbalance=rs=0.04:gs=0.02:bs=-0.04,unsharp=5:5:0.5:5:5:0.0{lut_suffix}"
        broll_v_fmt = "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1"
        broll_y = 0

    is_dual_split = (
        style_id == "ref-4-split"
        and not crop_chain
        and meta["width"] >= meta["height"] * 1.45
    )
    two_speakers = (
        person_tracker.detect_two_speakers(win_start, win_end)
        if (is_dual_split and person_tracker is not None)
        else None
    )

    used_person_tracking = False
    audio_src_label = f"{dialog_override_in_idx}:a" if dialog_override_in_idx is not None else "0:a"
    for idx, seg in enumerate(ordered_segs):
        use_punch = style_id in ("ref-5-viral", "ref-11-banner", "ref-header-banner") and (idx % 2 == 0) and not crop_chain
        zoom_val = 1.15 if use_punch else 1.0
        bw_beat = ",hue=s=0:enable='lt(t,3.5)'" if (style_id == "ref-5-viral" and idx == 1 and len(ordered_segs) >= 3) else ""

        if is_dual_split:
            if two_speakers:
                (lx, ly), (rx, ry) = two_speakers
                used_person_tracking = True
            else:
                lx, ly = meta["width"] * 0.25, meta["height"] * 0.5
                rx, ry = meta["width"] * 0.75, meta["height"] * 0.5
            cw_l, ch_l, x0_l, y0_l = _compute_subject_crop(meta["width"], meta["height"], 1080, 960, lx, ly)
            cw_r, ch_r, x0_r, y0_r = _compute_subject_crop(meta["width"], meta["height"], 1080, 960, rx, ry)
            filter_parts.append(
                f"[0:v]trim=start={seg['start']:.3f}:end={seg['end']:.3f},setpts=PTS-STARTPTS,fps=30,split=2[vspL{idx}][vspR{idx}];"
                f"[vspL{idx}]crop={cw_l}:{ch_l}:{x0_l}:{y0_l},scale=1080:960:flags=lanczos,setsar=1[vtop{idx}];"
                f"[vspR{idx}]crop={cw_r}:{ch_r}:{x0_r}:{y0_r},scale=1080:960:flags=lanczos,setsar=1[vbot{idx}];"
                f"[vtop{idx}][vbot{idx}]vstack=inputs=2,drawbox=x=0:y=959:w=1080:h=2:color=black:t=fill[vseg{idx}]"
            )
        elif crop_chain:
            filter_parts.append(
                f"[0:v]trim=start={seg['start']:.3f}:end={seg['end']:.3f},setpts=PTS-STARTPTS,fps=30,{crop_chain}scale={target_w}:{target_h}:force_original_aspect_ratio=increase,crop={target_w}:{target_h},setsar=1{pad_after}{bw_beat}[vseg{idx}]"
            )
        else:
            subj = (
                person_tracker.pick_subject_center(
                    win_start + seg["start"], win_start + seg["end"], person_focus
                )
                if person_tracker is not None
                else None
            )
            if subj is not None:
                used_person_tracking = True
                cx, cy = subj
            else:
                cx, cy = None, None
            cw, ch, x0, y0 = _compute_subject_crop(meta["width"], meta["height"], target_w, target_h, cx, cy, zoom=zoom_val)
            filter_parts.append(
                f"[0:v]trim=start={seg['start']:.3f}:end={seg['end']:.3f},setpts=PTS-STARTPTS,fps=30,crop={cw}:{ch}:{x0}:{y0},scale={target_w}:{target_h}:flags=lanczos,setsar=1{pad_after}{bw_beat}[vseg{idx}]"
            )

        v_concat_labels.append(f"[vseg{idx}]")
        if has_audio:
            filter_parts.append(
                f"[{audio_src_label}]atrim=start={seg['start']:.3f}:end={seg['end']:.3f},asetpts=PTS-STARTPTS,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[aseg{idx}]"
            )
            a_concat_labels.append(f"[aseg{idx}]")
        if idx == pause_after_idx:
            filter_parts.append("color=c=#0A0A0A:s=1080x1920:r=30:d=1.0[vpause]")
            v_concat_labels.append("[vpause]")
            if has_audio:
                filter_parts.append("anullsrc=r=48000:cl=stereo:d=1.0[apause]")
                a_concat_labels.append("[apause]")

    transition_flash = ""
    if transitions_on and cut_times:
        flash_conds = "+".join(f"between(t,{ct:.3f},{ct + 0.12:.3f})" for ct in cut_times[:8])
        transition_flash = f",eq=brightness=0.10:enable='{flash_conds}'"

    if len(v_concat_labels) == 1:
        filter_parts.append(f"{v_concat_labels[0]}{color_grade}[vstyled]")
    else:
        filter_parts.append(f"{''.join(v_concat_labels)}concat=n={len(v_concat_labels)}:v=1:a=0,{color_grade}{transition_flash}[vstyled]")

    if has_audio:
        if len(a_concat_labels) == 1:
            filter_parts.append(f"{a_concat_labels[0]}loudnorm=I=-14:TP=-1.0:LRA=11,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[dialog]")
        else:
            filter_parts.append(f"{''.join(a_concat_labels)}concat=n={len(a_concat_labels)}:v=0:a=1,loudnorm=I=-14:TP=-1.0:LRA=11,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[dialog]")

    cur_v = "[vstyled]"
    for b_idx, slot in enumerate(broll_slots):
        in_idx = 1 + b_idx
        ts = slot["timeline_start"]
        te = slot["timeline_end"]
        bd = slot["dur"]
        # Keep B-roll 100% opaque (yuv420p) so it never ghosts over the speaker/wall
        filter_parts.append(
            f"[{in_idx}:v]trim=0:{bd:.3f},setpts=PTS-STARTPTS+{ts:.3f}/TB,fps=30,{broll_v_fmt},format=yuv420p[vb{b_idx}]"
        )
        if transitions_on and (b_idx % 2 == 1):
            x_expr = f"if(lt(t-{ts:.3f}\\,0.16)\\,round((1-(t-{ts:.3f})/0.16)*220)\\,0)"
        else:
            x_expr = "0"
        next_v = f"[vov{b_idx}]"
        filter_parts.append(
            f"{cur_v}[vb{b_idx}]overlay=x='{x_expr}':y={broll_y}:eof_action=pass:enable='between(t,{ts:.3f},{te:.3f})'{next_v}"
        )
        cur_v = next_v

    fonts_dir = reel_dir / "assets" / "fonts"

    for ov_idx, (in_idx, ov_t0, ov_t1) in enumerate(overlay_in_indices):
        next_v = f"[vpov{ov_idx}]"
        filter_parts.append(
            f"{cur_v}[{in_idx}:v]overlay=x=0:y=0:enable='between(t,{ov_t0:.3f},{ov_t1:.3f})'{next_v}"
        )
        cur_v = next_v

    post_filters: List[str] = []
    if style_id in ("ref-11-banner", "ref-header-banner"):
        post_filters.append("hue=s=0:enable='lt(t,0.6)'")

    if has_ass:
        fonts_arg = f":fontsdir='{esc_ffmpeg(str(fonts_dir))}'" if fonts_dir.exists() else ""
        post_filters.append(f"ass='{esc_ffmpeg(str(ass_path))}'{fonts_arg}")

    post_filters.extend(["fps=30", "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709", "format=yuv420p"])
    filter_parts.append(f"{cur_v}{','.join(post_filters)}[vout]")

    if has_audio:
        mix_inputs: List[str] = []
        if use_bgm and bgm_in_idx is not None:
            filter_parts.append("[dialog]asplit=2[dialog_mix][dialog_sc]")
            mix_inputs.append("[dialog_mix]")
            fade_out_st = max(0.0, total_timeline_dur - 1.5)
            filter_parts.append(
                f"[{bgm_in_idx}:a]atrim=0:{total_timeline_dur:.3f},asetpts=PTS-STARTPTS,"
                "loudnorm=I=-23:TP=-2.0:LRA=7,"
                "equalizer=f=2400:t=q:w=1.6:g=-4.5,"
                "equalizer=f=400:t=q:w=1.2:g=-2.0,"
                f"afade=t=in:st=0:d=0.6,afade=t=out:st={fade_out_st:.3f}:d=1.5,"
                "aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[bgm_bed]"
            )
            filter_parts.append(
                "[bgm_bed][dialog_sc]sidechaincompress=threshold=0.035:ratio=6:attack=8:release=320:makeup=1:level_sc=1[bgm_duck]"
            )
            mix_inputs.append("[bgm_duck]")
        else:
            mix_inputs.append("[dialog]")

        if whoosh_in_idx is not None and whoosh_times:
            if len(whoosh_times) == 1:
                filter_parts.append(
                    f"[{whoosh_in_idx}:a]loudnorm=I=-16,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[wh_norm0]"
                )
            else:
                wh_labels = "".join(f"[wh_norm{i}]" for i in range(len(whoosh_times)))
                filter_parts.append(
                    f"[{whoosh_in_idx}:a]loudnorm=I=-16,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,asplit={len(whoosh_times)}{wh_labels}"
                )
            for wi, wt in enumerate(whoosh_times):
                ms = max(0, int(round(wt * 1000)))
                filter_parts.append(
                    f"[wh_norm{wi}]adelay={ms}|{ms},apad=whole_dur={total_timeline_dur:.3f}[wh_d{wi}]"
                )
                mix_inputs.append(f"[wh_d{wi}]")

        if hit_in_idx is not None and hit_times:
            ht = hit_times[0]
            ms = max(0, int(round(ht * 1000)))
            filter_parts.append(
                f"[{hit_in_idx}:a]volume=-4dB,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,adelay={ms}|{ms},apad=whole_dur={total_timeline_dur:.3f}[hit_d0]"
            )
            mix_inputs.append("[hit_d0]")

        if pop_in_idx is not None and pop_times:
            pt = pop_times[0]
            ms = max(0, int(round(pt * 1000)))
            filter_parts.append(
                f"[{pop_in_idx}:a]volume=-3dB,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,adelay={ms}|{ms},apad=whole_dur={total_timeline_dur:.3f}[pop_d0]"
            )
            mix_inputs.append("[pop_d0]")

        if len(mix_inputs) == 1:
            filter_parts.append(f"{mix_inputs[0]}acopy[aout]")
        else:
            filter_parts.append(
                f"{''.join(mix_inputs)}amix=inputs={len(mix_inputs)}:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95[aout]"
            )

    emit_progress(prog_start + int(prog_span * 0.25), f"{label_prefix}Rendering styled 9:16 reel...")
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
            frac = min(1.0, max(0.0, sec / total_timeline_dur))
            pct = prog_start + int(prog_span * (0.25 + 0.72 * frac))
            emit_progress(pct, f"{label_prefix}Rendering styled 9:16 reel...")

    ret = proc.wait()
    err_thread.join(timeout=2.0)
    stderr_out = "".join(stderr_chunks)
    if ret != 0:
        print(f"FFmpeg render failed (code {ret}): {stderr_out[-600:]}", file=sys.stderr)
        return ret, {}

    summary = {
        "index": reel_index,
        "total": reel_total,
        "outputPath": str(output_path),
        "styleId": style_id,
        "title": banner_title,
        "duration": round(total_timeline_dur, 2),
        "clips": [
            {
                "start": round(win_start + s["start"], 3),
                "end": round(win_start + s["end"], 3),
                "role": s["role"],
            }
            for s in ordered_segs
        ],
        "wordCount": len(timeline_words),
        "brollCount": len(broll_slots),
        "brollFiles": [s.get("name", "") for s in broll_slots],
        "usedWhisper": used_whisper,
        "usedBgm": use_bgm,
        "usedTransitions": bool(transitions_on),
        "usedPersonTracking": bool(used_person_tracking),
    }
    return 0, summary


def discover_windows_for_reels(
    *,
    ffmpeg_bin: str,
    full_wav_path: Optional[Path],
    duration: float,
    count: int,
    style_id: str,
    whisper_model: str,
    user_clips: List[Dict[str, float]],
    tmp_dir: Path,
) -> List[Tuple[float, float, Optional[Dict[str, Any]]]]:
    """
    Choose `count` non-overlapping viral windows [(win_start, win_end, cached_transcript_or_None)].
    For long videos (> 180s), scans M candidate slices quickly with Whisper `tiny` and picks
    top-scoring non-overlapping windows so full word-timestamp Whisper only runs on chosen windows.
    """
    max_reel_len = 60.0 if style_id == "ref-header-banner" else 88.0

    # Respect user manual range if trimmed
    range_start = 0.0
    range_end = duration
    if user_clips and (
        len(user_clips) > 1
        or (len(user_clips) == 1 and (user_clips[0]["start"] > 0.25 or user_clips[0]["end"] < duration - 0.5))
    ):
        range_start = max(0.0, float(user_clips[0]["start"]))
        range_end = min(duration, float(user_clips[-1]["end"]))
        if range_end - range_start < 2.0:
            range_start, range_end = 0.0, duration

    avail_dur = max(0.5, range_end - range_start)

    if count == 1 and avail_dur <= 180.0:
        return [(range_start, range_end, None)]

    # If video is short relative to requested reel count, divide evenly along natural boundaries
    if avail_dur <= count * 30.0 or full_wav_path is None:
        win_len = avail_dur / count
        return [
            (round(range_start + i * win_len, 3), round(range_start + (i + 1) * win_len, 3), None)
            for i in range(count)
        ]

    # Video > 180s (or multi-reel <= 180s): discover candidate anchors via Whisper
    target_win = min(max_reel_len, max(35.0, avail_dur / max(count, 2)))
    if avail_dur <= 180.0:
        emit_progress(22, "Transcribing audio to find top viral reels...")
        slice_wav = tmp_dir / "full_range.wav"
        if range_start > 0.05 or range_end < duration - 0.1:
            run_cmd([
                ffmpeg_bin, "-y", "-ss", f"{range_start:.3f}", "-t", f"{avail_dur:.3f}",
                "-i", str(full_wav_path), str(slice_wav),
            ])
        else:
            slice_wav = full_wav_path
        transcript = transcribe_with_whisper(str(slice_wav), whisper_model)
        segs = transcript.get("segments") or []
        candidates: List[Tuple[float, float, float]] = []
        step = max(20.0, (avail_dur - target_win) / max(1, count * 3))
        pos = 0.0
        while pos + 15.0 < avail_dur:
            w_end = min(avail_dur, pos + target_win)
            win_segs = [s for s in segs if float(s.get("end", 0)) > pos and float(s.get("start", 0)) < w_end]
            best_s = max([score_segment(s) for s in win_segs], default=0.5)
            candidates.append((best_s, range_start + pos, range_start + w_end))
            pos += step
        candidates.sort(reverse=True)
        picked: List[Tuple[float, float, Optional[Dict[str, Any]]]] = []
        for _sc, cs, ce in candidates:
            if any(not (ce <= ps + 1.0 or cs >= pe - 1.0) for ps, pe, _ in picked):
                continue
            picked.append((round(cs, 3), round(ce, 3), None))
            if len(picked) >= count:
                break
        if len(picked) < count:
            seg_len = avail_dur / count
            picked = [
                (round(range_start + i * seg_len, 3), round(range_start + (i + 1) * seg_len, 3), None)
                for i in range(count)
            ]
        return sorted(picked, key=lambda x: x[0])

    # Long recording (> 180s): fast scan with tiny model across M evenly distributed candidate slices
    emit_progress(18, f"Scanning long video for top {count} viral reel moments...")
    import whisper  # type: ignore

    tiny_model = whisper.load_model("tiny")
    num_samples = max(count * 2 + 1, 5)
    scan_len = min(target_win, 25.0)
    usable_span = max(scan_len, avail_dur - scan_len)
    scored_windows: List[Tuple[float, float, float]] = []

    for i in range(num_samples):
        cand_start = range_start + (usable_span * i / max(1, num_samples - 1))
        cand_end = min(range_end, cand_start + target_win)
        sample_wav = tmp_dir / f"scan_{i}.wav"
        run_cmd([
            ffmpeg_bin, "-y", "-ss", f"{cand_start:.3f}", "-t", f"{scan_len:.3f}",
            "-i", str(full_wav_path), str(sample_wav),
        ])
        emit_progress(18 + int(12 * (i + 1) / num_samples), f"Scanning segment {i + 1}/{num_samples} for hooks...")
        try:
            res = tiny_model.transcribe(
                str(sample_wav),
                word_timestamps=False,
                fp16=False,
                condition_on_previous_text=False,
                no_speech_threshold=0.8,
            )
            segs = res.get("segments") or []
            best_score = sum(sorted([score_segment(s) for s in segs], reverse=True)[:3])
        except Exception:
            best_score = 0.0
        scored_windows.append((best_score, cand_start, cand_end))

    scored_windows.sort(reverse=True)
    picked_long: List[Tuple[float, float, Optional[Dict[str, Any]]]] = []
    for _sc, cs, ce in scored_windows:
        if any(not (ce <= ps + 2.0 or cs >= pe - 2.0) for ps, pe, _ in picked_long):
            continue
        picked_long.append((round(cs, 3), round(ce, 3), None))
        if len(picked_long) >= count:
            break

    while len(picked_long) < count:
        i = len(picked_long)
        cs = round(range_start + (avail_dur * i / count), 3)
        ce = round(min(range_end, cs + target_win), 3)
        picked_long.append((cs, ce, None))

    return sorted(picked_long, key=lambda x: x[0])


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
    parser.add_argument("--count", type=int, default=1)
    parser.add_argument("--music", default="auto", choices=["auto", "none", "ref5", "flute", "epic", "bed"])
    parser.add_argument("--transitions", default="on", choices=["on", "off"])
    parser.add_argument("--person-focus", default="auto", choices=["auto", "left", "right", "center"])
    parser.add_argument("--skills-dir", default="")
    parser.add_argument("--vendor-dir", default="")
    parser.add_argument("--broll-dirs", default="[]")
    parser.add_argument("--lut", default="none")
    parser.add_argument("--clean-vocals", action="store_true")
    args = parser.parse_args()

    input_path = Path(args.input).resolve()
    output_path = Path(args.output).resolve()
    reel_dir = Path(args.reel_dir).resolve()
    skills_dir = Path(args.skills_dir).resolve() if args.skills_dir else None
    vendor_dir = Path(args.vendor_dir).resolve() if args.vendor_dir else None
    if vendor_dir is None:
        fallback_vd = reel_dir.parent / "vendor-repos"
        if fallback_vd.exists():
            vendor_dir = fallback_vd
    if vendor_dir and vendor_dir.exists():
        os.environ["LLBS_VENDOR_REPOS_DIR"] = str(vendor_dir)
        # Only append pure library roots AFTER venv site-packages/stdlib so scripts like
        # video-Kit/scripts/queue.py never shadow Python built-ins (e.g., queue.Queue).
        for sub in (
            reel_dir,
            vendor_dir / "reel-editor",
            vendor_dir / "tamil-nlp-catalog" / "src",
        ):
            if sub.exists() and str(sub) not in sys.path:
                sys.path.append(str(sub))
    broll_dir_list: List[Path] = []
    try:
        for bd in json.loads(args.broll_dirs or "[]"):
            p = Path(bd).resolve()
            if p.exists() and p not in broll_dir_list:
                broll_dir_list.append(p)
    except Exception:
        pass
    for fallback_bd in [
        reel_dir / "assets" / "brolls",
        reel_dir / "assets" / "brolls_6596",
        Path.home() / ".gemini" / "antigravity" / "scratch" / "reel-editor" / "assets" / "brolls",
        Path.home() / ".gemini" / "antigravity" / "scratch" / "reel-editor" / "assets" / "brolls_6596",
    ]:
        if fallback_bd.exists() and fallback_bd not in broll_dir_list:
            broll_dir_list.append(fallback_bd)

    ffmpeg_bin = args.ffmpeg_bin
    style_id = args.style
    count = max(1, min(20, int(args.count)))
    music_mode = args.music
    transitions_on = args.transitions == "on"
    person_focus = args.person_focus
    lut_id = args.lut or "none"
    clean_vocals = bool(args.clean_vocals)

    # Wire bundled indic_viral_hook_analyzer triggers into global TRIGGER_KEYWORDS
    hook_engine = load_indic_hook_engine(reel_dir)
    if hook_engine is not None and hasattr(hook_engine, "triggers"):
        for tk in hook_engine.triggers.keys():
            TRIGGER_KEYWORDS.add(str(tk).lower())

    if not input_path.exists():
        print(f"Input file not found: {input_path}", file=sys.stderr)
        return 1

    output_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_dir = Path(tempfile.mkdtemp(prefix="llbs_auto_reel_"))
    person_tracker: Optional[PersonTracker] = None

    try:
        signal.signal(signal.SIGTERM, lambda _s, _f: sys.exit(143))
        emit_progress(4, "Probing video & audio...")
        meta = probe_media(ffmpeg_bin, str(input_path))
        duration = meta["duration"]
        has_audio = meta["has_audio"]
        person_tracker = PersonTracker(input_path, meta["width"], meta["height"], tmp_dir)

        user_clips = json.loads(args.clips_json) if args.clips_json else []
        user_crop = json.loads(args.crop_json) if args.crop_json and args.crop_json != "null" else None

        full_wav_path: Optional[Path] = None
        if has_audio:
            ext_ws = Path.home() / ".gemini" / "antigravity" / "scratch" / "reel-editor"
            cached_wav_candidates = [
                reel_dir / f"{input_path.stem}_audio_16k.wav",
                ext_ws / f"{input_path.stem}_audio_16k.wav",
            ]
            found_cached = next(
                (
                    cw for cw in cached_wav_candidates
                    if cw.exists() and cw.stat().st_size > 1024 and cw.stat().st_mtime >= input_path.stat().st_mtime
                ),
                None,
            )
            if found_cached is not None:
                emit_progress(17, "Loaded cached 16kHz audio track for analysis...")
                full_wav_path = found_cached
            else:
                emit_progress(10, "Extracting audio track for speech & hook analysis...")
                full_wav_path = tmp_dir / "audio_16k.wav"
                wav_proc = subprocess.Popen(
                    [
                        ffmpeg_bin, "-y", "-i", str(input_path),
                        "-vn", "-ac", "1", "-ar", "16000",
                        "-progress", "pipe:1", "-nostats", str(full_wav_path),
                    ],
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                    text=True,
                )
                assert wav_proc.stdout is not None and wav_proc.stderr is not None
                wav_err: List[str] = []

                def drain_wav_err() -> None:
                    assert wav_proc.stderr is not None
                    for ln in wav_proc.stderr:
                        wav_err.append(ln)
                        if len(wav_err) > 100:
                            wav_err.pop(0)

                wav_t = threading.Thread(target=drain_wav_err, daemon=True)
                wav_t.start()
                for ln in wav_proc.stdout:
                    mm = re.match(r"^out_time_us=(\d+)", ln.strip())
                    if mm and duration > 0:
                        sec = int(mm.group(1)) / 1_000_000.0
                        pct = 10 + min(7, int((sec / duration) * 7))
                        emit_progress(pct, "Extracting audio track for speech & hook analysis...")
                wav_ret = wav_proc.wait()
                wav_t.join(timeout=2.0)
                if wav_ret != 0:
                    raise subprocess.CalledProcessError(wav_ret, wav_proc.args, stderr="".join(wav_err))

        windows = discover_windows_for_reels(
            ffmpeg_bin=ffmpeg_bin,
            full_wav_path=full_wav_path,
            duration=duration,
            count=count,
            style_id=style_id,
            whisper_model=args.whisper_model,
            user_clips=user_clips,
            tmp_dir=tmp_dir,
        )

        reel_summaries: List[Dict[str, Any]] = []
        total_reels = len(windows)
        per_reel_span = max(1, (98 - 32) // max(1, total_reels))

        for idx, (win_start, win_end, cached_tr) in enumerate(windows):
            reel_num = idx + 1
            win_dur = max(0.5, win_end - win_start)
            p_base = 32 + idx * per_reel_span
            out_file = (
                output_path
                if total_reels == 1
                else output_path.parent / f"{output_path.stem}_reel_{reel_num}{output_path.suffix}"
            )

            segments: List[Dict[str, Any]] = []
            silences: List[Tuple[float, float]] = []
            used_whisper = False

            dialog_wav_override: Optional[Path] = None
            if has_audio and full_wav_path is not None:
                win_wav = tmp_dir / f"win_{reel_num}.wav"
                if win_start > 0.05 or win_end < duration - 0.1:
                    run_cmd([
                        ffmpeg_bin, "-y", "-ss", f"{win_start:.3f}", "-t", f"{win_dur:.3f}",
                        "-i", str(full_wav_path), str(win_wav),
                    ])
                else:
                    win_wav = full_wav_path

                if clean_vocals:
                    emit_progress(p_base + 1, f"Reel {reel_num}/{total_reels}: Running Demucs AI vocal isolation...")
                    cleaned = clean_audio_with_demucs(win_wav, tmp_dir, ffmpeg_bin)
                    if cleaned is not None:
                        dialog_wav_override = cleaned

                emit_progress(p_base + 2, f"Reel {reel_num}/{total_reels}: Detecting speech & word timestamps...")
                silences = detect_silences(ffmpeg_bin, str(win_wav), win_dur)
                try:
                    transcript = cached_tr or transcribe_with_whisper(str(win_wav), args.whisper_model)
                    segments = transcript.get("segments") or []
                    used_whisper = len(segments) > 0
                except Exception as exc:
                    print(f"Whisper warning on reel {reel_num}: {exc}", file=sys.stderr)
                    segments = []

            ret, summary = render_single_reel(
                input_path=input_path,
                style_id=style_id,
                output_path=out_file,
                ffmpeg_bin=ffmpeg_bin,
                reel_dir=reel_dir,
                skills_dir=skills_dir,
                broll_dirs=broll_dir_list,
                custom_title=args.title,
                user_crop=user_crop,
                user_clips=user_clips if total_reels == 1 and win_start == 0.0 and abs(win_end - duration) < 0.2 else None,
                has_audio=has_audio,
                meta=meta,
                win_start=win_start,
                win_end=win_end,
                segments=segments,
                silences=silences,
                used_whisper=used_whisper,
                reel_index=reel_num,
                reel_total=total_reels,
                prog_start=p_base + 4,
                prog_span=max(8, per_reel_span - 4),
                tmp_dir=tmp_dir,
                music_mode=music_mode,
                transitions_on=transitions_on,
                person_focus=person_focus,
                person_tracker=person_tracker,
                lut_id=lut_id,
                dialog_wav_override=dialog_wav_override,
            )
            if ret != 0:
                return ret

            reel_summaries.append(summary)
            print("REEL_DONE " + json.dumps(summary), flush=True)

        emit_progress(100, "Complete")
        if total_reels == 1 and reel_summaries:
            final_payload = {**reel_summaries[0], "reels": reel_summaries}
        else:
            final_payload = {
                "outputPath": reel_summaries[0]["outputPath"] if reel_summaries else str(output_path),
                "styleId": style_id,
                "reels": reel_summaries,
            }
        print("RESULT " + json.dumps(final_payload), flush=True)
        return 0
    finally:
        if person_tracker is not None:
            person_tracker.close()
        shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())

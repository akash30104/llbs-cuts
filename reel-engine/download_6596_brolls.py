#!/usr/bin/env python3
import urllib.request, re, subprocess
from pathlib import Path

OUT_DIR = Path("/Users/pgi/.gemini/antigravity/scratch/reel-editor/assets/brolls_6596")
OUT_DIR.mkdir(parents=True, exist_ok=True)
HEADERS = {"User-Agent": "Mozilla/5.0"}

CATS = [
    "startup", "business", "office", "money", "marketing", "coding",
    "meeting", "entrepreneur", "laptop", "phone", "city", "student",
    "gift", "luxury", "teamwork", "presentation", "technology", "data"
]

seen_ids = set()
candidates = []

for cat in CATS:
    url = f"https://mixkit.co/free-stock-video/{cat}/"
    try:
        html = urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=10).read().decode("utf-8", errors="ignore")
        # Find pairs of (title/slug or alt, video_url)
        # Mixkit cards have: href="/free-stock-video/SLUG-ID/" and video src="https://assets.mixkit.co/videos/ID/ID-1080.mp4" (or 720)
        urls = list(dict.fromkeys(re.findall(r'https://assets\.mixkit\.co/videos/(\d+)/\1-(?:1080|720)\.mp4', html)))
        # Wait re.findall with group returns only group; use non-capturing:
        full_urls = list(dict.fromkeys(re.findall(r'https://assets\.mixkit\.co/videos/\d+/\d+-(?:1080|720)\.mp4', html)))
        slugs = re.findall(r'/free-stock-video/([a-z0-9-]+-(\d+))/', html)
        id_to_slug = {vid_id: slug for slug, vid_id in slugs}
        for vurl in full_urls:
            m = re.search(r'/(\d+)/\1-(1080|720)\.mp4', vurl)
            if not m: continue
            vid_id, res = m.group(1), m.group(2)
            if vid_id in seen_ids: continue
            seen_ids.add(vid_id)
            slug = id_to_slug.get(vid_id, f"{cat}_{vid_id}")
            candidates.append((cat, vid_id, slug, vurl))
    except Exception as e:
        print(f"Skip {cat}: {e}")

print(f"Found {len(candidates)} unique HD Mixkit clips!")
for cat, vid_id, slug, vurl in candidates[:40]:
    fname = f"mk_{cat}_{slug[:35]}.mp4".replace("-", "_")
    out_p = OUT_DIR / fname
    if out_p.exists() and out_p.stat().st_size > 100_000:
        print(f"  [EXISTS] {fname}")
        continue
    try:
        req = urllib.request.Request(vurl, headers=HEADERS)
        with urllib.request.urlopen(req, timeout=20) as r, open(out_p, "wb") as f:
            f.write(r.read())
        # Verify with ffprobe
        info = subprocess.check_output(
            ["ffprobe", "-v", "error", "-select_streams", "v:0",
             "-show_entries", "stream=width,height:format=duration",
             "-of", "csv=p=0", str(out_p)]
        ).decode().strip().replace("\n", " | ")
        print(f"  [OK] {fname:50s} -> {info}")
    except Exception as e:
        print(f"  [ERR] {fname}: {e}")
        if out_p.exists(): out_p.unlink()

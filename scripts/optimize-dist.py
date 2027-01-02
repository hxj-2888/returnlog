#!/usr/bin/env python3
"""Optimize dist/deck1 & dist/deck2 without touching original source assets."""
import io
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from PIL import Image


def optimize_webp(path: str, lossy_quality: int = 80) -> tuple[int, int, str]:
    orig = os.path.getsize(path)
    with open(path, "rb") as f:
        hdr = f.read(16)
    is_lossless = hdr[12:16] == b"VP8L"
    im = Image.open(path)
    buf = io.BytesIO()
    if is_lossless:
        im.save(buf, format="WEBP", lossless=True, quality=100, method=6)
        kind = "VP8L"
    else:
        im.save(buf, format="WEBP", quality=lossy_quality, method=6)
        kind = "VP8"
    data = buf.getvalue()
    if len(data) < orig:
        with open(path, "wb") as f:
            f.write(data)
        return orig, len(data), kind
    return orig, orig, kind


def optimize_bgm(dist_dir: str, bitrate: str = "96k") -> tuple[int, int]:
    bgm = os.path.join(dist_dir, "audio", "music-bgm.m4a")
    if not os.path.isfile(bgm):
        return 0, 0
    orig = os.path.getsize(bgm)
    tmp = bgm + ".tmp.m4a"
    r = subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error", "-i", bgm,
            "-c:a", "aac", "-b:a", bitrate, "-movflags", "+faststart", tmp,
        ],
        capture_output=True, text=True,
    )
    if r.returncode == 0 and os.path.isfile(tmp):
        new_sz = os.path.getsize(tmp)
        if new_sz < orig:
            os.replace(tmp, bgm)
            return orig, new_sz
        os.remove(tmp)
    return orig, orig


def run_target(dist_dir: str, lossy_quality: int = 80):
    webps = []
    for dp, _, fns in os.walk(dist_dir):
        for fn in fns:
            if fn.lower().endswith(".webp"):
                webps.append(os.path.join(dp, fn))
    img_before = img_after = 0
    with ThreadPoolExecutor(max_workers=os.cpu_count() or 4) as ex:
        for b, a, _ in ex.map(lambda p: optimize_webp(p, lossy_quality), webps):
            img_before += b
            img_after += a
    aud_before, aud_after = optimize_bgm(dist_dir)
    total = sum(
        os.path.getsize(os.path.join(dp, fn))
        for dp, _, fns in os.walk(dist_dir)
        for fn in fns
    )
    name = os.path.basename(dist_dir)
    print(
        f"[{name}] WebP: {img_before/1048576:.2f} -> {img_after/1048576:.2f} MB "
        f"(-{(img_before-img_after)/1048576:.2f} MB) | "
        f"BGM: {aud_before/1048576:.2f} -> {aud_after/1048576:.2f} MB | "
        f"Total dist: {total/1048576:.2f} MB"
    )


if __name__ == "__main__":
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    targets = sys.argv[1:] or ["deck1", "deck2"]
    for t in targets:
        d = os.path.join(root, "dist", t)
        if os.path.isdir(d):
            run_target(d)

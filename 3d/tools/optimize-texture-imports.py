#!/usr/bin/env python3
"""
Batch-optimize Godot 4.6 .png.import texture compression settings under 3d/preview/assets/.
- 3D world textures (textures/qwen, textures/, models/) -> compress/mode=2 (VRAM Compressed S3TC/BPTC)
  - Normal maps (*normal*, *_n.*, *_nrm*): high_quality=true, normal_map=1, mipmaps/generate=true
  - ORM / AO / Rough / Metal (*orm*, *_ao*, *rough*, *metal*): high_quality=false, mipmaps/generate=true, size_limit=512 (for 512/768 rough maps) or 1024
  - Albedo / diffuse / room skins: high_quality=false (BC1/BC3 DXT), mipmaps/generate=true, process/size_limit=1024
- Preserves 2D UI / plates / weapons / crew portraits untouched.
- Never touches .glb.import or deletes .ctex files (Godot re-imports cleanly on --import).
"""
import glob
import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "preview", "assets"))
TARGET_DIRS = [
    os.path.join(ROOT, "textures"),
    os.path.join(ROOT, "models"),
]

NORMAL_RE = re.compile(r"(normal|_nrm|_n\.png)", re.IGNORECASE)
DATA_RE = re.compile(r"(?:^|[-_])(orm|ao|rough|roughness|normal|metallic)(?:$|[-_.])", re.IGNORECASE)


def set_kv(text: str, key: str, value: str) -> str:
    pat = re.compile(r"^" + re.escape(key) + r"=.*$", re.M)
    line = f"{key}={value}"
    if pat.search(text):
        return pat.sub(line, text, count=1)
    return text.rstrip() + "\n" + line + "\n"


def process_file(path: str, dry_run: bool = False) -> bool:
    base = os.path.basename(path).replace(".import", "")
    is_normal = bool(NORMAL_RE.search(base))
    is_data = (not is_normal) and bool(DATA_RE.search(base))
    is_crew_tex = "crew_tex" in path or "crew-body" in base or "crew-face" in base or "crew-hair" in base
    is_prop_extract = (os.sep + "models" + os.sep) in path and not is_crew_tex

    with open(path, "r", encoding="utf-8") as f:
        orig = f.read()

    # Only touch [params] section (keep [remap] / [deps] intact for Godot to refresh on --import)
    idx = orig.find("[params]")
    if idx < 0:
        return False
    head = orig[:idx]
    params = orig[idx:]

    params = set_kv(params, "compress/mode", "2")
    params = set_kv(params, "mipmaps/generate", "true")
    params = set_kv(params, "detect_3d/compress_to", "0")

    if is_normal:
        params = set_kv(params, "compress/high_quality", "true")
        params = set_kv(params, "compress/normal_map", "1")
        params = set_kv(params, "process/size_limit", "768")
    elif is_data:
        params = set_kv(params, "compress/high_quality", "true" if is_crew_tex else "false")
        params = set_kv(params, "process/size_limit", "768" if is_crew_tex else "512")
    else:
        params = set_kv(params, "compress/high_quality", "true" if is_crew_tex else "false")
        if is_crew_tex:
            params = set_kv(params, "process/size_limit", "1024")
        elif is_prop_extract:
            params = set_kv(params, "process/size_limit", "512")
        else:
            params = set_kv(params, "process/size_limit", "768")

    updated = head + params
    if updated == orig:
        return False
    if not dry_run:
        with open(path, "w", encoding="utf-8", newline="\n") as f:
            f.write(updated)
    return True


def main() -> int:
    dry = "--dry" in sys.argv
    changed = 0
    total = 0
    for d in TARGET_DIRS:
        for ext in ("*.png.import", "*.jpg.import", "*.jpeg.import"):
            for f in sorted(glob.glob(os.path.join(d, "**", ext), recursive=True)):
                total += 1
                if process_file(f, dry_run=dry):
                    changed += 1
    print(f"optimize-texture-imports: scanned={total} changed={changed} dry={dry}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

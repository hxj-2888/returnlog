#!/usr/bin/env python3
"""全船 PBR 贴图批处理升级工具。

功能：
1. 为 10 个舱室的地面贴图（floor.png）与墙面贴图（skin1.png）派生 OpenGL 法线图与粗糙度图；
2. 为 6 张顶层共享工业贴图派生法线图与粗糙度图；
3. 为 10 套掩体贴图派生差异化微粗糙度贴图；
4. 生成通用微表面细节法线图（detail-micro-normal.png）与软接触阴影贴花（contact-shadow.png）。

全部严格遵守 OpenGL 法线约定（Y+ 朝上）与周期无缝平铺，仅依赖 PIL + numpy。
用法：python 3d/tools/upgrade-world-pbr.py
"""
import glob
import os
import zlib
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TEX_ROOT = os.path.join(ROOT, "3d", "preview", "assets", "textures")
OUT_SIZE = 512

TOP_SHARED = [
    ("floor-grate.png", 3.4, 0.28, 0.92, "grate"),
    ("wall-panel.png", 2.8, 0.46, 0.84, "panel"),
    ("panel-metal.png", 3.0, 0.32, 0.76, "metal"),
    ("panel-white.png", 2.6, 0.44, 0.82, "painted"),
    ("crate-steel.png", 3.2, 0.34, 0.78, "metal"),
    ("table-composite.png", 2.4, 0.32, 0.64, "composite"),
]

# 掩体粗糙度微变化区间（与各材质基础 roughness 相乘后生效，兼顾表面微磨痕与接缝脏污）
COVER_ROUGH_RANGE = {
    "brushed_steel": (0.58, 1.00),
    "metal_panel": (0.62, 1.00),
    "shell_white": (0.70, 1.00),
    "fabric": (0.82, 1.00),
    "rubber": (0.80, 1.00),
    "wood": (0.68, 1.00),
    "glass": (0.55, 1.00),
    "hazard": (0.64, 1.00),
    "leaf": (0.72, 1.00),
    "screen": (0.58, 1.00),
}


def seed_for(tag: str) -> int:
    return zlib.crc32(tag.encode("utf-8")) & 0xFFFFFFFF


def periodic_lowpass(arr: np.ndarray, sigma_px: float) -> np.ndarray:
    """频域高斯低通滤波，保持边缘严格无缝平铺。"""
    h, w = arr.shape
    fft = np.fft.rfft2(arr)
    fy = np.fft.fftfreq(h)[:, None] * h
    fx = np.fft.rfftfreq(w)[None, :] * w
    r2 = (fx * fx + fy * fy) / max(1.0, (w / max(1.0, sigma_px * 2.0)) ** 2)
    return np.fft.irfft2(fft * np.exp(-r2), s=(h, w)).astype(np.float32)


def blotch_noise(rng: np.random.Generator, size: int, cutoff: float = 10.0) -> np.ndarray:
    """低频周期油污/氧化斑驳噪声，值域 [0, 1]。"""
    base = rng.normal(0.0, 1.0, (size, size)).astype(np.float32)
    fft = np.fft.rfft2(base)
    fy = np.fft.fftfreq(size)[:, None]
    fx = np.fft.rfftfreq(size)[None, :]
    r2 = (fx * size / cutoff) ** 2 + (fy * size / cutoff) ** 2
    out = np.fft.irfft2(fft * np.exp(-r2), s=(size, size)).astype(np.float32)
    out = (out - out.mean()) / (out.std() + 1e-6)
    return np.clip(out * 0.30 + 0.5, 0.0, 1.0)


def brushed_streak(rng: np.random.Generator, size: int, horizontal: bool = True) -> np.ndarray:
    """周期拉丝与微划痕纹理，值域约 [-0.4, 0.4]。"""
    base = rng.normal(0.0, 1.0, (size, size)).astype(np.float32)
    fft = np.fft.rfft2(base)
    fy = np.fft.fftfreq(size)[:, None]
    fx = np.fft.rfftfreq(size)[None, :]
    if horizontal:
        filt = np.exp(-((fx * 42.0) ** 2) - ((fy * 3.5) ** 2))
    else:
        filt = np.exp(-((fx * 3.5) ** 2) - ((fy * 42.0) ** 2))
    out = np.fft.irfft2(fft * filt, s=(size, size)).astype(np.float32)
    out = (out - out.mean()) / (out.std() + 1e-6)
    return np.clip(out * 0.22, -0.45, 0.45)


def normal_from_height(h: np.ndarray, strength: float = 3.0) -> np.ndarray:
    """周期梯度生成 OpenGL 法线图（Y+ 朝上，严格无缝）。"""
    gx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * 0.5 * strength
    gy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * 0.5 * strength
    nx, ny, nz = -gx, gy, np.ones_like(h)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    rgb = np.stack([nx / ln * 0.5 + 0.5, ny / ln * 0.5 + 0.5, nz / ln * 0.5 + 0.5], axis=-1)
    return np.clip(rgb * 255.0, 0, 255).astype(np.uint8)


def load_rgb_resized(path: str, size: int = OUT_SIZE) -> np.ndarray:
    img = Image.open(path).convert("RGB").resize((size, size), Image.Resampling.LANCZOS)
    return np.asarray(img, dtype=np.float32) / 255.0


def edge_strength(lum: np.ndarray) -> np.ndarray:
    gx = np.roll(lum, -1, axis=1) - np.roll(lum, 1, axis=1)
    gy = np.roll(lum, -1, axis=0) - np.roll(lum, 1, axis=0)
    return np.clip(np.sqrt(gx * gx + gy * gy) * 2.8, 0.0, 1.0)


def derive_surface_maps(
    src_path: str,
    tag: str,
    norm_strength: float,
    r_min: float,
    r_max: float,
    kind: str,
) -> tuple[np.ndarray, np.ndarray]:
    """从反照率贴图派生真实感法线图与粗糙度图。"""
    rng = np.random.default_rng(seed_for(tag))
    rgb = load_rgb_resized(src_path, OUT_SIZE)
    lum = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]

    blur_mid = periodic_lowpass(lum, 14.0)
    blur_fine = periodic_lowpass(lum, 3.0)
    hp_detail = lum - blur_fine
    hp_panel = blur_fine - blur_mid

    # 暗接缝与凹槽检测：暗线压深并提高积灰粗糙度
    crevice = np.clip((blur_mid - lum) * 3.2 + np.clip(0.34 - lum, 0.0, 0.34) * 0.9, 0.0, 1.0)
    edges = edge_strength(blur_fine)
    grime = blotch_noise(rng, OUT_SIZE, cutoff=11.0)
    streaks = brushed_streak(rng, OUT_SIZE, horizontal=(kind != "wall"))
    micro = rng.normal(0.0, 0.016, (OUT_SIZE, OUT_SIZE)).astype(np.float32)

    height = 0.5 + hp_panel * 0.95 + hp_detail * 1.15 - crevice * 0.34 + streaks * 0.07 + micro

    # 按材质类型叠加结构压槽与粗糙度对比
    if kind in ("panel", "metal", "wall"):
        for s in (4, OUT_SIZE // 2):
            y0, y1 = max(0, s - 2), min(OUT_SIZE, s + 2)
            height[y0:y1, :] -= 0.16
            crevice[y0:y1, :] = np.maximum(crevice[y0:y1, :], 0.65)
            x0, x1 = max(0, s - 2), min(OUT_SIZE, s + 2)
            height[:, x0:x1] -= 0.14
            crevice[:, x0:x1] = np.maximum(crevice[:, x0:x1], 0.55)
    elif kind == "grate":
        height += (lum - 0.5) * 0.45

    rough_base = 0.50 + (0.5 - lum) * 0.28 + grime * 0.24 + crevice * 0.28 - edges * 0.16 - streaks * 0.10

    # 墙面底部踢脚污渍渐变：靠底边（V 底部）粗糙度与积灰抬升
    if kind == "wall":
        y_coord = np.linspace(0.0, 1.0, OUT_SIZE, dtype=np.float32)[:, None]
        skirt_grime = np.clip((y_coord - 0.72) / 0.28, 0.0, 1.0) ** 1.4
        rough_base += skirt_grime * (0.14 + 0.10 * grime)
        height -= skirt_grime * 0.03

    rough_norm = np.clip((rough_base - 0.25) / 0.75, 0.0, 1.0)
    rough = r_min + rough_norm * (r_max - r_min)

    normal_u8 = normal_from_height(height, strength=norm_strength)
    rough_u8 = np.clip(rough * 255.0, 0, 255).astype(np.uint8)
    return normal_u8, rough_u8


def save_png(arr: np.ndarray, path: str, mode: str) -> None:
    Image.fromarray(arr, mode).save(path, optimize=True)


def save_jpg(arr: np.ndarray, path: str) -> None:
    Image.fromarray(arr, "L").save(path, quality=90, optimize=True)


def build_detail_micro_normal(path: str) -> None:
    """生成 256x256 通用微表面细节法线图（细拉丝 + 喷砂微粒）。"""
    size = 256
    rng = np.random.default_rng(seed_for("detail-micro-normal"))
    streak_h = brushed_streak(rng, size, horizontal=True)
    streak_v = brushed_streak(rng, size, horizontal=False) * 0.35
    peen = periodic_lowpass(rng.normal(0.0, 1.0, (size, size)).astype(np.float32), 2.5) * 0.12
    fine = rng.normal(0.0, 0.045, (size, size)).astype(np.float32)
    h = 0.5 + streak_h * 0.45 + streak_v * 0.25 + peen + fine
    normal_u8 = normal_from_height(h, strength=1.6)
    save_png(normal_u8, path, "RGB")


def build_contact_shadow(path: str) -> None:
    """生成 128x128 径向柔和接触阴影贴花（RGBA，边缘严格归零）。"""
    size = 128
    coords = np.linspace(-1.0, 1.0, size, dtype=np.float32)
    xx, yy = np.meshgrid(coords, coords)
    rr = np.sqrt(xx * xx + yy * yy)
    core = np.exp(-(rr * rr) * 3.4)
    edge_fade = np.clip((1.0 - rr) / 0.35, 0.0, 1.0)
    edge_fade = edge_fade * edge_fade * (3.0 - 2.0 * edge_fade)
    alpha = np.where(rr >= 1.0, 0.0, core * edge_fade * 0.74)
    rgba = np.zeros((size, size, 4), dtype=np.uint8)
    rgba[:, :, 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
    save_png(rgba, path, "RGBA")


def main() -> int:
    stats = {"room_floor": 0, "room_wall": 0, "shared": 0, "cover": 0, "utility": 0}

    # 1. 10 舱室地面与墙面法线/粗糙度贴图
    qwen_dir = os.path.join(TEX_ROOT, "qwen")
    for rid in sorted(os.listdir(qwen_dir)):
        rdir = os.path.join(qwen_dir, rid)
        if not os.path.isdir(rdir):
            continue
        floor_src = os.path.join(rdir, "floor.png")
        if os.path.isfile(floor_src):
            n_u8, r_u8 = derive_surface_maps(floor_src, f"room/{rid}/floor", 3.1, 0.34, 0.88, "floor")
            save_png(n_u8, os.path.join(rdir, "floor-normal.png"), "RGB")
            save_png(r_u8, os.path.join(rdir, "floor-rough.png"), "L")
            stats["room_floor"] += 2
        wall_src = os.path.join(rdir, "skin1.png")
        if os.path.isfile(wall_src):
            n_u8, r_u8 = derive_surface_maps(wall_src, f"room/{rid}/skin1", 2.9, 0.42, 0.88, "wall")
            save_png(n_u8, os.path.join(rdir, "skin1-normal.png"), "RGB")
            save_png(r_u8, os.path.join(rdir, "skin1-rough.png"), "L")
            stats["room_wall"] += 2

    # 2. 顶层共享工业贴图
    for fname, n_str, r_min, r_max, kind in TOP_SHARED:
        src = os.path.join(TEX_ROOT, fname)
        if not os.path.isfile(src):
            print(f"[pbr-upgrade] 跳过缺失共享贴图: {fname}")
            continue
        stem = fname[:-4]
        n_u8, r_u8 = derive_surface_maps(src, f"shared/{stem}", n_str, r_min, r_max, kind)
        save_png(n_u8, os.path.join(TEX_ROOT, f"{stem}-normal.png"), "RGB")
        save_png(r_u8, os.path.join(TEX_ROOT, f"{stem}-rough.png"), "L")
        stats["shared"] += 2

    # 3. 10 套掩体粗糙度贴图
    cover_dir = os.path.join(TEX_ROOT, "cover")
    for src in sorted(glob.glob(os.path.join(cover_dir, "*_albedo.jpg"))):
        base = os.path.basename(src)
        role = base.replace("_albedo.jpg", "")
        r_min, r_max = COVER_ROUGH_RANGE.get(role, (0.65, 1.00))
        _, r_u8 = derive_surface_maps(src, f"cover/{role}", 2.6, r_min, r_max, "metal" if "metal" in role or "steel" in role else "panel")
        save_jpg(r_u8, os.path.join(cover_dir, f"{role}_rough.jpg"))
        stats["cover"] += 1

    # 4. 通用微表面细节法线与软接触阴影贴花
    build_detail_micro_normal(os.path.join(TEX_ROOT, "detail-micro-normal.png"))
    build_contact_shadow(os.path.join(TEX_ROOT, "contact-shadow.png"))
    stats["utility"] += 2

    total = sum(stats.values())
    print(f"[pbr-upgrade] 生成完成: 总计 {total} 张 -> {stats}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

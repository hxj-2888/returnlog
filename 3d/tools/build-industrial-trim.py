"""工业金属 PBR 材质升级器（768² Albedo + Normal + Roughness）。

针对 docs/ASSET_GOVERNANCE.md §14.5 点名的纯色平涂问题，替换四套核心工业材质：
  1. ceiling-beam_{albedo,normal,rough}.jpg  —— 镀锌工字钢梁/桥架（横向拉丝 + 接缝 + 铆钉 + 边缘磨亮）
  2. ceiling-pipe_{albedo,normal,rough}.jpg  —— 拉丝工业管道（环向/轴向拉丝 + 法兰焊缝 + 氧化油污）
  3. door_frame_{albedo,normal,rough}.jpg    —— 重工业喷粉钢门框（细喷砂 + 压槽 + 边角掉漆 + 螺栓压痕）
  4. secbot-paint_{albedo,normal,rough}.jpg  —— 保安重装甲漆（枪灰哑光 + 装甲分缝 + 边缘磨损 + 油渍）

全部严格平铺（tileable）、无透视、无投影，OpenGL 法线约定（Y+ 向上），符合 ART_DIRECTION.md §1–§4。
用法：python 3d/tools/build-industrial-trim.py
"""
import os
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TEX = os.path.join(ROOT, '3d', 'assets', 'textures', 'art-direction')
S = 768


def tileable_noise(rng, size, freqs):
    """频域周期噪声，保证严格无缝平铺。"""
    acc = np.zeros((size, size), dtype=np.float32)
    ys = np.linspace(0, 2 * np.pi, size, endpoint=False, dtype=np.float32)
    xs = np.linspace(0, 2 * np.pi, size, endpoint=False, dtype=np.float32)
    X, Y = np.meshgrid(xs, ys)
    total_w = 0.0
    for fx, fy, amp in freqs:
        px = rng.uniform(0, 2 * np.pi)
        py = rng.uniform(0, 2 * np.pi)
        acc += amp * np.sin(fx * X + px) * np.cos(fy * Y + py)
        total_w += abs(amp)
    return acc / max(1e-5, total_w)


def brushed_streak(rng, size, horizontal=True):
    """周期拉丝纹理。"""
    base = rng.normal(0.0, 1.0, (size, size)).astype(np.float32)
    fft = np.fft.rfft2(base)
    fy = np.fft.fftfreq(size)[:, None]
    fx = np.fft.rfftfreq(size)[None, :]
    if horizontal:
        filt = np.exp(-((fx * 48.0) ** 2) - ((fy * 4.0) ** 2))
    else:
        filt = np.exp(-((fx * 4.0) ** 2) - ((fy * 48.0) ** 2))
    out = np.fft.irfft2(fft * filt, s=(size, size)).astype(np.float32)
    out = (out - out.mean()) / (out.std() + 1e-6)
    return np.clip(out * 0.25, -0.5, 0.5)


def blotch_noise(rng, size, cutoff=10.0):
    """低频周期油污/氧化斑驳。"""
    base = rng.normal(0.0, 1.0, (size, size)).astype(np.float32)
    fft = np.fft.rfft2(base)
    fy = np.fft.fftfreq(size)[:, None]
    fx = np.fft.rfftfreq(size)[None, :]
    r2 = (fx * size / cutoff) ** 2 + (fy * size / cutoff) ** 2
    out = np.fft.irfft2(fft * np.exp(-r2), s=(size, size)).astype(np.float32)
    out = (out - out.mean()) / (out.std() + 1e-6)
    return np.clip(out * 0.35 + 0.5, 0.0, 1.0)


def normal_from_height(h, strength=3.0):
    """周期梯度法线（OpenGL Y+ 向上，无缝平铺）。"""
    gx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * 0.5 * strength
    gy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * 0.5 * strength
    nx, ny, nz = -gx, gy, np.ones_like(h)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    rgb = np.stack([nx / ln * 0.5 + 0.5, ny / ln * 0.5 + 0.5, nz / ln * 0.5 + 0.5], axis=-1)
    return np.clip(rgb * 255.0, 0, 255).astype(np.uint8)


def save_pbr(prefix, albedo, height, rough, normal_strength=3.2):
    os.makedirs(TEX, exist_ok=True)
    Image.fromarray(np.clip(albedo * 255.0, 0, 255).astype(np.uint8), 'RGB').save(
        os.path.join(TEX, prefix + '_albedo.jpg'), quality=90, optimize=True)
    Image.fromarray(normal_from_height(height, normal_strength), 'RGB').save(
        os.path.join(TEX, prefix + '_normal.jpg'), quality=92, optimize=True)
    Image.fromarray(np.clip(rough * 255.0, 0, 255).astype(np.uint8), 'L').save(
        os.path.join(TEX, prefix + '_rough.jpg'), quality=90, optimize=True)
    print(f'[industrial-trim] wrote {prefix}_{{albedo,normal,rough}}.jpg ({S}x{S})')


def add_rivets(height, albedo, rough, xs, ys, rad=5.5):
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    for cx in xs:
        for cy in ys:
            dx = np.minimum(np.abs(xx - cx), S - np.abs(xx - cx))
            dy = np.minimum(np.abs(yy - cy), S - np.abs(yy - cy))
            d = np.sqrt(dx * dx + dy * dy)
            ring = (d >= rad) & (d < rad + 2.5)
            cap = d < rad
            dome = np.clip(1.0 - (d / rad) ** 2, 0.0, 1.0)
            height[cap] += 0.32 * dome[cap]
            height[ring] -= 0.10
            albedo[cap] = np.clip(albedo[cap] * 1.18 + 0.04, 0, 1)
            albedo[ring] *= 0.65
            rough[cap] = np.clip(rough[cap] - 0.14, 0.25, 0.95)


def build_ceiling_beam():
    rng = np.random.default_rng(20261125)
    grain = brushed_streak(rng, S, horizontal=True)
    grime = blotch_noise(rng, S, cutoff=14.0)
    fine = rng.normal(0.0, 0.025, (S, S)).astype(np.float32)

    base = np.array([0.27, 0.295, 0.325], dtype=np.float32)
    albedo = np.ones((S, S, 3), dtype=np.float32) * base
    albedo += grain[:, :, None] * 0.055 + fine[:, :, None]
    # 轻微冷油污与氧化色差
    rust_tint = np.array([0.19, 0.175, 0.16], dtype=np.float32)
    gmask = np.clip((grime - 0.52) * 1.6, 0.0, 0.45)[:, :, None]
    albedo = albedo * (1.0 - gmask) + rust_tint * gmask

    height = 0.5 + grain * 0.08 + fine * 0.5
    rough = np.clip(0.48 + grime * 0.22 - grain * 0.08, 0.34, 0.78)

    # 横向翼缘压槽 + 边缘磨亮（模拟工字钢/桥架工业折边）
    for y_seam in (16, 192, 384, 576, 752):
        y0, y1 = max(0, y_seam - 3), min(S, y_seam + 4)
        height[y0:y1, :] -= 0.28
        albedo[y0:y1, :] *= 0.55
        rough[y0:y1, :] = np.clip(rough[y0:y1, :] + 0.18, 0.35, 0.90)
        # 紧邻接缝的磨亮金属边
        for ye in (y_seam - 5, y_seam + 5):
            if 0 <= ye < S:
                albedo[ye:ye + 2, :] = np.clip(albedo[ye:ye + 2, :] * 1.28 + 0.04, 0, 1)
                rough[ye:ye + 2, :] = np.clip(rough[ye:ye + 2, :] - 0.16, 0.26, 0.85)

    # 纵向连接板接缝 + 螺栓组
    for x_seam in (192, 576):
        height[:, x_seam - 2:x_seam + 3] -= 0.26
        albedo[:, x_seam - 2:x_seam + 3] *= 0.58
    add_rivets(height, albedo, rough,
               xs=[176, 208, 560, 592],
               ys=[48, 144, 240, 336, 432, 528, 624, 720], rad=5.5)

    save_pbr('ceiling-beam', albedo, height, rough, normal_strength=3.6)


def build_door_frame():
    rng = np.random.default_rng(20261126)
    grain = brushed_streak(rng, S, horizontal=False)
    grime = blotch_noise(rng, S, cutoff=12.0)
    speck = rng.normal(0.0, 0.022, (S, S)).astype(np.float32)

    base = np.array([0.21, 0.23, 0.26], dtype=np.float32)
    albedo = np.ones((S, S, 3), dtype=np.float32) * base
    albedo += grain[:, :, None] * 0.045 + speck[:, :, None]
    albedo *= (0.86 + 0.26 * (1.0 - grime))[:, :, None]

    height = 0.5 + grain * 0.06 + speck * 0.8
    rough = np.clip(0.54 + grime * 0.22 - grain * 0.06, 0.38, 0.84)

    # 纵向工业压筋与门框拼接缝
    for x_s in (32, 256, 512, 736):
        height[:, x_s - 3:x_s + 3] -= 0.30
        albedo[:, x_s - 3:x_s + 3] *= 0.52
        rough[:, x_s - 3:x_s + 3] = np.clip(rough[:, x_s - 3:x_s + 3] + 0.16, 0.4, 0.92)
        # 边缘掉漆露出浅银金属
        for xe in (x_s - 5, x_s + 4):
            if 0 <= xe < S - 2:
                wear = np.clip((grime[:, xe] - 0.35) * 2.2, 0.0, 1.0)
                w3 = wear[:, None, None] * 0.55
                albedo[:, xe:xe + 2, :] = albedo[:, xe:xe + 2, :] * (1.0 - w3) + 0.56 * w3
                rough[:, xe:xe + 2] = np.clip(rough[:, xe:xe + 2] - 0.20 * wear[:, None], 0.28, 0.85)

    for y_s in (128, 384, 640):
        height[y_s - 2:y_s + 2, :] -= 0.22
        albedo[y_s - 2:y_s + 2, :] *= 0.62

    add_rivets(height, albedo, rough,
               xs=[64, 224, 288, 480, 544, 704],
               ys=[64, 192, 320, 448, 576, 704], rad=5.0)

    save_pbr('door_frame', albedo, height, rough, normal_strength=3.8)


def build_secbot_paint():
    rng = np.random.default_rng(20261127)
    grain = brushed_streak(rng, S, horizontal=True)
    grime = blotch_noise(rng, S, cutoff=10.0)
    speck = rng.normal(0.0, 0.020, (S, S)).astype(np.float32)

    # 重装甲枪灰烤漆（提高中灰可读性，摆脱纯黑糊成一团）
    base = np.array([0.22, 0.24, 0.275], dtype=np.float32)
    albedo = np.ones((S, S, 3), dtype=np.float32) * base
    albedo += grain[:, :, None] * 0.04 + speck[:, :, None]
    albedo *= (0.85 + 0.28 * (1.0 - grime))[:, :, None]

    height = 0.5 + grain * 0.05 + speck * 0.6
    rough = np.clip(0.52 + grime * 0.22, 0.36, 0.80)

    # 装甲拼缝 + 掉漆磨边
    for p in (192, 384, 576):
        height[p - 2:p + 2, :] -= 0.28
        albedo[p - 2:p + 2, :] *= 0.50
        height[:, p - 2:p + 2] -= 0.25
        albedo[:, p - 2:p + 2] *= 0.55
        # 缝边亮金属掉漆
        albedo[p + 2:p + 5, :] = np.clip(albedo[p + 2:p + 5, :] * 1.38 + 0.05, 0, 1)
        rough[p + 2:p + 5, :] = np.clip(rough[p + 2:p + 5, :] - 0.18, 0.26, 0.80)

    add_rivets(height, albedo, rough,
               xs=[96, 288, 480, 672],
               ys=[96, 288, 480, 672], rad=4.5)

    save_pbr('secbot-paint', albedo, height, rough, normal_strength=3.4)


def build_ceiling_pipe():
    """生成 768² 拉丝工业管道 PBR（albedo + normal + rough，严格无缝平铺）。"""
    rng = np.random.default_rng(20261128)
    # 沿管壁环向(U)与轴向(V)的拉丝纹理 + 轻微氧化斑驳
    grain_u = brushed_streak(rng, S, horizontal=True)
    grain_v = brushed_streak(rng, S, horizontal=False)
    grain = grain_u * 0.72 + grain_v * 0.28
    grime = blotch_noise(rng, S, cutoff=12.0)
    fine = rng.normal(0.0, 0.020, (S, S)).astype(np.float32)

    base = np.array([0.30, 0.325, 0.355], dtype=np.float32)
    albedo = np.ones((S, S, 3), dtype=np.float32) * base
    albedo += grain[:, :, None] * 0.055 + fine[:, :, None]
    # 工业管道油渍与水渍氧化色差
    oxide_tint = np.array([0.21, 0.195, 0.18], dtype=np.float32)
    gmask = np.clip((grime - 0.50) * 1.5, 0.0, 0.40)[:, :, None]
    albedo = albedo * (1.0 - gmask) + oxide_tint * gmask

    height = 0.5 + grain * 0.075 + fine * 0.45
    rough = np.clip(0.42 + grime * 0.24 - grain * 0.08, 0.28, 0.76)

    # 管段环向焊缝/卡箍槽（沿 V 轴均匀分布）+ 两侧磨亮金属边
    for y_seam in (128, 384, 640):
        y0, y1 = y_seam - 3, y_seam + 4
        height[y0:y1, :] -= 0.26
        albedo[y0:y1, :] *= 0.56
        rough[y0:y1, :] = np.clip(rough[y0:y1, :] + 0.18, 0.32, 0.88)
        for ye in (y_seam - 5, y_seam + 5):
            albedo[ye:ye + 2, :] = np.clip(albedo[ye:ye + 2, :] * 1.25 + 0.04, 0, 1)
            rough[ye:ye + 2, :] = np.clip(rough[ye:ye + 2, :] - 0.14, 0.24, 0.82)

    # 纵向轧制焊缝（U=384）与两侧小铆点
    height[:, 382:386] += 0.14
    albedo[:, 382:386] = np.clip(albedo[:, 382:386] * 0.86, 0, 1)
    rough[:, 382:386] = np.clip(rough[:, 382:386] + 0.10, 0.28, 0.86)
    add_rivets(height, albedo, rough,
               xs=[96, 288, 480, 672],
               ys=[112, 144, 368, 400, 624, 656], rad=4.0)

    save_pbr('ceiling-pipe', albedo, height, rough, normal_strength=3.5)


if __name__ == '__main__':
    build_ceiling_beam()
    build_ceiling_pipe()
    build_door_frame()
    build_secbot_paint()

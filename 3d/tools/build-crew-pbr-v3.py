"""船员 768² PBR 进阶贴图合成器（v3：Cycles AO + 分区 ORM + Qwen 2.1 新材质/脸）。

输入：
  3d/assets/renders/qwen-materials/crew-fabric_768.png
  3d/assets/renders/qwen-materials/crew-leather-v2_512.png
  3d/assets/renders/qwen-materials/crew-webbing-v2_512.png
  3d/assets/renders/qwen-crew-face/crew-face-v3_512.png
  3d/assets/renders/qwen-crew-face/crew-hair_512.png
  3d/assets/textures/crew/crew-body_ao.png  （由 bake-crew-ao.py 烘焙）

输出（全部 768×768，供 build-crew-rigged-v2.py 内嵌到 GLB）：
  3d/assets/textures/crew/crew-body_albedo.png
  3d/assets/textures/crew/crew-body_normal.png
  3d/assets/textures/crew/crew-body_orm.png      (R=AO, G=Roughness, B=Metallic)
  3d/assets/textures/crew/crew-face_albedo.png
  3d/assets/textures/crew/crew-face_normal.png
  3d/assets/textures/crew/crew-hair_albedo.png
  3d/assets/textures/crew/crew-hair_normal.png
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RAW = os.path.join(ROOT, '3d', 'assets', 'renders')
TEX = os.path.join(ROOT, '3d', 'assets', 'textures', 'crew')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import crew_atlas as AT  # noqa: E402

os.makedirs(TEX, exist_ok=True)
S = AT.SIZE


def load_tex(folder, candidates, fallback_rgb=(128, 128, 128)):
    for name in candidates:
        p = os.path.join(RAW, folder, name)
        if os.path.exists(p):
            im = Image.open(p).convert('RGB')
            if im.size != (S, S):
                im = im.resize((S, S), Image.LANCZOS)
            return im, name
    return Image.new('RGB', (S, S), fallback_rgb), 'fallback'


def center_crop(im, frac=0.86):
    w, h = im.size
    cw, ch = int(w * frac), int(h * frac)
    x, y = (w - cw) // 2, (h - ch) // 2
    return im.crop((x, y, x + cw, y + ch))


def P(name, fu, fv):
    return AT.region_px(name, fu, fv)


def R(name, fu0, fv0, fu1, fv1):
    x0, y1 = P(name, fu0, fv0)
    x1, y0 = P(name, fu1, fv1)
    return (int(min(x0, x1)), int(min(y0, y1)), int(max(x0, x1)), int(max(y0, y1)))


def fill_region(atlas, name, im, crop=0.86, mult=1.0, tint=None, lift=0.0):
    x0, y0, x1, y1 = AT.REGIONS[name]
    w, h = x1 - x0, y1 - y0
    sub = center_crop(im, crop).resize((w, h), Image.LANCZOS)
    arr = np.asarray(sub).astype(np.float32) * mult + lift
    if tint is not None:
        arr *= np.array(tint, np.float32)
    atlas.paste(Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), 'RGB'), (x0, y0))


def normal_from_height(hmap, strength=1.15):
    gy, gx = np.gradient(hmap.astype(np.float32))
    # OpenGL 坐标系（Godot / glTF）：+X 右，+Y 上（图像 y 向下故取 +gy）
    nx = -gx * strength
    ny = gy * strength
    nz = np.ones_like(hmap, dtype=np.float32)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    return np.stack([
        nx / ln * 0.5 + 0.5,
        ny / ln * 0.5 + 0.5,
        nz / ln * 0.5 + 0.5,
    ], axis=-1)


def save_rgb01(path, arr):
    Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8), 'RGB').save(path, optimize=True)


def build_face():
    im, name = load_tex('qwen-crew-face', [
        'crew-face-v3_512.png',
        'crew-face-v2_512_s20261160.png',
        'crew-face_512_s20261141.png',
    ])
    arr = np.asarray(im).astype(np.float32)
    h, w = arr.shape[:2]

    # 从脸颊中下段采样真实肤色
    cheek = arr[int(h * 0.68):int(h * 0.78), int(w * 0.33):int(w * 0.43)].reshape(-1, 3)
    cheek_r = arr[int(h * 0.68):int(h * 0.78), int(w * 0.57):int(w * 0.67)].reshape(-1, 3)
    skin = np.concatenate([cheek, cheek_r], axis=0).mean(axis=0)

    # 精准居中裁剪（crew-face-v3 鼻梁中心在 x≈0.555，对称取左右各 0.285，保证双眼完整居中）
    fx0, fy0 = int(w * 0.27), int(h * 0.39)
    fx1, fy1 = int(w * 0.84), int(h * 0.99)
    face_crop = im.crop((fx0, fy0, fx1, fy1)).resize((int(S * 0.88), int(S * 0.90)), Image.LANCZOS)

    # 椭圆柔边遮罩：保护双眼与嘴唇 100% 清晰，只柔和过渡最外侧边缘
    fw, fh = face_crop.size
    yy, xx = np.mgrid[0:fh, 0:fw].astype(np.float32)
    nx = (xx / fw - 0.5) / 0.48
    ny = (yy / fh - 0.50) / 0.48
    rad = np.sqrt(nx * nx + ny * ny)
    alpha = np.clip((1.12 - rad) / 0.24, 0.0, 1.0)
    top_fade = np.clip((yy / fh - 0.02) / 0.10, 0.0, 1.0)
    alpha = alpha * top_fade
    alpha_im = Image.fromarray((alpha * 255).astype(np.uint8), 'L').filter(ImageFilter.GaussianBlur(6))

    # 均匀微渐变暖肤色底布
    grad = np.linspace(0.97, 1.02, S, dtype=np.float32)[:, None, None]
    bg_arr = np.clip(skin.reshape(1, 1, 3) * grad, 0, 255).astype(np.uint8)
    canvas = Image.fromarray(np.broadcast_to(bg_arr, (S, S, 3)).copy(), 'RGB')

    px = (S - fw) // 2
    py = int(S * 0.06)
    base = canvas.crop((px, py, px + fw, py + fh))
    canvas.paste(Image.composite(face_crop, base, alpha_im), (px, py))

    # 轻微暖色调校准，匹配船舱冷色光下的自然肤色
    carr = np.asarray(canvas).astype(np.float32)
    carr *= np.array([0.96, 0.92, 0.89], np.float32)
    # 轻微对比收束，避免强光照下过曝
    carr = np.clip(128.0 + (carr - 128.0) * 0.92, 0, 255)
    canvas = Image.fromarray(carr.astype(np.uint8), 'RGB')
    canvas.save(os.path.join(TEX, 'crew-face_albedo.png'), optimize=True)

    # 柔和脸部微法线
    lum = (carr[:, :, 0] * 0.299 + carr[:, :, 1] * 0.587 + carr[:, :, 2] * 0.114) / 255.0
    lum_s = np.asarray(Image.fromarray((lum * 255).astype(np.uint8)).filter(
        ImageFilter.GaussianBlur(1.2))).astype(np.float32) / 255.0
    save_rgb01(os.path.join(TEX, 'crew-face_normal.png'), normal_from_height(lum_s, 0.28))

    edge = carr[S // 2 - 20:S // 2 + 20, 4:24].reshape(-1, 3).mean(axis=0)
    skin_rgb = tuple(int(v) for v in edge)
    print(f'[pbr-v3] FACE {S}x{S} src={name} skin={skin_rgb}')
    return skin_rgb


def build_hair():
    im, name = load_tex('qwen-crew-face', ['crew-hair_768.png', 'crew-hair_512.png'])
    im = center_crop(im, 0.88).resize((S, S), Image.LANCZOS)
    arr = np.asarray(im).astype(np.float32) * 0.72
    lum = arr.mean(axis=2, keepdims=True)
    arr = np.clip(arr * 0.58 + lum * np.array([0.30, 0.26, 0.23], np.float32), 0, 255)
    Image.fromarray(arr.astype(np.uint8), 'RGB').save(os.path.join(TEX, 'crew-hair_albedo.png'), optimize=True)
    l = (arr[:, :, 0] * 0.299 + arr[:, :, 1] * 0.587 + arr[:, :, 2] * 0.114) / 255.0
    save_rgb01(os.path.join(TEX, 'crew-hair_normal.png'), normal_from_height(l, 0.85))
    print(f'[pbr-v3] HAIR {S}x{S} src={name}')


def build_body_pbr(face_skin_rgb):
    fabric, fn = load_tex('qwen-materials', ['crew-fabric_768.png'], (160, 164, 170))
    leather, ln = load_tex('qwen-materials', ['crew-leather-v2_512.png', 'crew-leather_768.png'], (72, 75, 80))
    webbing, wn = load_tex('qwen-materials', ['crew-webbing-v2_512.png', 'crew-webbing_768.png'], (175, 55, 48))

    # 1. Albedo 底图
    atlas = Image.new('RGB', (S, S), (42, 45, 50))
    for reg in ('torso', 'arm_l', 'arm_r', 'leg_l', 'leg_r'):
        fill_region(atlas, reg, fabric, crop=0.86, mult=0.88, tint=(0.95, 0.96, 0.99))

    # 战术炭灰皮革：保留清晰纹理与明度层次，不再压成纯黑死块
    for reg, mult, lift in (('boot_l', 1.25, 16), ('boot_r', 1.25, 16),
                            ('hand_l', 1.18, 14), ('hand_r', 1.18, 14),
                            ('gear', 1.32, 18)):
        fill_region(atlas, reg, leather, crop=0.86, mult=mult, tint=(0.94, 0.96, 1.02), lift=lift)

    fill_region(atlas, 'accent', webbing, crop=0.82, mult=0.90, tint=(1.02, 0.92, 0.90))
    # 五金底色（枪灰金属）
    x0, y0, x1, y1 = AT.REGIONS['detail']
    atlas.paste(Image.new('RGB', (x1 - x0, y1 - y0), (112, 118, 126)), (x0, y0))
    # 颈部肤色直接匹配脸部边缘肤色，消除接缝色差
    sx0, sy0, sx1, sy1 = AT.REGIONS['skin']
    rng = np.random.default_rng(42)
    skin_patch = np.full((sy1 - sy0, sx1 - sx0, 3), face_skin_rgb, dtype=np.float32)
    skin_patch += rng.normal(0, 2.0, skin_patch.shape)
    atlas.paste(Image.fromarray(np.clip(skin_patch, 0, 255).astype(np.uint8), 'RGB'), (sx0, sy0))

    # 2. 结构图：独立画 Albedo 细节、结构高度(H)、Roughness(R)、Metallic(M) 与微 AO(M_AO)
    dr = ImageDraw.Draw(atlas, 'RGBA')
    h_img = Image.new('L', (S, S), 128)
    dh = ImageDraw.Draw(h_img)
    r_img = Image.new('L', (S, S), int(0.84 * 255))
    dr_r = ImageDraw.Draw(r_img)
    m_img = Image.new('L', (S, S), 0)
    dr_m = ImageDraw.Draw(m_img)
    mao_img = Image.new('L', (S, S), 255)
    dr_ao = ImageDraw.Draw(mao_img)

    # 按区域初始化 Roughness & Metallic 基值
    for reg, rv, mv in (
        ('torso', 0.84, 0.0), ('arm_l', 0.84, 0.0), ('arm_r', 0.84, 0.0),
        ('leg_l', 0.85, 0.0), ('leg_r', 0.85, 0.0),
        ('boot_l', 0.54, 0.04), ('boot_r', 0.54, 0.04),
        ('hand_l', 0.58, 0.03), ('hand_r', 0.58, 0.03),
        ('gear', 0.56, 0.05),
        ('accent', 0.86, 0.0),
        ('skin', 0.62, 0.0),
        ('detail', 0.30, 0.86),
    ):
        dr_r.rectangle(AT.REGIONS[reg], fill=int(rv * 255))
        dr_m.rectangle(AT.REGIONS[reg], fill=int(mv * 255))

    # --- 躯干细节 ---
    # 立领内侧深色与压线
    dr.rectangle(R('torso', 0.0, 0.962, 1.0, 1.0), fill=(44, 48, 54, 210))
    dr_ao.rectangle(R('torso', 0.0, 0.955, 1.0, 0.975), fill=195)
    # 侧缝与后中缝 + 缝线高度凹槽
    for fu in (0.008, 0.25, 0.75, 0.992):
        seg = R('torso', fu, 0.02, fu, 0.96)
        dr.line((seg[0], seg[1], seg[0], seg[3]), fill=(74, 78, 86, 130), width=2)
        dh.line((seg[0], seg[1], seg[0], seg[3]), fill=92, width=2)
        for y in range(seg[1] + 6, seg[3] - 6, 9):
            dr.line((seg[0] + 3, y, seg[0] + 3, y + 4), fill=(215, 220, 226, 90), width=1)
            dh.line((seg[0] + 3, y, seg[0] + 3, y + 4), fill=152, width=1)
    # 中央金属拉链（真实 Metallic=0.86, Roughness=0.28！）
    zx = int(P('torso', 0.5, 0.5)[0])
    zy0 = int(P('torso', 0.5, 0.94)[1])
    zy1 = int(P('torso', 0.5, 0.34)[1])
    dr.rectangle((zx - 6, zy0, zx + 6, zy1), fill=(46, 49, 55, 220))
    dr_ao.rectangle((zx - 7, zy0, zx + 7, zy1), fill=180)
    dh.rectangle((zx - 4, zy0, zx + 4, zy1), fill=90)
    for y in range(zy0 + 3, zy1, 6):
        dr.line((zx - 4, y, zx + 4, y), fill=(178, 184, 192, 210), width=2)
        dh.line((zx - 4, y, zx + 4, y), fill=175, width=2)
        dr_m.line((zx - 4, y, zx + 4, y), fill=225, width=2)
        dr_r.line((zx - 4, y, zx + 4, y), fill=76, width=2)
    # 拉链拉头（金属）
    pull = (zx - 7, zy1 - 4, zx + 7, zy1 + 14)
    dr.rounded_rectangle(pull, radius=3, fill=(148, 154, 162, 245), outline=(42, 45, 50, 255), width=1)
    dh.rounded_rectangle(pull, radius=3, fill=210)
    dr_m.rounded_rectangle(pull, radius=3, fill=230)
    dr_r.rounded_rectangle(pull, radius=3, fill=72)
    # 胸袋 & 腰袋（带翻盖立体阴影 + 金属暗扣）
    for fu, v0, v1, flap in ((0.31, 0.52, 0.68, 0.65), (0.69, 0.52, 0.68, 0.65),
                             (0.30, 0.18, 0.36, 0.33), (0.70, 0.18, 0.36, 0.33)):
        box = R('torso', fu - 0.10, v0, fu + 0.10, v1)
        dr.rounded_rectangle(box, radius=5, fill=(102, 106, 114, 48), outline=(72, 76, 84, 175), width=2)
        dh.rounded_rectangle(box, radius=5, fill=148, outline=96, width=2)
        dr_ao.rounded_rectangle((box[0] - 2, box[1] - 2, box[2] + 2, box[3] + 2), radius=5, outline=190, width=2)
        fy = int(P('torso', fu, flap)[1])
        dr.line((box[0] + 3, fy, box[2] - 3, fy), fill=(62, 66, 74, 195), width=2)
        dh.line((box[0] + 3, fy, box[2] - 3, fy), fill=88, width=2)
        # 金属暗扣
        bx = int(P('torso', fu, flap)[0])
        btn = (bx - 3, fy + 4, bx + 3, fy + 10)
        dr.ellipse(btn, fill=(165, 170, 178, 230), outline=(45, 48, 52, 255))
        dr_m.ellipse(btn, fill=220)
        dr_r.ellipse(btn, fill=74)
    # 胸前名牌布标
    tag = R('torso', 0.60, 0.76, 0.72, 0.82)
    dr.rounded_rectangle(tag, radius=2, fill=(56, 60, 66, 230), outline=(156, 162, 170, 150), width=1)
    dh.rounded_rectangle(tag, radius=2, fill=146, outline=105, width=1)

    # --- 手臂与腿部 ---
    for name in ('arm_l', 'arm_r'):
        dr.rectangle(R(name, 0.0, 0.0, 1.0, 0.075), fill=(46, 50, 56, 220))
        dr.line(R(name, 0.0, 0.08, 1.0, 0.08), fill=(195, 200, 208, 130), width=2)
        dh.line(R(name, 0.0, 0.08, 1.0, 0.08), fill=160, width=2)
        pad = R(name, 0.12, 0.44, 0.88, 0.58)
        dr.rounded_rectangle(pad, radius=6, fill=(96, 100, 108, 55), outline=(74, 78, 86, 165), width=2)
        dh.rounded_rectangle(pad, radius=6, fill=152, outline=96, width=2)
        dr_r.rounded_rectangle(pad, radius=6, fill=int(0.76 * 255))

    for name, outer_l in (('leg_l', True), ('leg_r', False)):
        dr.rectangle(R(name, 0.0, 0.0, 1.0, 0.06), fill=(48, 52, 58, 220))
        fu = 0.76 if outer_l else 0.24
        box = R(name, fu - 0.17, 0.52, fu + 0.17, 0.74)
        dr.rounded_rectangle(box, radius=6, fill=(98, 102, 110, 52), outline=(72, 76, 84, 175), width=2)
        dh.rounded_rectangle(box, radius=6, fill=150, outline=96, width=2)
        fy = int(P(name, fu, 0.70)[1])
        dr.line((box[0] + 3, fy, box[2] - 3, fy), fill=(62, 66, 74, 185), width=2)
        dh.line((box[0] + 3, fy, box[2] - 3, fy), fill=88, width=2)

    # --- 战术靴（鞋底橡胶 + 金属鞋带孔 + 边缘微磨） ---
    for name in ('boot_l', 'boot_r'):
        sole = R(name, 0.0, 0.0, 1.0, 0.17)
        dr.rectangle(sole, fill=(36, 38, 42, 240))
        dr_r.rectangle(sole, fill=int(0.88 * 255))  # 橡胶鞋底高哑光
        dr_m.rectangle(sole, fill=0)
        dh.rectangle(sole, fill=158)
        dr.line(R(name, 0.0, 0.17, 1.0, 0.17), fill=(150, 156, 164, 150), width=2)
        lace = R(name, 0.34, 0.24, 0.66, 0.80)
        dr.rounded_rectangle(lace, radius=5, fill=(44, 47, 52, 140), outline=(120, 125, 134, 130), width=1)
        dh.rounded_rectangle(lace, radius=5, fill=104)
        for y in range(lace[1] + 7, lace[3] - 4, 10):
            dr.line((lace[0] + 5, y, lace[2] - 5, y), fill=(166, 172, 180, 180), width=2)
            dh.line((lace[0] + 5, y, lace[2] - 5, y), fill=168, width=2)
            # 两侧金属鞋带环
            for ex in (lace[0] + 2, lace[2] - 2):
                dr.ellipse((ex - 2, y - 2, ex + 2, y + 2), fill=(178, 182, 188, 230))
                dr_m.ellipse((ex - 2, y - 2, ex + 2, y + 2), fill=220)
                dr_r.ellipse((ex - 2, y - 2, ex + 2, y + 2), fill=78)

    # --- 手套 ---
    for name in ('hand_l', 'hand_r'):
        dr.rectangle(R(name, 0.0, 0.0, 1.0, 0.16), fill=(40, 43, 48, 225))
        kn = R(name, 0.18, 0.34, 0.82, 0.70)
        dr.rounded_rectangle(kn, radius=5, fill=(76, 80, 88, 135), outline=(136, 140, 148, 120), width=1)
        dh.rounded_rectangle(kn, radius=5, fill=162)
        dr_r.rounded_rectangle(kn, radius=5, fill=int(0.46 * 255))

    # --- 背包 & 装备（MOLLE 分格 + 车线 + 金属铆钉） ---
    gx0, gy0, gx1, gy1 = AT.REGIONS['gear']
    for fv in (0.28, 0.56, 0.78):
        seg = R('gear', 0.06, fv, 0.94, fv)
        dr.line(seg, fill=(44, 47, 52, 185), width=3)
        dh.line(seg, fill=92, width=3)
        dr_ao.line(seg, fill=185, width=4)
        dr.line((seg[0], seg[1] + 3, seg[2], seg[3] + 3), fill=(138, 144, 152, 90), width=1)
    # 金属气孔/铆钉
    mx = int(P('gear', 0.5, 0.5)[0])
    for k in range(4):
        yy = int(P('gear', 0.5, 0.12 + k * 0.10)[1])
        dr.ellipse((mx - 4, yy - 4, mx + 4, yy + 4), fill=(156, 162, 170, 220), outline=(42, 44, 48, 255), width=1)
        dr_m.ellipse((mx - 4, yy - 4, mx + 4, yy + 4), fill=225)
        dr_r.ellipse((mx - 4, yy - 4, mx + 4, yy + 4), fill=72)
        dh.ellipse((mx - 4, yy - 4, mx + 4, yy + 4), fill=172)

    # --- 织带与肩章 ---
    box = R('accent', 0.52, 0.58, 0.94, 0.92)
    dr.rounded_rectangle(box, radius=5, fill=(198, 72, 66, 255), outline=(88, 28, 26, 235), width=3)
    dr.line((box[0] + 8, box[1] + 14, box[2] - 8, box[1] + 14), fill=(242, 234, 220, 195), width=2)
    dh.rounded_rectangle(box, radius=5, fill=165, outline=100, width=2)

    # --- 金属扣（detail 区） ---
    dbox = R('detail', 0.10, 0.10, 0.90, 0.90)
    dr.rounded_rectangle(dbox, radius=8, fill=(138, 144, 152, 255), outline=(210, 216, 224, 235), width=3)
    dr.rounded_rectangle((dbox[0] + 10, dbox[1] + 10, dbox[2] - 10, dbox[3] - 10),
                         radius=5, outline=(48, 52, 58, 240), width=4)
    dh.rounded_rectangle(dbox, radius=8, fill=190, outline=220, width=3)
    dh.rounded_rectangle((dbox[0] + 10, dbox[1] + 10, dbox[2] - 10, dbox[3] - 10), radius=5, outline=85, width=4)

    # 3. 融合 Cycles 真实 AO
    ao_path = os.path.join(TEX, 'crew-body_ao.png')
    if os.path.exists(ao_path):
        ao_im = Image.open(ao_path).convert('L').resize((S, S), Image.LANCZOS)
        # 轻度平滑消除 32 samples 蒙特卡洛微噪点
        ao_im = ao_im.filter(ImageFilter.GaussianBlur(1.4))
        ao_cycles = np.asarray(ao_im).astype(np.float32) / 255.0
        # 提亮黑位避免极暗死角（[0.32, 1.0] 区间）
        ao_cycles = np.clip(0.32 + 0.68 * ao_cycles, 0.0, 1.0)
        ao_src = 'cycles'
    else:
        ao_cycles = np.ones((S, S), dtype=np.float32)
        ao_src = 'none'

    mao = np.asarray(mao_img.filter(ImageFilter.GaussianBlur(1.0))).astype(np.float32) / 255.0
    ao_final = np.clip(ao_cycles * mao, 0.0, 1.0)

    # Albedo 轻度叠乘 AO（0.28 权重：既增加立体体积，又保持 15 席换色干净通透）
    alb_arr = np.asarray(atlas).astype(np.float32) / 255.0
    alb_out = alb_arr * (0.72 + 0.28 * ao_final[:, :, None])
    save_rgb01(os.path.join(TEX, 'crew-body_albedo.png'), alb_out)

    # Roughness 叠加高频纹理亮度扰动（让布料和皮革表面有真实微糙度变化）
    lum_micro = alb_arr[:, :, 0] * 0.299 + alb_arr[:, :, 1] * 0.587 + alb_arr[:, :, 2] * 0.114
    lum_blur = np.asarray(Image.fromarray((lum_micro * 255).astype(np.uint8)).filter(
        ImageFilter.GaussianBlur(4.0))).astype(np.float32) / 255.0
    micro_delta = lum_micro - lum_blur
    rough_base = np.asarray(r_img).astype(np.float32) / 255.0
    rough_final = np.clip(rough_base - micro_delta * 0.28, 0.18, 0.96)
    metal_final = np.asarray(m_img).astype(np.float32) / 255.0

    # glTF 2.0 标准 ORM：R=AO, G=Roughness, B=Metallic
    orm = np.stack([ao_final, rough_final, metal_final], axis=-1)
    save_rgb01(os.path.join(TEX, 'crew-body_orm.png'), orm)

    # 多尺度法线：高频布纹/皮纹 + 结构高度场
    h_struct = np.asarray(h_img.filter(ImageFilter.GaussianBlur(0.8))).astype(np.float32) / 255.0
    h_total = h_struct * 0.65 + (0.5 + micro_delta * 1.4) * 0.35
    save_rgb01(os.path.join(TEX, 'crew-body_normal.png'), normal_from_height(h_total, 1.35))

    print(f'[pbr-v3] BODY {S}x{S} ao={ao_src} fabric={fn} leather={ln} webbing={wn}')


def main():
    skin = build_face()
    build_hair()
    build_body_pbr(skin)


if __name__ == '__main__':
    main()

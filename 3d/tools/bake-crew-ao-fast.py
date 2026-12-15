"""纯 Python + NumPy 3D 几何 AO 烘焙器（直读 char_crew_lowpoly.glb，~2 秒出 768² 平滑 AO）。

原理：
  1. 解析 GLB 的全部 primitive（含头部/头发作为遮挡面，不覆盖身体图集 UV）；
  2. 对每个身体图集顶点，基于 3D 空间内所有距离 ≤ 0.38m 的三角面重心与面积，
     按 Bunnell (GPU Gems 2) 磁盘近似法计算解析 Ambient Occlusion（零噪点、物理准确）；
  3. 将顶点 AO 在 768² 身体 UV 空间按三角形重心插值光栅化，并做 6px 边缘扩张（margin dilation）；
  4. 输出 3d/assets/textures/crew/crew-body_ao.png。
"""
import json
import os
import struct

import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
GLB = os.path.join(ROOT, '3d', 'assets', 'export', 'char_crew_lowpoly.glb')
OUT = os.path.join(ROOT, '3d', 'assets', 'textures', 'crew', 'crew-body_ao.png')
SIZE = 768


def load_glb(path):
    with open(path, 'rb') as f:
        data = f.read()
    magic, ver, length = struct.unpack_from('<III', data, 0)
    assert magic == 0x46546C67, 'Not a GLB file'
    jlen, jtype = struct.unpack_from('<II', data, 12)
    gltf = json.loads(data[20:20 + jlen].decode('utf-8'))
    off = 20 + jlen
    blen, btype = struct.unpack_from('<II', data, off)
    bin_data = data[off + 8:off + 8 + blen]
    return gltf, bin_data


def read_accessor(gltf, bin_data, acc_idx):
    acc = gltf['accessors'][acc_idx]
    bv = gltf['bufferViews'][acc['bufferView']]
    comp_map = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
    type_n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
    dtype = comp_map[acc['componentType']]
    ncomp = type_n[acc['type']]
    offset = bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
    stride = bv.get('byteStride', 0)
    count = acc['count']
    itemsize = np.dtype(dtype).itemsize * ncomp
    if stride and stride != itemsize:
        arr = np.empty((count, ncomp), dtype=dtype)
        for i in range(count):
            arr[i] = np.frombuffer(bin_data, dtype=dtype, count=ncomp, offset=offset + i * stride)
    else:
        arr = np.frombuffer(bin_data, dtype=dtype, count=count * ncomp, offset=offset)
        if ncomp > 1:
            arr = arr.reshape(count, ncomp)
    return arr.astype(np.float32) if dtype == np.float32 else arr


def compute_bunnell_ao(verts, normals, tri_centers, tri_normals, tri_areas, max_dist=0.38):
    """Bunnell (GPU Gems 2) 磁盘近似解析 AO：零噪点、精确捕捉腋下/领口/背包/腰带接触阴影。"""
    n_v = len(verts)
    occ = np.zeros(n_v, dtype=np.float32)
    batch = 512
    # 每个面等效圆盘半径平方 = area / pi
    r2 = (tri_areas / np.pi).astype(np.float32)
    for s in range(0, n_v, batch):
        e = min(n_v, s + batch)
        vp = verts[s:e, None, :]      # (B, 1, 3)
        vn = normals[s:e, None, :]    # (B, 1, 3)
        diff = tri_centers[None, :, :] - vp  # (B, T, 3)
        d2 = np.sum(diff * diff, axis=2)     # (B, T)
        mask = (d2 > 1e-6) & (d2 < max_dist * max_dist)
        dist = np.sqrt(np.where(mask, d2, 1.0))
        dir_v = diff / dist[:, :, None]
        # 接收面法线朝向遮挡面
        cos_r = np.maximum(0.0, np.sum(vn * dir_v, axis=2))
        # 距离衰减（平滑截止）
        falloff = np.clip(1.0 - dist / max_dist, 0.0, 1.0)
        # Bunnell 立体角近似：1 - 1 / sqrt(r2 / d2 + 1)
        solid = 1.0 - 1.0 / np.sqrt(r2[None, :] / (d2 + 1e-5) + 1.0)
        # 仅在正面半球且在有效距离内累积遮蔽
        contrib = np.where(mask, solid * cos_r * falloff, 0.0)
        occ[s:e] = np.sum(contrib, axis=1)
    # 映射到自然 AO 曲线
    ao = np.exp(-occ * 1.15)
    return np.clip(ao, 0.12, 1.0)


def rasterize_uv_ao(uvs, ao_vals, tris, size):
    img = np.zeros((size, size), dtype=np.float32)
    cov = np.zeros((size, size), dtype=np.float32)
    # glTF UV: v=0 在顶部（与图像像素 y 向下一致）
    px = np.clip(uvs[:, 0] * (size - 1), 0, size - 1)
    py = np.clip(uvs[:, 1] * (size - 1), 0, size - 1)
    for i0, i1, i2 in tris:
        x0, y0 = px[i0], py[i0]
        x1, y1 = px[i1], py[i1]
        x2, y2 = px[i2], py[i2]
        minx = max(0, int(np.floor(min(x0, x1, x2))))
        maxx = min(size - 1, int(np.ceil(max(x0, x1, x2))))
        miny = max(0, int(np.floor(min(y0, y1, y2))))
        maxy = min(size - 1, int(np.ceil(max(y0, y1, y2))))
        if maxx < minx or maxy < miny:
            continue
        denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(denom) < 1e-6:
            continue
        inv_d = 1.0 / denom
        gx, gy = np.meshgrid(
            np.arange(minx, maxx + 1, dtype=np.float32) + 0.5,
            np.arange(miny, maxy + 1, dtype=np.float32) + 0.5,
        )
        w0 = ((y1 - y2) * (gx - x2) + (x2 - x1) * (gy - y2)) * inv_d
        w1 = ((y2 - y0) * (gx - x2) + (x0 - x2) * (gy - y2)) * inv_d
        w2 = 1.0 - w0 - w1
        inside = (w0 >= -0.01) & (w1 >= -0.01) & (w2 >= -0.01)
        if not np.any(inside):
            continue
        val = w0 * ao_vals[i0] + w1 * ao_vals[i1] + w2 * ao_vals[i2]
        sl = (slice(miny, maxy + 1), slice(minx, maxx + 1))
        img[sl] = np.where(inside, img[sl] + val, img[sl])
        cov[sl] = np.where(inside, cov[sl] + 1.0, cov[sl])
    valid = cov > 0
    out = np.where(valid, img / np.maximum(cov, 1.0), 1.0)
    # 6px 边缘扩张（margin dilation），消除 UV 接缝漏白/黑边
    mask = valid.copy()
    for _ in range(6):
        if np.all(mask):
            break
        padded_v = np.pad(out, 1, mode='edge')
        padded_m = np.pad(mask, 1, mode='constant', constant_values=False)
        acc = np.zeros_like(out)
        cnt = np.zeros_like(out)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            s_v = padded_v[1 + dy:1 + dy + size, 1 + dx:1 + dx + size]
            s_m = padded_m[1 + dy:1 + dy + size, 1 + dx:1 + dx + size]
            acc += np.where(s_m, s_v, 0.0)
            cnt += s_m.astype(np.float32)
        fill = (~mask) & (cnt > 0)
        out = np.where(fill, acc / np.maximum(cnt, 1.0), out)
        mask = mask | fill
    return out


def main():
    gltf, bin_data = load_glb(GLB)
    mats = [m.get('name', '') for m in gltf.get('materials', [])]
    body_mats = {'crew_suit', 'crew_accent', 'crew_gear', 'crew_skin'}

    all_tc, all_tn, all_ta = [], [], []
    body_prims = []

    for mesh in gltf.get('meshes', []):
        for prim in mesh.get('primitives', []):
            attrs = prim['attributes']
            pos = read_accessor(gltf, bin_data, attrs['POSITION'])
            nrm = read_accessor(gltf, bin_data, attrs['NORMAL'])
            uv = read_accessor(gltf, bin_data, attrs['TEXCOORD_0'])
            idx = read_accessor(gltf, bin_data, prim['indices']).reshape(-1, 3)
            v0, v1, v2 = pos[idx[:, 0]], pos[idx[:, 1]], pos[idx[:, 2]]
            cross = np.cross(v1 - v0, v2 - v0)
            areas = 0.5 * np.linalg.norm(cross, axis=1)
            tn = cross / (np.linalg.norm(cross, axis=1, keepdims=True) + 1e-8)
            tc = (v0 + v1 + v2) / 3.0
            all_tc.append(tc)
            all_tn.append(tn)
            all_ta.append(areas)
            mname = mats[prim['material']] if 'material' in prim else ''
            if mname in body_mats:
                body_prims.append((pos, nrm, uv, idx))

    tri_centers = np.concatenate(all_tc, axis=0)
    tri_normals = np.concatenate(all_tn, axis=0)
    tri_areas = np.concatenate(all_ta, axis=0)

    # 合并身体图集顶点做一次性批量 AO 计算
    b_pos = np.concatenate([p[0] for p in body_prims], axis=0)
    b_nrm = np.concatenate([p[1] for p in body_prims], axis=0)
    b_uv = np.concatenate([p[2] for p in body_prims], axis=0)
    tris_list = []
    v_off = 0
    for p in body_prims:
        tris_list.append(p[3] + v_off)
        v_off += len(p[0])
    b_tris = np.concatenate(tris_list, axis=0)

    ao_v = compute_bunnell_ao(b_pos, b_nrm, tri_centers, tri_normals, tri_areas, max_dist=0.38)
    ao_map = rasterize_uv_ao(b_uv, ao_v, b_tris, SIZE)
    im = Image.fromarray((np.clip(ao_map, 0, 1) * 255).astype(np.uint8), 'L')
    im = im.filter(ImageFilter.GaussianBlur(1.2))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    im.save(OUT, optimize=True)
    print(f'[bake-ao-fast] OK {SIZE}x{SIZE} verts={len(b_pos)} occluders={len(tri_centers)} '
          f'ao=[{ao_v.min():.2f}, {ao_v.max():.2f}] mean={ao_v.mean():.2f} -> {OUT}')


if __name__ == '__main__':
    main()

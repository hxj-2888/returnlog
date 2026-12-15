"""将升级后的 768² PBR v3 贴图（Albedo + Normal + ORM + Face + Hair）无损注入 char_crew_lowpoly.glb。

优点：
  - 保留原有全部 17 根骨骼、4 个动作（down/idle/knife/walk）、8,496 三角面与 6 个材质槽，零几何回归；
  - 严格遵守 glTF 2.0 规范：向 crew_suit / crew_accent / crew_gear / crew_skin 挂载
    pbrMetallicRoughness.metallicRoughnessTexture + occlusionTexture（同指 crew-body_orm.png）。
"""
import json
import os
import struct

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
GLB_EXPORT = os.path.join(ROOT, '3d', 'assets', 'export', 'char_crew_lowpoly.glb')
CREW_TEX = os.path.join(ROOT, '3d', 'assets', 'textures', 'crew')

# 名称匹配 → 新文件
REPLACE_MAP = {
    'crew-body_albedo': 'crew-body_albedo.png',
    'crew-body_normal': 'crew-body_normal.png',
    'crew-face_albedo': 'crew-face_albedo.png',
    'crew-face_normal': 'crew-face_normal.png',
    'crew-hair_albedo': 'crew-hair_albedo.png',
    'crew-hair_normal': 'crew-hair_normal.png',
}
BODY_MATS = {'crew_suit', 'crew_accent', 'crew_gear', 'crew_skin'}


def pad4(b: bytes, pad_byte: bytes = b'\x00') -> bytes:
    rem = len(b) % 4
    return b if rem == 0 else b + pad_byte * (4 - rem)


def main():
    with open(GLB_EXPORT, 'rb') as f:
        data = f.read()
    magic, ver, _ = struct.unpack_from('<III', data, 0)
    assert magic == 0x46546C67 and ver == 2
    jlen, jtype = struct.unpack_from('<II', data, 12)
    assert jtype == 0x4E4F534A
    gltf = json.loads(data[20:20 + jlen].decode('utf-8'))
    off = 20 + jlen
    blen, btype = struct.unpack_from('<II', data, off)
    assert btype == 0x004E4942
    old_bin = data[off + 8:off + 8 + blen]

    # 找出所有 image 引用的 bufferView，替换为新 PNG；其他几何/动画 bufferView 原样保留
    images = gltf.get('images', [])
    bvs = gltf.get('bufferViews', [])
    replaced_bv = {}
    orm_img_idx = None

    for idx, im in enumerate(images):
        name = im.get('name', '')
        if name == 'crew-body_orm':
            orm_img_idx = idx
            with open(os.path.join(CREW_TEX, 'crew-body_orm.png'), 'rb') as fp:
                replaced_bv[im['bufferView']] = fp.read()
            continue
        for key, fname in REPLACE_MAP.items():
            if key in name:
                with open(os.path.join(CREW_TEX, fname), 'rb') as fp:
                    replaced_bv[im['bufferView']] = fp.read()
                break

    # 重建 BIN 块：所有 bufferView 按序紧密打包（4 字节对齐）
    new_bin = bytearray()
    for i, bv in enumerate(bvs):
        if i in replaced_bv:
            chunk = replaced_bv[i]
        else:
            s = bv.get('byteOffset', 0)
            chunk = old_bin[s:s + bv['byteLength']]
        bv['byteOffset'] = len(new_bin)
        bv['byteLength'] = len(chunk)
        new_bin.extend(pad4(chunk, b'\x00'))

    # 若尚未注入 crew-body_orm.png，追加到 BIN / bufferViews / images / textures
    if orm_img_idx is None:
        with open(os.path.join(CREW_TEX, 'crew-body_orm.png'), 'rb') as fp:
            orm_bytes = fp.read()
        orm_bv_idx = len(bvs)
        bvs.append({
            'buffer': 0,
            'byteOffset': len(new_bin),
            'byteLength': len(orm_bytes),
        })
        new_bin.extend(pad4(orm_bytes, b'\x00'))
        orm_img_idx = len(images)
        images.append({
            'bufferView': orm_bv_idx,
            'mimeType': 'image/png',
            'name': 'crew-body_orm',
        })
        textures = gltf.setdefault('textures', [])
        orm_tex_idx = len(textures)
        tex_entry = {'source': orm_img_idx}
        if gltf.get('samplers'):
            tex_entry['sampler'] = 0
        textures.append(tex_entry)
    else:
        orm_tex_idx = next(
            i for i, t in enumerate(gltf.get('textures', []))
            if t.get('source') == orm_img_idx
        )

    # 更新 4 个身体材质槽的 ORM 绑定（metallicFactor=1, roughnessFactor=1, occlusionTexture）
    patched_mats = []
    for m in gltf.get('materials', []):
        mname = m.get('name', '')
        if mname in BODY_MATS:
            pbr = m.setdefault('pbrMetallicRoughness', {})
            pbr['metallicFactor'] = 1.0
            pbr['roughnessFactor'] = 1.0
            pbr['metallicRoughnessTexture'] = {'index': orm_tex_idx}
            m['occlusionTexture'] = {'index': orm_tex_idx, 'strength': 1.0}
            if 'normalTexture' in m:
                m['normalTexture']['scale'] = 0.65
            patched_mats.append(mname)
        elif mname == 'crew_hair':
            pbr = m.setdefault('pbrMetallicRoughness', {})
            pbr['metallicFactor'] = 0.0
            pbr['roughnessFactor'] = 0.92
        elif mname == 'crew_face':
            pbr = m.setdefault('pbrMetallicRoughness', {})
            pbr['metallicFactor'] = 0.0
            pbr['roughnessFactor'] = 0.64

    gltf['buffers'][0]['byteLength'] = len(new_bin)
    json_bytes = pad4(json.dumps(gltf, separators=(',', ':'), ensure_ascii=False).encode('utf-8'), b' ')
    bin_bytes = pad4(bytes(new_bin), b'\x00')
    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_bytes)

    out = bytearray()
    out.extend(struct.pack('<III', 0x46546C67, 2, total_len))
    out.extend(struct.pack('<II', len(json_bytes), 0x4E4F534A))
    out.extend(json_bytes)
    out.extend(struct.pack('<II', len(bin_bytes), 0x004E4942))
    out.extend(bin_bytes)

    with open(GLB_EXPORT, 'wb') as f:
        f.write(out)
    print(f'[patch-crew-glb] OK size={len(out)/1024:.1f}KB replaced_imgs={len(replaced_bv)} orm_mats={patched_mats}')


if __name__ == '__main__':
    main()

# =============================================================
# build-crew-rigged-v2.py · 船员 3D 低模（2026-11-11 重做版）
# -------------------------------------------------------------
# 依据：returnlog_assets/unreferenced/qwen21/3d/crew-refs/crew-turnaround_768.png / crew-detail_768.png
# 重做原因：旧版躯干/四肢是方块拼贴、头是 12×8 球体贴照片脸，近看“伪人”。
# 本版：
#   · 躯干/四肢改为截面放样，肩/肘/膝用球体过渡，服饰细节进 768² UV 图集（分段映射避免错位串花）；
#   · 头是独立 20 段放样头型（下颌、颧骨、后脑），脸用正面平面 UV 贴图，
#     头发是独立几何（低模发盖 + 碎发），不再把发际线画在球面上；
#   · 保留 17 根形变骨与 idle / walk / knife / down / drag_walk / drag_idle / dragged 七个动作。
# 产物：
#   3d/assets/models/char_crew_lowpoly.blend
#   3d/assets/export/char_crew_lowpoly.glb
# 用法：
#   "<Blender 目录>/blender.exe" -b \
#     -P 3d/tools/build-crew-rigged-v2.py
# =============================================================
import bpy
import math
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MODELS = os.path.join(ROOT, '3d', 'assets', 'models')
EXPORTS = os.path.join(ROOT, '3d', 'assets', 'export')
CREW_TEX = os.path.join(ROOT, '3d', 'assets', 'textures', 'crew')
ASSET_ID = 'char_crew_lowpoly'
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import crew_atlas as AT  # noqa: E402

if tuple(bpy.app.version[:2]) < (5, 2):
    raise SystemExit('[crew-rigged] 需要 Blender 5.2+（权威版 5.2.2 LTS）')

TAU = math.pi * 2.0


def _img(path, non_color=False):
    if not path or not os.path.exists(path):
        return None
    im = bpy.data.images.load(path, check_existing=True)
    if non_color:
        im.colorspace_settings.name = 'Non-Color'
    return im


def _gltf_ao_group():
    """glTF 2.0 导出器识别的 Occlusion 节点组（R 通道 → occlusionTexture）。"""
    g = bpy.data.node_groups.get('glTF Material Output')
    if g is None:
        g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        g.interface.new_socket(name='Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    return g


def material(name, albedo, normal=None, orm=None, metallic=0.0, rough=0.7, spec=0.35):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = False
    bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = rough
    if 'Specular IOR Level' in bsdf.inputs:
        bsdf.inputs['Specular IOR Level'].default_value = spec
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    alb = _img(albedo)
    if alb is not None:
        t = nodes.new('ShaderNodeTexImage')
        t.image = alb
        t.label = 'albedo'
        links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
    orm_im = _img(orm, True)
    if orm_im is not None:
        t = nodes.new('ShaderNodeTexImage')
        t.image = orm_im
        t.label = 'orm'
        sep = nodes.new('ShaderNodeSeparateColor')
        links.new(t.outputs['Color'], sep.inputs['Color'])
        links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
        links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])
        ao_node = nodes.new('ShaderNodeGroup')
        ao_node.node_tree = _gltf_ao_group()
        links.new(sep.outputs['Red'], ao_node.inputs['Occlusion'])
    nrm = _img(normal, True)
    if nrm is not None:
        t = nodes.new('ShaderNodeTexImage')
        t.image = nrm
        t.label = 'normal'
        nm = nodes.new('ShaderNodeNormalMap')
        nm.inputs['Strength'].default_value = 0.65
        links.new(t.outputs['Color'], nm.inputs['Color'])
        links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def deselect():
    bpy.ops.object.select_all(action='DESELECT')


def link(ob):
    bpy.context.scene.collection.objects.link(ob)
    return ob


def mesh_obj(name, verts, faces, mat, uvs, weights):
    """uvs: 每顶点 (u,v)；weights: {bone: {vi: w}} 或 {bone: 1.0}。"""
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate()
    me.update()
    ob = bpy.data.objects.new(name, me)
    link(ob)
    me.materials.append(mat)
    uv = me.uv_layers.new(name='UVMap')
    for poly in me.polygons:
        poly.use_smooth = True
        for li in poly.loop_indices:
            vi = me.loops[li].vertex_index
            uv.data[li].uv = uvs[vi]
    for bone, spec in weights.items():
        vg = ob.vertex_groups.new(name=bone)
        if isinstance(spec, dict):
            for vi, w in spec.items():
                if w > 0.0001:
                    vg.add([vi], float(w), 'REPLACE')
        else:
            vg.add(list(range(len(verts))), float(spec), 'REPLACE')
    return ob


def tube(name, rings, segments, region, mat, weight, cap=True, fv0=0.0, fv1=1.0,
         fu0=0.0, fu1=1.0):
    """rings: [(z, rx, ry, cx, cy)]；UV 正前方 u=0.5、背后接缝。"""
    verts, uvs, faces = [], [], []
    n = len(rings)
    for ri, (z, rx, ry, cx, cy) in enumerate(rings):
        fv = fv0 + (fv1 - fv0) * ri / float(n - 1)
        for j in range(segments + 1):
            th = -math.pi + TAU * j / segments
            verts.append((cx + rx * math.sin(th), cy + ry * math.cos(th), z))
            fu = fu0 + (fu1 - fu0) * (j / float(segments))
            uvs.append(AT.region_uv(region, fu, fv))
    for ri in range(n - 1):
        for j in range(segments):
            a = ri * (segments + 1) + j
            faces.append((a, a + 1, a + segments + 2, a + segments + 1))
    if cap:
        fu_mid = 0.5 * (fu0 + fu1)
        bottom = len(verts)
        verts.append((rings[0][3], rings[0][4], rings[0][0]))
        uvs.append(AT.region_uv(region, fu_mid, fv0))
        for j in range(segments):
            faces.append((bottom, j + 1, j))
        top = len(verts)
        verts.append((rings[-1][3], rings[-1][4], rings[-1][0]))
        uvs.append(AT.region_uv(region, fu_mid, fv1))
        base = (n - 1) * (segments + 1)
        for j in range(segments):
            faces.append((top, base + j, base + j + 1))
    return mesh_obj(name, verts, faces, mat, uvs, weight)


def cap_uvs(ob, region, weights, fu0=0.04, fu1=0.96, fv0=0.04, fv1=0.96):
    """球体/方块类零件：投影到图集指定子区域，避免默认 UV 落到整区或 0..1 满图。"""
    me = ob.data
    if me.uv_layers.active is None:
        me.uv_layers.new(name='UVMap')
    uv = me.uv_layers.active
    xs = [v.co.x for v in me.vertices]
    ys = [v.co.y for v in me.vertices]
    zs = [v.co.z for v in me.vertices]
    x0, x1 = min(xs), max(xs)
    y0, y1 = min(ys), max(ys)
    z0, z1 = min(zs), max(zs)
    for poly in me.polygons:
        n = poly.normal
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            if abs(n.z) >= max(abs(n.x), abs(n.y)):
                a = (co.x - x0) / max(1e-6, x1 - x0)
                b = (co.y - y0) / max(1e-6, y1 - y0)
            elif abs(n.x) >= abs(n.y):
                a = (co.y - y0) / max(1e-6, y1 - y0)
                b = (co.z - z0) / max(1e-6, z1 - z0)
            else:
                a = (co.x - x0) / max(1e-6, x1 - x0)
                b = (co.z - z0) / max(1e-6, z1 - z0)
            uv.data[li].uv = AT.region_uv(region, fu0 + (fu1 - fu0) * a, fv0 + (fv1 - fv0) * b)
    for bone, spec in weights.items():
        vg = ob.vertex_groups.new(name=bone)
        vg.add(list(range(len(me.vertices))), float(spec), 'REPLACE')
    for poly in me.polygons:
        poly.use_smooth = True
    return ob


def rounded_box(name, size, loc, mat, bone, region, bevel=0.015, seg=3,
                fu0=0.04, fu1=0.96, fv0=0.04, fv1=0.96):
    deselect()
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    ob.data.materials.append(mat)
    if bevel > 0.0:
        mod = ob.modifiers.new('bev', 'BEVEL')
        mod.width = bevel
        mod.segments = seg
        mod.limit_method = 'ANGLE'
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.modifier_apply(modifier=mod.name)
    cap_uvs(ob, region, {bone: 1.0}, fu0=fu0, fu1=fu1, fv0=fv0, fv1=fv1)
    return ob


def sphere_part(name, loc, scale, mat, bone, region, seg=16, rings=10,
                fu0=0.04, fu1=0.96, fv0=0.04, fv1=0.96):
    deselect()
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=rings,
                                        radius=1.0, location=loc)
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    ob.data.materials.append(mat)
    cap_uvs(ob, region, {bone: 1.0}, fu0=fu0, fu1=fu1, fv0=fv0, fv1=fv1)
    return ob


# ---- 躯干截面（z, 半宽, 半深, 中心x, 中心y） ----
TORSO = [
    (0.86, 0.130, 0.095, 0.0, 0.000),
    (0.90, 0.155, 0.105, 0.0, 0.000),
    (0.95, 0.160, 0.108, 0.0, 0.002),
    (1.00, 0.154, 0.103, 0.0, 0.002),
    (1.06, 0.149, 0.100, 0.0, 0.003),
    (1.12, 0.157, 0.105, 0.0, 0.005),
    (1.18, 0.169, 0.114, 0.0, 0.006),
    (1.26, 0.181, 0.121, 0.0, 0.007),
    (1.34, 0.188, 0.119, 0.0, 0.004),
    (1.40, 0.183, 0.111, 0.0, 0.001),
    (1.44, 0.168, 0.104, 0.0, 0.000),
    (1.47, 0.132, 0.094, 0.0, 0.000),
    (1.50, 0.083, 0.074, 0.0, 0.000),
]


def torso_at(z):
    for i in range(len(TORSO) - 1):
        z0, rx0, ry0, cx0, cy0 = TORSO[i]
        z1, rx1, ry1, cx1, cy1 = TORSO[i + 1]
        if z0 <= z <= z1:
            t = (z - z0) / (z1 - z0)
            return (rx0 + (rx1 - rx0) * t, ry0 + (ry1 - ry0) * t,
                    cx0 + (cx1 - cx0) * t, cy0 + (cy1 - cy0) * t)
    return TORSO[-1][1], TORSO[-1][2], TORSO[-1][3], TORSO[-1][4]


def torso_weights(z):
    if z <= 1.00:
        return {'hips': 1.0}
    if z <= 1.18:
        t = (z - 1.00) / 0.18
        return {'hips': 1.0 - t, 'spine': t}
    if z <= 1.40:
        t = (z - 1.18) / 0.22
        return {'spine': 1.0 - t, 'chest': t}
    return {'chest': 1.0}


def build_torso(suit):
    verts, uvs, faces = [], [], []
    n = len(TORSO)
    seg = 24
    for z, rx, ry, cx, cy in TORSO:
        fv = (z - AT.TORSO_Z0) / (AT.TORSO_Z1 - AT.TORSO_Z0)
        for j in range(seg + 1):
            th = -math.pi + TAU * j / seg
            verts.append((cx + rx * math.sin(th), cy + ry * math.cos(th), z))
            uvs.append(AT.region_uv('torso', j / float(seg), fv))
    for ri in range(n - 1):
        for j in range(seg):
            a = ri * (seg + 1) + j
            faces.append((a, a + 1, a + seg + 2, a + seg + 1))
    bottom = len(verts)
    verts.append((0, 0, 0.86))
    uvs.append(AT.region_uv('torso', 0.5, 0.0))
    for j in range(seg):
        faces.append((bottom, j + 1, j))
    top = len(verts)
    verts.append((0, 0, 1.50))
    uvs.append(AT.region_uv('torso', 0.5, 1.0))
    base = (n - 1) * (seg + 1)
    for j in range(seg):
        faces.append((top, base + j, base + j + 1))

    w = {'hips': {}, 'spine': {}, 'chest': {}}
    for vi in range(len(verts)):
        for bone, val in torso_weights(verts[vi][2]).items():
            w[bone][vi] = val
    return mesh_obj('torso', verts, faces, suit, uvs, w)


def build_neck(skin):
    return tube('neck', [(1.49, 0.060, 0.058, 0, 0.002),
                          (1.53, 0.057, 0.055, 0, 0.004),
                          (1.565, 0.052, 0.050, 0, 0.006)],
                16, 'skin', skin, {'neck': 1.0}, cap=True)


HEAD_PROF = [
    (1.545, 0.050, 0.050, 0.000, 0.010),
    (1.565, 0.056, 0.060, 0.000, 0.014),
    (1.585, 0.070, 0.076, 0.000, 0.010),
    (1.610, 0.080, 0.089, 0.000, 0.006),
    (1.638, 0.085, 0.096, 0.000, 0.002),
    (1.666, 0.087, 0.098, 0.000, -0.003),
    (1.694, 0.084, 0.094, 0.000, -0.007),
    (1.718, 0.076, 0.085, 0.000, -0.012),
    (1.740, 0.058, 0.067, 0.000, -0.016),
    (1.754, 0.030, 0.036, 0.000, -0.018),
    (1.760, 0.000, 0.000, 0.000, -0.018),
]


def head_at(z):
    """沿头型截面平滑插值，避免发盖出现阶梯硬棱。"""
    if z <= HEAD_PROF[0][0]:
        return HEAD_PROF[0][1], HEAD_PROF[0][2], HEAD_PROF[0][4]
    for i in range(len(HEAD_PROF) - 1):
        z0, rx0, ry0, _, cy0 = HEAD_PROF[i]
        z1, rx1, ry1, _, cy1 = HEAD_PROF[i + 1]
        if z0 <= z <= z1:
            t = (z - z0) / max(1e-6, z1 - z0)
            return rx0 + (rx1 - rx0) * t, ry0 + (ry1 - ry0) * t, cy0 + (cy1 - cy0) * t
    return 0.0, 0.0, HEAD_PROF[-1][4]


def build_head(skin, face_mat):
    """20 段放样头型；正面多边形改用脸材质 + 平面 UV。"""
    prof = HEAD_PROF
    seg = 20
    verts, uvs, faces = [], [], []
    for z, rx, ry, cx, cy in prof[:-1]:
        for j in range(seg + 1):
            th = -math.pi + TAU * j / seg
            verts.append((cx + rx * math.sin(th), cy + ry * math.cos(th), z))
            uvs.append(AT.region_uv('skin', 0.5, 0.5))
    for ri in range(len(prof) - 2):
        for j in range(seg):
            a = ri * (seg + 1) + j
            faces.append((a, a + 1, a + seg + 2, a + seg + 1))
    top = len(verts)
    z, _, _, cx, cy = prof[-1]
    verts.append((cx, cy, z))
    uvs.append(AT.region_uv('skin', 0.5, 0.5))
    base = (len(prof) - 2) * (seg + 1)
    for j in range(seg):
        faces.append((top, base + j, base + j + 1))
    bottom = len(verts)
    z, _, _, cx, cy = prof[0]
    verts.append((cx, cy, z))
    uvs.append(AT.region_uv('skin', 0.5, 0.5))
    for j in range(seg):
        faces.append((bottom, j + 1, j))

    me = bpy.data.meshes.new('head')
    me.from_pydata(verts, [], faces)
    me.validate()
    me.update()
    ob = bpy.data.objects.new('head', me)
    link(ob)
    me.materials.append(skin)
    me.materials.append(face_mat)
    uv = me.uv_layers.new(name='UVMap')
    for poly in me.polygons:
        poly.use_smooth = True
        c = poly.center
        is_face = c.y > -0.005 and 1.565 <= c.z <= 1.700 and abs(c.x) < 0.092
        poly.material_index = 1 if is_face else 0
        for li in poly.loop_indices:
            vi = me.loops[li].vertex_index
            if is_face:
                co = me.vertices[vi].co
                u = 0.5 + co.x / 0.180
                v = (co.z - 1.565) / 0.135
                uv.data[li].uv = (max(0.0, min(1.0, u)), max(0.0, min(1.0, v)))
            else:
                uv.data[li].uv = uvs[vi]
    vg = ob.vertex_groups.new(name='head')
    vg.add(list(range(len(verts))), 1.0, 'REPLACE')
    return ob


def build_hair(hair_mat):
    """平滑贴合头骨的低模发盖：连续插值消去阶梯棱，后脑下延至枕部并带收边。"""
    seg = 28
    rings = 8
    verts, uvs, faces = [], [], []
    z_top = 1.768
    for ri in range(rings):
        t = ri / float(rings - 1)
        for j in range(seg + 1):
            th = -math.pi + TAU * j / seg
            c = math.cos(th)       # +1 正前额, -1 正后脑
            s = abs(math.sin(th))  # 1 两侧鬓角
            # 前额发际线高(1.688)，两侧耳上(1.648)，后脑下延至后颈发际(1.592)
            z_low = 1.688 - 0.040 * s - 0.096 * max(0.0, -c)
            fringe = max(0.0, math.cos(th * 5.0)) * max(0.0, c)
            z_low -= 0.010 * fringe
            z = z_low + (z_top - z_low) * (t ** 0.78)
            rx, ry, cy = head_at(z)
            # 最底一环向内收贴头骨(0.002)，中段饱满(0.009~0.012)，消除“浮空塑料碗”缝隙
            taper = math.sin(min(1.0, t * 2.2) * math.pi * 0.5)
            off = 0.002 + (0.0085 + 0.0025 * math.sin(th * 4.0 + t * 2.0)) * taper
            if ri == rings - 1:
                rx, ry, off = rx * 0.55, ry * 0.55, 0.006
            verts.append(((rx + off) * math.sin(th),
                          cy + (ry + off) * math.cos(th), z))
            uvs.append((j / float(seg), t))
    for ri in range(rings - 1):
        for j in range(seg):
            a = ri * (seg + 1) + j
            faces.append((a, a + 1, a + seg + 2, a + seg + 1))
    top = len(verts)
    verts.append((0, -0.018, z_top + 0.003))
    uvs.append((0.5, 1.0))
    base = (rings - 1) * (seg + 1)
    for j in range(seg):
        faces.append((top, base + j, base + j + 1))
    return mesh_obj('hair', verts, faces, hair_mat, uvs, {'head': 1.0})


def build_nose(face_mat):
    ob = sphere_part('nose', (0, 0.082, 1.636), (0.026, 0.026, 0.045),
                     face_mat, 'head', 'skin', seg=12, rings=8)
    me = ob.data
    uv = me.uv_layers.active
    for poly in me.polygons:
        for li in poly.loop_indices:
            co = ob.matrix_world @ me.vertices[me.loops[li].vertex_index].co
            uv.data[li].uv = (max(0.0, min(1.0, 0.5 + co.x / 0.160)),
                              max(0.0, min(1.0, (co.z - 1.565) / 0.135)))
    return ob


def build_ear(side, sx, skin):
    return sphere_part('ear_' + side, (0.086 * sx, -0.002, 1.642),
                       (0.012, 0.020, 0.030), skin, 'head', 'skin', seg=10, rings=6)


def build_fringe(hair_mat):
    """前额刘海：一片连续、下缘起伏的薄发片，盖住发盖的硬直边。"""
    verts, uvs, faces = [], [], []
    seg = 20
    th0, th1 = -0.95, 0.95
    for j in range(seg + 1):
        th = th0 + (th1 - th0) * j / seg
        zb = 1.672 + 0.010 * math.cos(th * 5.0) + 0.005 * math.sin(th * 11.0)
        for zz, off in ((1.705, 0.013), (zb, 0.016)):
            verts.append(((0.082 + off) * math.sin(th),
                          -0.006 + (0.092 + off) * math.cos(th), zz))
            uvs.append((0.5 + th / TAU, 0.95 if zz > 1.69 else 0.70))
    for j in range(seg):
        a = j * 2
        faces.append((a, a + 1, a + 3, a + 2))
    return mesh_obj('fringe', verts, faces, hair_mat, uvs, {'head': 1.0})


def build_arm(side, sx, suit, gear):
    ua, fa, hd = 'upper_arm.' + side, 'forearm.' + side, 'hand.' + side
    region = 'arm_l' if sx > 0 else 'arm_r'
    hand_region = 'hand_l' if sx > 0 else 'hand_r'
    parts = []
    # 收敛三角肌过渡（贴合肩线并混权 chest+upper_arm，消除乐高圆球硬插感；仅采肩部上段 UV）
    parts.append(sphere_part('shoulder_' + side, (0.168 * sx, 0.002, 1.402),
                             (0.058, 0.060, 0.056), suit, ua, region,
                             fv0=0.72, fv1=0.96))
    sh_ob = parts[-1]
    vg_ch = sh_ob.vertex_groups.new(name='chest')
    vg_ua = sh_ob.vertex_groups[ua]
    for vi in range(len(sh_ob.data.vertices)):
        vg_ch.add([vi], 0.45, 'REPLACE')
        vg_ua.add([vi], 0.55, 'REPLACE')
    # 上臂分段映射（fv=0.46..1.0，避开下端袖口）
    parts.append(tube('upper_arm_' + side, [
        (1.410, 0.056, 0.057, 0.184 * sx, 0.0),
        (1.330, 0.055, 0.055, 0.194 * sx, 0.0),
        (1.230, 0.051, 0.051, 0.200 * sx, 0.0),
        (1.150, 0.048, 0.048, 0.204 * sx, 0.0),
    ], 14, region, suit, {ua: 1.0}, fv0=0.46, fv1=1.0))
    # 肘部仅采样肘垫区（fv=0.44..0.58）
    parts.append(sphere_part('elbow_' + side, (0.204 * sx, 0, 1.142),
                             (0.047, 0.047, 0.048), suit, fa, region,
                             seg=12, rings=8, fv0=0.44, fv1=0.58))
    # 前臂分段映射（fv=0.0..0.52，袖口只在手腕下端）
    parts.append(tube('forearm_' + side, [
        (1.145, 0.048, 0.048, 0.204 * sx, 0.0),
        (1.050, 0.047, 0.046, 0.208 * sx, 0.0),
        (0.950, 0.043, 0.042, 0.210 * sx, 0.0),
        (0.875, 0.039, 0.038, 0.212 * sx, 0.0),
    ], 14, region, suit, {fa: 1.0}, fv0=0.0, fv1=0.52))
    parts.append(sphere_part('palm_' + side, (0.212 * sx, 0.006, 0.807),
                             (0.042, 0.030, 0.056), gear, hd,
                             hand_region, seg=14, rings=8))
    parts.append(sphere_part('thumb_' + side, (0.184 * sx, 0.025, 0.805),
                             (0.017, 0.019, 0.029), gear, hd,
                             hand_region, seg=10, rings=6))
    # 腕环仅采样手套袖口带（避免护指关节印到腕口）
    parts.append(tube('cuff_' + side, [(0.842, 0.042, 0.040, 0.212 * sx, 0.0),
                                        (0.868, 0.044, 0.042, 0.212 * sx, 0.0),
                                        (0.892, 0.041, 0.039, 0.212 * sx, 0.0)],
                      12, hand_region, gear,
                      {fa: 1.0}, cap=False, fv0=0.02, fv1=0.14))
    return parts


def build_leg(side, sx, suit, gear, accent):
    th, sh, ft = 'thigh.' + side, 'shin.' + side, 'foot.' + side
    region = 'leg_l' if sx > 0 else 'leg_r'
    boot_region = 'boot_l' if sx > 0 else 'boot_r'
    parts = []
    # 髋/大腿/膝/小腿分段映射：工装袋只在大腿，裤脚收口只在脚踝
    parts.append(sphere_part('hip_' + side, (0.096 * sx, 0, 0.935),
                             (0.079, 0.078, 0.082), suit, th, region,
                             seg=14, rings=8, fv0=0.75, fv1=0.96))
    parts.append(tube('thigh_' + side, [
        (0.955, 0.083, 0.081, 0.096 * sx, 0.0),
        (0.860, 0.081, 0.079, 0.096 * sx, 0.0),
        (0.760, 0.075, 0.073, 0.096 * sx, 0.0),
        (0.660, 0.069, 0.067, 0.096 * sx, 0.0),
        (0.560, 0.064, 0.062, 0.096 * sx, 0.0),
    ], 14, region, suit, {th: 1.0}, fv0=0.44, fv1=1.0))
    parts.append(sphere_part('knee_' + side, (0.096 * sx, 0, 0.525),
                             (0.064, 0.064, 0.066), suit, sh, region,
                             seg=12, rings=8, fv0=0.38, fv1=0.52))
    parts.append(tube('shin_' + side, [
        (0.535, 0.064, 0.062, 0.096 * sx, 0.0),
        (0.440, 0.061, 0.059, 0.096 * sx, 0.0),
        (0.340, 0.056, 0.054, 0.096 * sx, 0.0),
        (0.245, 0.051, 0.050, 0.096 * sx, 0.0),
        (0.165, 0.049, 0.049, 0.096 * sx, 0.0),
    ], 14, region, suit, {sh: 1.0}, fv0=0.0, fv1=0.48))
    # 贴腿紧凑护膝：knee_trim 采 accent 纯织带区，knee_pad 采 gear 左下纯皮革边角区
    parts.append(rounded_box('knee_trim_' + side, (0.092, 0.022, 0.105),
                             (0.096 * sx, 0.058, 0.528), accent, sh,
                             'accent', bevel=0.008, seg=2,
                             fu0=0.04, fu1=0.46, fv0=0.04, fv1=0.48))
    parts.append(rounded_box('knee_pad_' + side, (0.078, 0.024, 0.088),
                             (0.096 * sx, 0.068, 0.528), gear, sh,
                             'gear', bevel=0.009, seg=2,
                             fu0=0.08, fu1=0.42, fv0=0.05, fv1=0.23))
    # 干练战术靴分区域映射：鞋底/靴帮/靴头/靴筒/鞋带各自独立采样
    parts.append(rounded_box('boot_sole_' + side, (0.106, 0.258, 0.030),
                             (0.096 * sx, 0.022, 0.018), gear, ft,
                             boot_region, bevel=0.010, seg=2,
                             fu0=0.04, fu1=0.96, fv0=0.02, fv1=0.15))
    parts.append(rounded_box('boot_foot_' + side, (0.096, 0.205, 0.082),
                             (0.096 * sx, 0.012, 0.072), gear, ft,
                             boot_region, bevel=0.022, seg=3,
                             fu0=0.04, fu1=0.32, fv0=0.20, fv1=0.60))
    parts.append(rounded_box('boot_toe_' + side, (0.086, 0.076, 0.048),
                             (0.096 * sx, 0.112, 0.054), gear, ft,
                             boot_region, bevel=0.018, seg=3,
                             fu0=0.04, fu1=0.30, fv0=0.20, fv1=0.45))
    parts.append(tube('boot_shaft_' + side, [
        (0.105, 0.056, 0.058, 0.096 * sx, 0.002),
        (0.190, 0.054, 0.056, 0.096 * sx, 0.000),
        (0.275, 0.054, 0.056, 0.096 * sx, 0.000),
        (0.300, 0.057, 0.059, 0.096 * sx, 0.000),
    ], 14, boot_region, gear, {ft: 1.0}, cap=False, fv0=0.72, fv1=0.96))
    parts.append(rounded_box('boot_lace_' + side, (0.058, 0.014, 0.170),
                             (0.096 * sx, 0.059, 0.204), gear, ft,
                             boot_region, bevel=0.007, seg=2,
                             fu0=0.34, fu1=0.66, fv0=0.24, fv1=0.80))
    return parts


def torso_front_y(z, th):
    rx, ry, cx, cy = torso_at(z)
    return cy + ry * math.cos(th)


def ribbon(name, pts, width, mat, region, bone, weight=1.0,
           fu0=0.0, fu1=1.0, fv0=0.0, fv1=1.0):
    """沿截面点列做一条贴体织带；pts: [(x,y,z)]。"""
    verts, uvs, faces = [], [], []
    for i, (x, y, z) in enumerate(pts):
        ln = max(1e-5, math.hypot(x, y))
        nx, ny = x / ln, y / ln
        px, py = -ny, nx
        verts.append((x + px * width * 0.5, y + py * width * 0.5, z))
        verts.append((x - px * width * 0.5, y - py * width * 0.5, z))
        fu = fu0 + (fu1 - fu0) * (i / float(len(pts) - 1))
        uvs.append(AT.region_uv(region, fu, fv1))
        uvs.append(AT.region_uv(region, fu, fv0))
    for i in range(len(pts) - 1):
        a = i * 2
        faces.append((a, a + 1, a + 3, a + 2))
    return mesh_obj(name, verts, faces, mat, uvs, {bone: weight})


def build_harness(accent):
    parts = []
    # 胸带与扣件限定采样 accent 左半纯织带区，避开右上角肩章方块
    for sx in (-1.0, 1.0):
        pts = []
        for k in range(9):
            z = 1.005 + k * (1.435 - 1.005) / 8.0
            th = sx * 0.40
            rx, ry, cx, cy = torso_at(z)
            pts.append((cx + (rx + 0.006) * math.sin(th),
                        cy + (ry + 0.006) * math.cos(th), z))
        parts.append(ribbon('harness_' + ('L' if sx > 0 else 'R'), pts, 0.040,
                            accent, 'accent', 'chest',
                            fu0=0.04, fu1=0.46, fv0=0.04, fv1=0.48))
    pts = []
    for k in range(13):
        th = -0.78 + k * 1.56 / 12.0
        z = 1.295
        rx, ry, cx, cy = torso_at(z)
        pts.append((cx + (rx + 0.006) * math.sin(th),
                    cy + (ry + 0.006) * math.cos(th), z))
    parts.append(ribbon('harness_bar', pts, 0.038, accent, 'accent', 'chest',
                        fu0=0.04, fu1=0.46, fv0=0.04, fv1=0.48))
    parts.append(rounded_box('harness_buckle', (0.070, 0.032, 0.055),
                             (0, torso_front_y(1.295, 0.0) + 0.012, 1.295),
                             accent, 'chest', 'accent', bevel=0.009, seg=2,
                             fu0=0.04, fu1=0.46, fv0=0.04, fv1=0.48))
    return parts


def build_gear(gear, accent):
    parts = []
    parts.append(tube('belt', [(0.925, 0.168, 0.119, 0, 0.002),
                                (0.955, 0.170, 0.121, 0, 0.002),
                                (0.980, 0.166, 0.117, 0, 0.002)],
                      22, 'gear', gear, {'hips': 1.0}, cap=False))
    parts.append(rounded_box('buckle', (0.060, 0.028, 0.050), (0, 0.122, 0.950),
                             gear, 'hips', 'detail', bevel=0.008, seg=2))
    for sx in (-1, 1):
        parts.append(rounded_box('pouch_%d' % sx, (0.075, 0.055, 0.105),
                                 (0.112 * sx, 0.115, 0.918), gear, 'hips',
                                 'gear', bevel=0.014, seg=3))
        parts.append(rounded_box('pouch_flap_%d' % sx, (0.072, 0.012, 0.040),
                                 (0.112 * sx, 0.145, 0.955), accent, 'hips',
                                 'accent', bevel=0.006, seg=2,
                                 fu0=0.04, fu1=0.46, fv0=0.04, fv1=0.48))
    parts.append(rounded_box('backpack', (0.220, 0.105, 0.285),
                             (0, -0.160, 1.295), gear, 'chest', 'gear',
                             bevel=0.024, seg=3))
    parts.append(rounded_box('backpack_lid', (0.200, 0.022, 0.095),
                             (0, -0.215, 1.380), gear, 'chest', 'gear',
                             bevel=0.010, seg=2))
    parts.append(rounded_box('backpack_sub', (0.185, 0.028, 0.085),
                             (0, -0.212, 1.225), gear, 'chest', 'gear',
                             bevel=0.010, seg=2))
    parts.append(rounded_box('backpack_trim', (0.160, 0.012, 0.018),
                             (0, -0.226, 1.335), accent, 'chest', 'accent',
                             bevel=0.004, seg=2,
                             fu0=0.04, fu1=0.46, fv0=0.04, fv1=0.48))
    # 完整绕肩背带：从前胸绕过肩顶连入背包顶部，不再断在肩上
    for sx in (-1, 1):
        pts = [
            (sx * 0.092, 0.112, 1.300),
            (sx * 0.096, 0.102, 1.385),
            (sx * 0.096, 0.062, 1.448),
            (sx * 0.095, 0.000, 1.466),
            (sx * 0.094, -0.068, 1.452),
            (sx * 0.092, -0.122, 1.405),
        ]
        parts.append(ribbon('pack_strap_' + ('L' if sx > 0 else 'R'), pts, 0.032,
                            gear, 'gear', 'chest'))
    # 双层厚立领，自然包住颈部根部；采样 gear 顶部纯皮革边角区，避开 MOLLE 与铆钉
    parts.append(tube('collar', [(1.465, 0.084, 0.080, 0, 0.002),
                                  (1.498, 0.082, 0.078, 0, 0.003),
                                  (1.528, 0.075, 0.072, 0, 0.004),
                                  (1.524, 0.066, 0.064, 0, 0.004)],
                      20, 'gear', gear, {'chest': 1.0}, cap=False,
                      fv0=0.82, fv1=0.95, fu0=0.06, fu1=0.94))
    return parts


def build_shoulder_patch(side, sx, accent):
    return rounded_box('patch_' + side, (0.026, 0.006, 0.055),
                       (0.255 * sx, 0.016, 1.360), accent, 'upper_arm.' + side,
                       'accent', bevel=0.004, seg=2)


def make_armature():
    bpy.ops.object.armature_add(enter_editmode=True, location=(0, 0, 0))
    arm = bpy.context.active_object
    arm.name = 'crew_rig'
    arm.data.name = 'crew_rig'
    eb = arm.data.edit_bones
    for b in list(eb):
        eb.remove(b)

    def add(name, head, tail, parent=None, deform=True):
        b = eb.new(name)
        b.head = head
        b.tail = tail
        b.use_deform = deform
        if parent:
            b.parent = eb[parent]
        return b

    add('root', (0, 0, 0), (0, 0, 0.1), None, False)
    add('hips', (0, 0, 0.90), (0, 0, 1.00), 'root')
    add('spine', (0, 0, 1.00), (0, 0, 1.22), 'hips')
    add('chest', (0, 0, 1.22), (0, 0, 1.48), 'spine')
    add('neck', (0, 0, 1.48), (0, 0, 1.54), 'chest')
    add('head', (0, 0, 1.54), (0, 0, 1.74), 'neck')
    for side, sx in (('L', 1.0), ('R', -1.0)):
        add('upper_arm.' + side, (0.18 * sx, 0, 1.44), (0.205 * sx, 0, 1.14), 'chest')
        add('forearm.' + side, (0.205 * sx, 0, 1.14), (0.215 * sx, 0, 0.86),
            'upper_arm.' + side)
        add('hand.' + side, (0.215 * sx, 0, 0.86), (0.215 * sx, 0, 0.76),
            'forearm.' + side)
        add('thigh.' + side, (0.095 * sx, 0, 0.94), (0.095 * sx, 0, 0.52), 'hips')
        add('shin.' + side, (0.095 * sx, 0, 0.52), (0.095 * sx, 0, 0.12),
            'thigh.' + side)
        add('foot.' + side, (0.095 * sx, 0, 0.12), (0.095 * sx, 0.18, 0.04),
            'shin.' + side)
    bpy.ops.object.mode_set(mode='OBJECT')
    return arm


ANIM_BONES = ['root', 'hips', 'spine', 'chest',
              'thigh.L', 'thigh.R', 'shin.L', 'shin.R', 'foot.L', 'foot.R',
              'upper_arm.L', 'upper_arm.R', 'forearm.L', 'forearm.R']


def key_pose(arm, frame, pose, locs=None):
    """写入单帧骨骼旋转与核心位移关键帧（hips/root 局部 Y 轴对应世界垂直 Z）。"""
    locs = locs or {}
    for bone in ANIM_BONES:
        pb = arm.pose.bones[bone]
        pb.rotation_mode = 'XYZ'
        pb.rotation_euler = pose.get(bone, (0.0, 0.0, 0.0))
        pb.keyframe_insert('rotation_euler', frame=frame)
        if bone in ('root', 'hips'):
            pb.location = locs.get(bone, (0.0, 0.0, 0.0))
            pb.keyframe_insert('location', frame=frame)


def make_actions(arm):
    bpy.context.scene.render.fps = 24
    arm.animation_data_create()

    idle = bpy.data.actions.new('idle')
    idle.use_fake_user = True
    arm.animation_data.action = idle
    key_pose(arm, 1, {})
    key_pose(arm, 48, {'chest': (0.0, 0.0, 0.0)})

    # 升级行走循环（25 帧 / 24fps）：增加骨盆上下起伏、盆胸反向扭转、自然屈肘与支撑腿伸直
    walk = bpy.data.actions.new('walk')
    walk.use_fake_user = True
    arm.animation_data.action = walk
    walk_f1 = {
        'hips': (0.0, 0.07, 0.0), 'spine': (-0.04, 0.0, 0.0), 'chest': (0.0, -0.14, 0.0),
        'thigh.L': (0.45, 0, 0), 'shin.L': (-0.04, 0, 0), 'foot.L': (0.08, 0, 0),
        'thigh.R': (-0.40, 0, 0), 'shin.R': (-0.52, 0, 0), 'foot.R': (0.20, 0, 0),
        'upper_arm.L': (-0.32, 0, 0), 'forearm.L': (0.14, 0, 0),
        'upper_arm.R': (0.32, 0, 0), 'forearm.R': (0.28, 0, 0),
    }
    key_pose(arm, 1, walk_f1, {'hips': (0.0, 0.0, 0.0)})
    key_pose(arm, 4, {
        'hips': (0.0, 0.04, 0.0), 'spine': (-0.05, 0.0, 0.0), 'chest': (0.0, -0.08, 0.0),
        'thigh.L': (0.24, 0, 0), 'shin.L': (-0.18, 0, 0), 'foot.L': (0.04, 0, 0),
        'thigh.R': (-0.22, 0, 0), 'shin.R': (-0.46, 0, 0), 'foot.R': (0.18, 0, 0),
        'upper_arm.L': (-0.18, 0, 0), 'forearm.L': (0.12, 0, 0),
        'upper_arm.R': (0.18, 0, 0), 'forearm.R': (0.20, 0, 0),
    }, {'hips': (0.0, -0.032, 0.0)})
    key_pose(arm, 7, {
        'hips': (0.0, 0.0, 0.0), 'spine': (-0.03, 0.0, 0.0), 'chest': (0.0, 0.0, 0.0),
        'thigh.L': (0.02, 0, 0), 'shin.L': (-0.02, 0, 0), 'foot.L': (0.02, 0, 0),
        'thigh.R': (0.10, 0, 0), 'shin.R': (-0.60, 0, 0), 'foot.R': (0.16, 0, 0),
        'upper_arm.L': (0.0, 0, 0), 'forearm.L': (0.12, 0, 0),
        'upper_arm.R': (0.0, 0, 0), 'forearm.R': (0.12, 0, 0),
    }, {'hips': (0.0, 0.012, 0.0)})
    key_pose(arm, 10, {
        'hips': (0.0, -0.04, 0.0), 'spine': (-0.04, 0.0, 0.0), 'chest': (0.0, 0.08, 0.0),
        'thigh.L': (-0.22, 0, 0), 'shin.L': (-0.10, 0, 0), 'foot.L': (0.12, 0, 0),
        'thigh.R': (0.34, 0, 0), 'shin.R': (-0.32, 0, 0), 'foot.R': (0.12, 0, 0),
        'upper_arm.L': (0.18, 0, 0), 'forearm.L': (0.20, 0, 0),
        'upper_arm.R': (-0.18, 0, 0), 'forearm.R': (0.12, 0, 0),
    }, {'hips': (0.0, 0.004, 0.0)})
    key_pose(arm, 13, {
        'hips': (0.0, -0.07, 0.0), 'spine': (-0.04, 0.0, 0.0), 'chest': (0.0, 0.14, 0.0),
        'thigh.L': (-0.40, 0, 0), 'shin.L': (-0.52, 0, 0), 'foot.L': (0.20, 0, 0),
        'thigh.R': (0.45, 0, 0), 'shin.R': (-0.04, 0, 0), 'foot.R': (0.08, 0, 0),
        'upper_arm.L': (0.32, 0, 0), 'forearm.L': (0.28, 0, 0),
        'upper_arm.R': (-0.32, 0, 0), 'forearm.R': (0.14, 0, 0),
    }, {'hips': (0.0, 0.0, 0.0)})
    key_pose(arm, 16, {
        'hips': (0.0, -0.04, 0.0), 'spine': (-0.05, 0.0, 0.0), 'chest': (0.0, 0.08, 0.0),
        'thigh.L': (-0.22, 0, 0), 'shin.L': (-0.46, 0, 0), 'foot.L': (0.18, 0, 0),
        'thigh.R': (0.24, 0, 0), 'shin.R': (-0.18, 0, 0), 'foot.R': (0.04, 0, 0),
        'upper_arm.L': (0.18, 0, 0), 'forearm.L': (0.20, 0, 0),
        'upper_arm.R': (-0.18, 0, 0), 'forearm.R': (0.12, 0, 0),
    }, {'hips': (0.0, -0.032, 0.0)})
    key_pose(arm, 19, {
        'hips': (0.0, 0.0, 0.0), 'spine': (-0.03, 0.0, 0.0), 'chest': (0.0, 0.0, 0.0),
        'thigh.L': (0.10, 0, 0), 'shin.L': (-0.60, 0, 0), 'foot.L': (0.16, 0, 0),
        'thigh.R': (0.02, 0, 0), 'shin.R': (-0.02, 0, 0), 'foot.R': (0.02, 0, 0),
        'upper_arm.L': (0.0, 0, 0), 'forearm.L': (0.12, 0, 0),
        'upper_arm.R': (0.0, 0, 0), 'forearm.R': (0.12, 0, 0),
    }, {'hips': (0.0, 0.012, 0.0)})
    key_pose(arm, 22, {
        'hips': (0.0, 0.04, 0.0), 'spine': (-0.04, 0.0, 0.0), 'chest': (0.0, -0.08, 0.0),
        'thigh.L': (0.34, 0, 0), 'shin.L': (-0.32, 0, 0), 'foot.L': (0.12, 0, 0),
        'thigh.R': (-0.22, 0, 0), 'shin.R': (-0.10, 0, 0), 'foot.R': (0.12, 0, 0),
        'upper_arm.L': (-0.18, 0, 0), 'forearm.L': (0.12, 0, 0),
        'upper_arm.R': (0.18, 0, 0), 'forearm.R': (0.20, 0, 0),
    }, {'hips': (0.0, 0.004, 0.0)})
    key_pose(arm, 25, walk_f1, {'hips': (0.0, 0.0, 0.0)})

    knife = bpy.data.actions.new('knife')
    knife.use_fake_user = True
    arm.animation_data.action = knife
    key_pose(arm, 1, {})
    key_pose(arm, 4, {
        'thigh.L': (0.14, 0, 0), 'thigh.R': (-0.14, 0, 0),
        'shin.L': (-0.10, 0, 0), 'shin.R': (-0.30, 0, 0),
        'upper_arm.R': (-0.95, 0, 0), 'forearm.R': (-0.55, 0, 0),
        'upper_arm.L': (0.18, 0, 0), 'forearm.L': (0.25, 0, 0),
    })
    key_pose(arm, 8, {
        'thigh.L': (0.25, 0, 0), 'thigh.R': (-0.25, 0, 0),
        'shin.L': (-0.06, 0, 0), 'shin.R': (-0.38, 0, 0),
        'upper_arm.R': (0.95, 0, 0), 'forearm.R': (-0.20, 0, 0),
        'upper_arm.L': (-0.25, 0, 0), 'forearm.L': (0.30, 0, 0),
    })
    key_pose(arm, 12, {
        'thigh.L': (0.22, 0, 0), 'thigh.R': (-0.22, 0, 0),
        'shin.L': (-0.08, 0, 0), 'shin.R': (-0.35, 0, 0),
        'upper_arm.R': (1.15, 0, 0), 'forearm.R': (-0.15, 0, 0),
        'upper_arm.L': (-0.20, 0, 0), 'forearm.L': (0.25, 0, 0),
    })
    key_pose(arm, 16, {})

    down = bpy.data.actions.new('down')
    down.use_fake_user = True
    arm.animation_data.action = down
    key_pose(arm, 1, {})
    key_pose(arm, 6, {
        'root': (0.55, 0, 0),
        'thigh.L': (0.18, 0, 0), 'thigh.R': (-0.18, 0, 0),
        'shin.L': (-0.25, 0, 0), 'shin.R': (-0.25, 0, 0),
        'upper_arm.L': (-0.35, 0, 0), 'upper_arm.R': (0.35, 0, 0),
        'forearm.L': (0.25, 0, 0), 'forearm.R': (0.25, 0, 0),
    })
    key_pose(arm, 14, {
        'root': (1.57, 0, 0),
        'thigh.L': (0.22, 0, 0), 'thigh.R': (-0.22, 0, 0),
        'shin.L': (-0.35, 0, 0), 'shin.R': (-0.35, 0, 0),
        'upper_arm.L': (-0.45, 0, 0), 'upper_arm.R': (0.45, 0, 0),
        'forearm.L': (0.30, 0, 0), 'forearm.R': (0.30, 0, 0),
    })
    key_pose(arm, 32, {
        'root': (1.57, 0, 0),
        'thigh.L': (0.22, 0, 0), 'thigh.R': (-0.22, 0, 0),
        'shin.L': (-0.35, 0, 0), 'shin.R': (-0.35, 0, 0),
        'upper_arm.L': (-0.45, 0, 0), 'upper_arm.R': (0.45, 0, 0),
        'forearm.L': (0.30, 0, 0), 'forearm.R': (0.30, 0, 0),
    })

    # 拖尸行走（25 帧循环）：hips 下沉 -0.08，spine/chest 前倾 +0.24 rad，双臂向后下方伸展拉拽
    drag_walk = bpy.data.actions.new('drag_walk')
    drag_walk.use_fake_user = True
    arm.animation_data.action = drag_walk
    dw_f1 = {
        'hips': (0.0, 0.05, 0.0), 'spine': (-0.11, 0.0, 0.0), 'chest': (-0.13, -0.08, 0.0),
        'thigh.L': (0.36, 0, 0.04), 'shin.L': (-0.22, 0, 0), 'foot.L': (0.14, 0, 0),
        'thigh.R': (-0.28, 0, -0.04), 'shin.R': (-0.54, 0, 0), 'foot.R': (0.20, 0, 0),
        'upper_arm.L': (-0.68, 0, 0.08), 'forearm.L': (0.26, 0, 0),
        'upper_arm.R': (-0.64, 0, -0.08), 'forearm.R': (0.24, 0, 0),
    }
    key_pose(arm, 1, dw_f1, {'hips': (0.0, -0.08, 0.0)})
    key_pose(arm, 7, {
        'hips': (0.0, 0.0, 0.0), 'spine': (-0.11, 0.0, 0.0), 'chest': (-0.13, 0.0, 0.0),
        'thigh.L': (0.08, 0, 0.04), 'shin.L': (-0.26, 0, 0), 'foot.L': (0.16, 0, 0),
        'thigh.R': (0.12, 0, -0.04), 'shin.R': (-0.62, 0, 0), 'foot.R': (0.18, 0, 0),
        'upper_arm.L': (-0.72, 0, 0.08), 'forearm.L': (0.28, 0, 0),
        'upper_arm.R': (-0.72, 0, -0.08), 'forearm.R': (0.28, 0, 0),
    }, {'hips': (0.0, -0.072, 0.0)})
    key_pose(arm, 13, {
        'hips': (0.0, -0.05, 0.0), 'spine': (-0.11, 0.0, 0.0), 'chest': (-0.13, 0.08, 0.0),
        'thigh.L': (-0.28, 0, 0.04), 'shin.L': (-0.54, 0, 0), 'foot.L': (0.20, 0, 0),
        'thigh.R': (0.36, 0, -0.04), 'shin.R': (-0.22, 0, 0), 'foot.R': (0.14, 0, 0),
        'upper_arm.L': (-0.64, 0, 0.08), 'forearm.L': (0.24, 0, 0),
        'upper_arm.R': (-0.68, 0, -0.08), 'forearm.R': (0.26, 0, 0),
    }, {'hips': (0.0, -0.08, 0.0)})
    key_pose(arm, 19, {
        'hips': (0.0, 0.0, 0.0), 'spine': (-0.11, 0.0, 0.0), 'chest': (-0.13, 0.0, 0.0),
        'thigh.L': (0.12, 0, 0.04), 'shin.L': (-0.62, 0, 0), 'foot.L': (0.18, 0, 0),
        'thigh.R': (0.08, 0, -0.04), 'shin.R': (-0.26, 0, 0), 'foot.R': (0.16, 0, 0),
        'upper_arm.L': (-0.72, 0, 0.08), 'forearm.L': (0.28, 0, 0),
        'upper_arm.R': (-0.72, 0, -0.08), 'forearm.R': (0.28, 0, 0),
    }, {'hips': (0.0, -0.072, 0.0)})
    key_pose(arm, 25, dw_f1, {'hips': (0.0, -0.08, 0.0)})

    # 拖尸待机（25 帧循环）：微蹲前倾 + 双臂向后下方伸出抓持微呼吸
    drag_idle = bpy.data.actions.new('drag_idle')
    drag_idle.use_fake_user = True
    arm.animation_data.action = drag_idle
    di_f1 = {
        'hips': (0.0, 0.0, 0.0), 'spine': (-0.10, 0.0, 0.0), 'chest': (-0.12, 0.0, 0.0),
        'thigh.L': (0.16, 0, 0.04), 'shin.L': (-0.34, 0, 0), 'foot.L': (0.18, 0, 0),
        'thigh.R': (0.16, 0, -0.04), 'shin.R': (-0.34, 0, 0), 'foot.R': (0.18, 0, 0),
        'upper_arm.L': (-0.66, 0, 0.08), 'forearm.L': (0.24, 0, 0),
        'upper_arm.R': (-0.66, 0, -0.08), 'forearm.R': (0.24, 0, 0),
    }
    key_pose(arm, 1, di_f1, {'hips': (0.0, -0.076, 0.0)})
    key_pose(arm, 13, {
        'hips': (0.0, 0.0, 0.0), 'spine': (-0.11, 0.0, 0.0), 'chest': (-0.14, 0.0, 0.0),
        'thigh.L': (0.18, 0, 0.04), 'shin.L': (-0.38, 0, 0), 'foot.L': (0.20, 0, 0),
        'thigh.R': (0.18, 0, -0.04), 'shin.R': (-0.38, 0, 0), 'foot.R': (0.20, 0, 0),
        'upper_arm.L': (-0.70, 0, 0.08), 'forearm.L': (0.28, 0, 0),
        'upper_arm.R': (-0.70, 0, -0.08), 'forearm.R': (0.28, 0, 0),
    }, {'hips': (0.0, -0.082, 0.0)})
    key_pose(arm, 25, di_f1, {'hips': (0.0, -0.076, 0.0)})

    # 被拖尸体姿态（25 帧循环）：仰卧平躺地面，双臂自然垂放体侧，双腿随拖行轻微交替微颤
    dragged = bpy.data.actions.new('dragged')
    dragged.use_fake_user = True
    arm.animation_data.action = dragged
    dg_f1 = {
        'root': (1.57, 0.0, 0.0),
        'hips': (0.0, 0.0, 0.0), 'spine': (-0.04, 0.0, 0.0), 'chest': (-0.04, 0.0, 0.0),
        'thigh.L': (0.06, 0, 0.04), 'shin.L': (-0.10, 0, 0), 'foot.L': (0.12, 0, 0),
        'thigh.R': (0.12, 0, -0.04), 'shin.R': (-0.18, 0, 0), 'foot.R': (0.20, 0, 0),
        'upper_arm.L': (-0.08, 0, 0.16), 'forearm.L': (0.14, 0, 0),
        'upper_arm.R': (-0.08, 0, -0.16), 'forearm.R': (0.14, 0, 0),
    }
    key_pose(arm, 1, dg_f1, {'root': (0.0, 0.14, 0.0)})
    key_pose(arm, 7, {
        'root': (1.57, 0.0, 0.0),
        'hips': (0.0, 0.02, 0.0), 'spine': (-0.04, 0.0, 0.0), 'chest': (-0.04, -0.02, 0.0),
        'thigh.L': (0.09, 0, 0.05), 'shin.L': (-0.14, 0, 0), 'foot.L': (0.16, 0, 0),
        'thigh.R': (0.09, 0, -0.05), 'shin.R': (-0.14, 0, 0), 'foot.R': (0.16, 0, 0),
        'upper_arm.L': (-0.10, 0, 0.18), 'forearm.L': (0.16, 0, 0),
        'upper_arm.R': (-0.06, 0, -0.15), 'forearm.R': (0.12, 0, 0),
    }, {'root': (0.0, 0.14, 0.0)})
    key_pose(arm, 13, {
        'root': (1.57, 0.0, 0.0),
        'hips': (0.0, 0.0, 0.0), 'spine': (-0.04, 0.0, 0.0), 'chest': (-0.04, 0.0, 0.0),
        'thigh.L': (0.12, 0, 0.04), 'shin.L': (-0.18, 0, 0), 'foot.L': (0.20, 0, 0),
        'thigh.R': (0.06, 0, -0.04), 'shin.R': (-0.10, 0, 0), 'foot.R': (0.12, 0, 0),
        'upper_arm.L': (-0.08, 0, 0.16), 'forearm.L': (0.14, 0, 0),
        'upper_arm.R': (-0.08, 0, -0.16), 'forearm.R': (0.14, 0, 0),
    }, {'root': (0.0, 0.14, 0.0)})
    key_pose(arm, 19, {
        'root': (1.57, 0.0, 0.0),
        'hips': (0.0, -0.02, 0.0), 'spine': (-0.04, 0.0, 0.0), 'chest': (-0.04, 0.02, 0.0),
        'thigh.L': (0.09, 0, 0.03), 'shin.L': (-0.14, 0, 0), 'foot.L': (0.16, 0, 0),
        'thigh.R': (0.09, 0, -0.03), 'shin.R': (-0.14, 0, 0), 'foot.R': (0.16, 0, 0),
        'upper_arm.L': (-0.06, 0, 0.15), 'forearm.L': (0.12, 0, 0),
        'upper_arm.R': (-0.10, 0, -0.18), 'forearm.R': (0.16, 0, 0),
    }, {'root': (0.0, 0.14, 0.0)})
    key_pose(arm, 25, dg_f1, {'root': (0.0, 0.14, 0.0)})

    arm.animation_data.action = None
    # idle 放最后（最顶层 NLA 轨），保证第 1 帧默认评价姿态为站立（height≈1.766）而非躺地
    for act in (walk, knife, down, drag_walk, drag_idle, dragged, idle):
        track = arm.animation_data.nla_tracks.new()
        track.name = act.name
        strip = track.strips.new(act.name, 1, act)
        strip.name = act.name
    bpy.context.view_layer.update()
    return idle, walk, knife, down, drag_walk, drag_idle, dragged


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = 'METRIC'
    bpy.context.scene.unit_settings.scale_length = 1.0

    orm_path = os.path.join(CREW_TEX, 'crew-body_orm.png')
    suit = material('crew_suit', os.path.join(CREW_TEX, 'crew-body_albedo.png'),
                    os.path.join(CREW_TEX, 'crew-body_normal.png'), orm_path,
                    metallic=1.0, rough=1.0)
    accent = material('crew_accent', os.path.join(CREW_TEX, 'crew-body_albedo.png'),
                      os.path.join(CREW_TEX, 'crew-body_normal.png'), orm_path,
                      metallic=1.0, rough=1.0)
    gear = material('crew_gear', os.path.join(CREW_TEX, 'crew-body_albedo.png'),
                    os.path.join(CREW_TEX, 'crew-body_normal.png'), orm_path,
                    metallic=1.0, rough=1.0)
    skin = material('crew_skin', os.path.join(CREW_TEX, 'crew-body_albedo.png'),
                    os.path.join(CREW_TEX, 'crew-body_normal.png'), orm_path,
                    metallic=1.0, rough=1.0)
    face = material('crew_face', os.path.join(CREW_TEX, 'crew-face_albedo.png'),
                    os.path.join(CREW_TEX, 'crew-face_normal.png'),
                    metallic=0.0, rough=0.64)
    hair = material('crew_hair', os.path.join(CREW_TEX, 'crew-hair_albedo.png'),
                    os.path.join(CREW_TEX, 'crew-hair_normal.png'),
                    metallic=0.0, rough=0.92, spec=0.14)

    parts = [build_torso(suit), build_neck(skin)]
    parts.append(tube('pelvis', [(0.795, 0.085, 0.070, 0, 0.0),
                                  (0.840, 0.110, 0.085, 0, 0.002),
                                  (0.880, 0.135, 0.098, 0, 0.002),
                                  (0.920, 0.150, 0.103, 0, 0.002)],
                      24, 'torso', suit, {'hips': 1.0}, cap=True,
                      fv0=0.0, fv1=0.10))
    parts.append(build_head(skin, face))
    parts.append(build_hair(hair))
    parts.append(build_fringe(hair))
    for side, sx in (('L', 1.0), ('R', -1.0)):
        parts += build_arm(side, sx, suit, gear)
        parts += build_leg(side, sx, suit, gear, accent)
    parts += build_harness(accent)
    parts += build_gear(gear, accent)

    deselect()
    for ob in parts:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    body = bpy.context.active_object
    body.name = 'crew_body'
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')

    arm = make_armature()
    body.parent = arm
    mod = body.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm
    mod.use_vertex_groups = True

    make_actions(arm)

    deps = bpy.context.evaluated_depsgraph_get()
    me = body.evaluated_get(deps).to_mesh()
    me.calc_loop_triangles()
    tris = len(me.loop_triangles)
    lo, hi = 1e9, -1e9
    for v in me.vertices:
        w = body.matrix_world @ v.co
        lo = min(lo, w.z)
        hi = max(hi, w.z)
    deform_bones = len([b for b in arm.data.bones if b.use_deform])
    print('CREW_RIGGED tris=%d height=%.3f bones=%d actions=%s' % (
        tris, hi - lo, deform_bones,
        ','.join(sorted(a.name for a in bpy.data.actions))), flush=True)
    print('CREW_MATERIALS %s' % ','.join(m.name for m in body.data.materials), flush=True)

    os.makedirs(MODELS, exist_ok=True)
    os.makedirs(EXPORTS, exist_ok=True)
    blend_path = os.path.join(MODELS, ASSET_ID + '.blend')
    glb_path = os.path.join(EXPORTS, ASSET_ID + '.glb')
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format='GLB',
        export_apply=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_extras=True,
        export_cameras=False,
        export_lights=False,
        export_animations=True,
        export_animation_mode='NLA_TRACKS',
        export_nla_strips=True,
        export_frame_range=False,
        export_anim_slide_to_zero=True,
        export_force_sampling=True,
        export_anim_single_armature=True,
    )
    print('CREW_RIGGED_OUT %s %s' % (blend_path, glb_path), flush=True)


if __name__ == '__main__':
    build()

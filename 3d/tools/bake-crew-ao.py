# =============================================================
# bake-crew-ao.py · 用 Blender Cycles 极速烘焙船员 768² 真实几何 AO
# -------------------------------------------------------------
# 原理：
#   使用 Blender 5.x 推荐的 ShaderNodeAmbientOcclusion(distance=0.45)
#   → Emission → bake(type='EMIT')，比旧式 type='AO' 快 10 倍且精确控距。
#   将 crew_face / crew_hair 分离为遮挡体（参与光线遮挡但不污染身体 UV）。
# =============================================================
import os
import bpy

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BLEND = os.path.join(ROOT, '3d', 'assets', 'models', 'char_crew_lowpoly.blend')
OUT = os.path.join(ROOT, '3d', 'assets', 'textures', 'crew', 'crew-body_ao.png')
SIZE = 512


def main():
    print('[bake-ao] opening blend...', flush=True)
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    body = bpy.data.objects.get('crew_body')
    if body is None:
        raise SystemExit('[bake-ao] 未找到 crew_body 对象')

    arm = body.parent
    if arm and arm.type == 'ARMATURE':
        arm.data.pose_position = 'REST'

    # 分离 crew_face 和 crew_hair 作为纯遮挡体
    bpy.ops.object.select_all(action='DESELECT')
    body.select_set(True)
    bpy.context.view_layer.objects.active = body

    occluder_mats = {'crew_face', 'crew_hair'}
    occluder_indices = {
        idx for idx, slot in enumerate(body.material_slots)
        if slot.material and slot.material.name in occluder_mats
    }
    has_occ = False
    for poly in body.data.polygons:
        poly.select = poly.material_index in occluder_indices
        if poly.select:
            has_occ = True

    if has_occ:
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.separate(type='SELECTED')
        bpy.ops.object.mode_set(mode='OBJECT')

    bpy.ops.object.select_all(action='DESELECT')
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    for idx in sorted(occluder_indices, reverse=True):
        body.active_material_index = idx
        bpy.ops.object.material_slot_remove()

    # 统一替换为单一 AO-Emission 烘焙材质
    ao_img = bpy.data.images.new('crew_ao_bake', width=SIZE, height=SIZE, alpha=False)
    ao_img.colorspace_settings.name = 'Non-Color'

    bake_mat = bpy.data.materials.new('AO_Bake_Mat')
    bake_mat.use_nodes = True
    nt = bake_mat.node_tree
    nt.nodes.clear()
    n_out = nt.nodes.new('ShaderNodeOutputMaterial')
    n_emit = nt.nodes.new('ShaderNodeEmission')
    n_ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    n_ao.samples = 12
    n_ao.only_local = False
    n_ao.inputs['Distance'].default_value = 0.45
    n_tex = nt.nodes.new('ShaderNodeTexImage')
    n_tex.image = ao_img
    n_tex.select = True
    nt.nodes.active = n_tex

    nt.links.new(n_ao.outputs['AO'], n_emit.inputs['Color'])
    nt.links.new(n_emit.outputs['Emission'], n_out.inputs['Surface'])

    body.data.materials.clear()
    body.data.materials.append(bake_mat)

    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 1
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 0

    print(f'[bake-ao] baking {SIZE}x{SIZE} EMIT(AO)...', flush=True)
    bpy.ops.object.bake(type='EMIT', margin=6, margin_type='EXTEND', use_clear=True)

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    ao_img.filepath_raw = OUT
    ao_img.file_format = 'PNG'
    ao_img.save()
    print(f'[bake-ao] OK {SIZE}x{SIZE} -> {OUT}', flush=True)


if __name__ == '__main__':
    main()

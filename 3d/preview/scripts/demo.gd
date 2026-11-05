extends Node3D

## 启航路 3D 版 · 任务交互方案对比演示
## ---------------------------------------------------------------
## 这不是正式玩法，是给用户做 A/B 对比的**实机录屏**：
##   方案 A：任务面板与端口都是 3D 物体，镜头推近后用射线点选
##   方案 B：镜头同样推近，但交互层是 Control（2D UI），底图仍是那张任务面板
## 脚本以一个「真实玩家」的节奏操作：走位 → 按 E → 接线 → 完成 → 退出。
## 录制：godot --path 3d/preview --resolution 1600x900 --write-movie out.avi --fixed-fps 30 res://scenes/demo.tscn

const MapBuilderScript := preload("res://scripts/map_builder.gd")
const PlayerScript := preload("res://scripts/player.gd")

const PANEL_TEX := "res://assets/textures/panel-task.png"
const PANEL_POS := Vector3(5.0, 0.0, 50.5)
const PORT_COLORS := [Color("#00E5B0"), Color("#F0C674"), Color("#E0574F"), Color("#73A7FF")]
const PORT_ROWS := [-0.55, -0.18, 0.19, 0.56]

var builder
var player: CharacterBody3D
var cam: Camera3D
var panel: Node3D
var wire_nodes: Array = []

var port_nodes: Array = []      # MeshInstance3D
var port_bodies: Array = []     # StaticBody3D
var port_colors: Array = []     # Color
var selected := -1
var links: Array = []           # [[left_idx, right_idx], ...]

var ui_layer: CanvasLayer
var ui_panel: Panel
var ui_left: Array = []
var ui_right: Array = []
var ui_lines: Array = []
var ui_title: Label
var ui_step: Label
var ui_sel := -1

var hud_layer: CanvasLayer
var caption_box: Control
var caption_title: Label
var caption_sub: Label
var reticle: Control
var hint: Label

var mode := ""                  # "" / "A" / "B"
var font: SystemFont


class Reticle extends Control:
	var col := Color(1, 1, 1, 0.92)
	func _draw() -> void:
		draw_arc(Vector2.ZERO, 10.0, 0.0, TAU, 28, col, 1.6, true)
		draw_line(Vector2(-17, 0), Vector2(-7, 0), col, 1.6, true)
		draw_line(Vector2(7, 0), Vector2(17, 0), col, 1.6, true)
		draw_line(Vector2(0, -17), Vector2(0, -7), col, 1.6, true)
		draw_line(Vector2(0, 7), Vector2(0, 17), col, 1.6, true)


func _ready() -> void:
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE

	font = SystemFont.new()
	font.font_names = PackedStringArray(["Microsoft YaHei", "Noto Sans CJK SC", "SimHei"])

	builder = MapBuilderScript.new()
	add_child(builder)
	builder.build()
	_add_floor_collision()

	player = PlayerScript.new()
	add_child(player)
	player.global_position = Vector3(15.4, 0.05, 50.5)
	player.rotation.y = PI * 0.5          # 面朝 -X，正对面板
	cam = player.camera
	cam.rotation.x = -0.03
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE

	_build_panel()
	_build_hud()
	_build_ui()

	await get_tree().process_frame
	await _run_demo()
	get_tree().quit()


# ---------------------------------------------------------------- 场景

func _add_floor_collision() -> void:
	var body := StaticBody3D.new()
	var collision := CollisionShape3D.new()
	var shape := BoxShape3D.new()
	shape.size = Vector3(120.0, 1.0, 120.0)
	collision.shape = shape
	body.position = Vector3(49.0, -0.5, 47.0)
	body.add_child(collision)
	add_child(body)


func _plain_mat(c: Color, rough: float) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.roughness = rough
	m.metallic = 0.35
	return m


func _build_panel() -> void:
	panel = Node3D.new()
	panel.position = PANEL_POS
	panel.rotation.y = PI * 0.5
	add_child(panel)

	var base := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = Vector3(2.7, 0.9, 0.45)
	base.mesh = bm
	base.position = Vector3(0, 0.45, -0.06)
	base.material_override = _plain_mat(Color(0.09, 0.11, 0.15), 0.62)
	panel.add_child(base)

	var face := MeshInstance3D.new()
	var qm := QuadMesh.new()
	qm.size = Vector2(2.4, 1.8)
	face.mesh = qm
	face.position = Vector3(0, 1.62, 0.035)
	var mat := StandardMaterial3D.new()
	mat.albedo_texture = load(PANEL_TEX)
	mat.roughness = 0.52
	mat.metallic = 0.28
	mat.emission_enabled = true
	mat.emission_texture = mat.albedo_texture
	mat.emission_energy_multiplier = 0.35
	face.material_override = mat
	panel.add_child(face)

	# 边框
	for spec in [[Vector3(0, 2.58, 0.02), Vector3(2.6, 0.08, 0.08)],
			[Vector3(0, 0.66, 0.02), Vector3(2.6, 0.08, 0.08)],
			[Vector3(-1.24, 1.62, 0.02), Vector3(0.08, 1.98, 0.08)],
			[Vector3(1.24, 1.62, 0.02), Vector3(0.08, 1.98, 0.08)]]:
		var bar := MeshInstance3D.new()
		var box := BoxMesh.new()
		box.size = spec[1]
		bar.mesh = box
		bar.position = spec[0]
		bar.material_override = _plain_mat(Color(0.12, 0.15, 0.20), 0.45)
		panel.add_child(bar)

	var key := OmniLight3D.new()
	key.position = Vector3(0.9, 2.2, 0.9)
	key.light_energy = 2.6
	key.omni_range = 6.5
	key.light_color = Color(0.86, 0.92, 1.0)
	panel.add_child(key)

	for side in ["L", "R"]:
		for i in 4:
			var px := -0.86 if side == "L" else 0.86
			var p := MeshInstance3D.new()
			var pb := BoxMesh.new()
			pb.size = Vector3(0.19, 0.19, 0.07)
			p.mesh = pb
			p.position = Vector3(px, 1.62 + PORT_ROWS[i], 0.10)
			var pm := StandardMaterial3D.new()
			pm.albedo_color = PORT_COLORS[i].darkened(0.45)
			pm.emission_enabled = true
			pm.emission = PORT_COLORS[i]
			pm.emission_energy_multiplier = 0.55
			pm.roughness = 0.35
			p.material_override = pm
			panel.add_child(p)

			var body := StaticBody3D.new()
			body.collision_layer = 2
			body.collision_mask = 0
			body.position = p.position
			body.set_meta("side", side)
			body.set_meta("idx", i)
			var cs := CollisionShape3D.new()
			var sh := BoxShape3D.new()
			sh.size = Vector3(0.26, 0.26, 0.16)
			cs.shape = sh
			body.add_child(cs)
			panel.add_child(body)

			port_nodes.append(p)
			port_bodies.append(body)
			port_colors.append(PORT_COLORS[i])


# ---------------------------------------------------------------- HUD / UI

func _label(text: String, size: int, col: Color) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_override("font", font)
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", col)
	l.add_theme_color_override("font_outline_color", Color(0, 0, 0, 0.9))
	l.add_theme_constant_override("outline_size", 5)
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return l


func _build_hud() -> void:
	var vs := get_viewport().get_visible_rect().size
	var layer := CanvasLayer.new()
	layer.layer = 5
	add_child(layer)
	hud_layer = layer

	var title := _label("启航路 3D 版", 20, Color(1.0, 0.86, 0.52))
	title.position = Vector2(20, 14)
	layer.add_child(title)

	var tag := _label("任务交互对比 · 实机操作", 14, Color(0.72, 0.80, 0.90))
	tag.position = Vector2(20, 44)
	layer.add_child(tag)

	hint = _label("W 前进 · 鼠标转视角 · E 开始任务", 13, Color(0.66, 0.74, 0.84))
	hint.position = Vector2(20, vs.y - 46)
	layer.add_child(hint)

	reticle = Reticle.new()
	reticle.mouse_filter = Control.MOUSE_FILTER_IGNORE
	reticle.visible = false
	layer.add_child(reticle)

	caption_box = Control.new()
	caption_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	caption_box.modulate = Color(1, 1, 1, 0)
	layer.add_child(caption_box)
	var band := ColorRect.new()
	band.color = Color(0.02, 0.03, 0.05, 0.84)
	band.position = Vector2(0, vs.y - 168)
	band.size = Vector2(vs.x, 168)
	band.mouse_filter = Control.MOUSE_FILTER_IGNORE
	caption_box.add_child(band)
	caption_title = _label("", 30, Color(1.0, 0.88, 0.58))
	caption_title.position = Vector2(56, vs.y - 148)
	caption_box.add_child(caption_title)
	caption_sub = _label("", 17, Color(0.80, 0.86, 0.94))
	caption_sub.position = Vector2(58, vs.y - 98)
	caption_sub.size = Vector2(vs.x - 116, 76)
	caption_sub.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	caption_box.add_child(caption_sub)


func _build_ui() -> void:
	var vs := get_viewport().get_visible_rect().size
	ui_layer = CanvasLayer.new()
	ui_layer.layer = 10
	add_child(ui_layer)

	var pw := vs.x * 0.72
	var ph := vs.y * 0.72
	ui_panel = Panel.new()
	ui_panel.position = Vector2((vs.x - pw) * 0.5, (vs.y - ph) * 0.5)
	ui_panel.size = Vector2(pw, ph)
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.045, 0.055, 0.075, 0.92)
	sb.border_color = Color(0.165, 0.196, 0.251)
	sb.set_border_width_all(1)
	sb.set_corner_radius_all(14)
	ui_panel.add_theme_stylebox_override("panel", sb)
	ui_panel.visible = false
	ui_layer.add_child(ui_panel)

	# 底图就是那张任务面板 —— 方案 B 是"在图上操作"，不是另开一个窗口
	var bg := TextureRect.new()
	bg.texture = load(PANEL_TEX)
	bg.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	bg.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	bg.position = Vector2.ZERO
	bg.size = Vector2(pw, ph)
	bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	bg.modulate = Color(1, 1, 1, 0.55)
	ui_panel.add_child(bg)

	var dim := ColorRect.new()
	dim.color = Color(0.03, 0.045, 0.07, 0.45)
	dim.position = Vector2.ZERO
	dim.size = Vector2(pw, ph)
	dim.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ui_panel.add_child(dim)

	var head := ColorRect.new()
	head.color = Color(0.10, 0.12, 0.16)
	head.position = Vector2(0, 0)
	head.size = Vector2(pw, 54)
	head.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ui_panel.add_child(head)

	ui_title = _label("电路维修", 22, Color(1.0, 0.86, 0.52))
	ui_title.position = Vector2(22, 14)
	ui_panel.add_child(ui_title)

	ui_step = _label("0 / 4", 16, Color(0.72, 0.80, 0.90))
	ui_step.position = Vector2(pw - 96, 17)
	ui_panel.add_child(ui_step)

	var tip := _label("左端 → 右端，颜色要一一对上", 15, Color(0.68, 0.76, 0.86))
	tip.position = Vector2(24, 74)
	ui_panel.add_child(tip)

	var top := 150.0
	var gap := (ph - top - 90.0) / 4.0
	for i in 4:
		var l := _mk_btn(PORT_COLORS[i], "L", i)
		l.position = Vector2(72, top + i * gap)
		ui_panel.add_child(l)
		ui_left.append(l)

		var r := _mk_btn(PORT_COLORS[i], "R", i)
		r.position = Vector2(pw - 72 - 84, top + i * gap)
		ui_panel.add_child(r)
		ui_right.append(r)

	# 右侧乱序，避免"左右一一对齐"太简单
	var order := [2, 0, 3, 1]
	for k in 4:
		ui_right[k].set_meta("color_idx", order[k])


func _mk_btn(c: Color, side: String, idx: int) -> Button:
	var b := Button.new()
	b.custom_minimum_size = Vector2(84, 40)
	b.size = Vector2(84, 40)
	b.focus_mode = Control.FOCUS_NONE
	var n := StyleBoxFlat.new()
	n.bg_color = c.darkened(0.62)
	n.border_color = Color(0.20, 0.24, 0.30)
	n.set_border_width_all(1)
	n.set_corner_radius_all(9)
	b.add_theme_stylebox_override("normal", n)
	b.add_theme_stylebox_override("hover", n)
	var p := StyleBoxFlat.new()
	p.bg_color = c.darkened(0.30)
	p.border_color = c
	p.set_border_width_all(2)
	p.set_corner_radius_all(9)
	b.add_theme_stylebox_override("pressed", p)
	var inner := ColorRect.new()
	inner.color = c
	inner.position = Vector2(10, 12)
	inner.size = Vector2(64, 16)
	inner.mouse_filter = Control.MOUSE_FILTER_IGNORE
	b.add_child(inner)
	b.set_meta("side", side)
	b.set_meta("idx", idx)
	b.pressed.connect(func() -> void: _pick_ui(b))
	return b


# ---------------------------------------------------------------- 演示流程

func wait(t: float) -> void:
	await get_tree().create_timer(t).timeout


func caption(title_text: String, sub_text: String, dur: float) -> void:
	caption_title.text = title_text
	caption_sub.text = sub_text
	var tw := create_tween()
	tw.tween_property(caption_box, "modulate:a", 1.0, 0.28)
	await wait(dur)
	var tw2 := create_tween()
	tw2.tween_property(caption_box, "modulate:a", 0.0, 0.30)
	await wait(0.32)


func _hold_w(on: bool) -> void:
	var ev := InputEventKey.new()
	ev.physical_keycode = KEY_W
	ev.pressed = on
	Input.parse_input_event(ev)


func _run_demo() -> void:
	await caption("启航路 3D 版 · 任务交互对比",
		"同一段船内实机：走到配电盘，按 E，接线。先看方案 A，再看方案 B。", 4.2)

	hint.text = "W 前进"
	_hold_w(true)
	await wait(1.55)
	_hold_w(false)
	await wait(0.2)
	player.set_physics_process(false)
	player.velocity = Vector3.ZERO
	await wait(0.2)

	# ---- 方案 A ----
	await caption("方案 A · 世界内 3D 平面",
		"面板、端口、连线都是 3D 物体；镜头推近后靠射线点选。", 3.4)
	await _focus(Vector3(7.1, 0.05, 50.5), 1.0)
	mode = "A"
	reticle.visible = true
	hint.text = "准星对准端口，左键点选"
	await wait(0.5)
	await _solve_a()
	await wait(1.0)
	reticle.visible = false
	mode = ""
	await _unfocus()
	hint.text = ""

	# ---- 方案 B ----
	_reset_panel()
	await caption("方案 B · 相机推近 + Control 层",
		"镜头同样推近，但交互层是 2D 控件；底图仍是那张任务面板。", 3.4)
	await _focus(Vector3(7.7, 0.05, 50.5), 0.9)
	mode = "B"
	ui_panel.visible = true
	ui_panel.modulate = Color(1, 1, 1, 0)
	var tw := create_tween()
	tw.tween_property(ui_panel, "modulate:a", 1.0, 0.35)
	await wait(0.8)
	await _solve_b()
	await wait(1.1)
	var tw2 := create_tween()
	tw2.tween_property(ui_panel, "modulate:a", 0.0, 0.3)
	await wait(0.35)
	ui_panel.visible = false
	mode = ""
	await _unfocus()

	await caption("对比结论",
		"A｜世界内 3D 平面：空间一致、深度与遮挡真实；但控件与文字都是 3D 物体，精细点选难、近看会糊。\n" +
		"B｜相机推近 + Control 层：控件清晰、可复用现有小游戏布局；但遮罩是 2D 层，和场景是视觉贴合而非物理贴合。",
		5.4)


func _focus(target: Vector3, dur: float) -> void:
	var tw := create_tween()
	tw.set_parallel(true)
	tw.tween_property(player, "global_position", target, dur).set_trans(Tween.TRANS_SINE)
	tw.tween_property(player, "rotation:y", PI * 0.5, dur).set_trans(Tween.TRANS_SINE)
	tw.tween_property(cam, "rotation:x", -0.06, dur).set_trans(Tween.TRANS_SINE)
	await tw.finished
	await wait(0.15)


func _unfocus() -> void:
	var tw := create_tween()
	tw.set_parallel(true)
	tw.tween_property(player, "global_position", Vector3(9.6, 0.05, 50.5), 0.7).set_trans(Tween.TRANS_SINE)
	tw.tween_property(cam, "rotation:x", -0.03, 0.7)
	await tw.finished


# ---------------------------------------------------------------- 方案 A：3D 点选

func _screen_of(node: Node3D) -> Vector2:
	return cam.unproject_position(node.global_position)


func _pick_at(pos: Vector2) -> void:
	var from := cam.project_ray_origin(pos)
	var to := from + cam.project_ray_normal(pos) * 8.0
	var q := PhysicsRayQueryParameters3D.create(from, to, 2)
	var hit := get_world_3d().direct_space_state.intersect_ray(q)
	if hit.is_empty():
		return
	var body: Node = hit.get("collider")
	if body == null:
		return
	var side := String(body.get_meta("side", ""))
	var idx := int(body.get_meta("idx", -1))
	if idx < 0:
		return
	_pick_port(side, idx)


func _pick_port(side: String, idx: int) -> void:
	if side == "L":
		if selected >= 0:
			_dim_port(selected, false)
		selected = idx
		_dim_port(idx, true)
		return
	if selected < 0:
		return
	if idx == selected:
		_add_link(selected, idx)
	else:
		_flash_port(selected, false)
		_flash_port(idx, false)
		selected = -1


func _dim_port(idx: int, on: bool) -> void:
	var m: StandardMaterial3D = port_nodes[idx].material_override
	m.emission_energy_multiplier = 1.8 if on else 0.55


func _flash_port(idx: int, ok: bool) -> void:
	var m: StandardMaterial3D = port_nodes[idx].material_override
	var tw := create_tween()
	m.emission = Color(0.9, 0.9, 0.9) if not ok else PORT_COLORS[idx]
	tw.tween_property(m, "emission_energy_multiplier", 2.4, 0.08)
	tw.tween_property(m, "emission_energy_multiplier", 0.55, 0.25)


func _add_link(l: int, r: int) -> void:
	links.append([l, r])
	selected = -1
	_dim_port(l, false)
	_flash_port(l, true)
	_flash_port(r, true)
	_redraw_wires()
	if links.size() >= 4:
		await wait(0.6)
		_banner_3d("接线完成")


func _redraw_wires() -> void:
	for w in wire_nodes:
		w.queue_free()
	wire_nodes.clear()
	for pair in links:
		var a: Vector3 = port_nodes[pair[0]].position + Vector3(0.10, 0, 0.02)
		var b: Vector3 = port_nodes[4 + pair[1]].position + Vector3(-0.10, 0, 0.02)
		var rod := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = Vector3(0.045, 0.045, a.distance_to(b))
		rod.mesh = bm
		var mat := StandardMaterial3D.new()
		mat.albedo_color = PORT_COLORS[pair[0]]
		mat.emission_enabled = true
		mat.emission = PORT_COLORS[pair[0]]
		mat.emission_energy_multiplier = 1.1
		mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		rod.material_override = mat
		panel.add_child(rod)
		rod.position = (a + b) * 0.5
		rod.look_at(panel.to_global(b), Vector3.UP)
		wire_nodes.append(rod)


func _reset_panel() -> void:
	for w in wire_nodes:
		w.queue_free()
	wire_nodes.clear()
	links.clear()
	selected = -1
	for p in port_nodes:
		var m: StandardMaterial3D = p.material_override
		m.emission = PORT_COLORS[int((port_nodes.find(p)) % 4)]
		m.emission_energy_multiplier = 0.55


func _banner_3d(text: String) -> void:
	var vs := get_viewport().get_visible_rect().size
	var l := _label(text, 26, Color(0.4, 1.0, 0.75))
	l.position = Vector2(vs.x * 0.5 - 160, vs.y * 0.42)
	l.size = Vector2(320, 40)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	hud_layer.add_child(l)
	var tw := create_tween()
	tw.tween_property(l, "modulate:a", 0.0, 0.9).set_delay(0.7)
	await tw.finished
	l.queue_free()


func _solve_a() -> void:
	for i in 4:
		var l: Node3D = port_nodes[i]
		await _move_reticle(_screen_of(l), 0.42)
		_pick_at(_screen_of(l))
		await wait(0.34)
		var r: Node3D = port_nodes[4 + i]
		await _move_reticle(_screen_of(r), 0.42)
		_pick_at(_screen_of(r))
		await wait(0.42)


func _move_reticle(to: Vector2, dur: float) -> void:
	var tw := create_tween()
	tw.tween_property(reticle, "position", to, dur).set_trans(Tween.TRANS_SINE)
	await tw.finished


# ---------------------------------------------------------------- 方案 B：Control

func _pick_ui(btn: Button) -> void:
	var side := String(btn.get_meta("side", ""))
	var idx := int(btn.get_meta("idx", -1))
	var cidx := int(btn.get_meta("color_idx", idx))
	if side == "L":
		if ui_sel >= 0:
			ui_left[ui_sel].modulate = Color(1, 1, 1, 1)
		ui_sel = idx
		ui_left[idx].modulate = Color(1.35, 1.35, 1.35)
		return
	if ui_sel < 0:
		return
	if cidx == ui_sel:
		_ui_link(ui_sel, idx)
	else:
		_flash_btn(ui_left[ui_sel])
		_flash_btn(btn)
		ui_sel = -1


func _flash_btn(b: Button) -> void:
	var tw := create_tween()
	tw.tween_property(b, "modulate", Color(1.6, 0.7, 0.7), 0.08)
	tw.tween_property(b, "modulate", Color(1, 1, 1), 0.22)


func _ui_link(l: int, r: int) -> void:
	var lb: Button = ui_left[l]
	var rb: Button = ui_right[r]
	lb.modulate = Color(1, 1, 1)
	var a := lb.position + lb.size * 0.5
	var b := rb.position + rb.size * 0.5
	var line := Line2D.new()
	line.points = PackedVector2Array([a, b])
	line.width = 4.0
	line.default_color = PORT_COLORS[l]
	ui_panel.add_child(line)
	ui_lines.append(line)
	ui_sel = -1
	rb.modulate = Color(0.55, 0.55, 0.55)
	ui_step.text = "%d / 4" % ui_lines.size()
	if ui_lines.size() >= 4:
		ui_step.text = "4 / 4 · 接线完成"


func _solve_b() -> void:
	var order := [2, 0, 3, 1]
	for k in 4:
		await _tap(ui_left[k])
		await wait(0.3)
		var j := order.find(k)
		await _tap(ui_right[j])
		await wait(0.42)


func _tap(b: Button) -> void:
	var tw := create_tween()
	tw.tween_property(b, "modulate", Color(1.5, 1.5, 1.5), 0.08)
	tw.tween_property(b, "modulate", Color(1, 1, 1), 0.14)
	b.pressed.emit()
	await wait(0.16)


# ---------------------------------------------------------------- 输入

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		if mode == "A":
			_pick_at(event.position)


func _process(_delta: float) -> void:
	if reticle and reticle.visible:
		reticle.queue_redraw()

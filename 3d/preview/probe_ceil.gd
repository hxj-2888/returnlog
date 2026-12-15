extends SceneTree
## 临时探针：验证分舱天花板贴图能否被 ResourceLoader 找到并加载（用完即删）。
func _init() -> void:
	for rid in ["bridge", "cam", "power", "engine", "med"]:
		var p := "res://assets/textures/qwen/%s/ceiling.png" % rid
		var ex: bool = ResourceLoader.exists(p)
		var t: Texture2D = null
		if ex:
			t = load(p) as Texture2D
		print("CEILPROBE ", rid, " exists=", ex, " loaded=", t != null,
			" size=", t.get_size() if t != null else Vector2i.ZERO)
	quit()

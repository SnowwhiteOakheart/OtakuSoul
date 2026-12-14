extends Node2D
## Live2D-Figur (Cubism) mit derselben Schnittstelle wie `figure.gd`. Sie wird direkt ins
## Desktop-Fenster gezeichnet, also ohne Zwischenbild und ohne Rand.

## Zustand der Figur -> Motion-Gruppen, die erste vorhandene gilt.
const MOTIONS := {"idle": ["Idle", "idle", ""], "fall": ["FlickDown", "Flick"], "dance": ["Tap@Body", "Tap"]}
const PRIORITY_NORMAL := 2
## Mimik ohne eigene Ausdrucksdatei: Standardparameter von Cubism, zur Motion dazugezählt.
const SMILE := {"ParamMouthForm": 1.0, "ParamEyeLSmile": 1.0, "ParamEyeRSmile": 1.0}

## Einheiten sind frei, solange `height` und `ppm` zusammenpassen.
var height := 1.0
var facing := 0
var drop := 0.0
var _model: Node2D
var _gaze: Node
var _box := Rect2()
var _clip := ""
var _lean := 0.0
var _smile := 0.0
var _smile_target := 0.0
var _parameters := {}


func open(path: String) -> bool:
	if not ClassDB.class_exists(&"GDCubismUserModel"):
		return false
	_model = ClassDB.instantiate(&"GDCubismUserModel")
	add_child(_model)
	_model.load_expressions = _has_expressions(path)
	# Die Vorlage ist viel größer als die Figur auf dem Desktop: ohne Zwischengrößen flimmern Ränder.
	texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	_model.assets = path
	_add_mipmaps()
	for parameter in _model.get_parameters():
		_parameters[parameter.id] = parameter
	if _parameters.is_empty():
		return false
	for effect: StringName in [&"GDCubismEffectEyeBlink", &"GDCubismEffectBreath", &"GDCubismEffectTargetPoint"]:
		var node: Node = ClassDB.instantiate(effect)
		_model.add_child(node)
		if effect == &"GDCubismEffectTargetPoint":
			_gaze = node
	_model.advance(0.0)
	_box = _visible_box()
	play("idle")
	return _box.size.y > 0.0


## Manche Modelle (auch Hiyori) verweisen auf Ausdrucksdateien, die nicht dabei sind.
func _has_expressions(path: String) -> bool:
	var data: Variant = JSON.parse_string(FileAccess.get_file_as_string(path))
	if not data is Dictionary:
		return false
	for entry: Dictionary in data.get("FileReferences", {}).get("Expressions", []):
		if not FileAccess.file_exists(path.get_base_dir().path_join(entry.File)):
			return false
	return true


func _add_mipmaps() -> void:
	var done := {}
	var meshes: Dictionary = _model.get_meshes()
	for id: String in meshes:
		var mesh: MeshInstance2D = meshes[id]
		var material := mesh.material as ShaderMaterial
		for holder: Array in [[mesh, "texture"], [material, "shader_parameter/tex_main"]]:
			if holder[0] == null:
				continue
			var texture := holder[0].get(holder[1]) as Texture2D
			if texture == null:
				continue
			if not done.has(texture):
				var image := texture.get_image()
				if image.has_mipmaps():
					done[texture] = texture
				else:
					image.generate_mipmaps()
					done[texture] = ImageTexture.create_from_image(image)
			holder[0].set(holder[1], done[texture])


## Umriss der sichtbaren Teile; unsichtbare (Trefferflächen) zählen nicht.
func _visible_box() -> Rect2:
	var box := Rect2()
	var first := true
	var meshes: Dictionary = _model.get_meshes()
	for id: String in meshes:
		var mesh: MeshInstance2D = meshes[id]
		if mesh == null or mesh.mesh == null or not mesh.visible or mesh.modulate.a <= 0.01 or id.begins_with("HitArea"):
			continue
		var aabb := mesh.mesh.get_aabb()
		var part := mesh.transform * Rect2(aabb.position.x, aabb.position.y, aabb.size.x, aabb.size.y)
		box = part if first else box.merge(part)
		first = false
	return box


## Füße in Fensterpixeln.
func place(_world: Vector3, pixel: Vector2, ppm: float) -> void:
	var zoom := ppm * height / _box.size.y
	scale = Vector2(zoom, zoom)
	position = pixel
	_model.position = Vector2(-_box.get_center().x, -_box.end.y)
	rotation = _lean


func look_at_pointer(offset: Vector2) -> void:
	if _gaze:
		_gaze.set_target(Vector2(clampf(offset.x, -1.0, 1.0), clampf(-offset.y, -1.0, 1.0)))


func add_animations(_folder: String) -> void:
	pass


func animations() -> Array:
	return _model.get_motions().keys()


func expressions() -> Array:
	return _model.get_expressions()


func play(clip: String) -> void:
	if clip == _clip:
		return
	_clip = clip
	var motions: Dictionary = _model.get_motions()
	for group: String in MOTIONS.get(clip, MOTIONS.idle):
		if motions.get(group, 0) > 0:
			_model.start_motion_loop(group, randi() % int(motions[group]), PRIORITY_NORMAL, true, true)
			return


func express(emotion: String, weight: float) -> void:
	if emotion == "happy":
		_smile_target = weight


func _process(delta: float) -> void:
	_lean = lerpf(_lean, facing * 0.05, minf(delta * 8.0, 1.0))
	_smile = move_toward(_smile, _smile_target, delta * 5.0)
	if _smile > 0.0:
		for id: String in SMILE:
			if _parameters.has(id):
				_parameters[id].value = _smile * SMILE[id]

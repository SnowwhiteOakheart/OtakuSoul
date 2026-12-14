extends Node3D
## Die sichtbare Figur: Modell, Bewegungen (.vrma), Mimik und Lidschlag.

const Models := preload("res://models.gd")
const TURN := 1.1

var height := 1.6
var skeleton: Skeleton3D
## Blickrichtung beim Laufen: -1, 0, 1.
var facing := 0
## Wie weit die Figur beim Sitzen unter die Kante rutscht (Meter).
var drop := 0.0
var _player: AnimationPlayer
var _expressions: AnimationPlayer
var _weights := {}
var _targets := {}
var _blink := 2.0
var _sitting := false


func open(path: String) -> bool:
	var model := Models.load_figure(path)
	if model == null:
		return false
	add_child(model)
	var box := Models.bounds(model)
	height = maxf(box.size.y, 0.1)
	model.position.y -= box.position.y
	skeleton = Models.find_skeleton(model)
	if Models.looks_back(skeleton):
		model.rotation.y = PI
	for player: AnimationPlayer in model.find_children("*", "AnimationPlayer", true, false):
		# Das VRM-Add-on legt jede Mimik als eigene „Animation“ an; sonst sind es Bewegungen.
		if player.has_animation(&"blink") and player.has_animation(&"aa"):
			_expressions = player
		elif player.get_animation_list().size() > 0:
			_player = player
			_player.playback_default_blend_time = 0.25
			for clip in _player.get_animation_list():
				_player.get_animation(clip).loop_mode = Animation.LOOP_LINEAR
			_player.play(_player.get_animation_list()[0])
			play("idle")
	return true


func place(world: Vector3, _pixel: Vector2, _ppm: float) -> void:
	position = world - Vector3(0, drop, 0)


## Der Blick der 3D-Figur folgt mit G2.
func look_at_pointer(_offset: Vector2) -> void:
	pass


func add_animations(folder: String) -> void:
	if skeleton == null or skeleton.find_bone("Hips") < 0:
		return
	var library := AnimationLibrary.new()
	for file in DirAccess.get_files_at(folder):
		if file.get_extension() == "vrma":
			var clip := Models.load_animation(folder.path_join(file), skeleton)
			if clip:
				library.add_animation(file.get_basename().trim_prefix("ual_"), clip)
	_player = AnimationPlayer.new()
	_player.playback_default_blend_time = 0.25
	skeleton.add_child(_player)
	_player.root_node = NodePath("..")
	_player.add_animation_library(&"", library)
	play("idle")


func animations() -> Array:
	return Array(_player.get_animation_list()) if _player else []


func expressions() -> Array:
	return Array(_expressions.get_animation_list()) if _expressions else []


func play(clip: String) -> void:
	if _player == null or not _player.has_animation(clip):
		return
	if _player.current_animation != clip:
		_player.play(clip)
	_sitting = clip == "sit" and skeleton != null and skeleton.find_bone("Hips") >= 0


func express(emotion: String, weight: float) -> void:
	_targets[emotion] = weight


func _process(delta: float) -> void:
	rotation.y = lerp_angle(rotation.y, facing * TURN, minf(delta * 8.0, 1.0))
	var wanted := 0.0
	if _sitting:
		var hips := skeleton.global_transform * skeleton.get_bone_global_pose(skeleton.find_bone("Hips")).origin
		wanted = hips.y - global_position.y - height * 0.06
	drop = lerpf(drop, wanted, minf(delta * 8.0, 1.0))
	_blink -= delta
	_targets["blink"] = 1.0 if _blink < 0.0 else 0.0
	if _blink < -0.12:
		_blink = randf_range(2.0, 5.0)
	if _expressions:
		_apply_expressions(delta)


func _apply_expressions(delta: float) -> void:
	var values := {}
	for emotion: String in _targets:
		if not _expressions.has_animation(emotion):
			continue
		_weights[emotion] = move_toward(_weights.get(emotion, 0.0), _targets[emotion], delta * (14.0 if emotion == "blink" else 5.0))
		var clip := _expressions.get_animation(emotion)
		for track in clip.get_track_count():
			if clip.track_get_type(track) == Animation.TYPE_BLEND_SHAPE and clip.track_get_key_count(track) > 0:
				var path := clip.track_get_path(track)
				var amount: float = clip.track_get_key_value(track, clip.track_get_key_count(track) - 1) * _weights[emotion]
				values[path] = values.get(path, 0.0) + amount
	var root := _expressions.get_node(_expressions.root_node)
	for path: NodePath in values:
		var mesh := root.get_node_or_null(NodePath(path.get_concatenated_names())) as MeshInstance3D
		if mesh:
			mesh.set("blend_shapes/" + path.get_concatenated_subnames(), clampf(values[path], 0.0, 1.0))

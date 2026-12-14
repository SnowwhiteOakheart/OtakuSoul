extends RefCounted
## Lädt Figuren zur Laufzeit von einem Dateipfad: VRM 0.x/1.0 und glTF/GLB. Der Importer des
## VRM-Add-ons ist eine Editor-Klasse; hier laufen dessen glTF-Erweiterungen ohne Editor.

const VRM_ROOT := "res://addons/vrm/"
const V0 := "importer/v0/vrm_extension.gd"
const V1: PackedStringArray = [
	"importer/v1/vrmc/vrmc_node_constraint.gd",
	"importer/v1/vrmc/vrmc_spring_bone.gd",
	"importer/v1/vrmc/vrmc_materials_mtoon.gd",
	"importer/v1/vrmc/vrmc_materials_hdr_emissive_multiplier.gd",
	"importer/v1/vrmc/vrmc_vrm.gd",
	"importer/v1/vrmc/vrmc_vrm_animation.gd",
]


static func load_figure(path: String) -> Node3D:
	if path.get_extension().to_lower() == "vrm":
		return _load_vrm(path)
	var document := GLTFDocument.new()
	var state := GLTFState.new()
	if document.append_from_file(path, state) != OK:
		return null
	return document.generate_scene(state) as Node3D


static func _load_vrm(path: String) -> Node3D:
	var document := GLTFDocument.new()
	var v0: GLTFDocumentExtension = load(VRM_ROOT + V0).new()
	var v1: Array[GLTFDocumentExtension] = []
	GLTFDocument.register_gltf_document_extension(v0, true)
	for file in V1:
		var extension: GLTFDocumentExtension = load(VRM_ROOT + file).new()
		v1.append(extension)
		GLTFDocument.register_gltf_document_extension(extension, true)
	var state := GLTFState.new()
	var options := {
		&"vrm/head_hiding_method": 5,  # IgnoreHeadHiding
		&"vrm/first_person_layers": 2,
		&"vrm/third_person_layers": 4,
		&"vrm/remove_end_bones": true,
		&"vrm/v1_rotate_180": false,
	}
	for key: StringName in options:
		state.set_additional_data(key, options[key])
		state.set_meta(StringName(String(key).replace("/", "_")), true)
	state.set_meta(&"vrm_bone_rename", 1)
	state.set_meta(&"vrm_skeleton_name", "Skeleton3D")
	state.handle_binary_image = GLTFState.HANDLE_BINARY_EMBED_AS_UNCOMPRESSED
	var scene: Node3D = null
	if document.append_from_file(path, state, 8) == OK:
		# Anders als im Editor ruft Godot die Importschritte der Erweiterungen hier selbst auf; die
		# Handaufrufe aus `import_vrm.gd` liefen doppelt.
		scene = document.generate_scene(state) as Node3D
	GLTFDocument.unregister_gltf_document_extension(v0)
	for extension in v1:
		GLTFDocument.unregister_gltf_document_extension(extension)
	return scene


static func find_skeleton(root: Node) -> Skeleton3D:
	var found := root.find_children("*", "Skeleton3D", true, false)
	return found[0] if not found.is_empty() else null


## VRM 0.x schaut nach hinten (-Z), alles andere nach vorn: dann liegt der linke Arm bei -X.
static func looks_back(skeleton: Skeleton3D) -> bool:
	var arm := skeleton.find_bone("LeftUpperArm") if skeleton else -1
	return arm >= 0 and skeleton.get_bone_global_rest(arm).origin.x < 0.0


static func bounds(root: Node3D) -> AABB:
	var box := AABB()
	var first := true
	for mesh: MeshInstance3D in root.find_children("*", "MeshInstance3D", true, false):
		var at := Transform3D.IDENTITY
		var node: Node = mesh
		while node is Node3D and node != root:
			at = node.transform * at
			node = node.get_parent()
		var part := at * mesh.get_aabb()
		box = part if first else box.merge(part)
		first = false
	return box


## VRM-Animation (.vrma) auf das Skelett der Figur. Das Add-on lädt nur Dateien, die zugleich
## eine Figur enthalten. Gerechnet wird mit Drehungen im Modellraum relativ zur Ruhepose, so
## passen Skelette mit anderen Knochenachsen zusammen.
static func load_animation(path: String, skeleton: Skeleton3D) -> Animation:
	var document := GLTFDocument.new()
	var state := GLTFState.new()
	if document.append_from_file(path, state) != OK:
		return null
	var scene := document.generate_scene(state)
	var players := scene.find_children("*", "AnimationPlayer", true, false)
	var bones: Dictionary = state.json.extensions.VRMC_vrm_animation.humanoid.humanBones
	var nodes := state.get_nodes()
	var result: Animation = null
	if not players.is_empty():
		var source: Animation = players[0].get_animation(players[0].get_animation_list()[0])
		result = Animation.new()
		result.length = source.length
		result.loop_mode = Animation.LOOP_LINEAR
		for human: String in bones:
			var node: int = bones[human].node
			var bone := skeleton.find_bone(human[0].to_upper() + human.substr(1))
			if bone < 0:
				continue
			var path_to := scene.get_path_to(state.get_scene_node(node))
			_rotation_track(source, path_to, _rest(nodes, nodes[node].parent), _rest(nodes, node), skeleton, bone, result)
			if human == "hips":
				_hips_track(source, path_to, _height(nodes, node), _rest(nodes, nodes[node].parent), skeleton, bone, result)
	scene.free()
	return result


static func _rest(nodes: Array, index: int) -> Quaternion:
	var rotation := Quaternion.IDENTITY
	while index >= 0:
		rotation = nodes[index].rotation * rotation
		index = nodes[index].parent
	return rotation.normalized()


static func _height(nodes: Array, index: int) -> float:
	var at := Transform3D.IDENTITY
	while index >= 0:
		at = nodes[index].xform * at
		index = nodes[index].parent
	return at.origin.y


static func _rotation_track(
	source: Animation, path: NodePath, parent: Quaternion, rest: Quaternion, skeleton: Skeleton3D, bone: int, result: Animation
) -> void:
	var from := source.find_track(path, Animation.TYPE_ROTATION_3D)
	if from < 0:
		return
	var own := skeleton.get_bone_global_rest(bone).basis.get_rotation_quaternion()
	var above := skeleton.get_bone_parent(bone)
	var own_parent := Quaternion.IDENTITY
	if above >= 0:
		own_parent = skeleton.get_bone_global_rest(above).basis.get_rotation_quaternion()
	var about := Quaternion(Vector3.UP, PI) if looks_back(skeleton) else Quaternion.IDENTITY
	var to := result.add_track(Animation.TYPE_ROTATION_3D)
	result.track_set_path(to, NodePath(".:" + skeleton.get_bone_name(bone)))
	for key in source.track_get_key_count(from):
		var value: Quaternion = source.track_get_key_value(from, key)
		var turn := about * parent * value * rest.inverse() * about.inverse()
		result.rotation_track_insert_key(to, source.track_get_key_time(from, key), (own_parent.inverse() * turn * own).normalized())


static func _hips_track(
	source: Animation, path: NodePath, height: float, parent: Quaternion, skeleton: Skeleton3D, bone: int, result: Animation
) -> void:
	var from := source.find_track(path, Animation.TYPE_POSITION_3D)
	if from < 0 or height <= 0.0:
		return
	var own := skeleton.get_bone_global_rest(bone).origin
	var above := skeleton.get_bone_parent(bone)
	var into := Transform3D.IDENTITY
	if above >= 0:
		into = skeleton.get_bone_global_rest(above).affine_inverse()
	var to := result.add_track(Animation.TYPE_POSITION_3D)
	result.track_set_path(to, NodePath(".:" + skeleton.get_bone_name(bone)))
	for key in source.track_get_key_count(from):
		var value: Vector3 = parent * source.track_get_key_value(from, key)
		# Nur die Höhe: vorwärts geht die Figur selbst.
		var at := Vector3(own.x, value.y * own.y / height, own.z)
		result.position_track_insert_key(to, source.track_get_key_time(from, key), into * at)

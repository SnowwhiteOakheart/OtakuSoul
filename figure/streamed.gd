extends Sprite2D
## Eine Figur, deren Pose Bild für Bild aus der App kommt (`figureStream.ts`): je Knoten die
## Bewegung gegenüber seiner Lage in der Datei, im Raum der Figur. Federn, Haltungen und Bewegungen
## sind darin schon enthalten.

const Models := preload("res://models.gd")
const Toon := preload("res://toon.gd")
## So viel größer als das Pet-Fenster ist die Zeichenfläche (Breite, Höhe): hängende und fallende
## Figuren werden nicht abgeschnitten.
const ROOM := Vector2(3.0, 2.0)
const MAX_TEXTURE := 1024
const VIEW_FLOATS := 19
const NO_SHADOW := -1e5
## Licht: three.js und Godot rechnen verschieden; Grundwerte der App entsprechen diesen Stärken.
const KEY_ENERGY := 0.92 / 1.2
const AMBIENT_ENERGY := 0.5 / 0.85

## Linke obere Ecke dieses Fensters und des Pet-Fensters auf dem Desktop, physische Pixel.
var desktop := Vector2.ZERO
var window := Vector2.ZERO
var _box := Rect2()
var _base := Vector2.ONE
var _view := SubViewport.new()
var _camera := Camera3D.new()
var _sun := DirectionalLight3D.new()
var _tints: Array[DirectionalLight3D] = [DirectionalLight3D.new(), DirectionalLight3D.new()]
var _world := Environment.new()
var _shadow := MeshInstance3D.new()
var _model: Node3D
var _height := 1.6
## glTF-Materialien spiegeln in der App ein Studio; ohne das brauchen sie mehr Licht.
var _brighter := 1.0
var _toon := false
## Material → seine Fassung im Cartoon-Look.
var _twins := {}

var _skeletons: Array[Skeleton3D] = []
## Lebende Knoten des Modells nach glTF-Nummer und nach Name (nur beim Laden gebraucht).
var _by_index := {}
var _by_name := {}
## Je Skelett: Reihenfolge (Eltern zuerst), Eltern, eigene Ruhelage, Nummer im Bild (-1: folgt den Eltern).
var _bones: Array[Dictionary] = []
## Unverformte Netze: [Nummer im Bild, Knoten, Ruhelage].
var _rigid: Array = []
## Netze mit Morphs: [Netz oder null, Anzahl].
var _morphs: Array = []
var _node_count := 0
var _morph_weights := PackedFloat32Array()
var _meshes := {}
var _hidden: Array = []
var _nothing: ShaderMaterial
var _accessories := {}
var _worn: Array = []


func _ready() -> void:
	centered = true
	var blend := CanvasItemMaterial.new()
	blend.blend_mode = CanvasItemMaterial.BLEND_MODE_PREMULT_ALPHA
	material = blend
	_view.transparent_bg = true
	_view.own_world_3d = true
	_view.msaa_3d = Viewport.MSAA_4X
	_view.render_target_update_mode = SubViewport.UPDATE_DISABLED
	add_child(_view)
	texture = _view.get_texture()
	_world.background_mode = Environment.BG_CLEAR_COLOR
	_world.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	_world.ambient_light_color = Color.WHITE
	var world := WorldEnvironment.new()
	world.environment = _world
	_view.add_child(world)
	_camera.near = 0.05
	_camera.far = 100.0
	_view.add_child(_camera)
	_sun.rotation_degrees = Vector3(-35, 25, 0)
	_view.add_child(_sun)
	for light in _tints:
		light.visible = false
		_view.add_child(light)
	_view.add_child(_shadow)


## Lädt die Datei und ordnet ihre Knoten zu; "" oder was nicht ging.
func open(data: Dictionary) -> String:
	var state := GLTFState.new()
	_model = Models.load_figure(data.path, state)
	if _model == null:
		return "model not readable"
	if not data.path.to_lower().ends_with(".vrm"):
		_brighter = 1.3
		# Helle Stellen laufen weich aus statt weiß abzureißen, wie in der App (ACES für glTF).
		_world.tonemap_mode = Environment.TONE_MAPPER_ACES
		_world.tonemap_white = 4.0
	_shrink(state)
	_view.add_child(_model)
	# Die Pose kommt fertig an: nichts im Modell darf sie selbst bewegen.
	for player: AnimationPlayer in _model.find_children("*", "AnimationPlayer", true, false):
		player.stop()
		player.active = false
	for modifier: SkeletonModifier3D in _model.find_children("*", "SkeletonModifier3D", true, false):
		modifier.active = false
	_model.process_mode = Node.PROCESS_MODE_DISABLED
	_view.process_mode = Node.PROCESS_MODE_DISABLED
	_height = maxf(Models.bounds(_model).size.y, 0.1)
	return _map_nodes(state, data)


## Eine Figur von wenigen hundert Pixeln Höhe zeigt von 4K-Texturen nichts, sie kosten nur Speicher.
func _shrink(state: GLTFState) -> void:
	for picture: Texture2D in state.get_images():
		var stored := picture as ImageTexture
		if stored == null or maxi(stored.get_width(), stored.get_height()) <= MAX_TEXTURE:
			continue
		var image := stored.get_image()
		if image.is_compressed() and image.decompress() != OK:
			continue
		var by := float(MAX_TEXTURE) / maxi(image.get_width(), image.get_height())
		image.clear_mipmaps()
		image.resize(maxi(1, roundi(image.get_width() * by)), maxi(1, roundi(image.get_height() * by)), Image.INTERPOLATE_LANCZOS)
		image.generate_mipmaps()
		stored.set_image(image)


func _map_nodes(state: GLTFState, data: Dictionary) -> String:
	var nodes: Array = data.nodes
	var rest: Array = data.rest
	_node_count = nodes.size()
	# glTF-Knoten → Skelett und Knochen. Godots eigene Zuordnung ist nach dem Laden leer; die Namen
	# stimmen auch nach dem Umbenennen durch das VRM-Add-on.
	var all := state.get_nodes()
	_find_living(state)
	var skeletons := state.get_skeletons()
	for skeleton_data: GLTFSkeleton in skeletons:
		_skeletons.append(skeleton_data.get_godot_skeleton())
	var bone_of := {}
	for node: int in all.size():
		var s: int = all[node].skeleton
		var bone := _skeletons[s].find_bone(all[node].resource_name) if s >= 0 and _skeletons[s] else -1
		if bone >= 0:
			bone_of[node] = [s, bone]
	var places: Array = []
	for i in _node_count:
		var node := int(nodes[i])
		if bone_of.has(node):
			var at: Array = bone_of[node]
			var skeleton := _skeletons[at[0]]
			places.append((_in_view(skeleton) * skeleton.get_bone_global_rest(at[1])).origin)
		else:
			var scene := _living_node(state, node)
			places.append(_in_view(scene).origin if scene else null)
	# VRM 0.x steht nach dem Laden je nach Add-on umgedreht: beide Richtungen probieren.
	var straight := _error(places, rest, Basis.IDENTITY)
	var turned := _error(places, rest, Basis(Vector3.UP, PI))
	var size := maxf(_height, 0.1)
	if minf(straight, turned) > size * 0.02:
		return "nodes are elsewhere (%.3f of %.3f)" % [minf(straight, turned), size]
	if turned < straight:
		_model.transform = Transform3D(Basis(Vector3.UP, PI), Vector3.ZERO) * _model.transform
	var slot_of := {}
	for i in _node_count:
		slot_of[int(nodes[i])] = i
	for s in _skeletons.size():
		_bones.append(_bone_table(s, bone_of, slot_of) if _skeletons[s] else {})
	for i in _node_count:
		var scene := _living_node(state, int(nodes[i]))
		if bone_of.has(int(nodes[i])) or scene == null or _under_skeleton(scene):
			continue
		_rigid.append([i, scene, _in_view(scene)])
	for node: int in range(state.get_nodes().size()):
		var mesh := _mesh_of(state, node)
		if mesh:
			_meshes[node] = mesh
	for entry: Array in data.morphs:
		var mesh: MeshInstance3D = _meshes.get(int(entry[0]))
		var count := int(entry[1])
		if mesh and mesh.get_blend_shape_count() != count:
			mesh = null
		_morphs.append([mesh, count])
		_morph_weights.resize(_morph_weights.size() + count)
	return ""


func _bone_table(s: int, bone_of: Dictionary, slot_of: Dictionary) -> Dictionary:
	var skeleton := _skeletons[s]
	var count := skeleton.get_bone_count()
	var slots := PackedInt32Array()
	slots.resize(count)
	slots.fill(-1)
	for node: int in bone_of:
		if bone_of[node][0] == s and slot_of.has(node):
			slots[bone_of[node][1]] = slot_of[node]
	var parents := PackedInt32Array()
	var rests: Array[Transform3D] = []
	var locals: Array[Transform3D] = []
	var place := _in_view(skeleton)
	for bone in count:
		parents.append(skeleton.get_bone_parent(bone))
		rests.append(place * skeleton.get_bone_global_rest(bone))
		locals.append(skeleton.get_bone_rest(bone))
	# Eltern zuerst.
	var order := PackedInt32Array()
	var waiting := Array(skeleton.get_parentless_bones())
	while not waiting.is_empty():
		var bone: int = waiting.pop_front()
		order.append(bone)
		waiting.append_array(skeleton.get_bone_children(bone))
	return {"slots": slots, "parents": parents, "rests": rests, "locals": locals, "order": order, "into": place.affine_inverse()}


func _in_view(node: Node3D) -> Transform3D:
	var at := Transform3D.IDENTITY
	var up: Node = node
	while up is Node3D:
		at = up.transform * at
		up = up.get_parent()
	return at


func _error(places: Array, rest: Array, turn: Basis) -> float:
	var worst := 0.0
	for i in places.size():
		if places[i] != null:
			var wanted := Vector3(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2])
			worst = maxf(worst, (turn * places[i]).distance_to(wanted))
	return worst


func _under_skeleton(node: Node) -> bool:
	var up := node.get_parent()
	while up and up != self:
		if up is Skeleton3D:
			return true
		up = up.get_parent()
	return false


## Das VRM-Add-on ersetzt beim Laden Knoten; `GLTFState.get_scene_node` zeigt danach auf gelöschte.
## Deshalb von den lebenden Knoten aus suchen: über ihre glTF-Nummer und über den Namen.
func _find_living(state: GLTFState) -> void:
	_by_index.clear()
	_by_name.clear()
	for node: Node in [_model] + _model.find_children("*", "Node3D", true, false):
		var index := state.get_node_index(node)
		if index >= 0:
			_by_index[index] = node
		if not _by_name.has(node.name):
			_by_name[node.name] = node


func _living_node(state: GLTFState, node: int) -> Node3D:
	var wanted := StringName(state.get_nodes()[node].resource_name)
	var same: Node3D = _by_index.get(node)
	# Ein neuer Knoten kann an der Adresse eines gelöschten liegen: dann entscheidet der Name.
	if same and (same.name == wanted or not _by_name.has(wanted)):
		return same
	return _by_name.get(wanted)


func _mesh_of(state: GLTFState, node: int) -> MeshInstance3D:
	if state.get_nodes()[node].mesh < 0:
		return null
	return _living_node(state, node) as MeshInstance3D


func show_frame(data: PackedFloat32Array) -> void:
	var count := int(data[18]) if data.size() >= VIEW_FLOATS else -1
	if data.size() != VIEW_FLOATS + 12 * (1 + count + _node_count) + _morph_weights.size():
		return
	_box = Rect2(data[0], data[1], data[2], data[3])
	_base = Vector2(data[4], data[5]).max(Vector2.ONE)
	var size := Vector2i((_base * ROOM).ceil()).clamp(Vector2i(2, 2), Vector2i(4096, 4096))
	size += size % 2
	if _view.size != size:
		_view.size = size
	_camera.fov = rad_to_deg(2.0 * atan(tan(deg_to_rad(data[6]) / 2.0) * size.y / _base.y))
	_camera.transform = _transform(data, VIEW_FLOATS)
	_light(data)
	_ground(data[7])
	var at := VIEW_FLOATS + 12
	for i in count:
		if count == _worn.size() and _worn[i]:
			_worn[i].transform = _transform(data, at + i * 12)
	at += count * 12
	var moves: Array[Transform3D] = []
	moves.resize(_node_count)
	for i in _node_count:
		moves[i] = _transform(data, at + i * 12)
	for s in _skeletons.size():
		if _skeletons[s]:
			_pose(_skeletons[s], _bones[s], moves)
	for entry: Array in _rigid:
		entry[1].global_transform = moves[entry[0]] * entry[2]
	at += _node_count * 12
	var weight := 0
	for entry: Array in _morphs:
		var mesh: MeshInstance3D = entry[0]
		for shape: int in entry[1]:
			var value := data[at + weight]
			if mesh and value != _morph_weights[weight]:
				mesh.set_blend_shape_value(shape, value)
			_morph_weights[weight] = value
			weight += 1
	_view.render_target_update_mode = SubViewport.UPDATE_ONCE
	place()


## Die Zeichenfläche steht mittig auf dem Pet-Fenster; hüpft sie dort, hüpft sie hier mit.
func place() -> void:
	var by := _box.size / _base
	scale = by
	var half := Vector2(_view.size) * by / 2.0
	# Auf ganze Pixel, sonst verschwimmt das Bild.
	position = (window - desktop + _box.get_center() - half).round() + half


func _transform(data: PackedFloat32Array, at: int) -> Transform3D:
	return Transform3D(
		Vector3(data[at], data[at + 1], data[at + 2]), Vector3(data[at + 3], data[at + 4], data[at + 5]),
		Vector3(data[at + 6], data[at + 7], data[at + 8]), Vector3(data[at + 9], data[at + 10], data[at + 11]))


func _pose(skeleton: Skeleton3D, table: Dictionary, moves: Array[Transform3D]) -> void:
	var slots: PackedInt32Array = table.slots
	var parents: PackedInt32Array = table.parents
	var rests: Array[Transform3D] = table.rests
	var locals: Array[Transform3D] = table.locals
	var into: Transform3D = table.into
	var posed: Array[Transform3D] = []
	posed.resize(slots.size())
	for bone in table.order:
		var parent := parents[bone]
		var slot := slots[bone]
		var local := locals[bone]
		if slot >= 0:
			posed[bone] = into * moves[slot] * rests[bone]
			local = posed[parent].affine_inverse() * posed[bone] if parent >= 0 else posed[bone]
		else:
			posed[bone] = posed[parent] * local if parent >= 0 else local
		skeleton.set_bone_pose(bone, local)


func _light(data: PackedFloat32Array) -> void:
	# three.js teilt das Licht durch π; beim Cartoon-Look entspricht das genau dem Vorbild.
	_world.ambient_light_energy = data[8] * (1.0 / PI if _toon else AMBIENT_ENERGY * _brighter)
	_sun.light_energy = data[9] * (1.0 / PI if _toon else KEY_ENERGY * _brighter)
	for i in 2:
		var at := 10 + i * 4
		var light := _tints[i]
		light.visible = data[at + 3] > 0.0
		if light.visible:
			light.light_color = Color(data[at], data[at + 1], data[at + 2]).linear_to_srgb()
			light.light_energy = data[at + 3] * (1.0 / PI if _toon else KEY_ENERGY)
			# Von der Seite des Bildes, etwas von vorn und oben (wie `placeTintLights`).
			var from := _camera.basis * Vector3(-1.0 if i == 0 else 1.0, 0.4, 0.5)
			light.look_at_from_position(from, Vector3.ZERO)


## Weicher Schatten am Boden, hinter der Figur.
func _ground(height: float) -> void:
	_shadow.visible = height > NO_SHADOW
	if not _shadow.visible:
		return
	if _shadow.mesh == null:
		var plane := PlaneMesh.new()
		plane.size = Vector2.ONE
		_shadow.mesh = plane
		var shader := Shader.new()
		shader.code = """shader_type spatial;
render_mode unshaded, blend_mix, depth_draw_never, cull_disabled, shadows_disabled;
void fragment() {
	ALBEDO = vec3(0.0);
	ALPHA = 0.32 * pow(clamp(1.0 - length(UV - 0.5) * 2.0, 0.0, 1.0), 1.5);
}"""
		var look := ShaderMaterial.new()
		look.shader = shader
		look.render_priority = -100
		_shadow.material_override = look
	var width := _height * 0.42
	_shadow.transform = Transform3D(Basis.from_scale(Vector3(width, 1.0, width)), Vector3(0, height + 0.002, 0))


func hide_parts(hidden: Array) -> void:
	for entry: Array in _hidden:
		_show_part(entry, true)
	_hidden = hidden
	for entry: Array in _hidden:
		_show_part(entry, false)
	_view.render_target_update_mode = SubViewport.UPDATE_ONCE


func _show_part(entry: Array, on: bool) -> void:
	var mesh: MeshInstance3D = _meshes.get(int(entry[0]))
	var surface := int(entry[1])
	if mesh == null or surface >= mesh.get_surface_override_material_count():
		return
	if not on and _nothing == null:
		var shader := Shader.new()
		shader.code = "shader_type spatial;\nrender_mode unshaded, shadows_disabled;\nvoid vertex() { VERTEX = vec3(0.0); }\nvoid fragment() { discard; }"
		_nothing = ShaderMaterial.new()
		_nothing.shader = shader
	mesh.set_surface_override_material(surface, _look(mesh, surface) if on else _nothing)


## Cartoon-Look an oder aus (nur glTF; VRM bringt mit MToon seinen eigenen mit).
func set_toon(on: bool) -> void:
	_toon = on
	_world.tonemap_mode = Environment.TONE_MAPPER_LINEAR if on else Environment.TONE_MAPPER_ACES
	for mesh: MeshInstance3D in _meshes.values():
		for surface in mesh.get_surface_override_material_count():
			mesh.set_surface_override_material(surface, _look(mesh, surface))
	hide_parts(_hidden)


func _look(mesh: MeshInstance3D, surface: int) -> Material:
	if not _toon:
		return null
	var source := mesh.mesh.surface_get_material(surface)
	if not _twins.has(source):
		_twins[source] = Toon.twin(source, ROOM.y)
	return _twins[source]


## Zubehör am Kopf, in der Reihenfolge, in der seine Lagen mit jedem Bild kommen.
func wear(items: Array) -> void:
	var kept := {}
	_worn = []
	for item: Dictionary in items:
		var node: Node3D = _accessories.get(item.id)
		if node == null and item.path != "":
			node = Models.load_figure(item.path)
			if node:
				_view.add_child(node)
		if node:
			kept[item.id] = node
		_worn.append(node)
	for id: String in _accessories:
		if not kept.has(id):
			_accessories[id].queue_free()
	_accessories = kept

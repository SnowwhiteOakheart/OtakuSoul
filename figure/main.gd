extends Node3D
## Figur auf dem Desktop: ein durchsichtiges Fenster über allen Monitoren, in dem die Figur frei
## steht. Das Fenster bewegt sich nie, also gibt es keinen Rahmen, an dem sie abgeschnitten wird.

const Link := preload("res://link.gd")
const Body := preload("res://body.gd")
const Figure := preload("res://figure.gd")
const Live2d := preload("res://live2d.gd")
## Höhe der Figur in logischen Pixeln.
const HEIGHT := 360.0
const WALK_PACE := 88.0

var link := Link.new()
var body := Body.new()
var camera := Camera3D.new()
## `figure.gd` oder `live2d.gd`, beide mit derselben Schnittstelle.
var figure: Node
## Feste Pose (sitzen, tanzen …); leer = stehen, laufen, fallen je nach Lage.
var pose := ""
var origin := Vector2i.ZERO
var extent := Vector2i.ZERO
var monitors: Array = []
var placed := false
var pointer := Vector2(-99999, -99999)
## Physische Pixel je Meter.
var ppm := 200.0
var shown_scale := 1.0
var hovered := false
var grab := Vector2.ZERO
var last_mouse := Vector2.ZERO
## Nur für Prüfungen: gedachter Mauszeiger statt des echten.
var test_mouse: Variant = null
var report_left := 0.0
## Vorführung ohne App: sie schlendert, sitzt und springt von selbst.
var demo := false
var demo_left := 4.0


func _ready() -> void:
	camera.projection = Camera3D.PROJECTION_ORTHOGONAL
	camera.position = Vector3(0, 0, 10)
	add_child(camera)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-35, 25, 0)
	add_child(sun)
	var world := WorldEnvironment.new()
	world.environment = Environment.new()
	world.environment.background_mode = Environment.BG_CLEAR_COLOR
	world.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	world.environment.ambient_light_color = Color.WHITE
	world.environment.ambient_light_energy = 0.6
	add_child(world)
	var args := OS.get_cmdline_user_args()
	figure = Live2d.new() if not args.is_empty() and args[0].ends_with(".model3.json") else Figure.new()
	add_child(figure)
	if args.is_empty() or not figure.open(args[0]):
		figure.queue_free()
		figure = Figure.new()
		add_child(figure)
		figure.add_child(_placeholder())
	elif args.size() > 1:
		figure.add_animations(args[1])
	demo = "--demo" in args
	print("FIGUR ", {"hoehe": figure.height, "bewegungen": figure.animations(), "mimik": figure.expressions()})
	link.message.connect(_on_message)
	link.open()


## Größe und Lage des Fensters setzt die App, denn Godot rechnet Monitore nicht in physischen
## Pixeln; hier kommen nur die Maße an.
func _cover_desktop(data: Dictionary) -> void:
	origin = Vector2i(data.bounds[0], data.bounds[1])
	extent = Vector2i(data.bounds[2], data.bounds[3])
	monitors = data.monitors
	body.areas.clear()
	for m: Dictionary in monitors:
		body.areas.append(Rect2(m.work[0], m.work[1], m.work[2], m.work[3]))
	if not placed:
		placed = true
		body.feet = Vector2(body.areas[0].get_center().x, body.areas[0].position.y + 100)


func _placeholder() -> Node3D:
	var root := Node3D.new()
	var mesh := MeshInstance3D.new()
	var capsule := CapsuleMesh.new()
	capsule.radius = 0.25
	capsule.height = 1.6
	mesh.mesh = capsule
	mesh.position.y = 0.8
	root.add_child(mesh)
	return root


func _process(delta: float) -> void:
	if not link.poll():
		get_tree().quit()
		return
	if not placed:
		return
	var target_scale := _monitor_scale(body.feet.x)
	shown_scale = move_toward(shown_scale, target_scale, delta)
	ppm = HEIGHT * shown_scale / figure.height
	_pointer()
	if demo and body.grounded:
		_stroll(delta)
	body.step(minf(delta, 0.1), shown_scale)
	camera.size = extent.y / ppm
	figure.place(_to_world(body.feet), body.feet - Vector2(origin), ppm)
	figure.look_at_pointer((last_mouse - body.feet) / (figure.height * ppm) + Vector2(0, 0.85))
	_animate()
	report_left -= delta
	if report_left <= 0.0:
		report_left = 0.1
		link.send({
			"type": "state", "x": body.feet.x, "y": body.feet.y, "support": body.support,
			"grounded": body.grounded, "hovered": hovered, "scale": shown_scale, "fps": Engine.get_frames_per_second(),
		})


func _stroll(delta: float) -> void:
	demo_left -= delta
	if demo_left > 0.0:
		return
	demo_left = randf_range(2.0, 6.0)
	pose = ""
	body.walk = 0.0
	figure.express("happy", 0.0)
	match randi() % 5:
		0:
			pose = "sit" if body.support != "" else ""
			figure.express("happy", 1.0)
		1:
			_on_message({"type": "jump", "vx": randf_range(-300.0, 300.0)})
		2, 3:
			_on_message({"type": "walk", "direction": 1 if randf() < 0.5 else -1})


func _animate() -> void:
	figure.facing = signf(body.walk) if body.grounded else 0.0
	if body.held or not body.grounded:
		figure.play("fall")
	elif not is_zero_approx(body.walk):
		figure.play("walk")
	else:
		figure.play(pose if pose != "" else "idle")


func _monitor_scale(x: float) -> float:
	for m: Dictionary in monitors:
		if x >= m.area[0] and x < m.area[0] + m.area[2]:
			return m.scale
	return shown_scale


func _to_world(at: Vector2) -> Vector3:
	var p := at - Vector2(origin)
	return Vector3((p.x - extent.x / 2.0) / ppm, (extent.y / 2.0 - p.y) / ppm, 0)


## Klicks gehen durch das Fenster, außer der Zeiger liegt auf der Figur.
func _pointer() -> void:
	var mouse: Vector2 = test_mouse if test_mouse != null else pointer
	var over := body.held or _hit(mouse)
	if over != hovered:
		hovered = over
		link.send({"type": "hover", "on": over})
	if body.held:
		body.velocity = body.velocity.lerp((mouse - last_mouse) / maxf(get_process_delta_time(), 0.001), 0.4)
		body.feet = mouse + grab
	last_mouse = mouse


func _hit(mouse: Vector2) -> bool:
	var height: float = figure.height * ppm
	var rect := Rect2(body.feet.x - height * 0.16, body.feet.y - height, height * 0.32, height)
	return rect.has_point(mouse)


func _input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		if event.pressed and hovered:
			body.held = true
			grab = body.feet - last_mouse
		elif not event.pressed and body.held:
			body.held = false
			body.velocity = body.velocity.limit_length(2600.0 * shown_scale)


func _on_message(data: Dictionary) -> void:
	match data.get("type"):
		"desktop":
			_cover_desktop(data)
		"pointer":
			pointer = Vector2(data.x, data.y)
		"platforms":
			body.platforms = data.list
		"walk":
			body.walk = float(data.direction) * WALK_PACE * shown_scale
		"pose":
			pose = data.name
		"express":
			figure.express(data.name, data.weight)
		"jump":
			if body.grounded:
				body.grounded = false
				body.support = ""
				body.velocity = Vector2(data.get("vx", 0.0), -1000.0) * shown_scale
		"drop":
			body.feet = Vector2(data.x, data.y)
			body.velocity = Vector2(data.get("vx", 0.0), 0)
			body.support = ""
			body.grounded = false
		"shot":
			_shot.call_deferred(Rect2i(data.x, data.y, data.w, data.h), data.path)
		"mouse":
			test_mouse = null if data.get("x") == null else Vector2(data.x, data.y)


## Nur für Prüfungen: ein Ausschnitt des Desktops, wie die Figur ihn zeichnet.
func _shot(area: Rect2i, path: String) -> void:
	await RenderingServer.frame_post_draw
	var image := get_viewport().get_texture().get_image()
	image.get_region(Rect2i(area.position - origin, area.size)).save_png(path)
	link.send({"type": "shot", "path": path, "window": [image.get_width(), image.get_height()]})

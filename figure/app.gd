extends Node2D
## Die Figur in der App (Roadmap G2): Verhalten, Pose und Kamera kommen fertig aus dem Pet-Fenster,
## hier wird nur gezeichnet. Das durchsichtige Fenster legt Rust um eine Figur, bei mehreren über alle Monitore; jede Figur
## (Pet und Gast) zeichnet in eine eigene Fläche, die größer ist als ihr Pet-Fenster.

const Link := preload("res://link.gd")
const Streamed := preload("res://streamed.gd")

var link := Link.new()
var figures := {}


func _ready() -> void:
	# Neu gezeichnet wird nur, wenn ein Bild ankommt; nachgesehen wird öfter, damit es nicht wartet.
	OS.low_processor_usage_mode = true
	OS.low_processor_usage_mode_sleep_usec = 4000
	Engine.max_fps = 0
	link.message.connect(_on_message)
	link.open()


func _process(_delta: float) -> void:
	if not link.poll():
		get_tree().quit()


func _on_message(data: Dictionary) -> void:
	var id: String = data.get("id", "")
	var figure: Streamed = figures.get(id)
	match data.get("type"):
		"open":
			_close(id)
			figure = Streamed.new()
			add_child(figure)
			var problem := figure.open(data)
			if problem != "":
				figure.queue_free()
				link.send({"type": "failed", "id": id, "reason": problem})
				return
			figures[id] = figure
			link.send({"type": "opened", "id": id})
		"frame":
			if figure:
				figure.desktop = Vector2(data.left, data.top)
				figure.window = Vector2(data.x, data.y)
				figure.show_frame(Marshalls.base64_to_raw(data.data).to_float32_array())
		"at":
			if figure:
				figure.desktop = Vector2(data.left, data.top)
				figure.window = Vector2(data.x, data.y)
				figure.place()
		"away":
			if figure:
				figure.visible = not data.on
		"parts":
			if figure:
				figure.hide_parts(data.hidden)
		"toon":
			if figure:
				figure.set_toon(data.on)
		"wear":
			if figure:
				figure.wear(data.items)
		"close":
			_close(id)
		"shot":
			_shot.call_deferred(id, data.path)


func _close(id: String) -> void:
	if figures.has(id):
		figures[id].queue_free()
		figures.erase(id)


## Nur für Prüfungen: das ganze Fenster als Bild.
func _shot(id: String, path: String) -> void:
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png(path)
	link.send({"type": "shot", "id": id, "path": path})

extends RefCounted
## Körper der Figur auf dem Desktop: Füße in physischen Bildschirmpixeln. Kleine Fassung von
## `petPhysics.ts`: fallen, auf Fensterkanten landen, darauf laufen, mit dem Fenster mitgehen.

const GRAVITY := 2600.0
const MAX_FALL := 2400.0
const AIR_DRAG := 0.6
const SUPPORT_TOLERANCE := 2.0
const LANDING_GRACE := 28.0
const SAME_WIDTH := 4.0

var feet := Vector2.ZERO
var velocity := Vector2.ZERO
## Fenster, auf dem sie steht; leer = Boden oder Luft.
var support := ""
var edge := {}
var grounded := false
var held := false
var walk := 0.0
var platforms: Array = []
## Arbeitsflächen der Monitore (ohne Taskleiste).
var areas: Array[Rect2] = []


func area_at(x: float) -> Rect2:
	var best := areas[0]
	var distance := INF
	for area in areas:
		var d: float = maxf(maxf(area.position.x - x, x - area.end.x), 0.0)
		if d < distance:
			distance = d
			best = area
	return best


func _edge_below(x: float, from_y: float, to_y: float) -> Dictionary:
	var best := {}
	for p: Dictionary in platforms:
		if x >= p.left and x <= p.right and p.y >= from_y and p.y <= to_y:
			if best.is_empty() or p.y < best.y:
				best = p
	return best


## Das Fenster unter den Füßen: hat es sich bewegt, geht sie mit; ist die Kante weg, fällt sie.
func _follow_support() -> void:
	if support == "":
		return
	var now := {}
	for p: Dictionary in platforms:
		if p.id != support:
			continue
		var same: bool = absf((p.right - p.left) - (edge.right - edge.left)) <= SAME_WIDTH
		var dx: float = p.left - edge.left if same else 0.0
		if feet.x + dx >= p.left and feet.x + dx <= p.right:
			now = p
			feet += Vector2(dx, p.y - edge.y)
			break
	if now.is_empty():
		support = ""
		grounded = false
	else:
		edge = now


func step(delta: float, scale: float) -> void:
	if held:
		support = ""
		grounded = false
		return
	_follow_support()
	var left := INF
	var right := -INF
	for area in areas:
		left = minf(left, area.position.x)
		right = maxf(right, area.end.x)
	if grounded:
		feet.x += walk * delta
		if support != "" and (feet.x < edge.left or feet.x > edge.right):
			support = ""
			grounded = false
		elif support == "":
			var floor_y := area_at(feet.x).end.y
			# Der nächste Monitor darf tiefer liegen (fallen) oder höher (hinaufsteigen).
			if floor_y > feet.y + SUPPORT_TOLERANCE:
				grounded = false
			else:
				feet.y = floor_y
	if not grounded:
		velocity.y = minf(velocity.y + GRAVITY * scale * delta, MAX_FALL * scale)
		velocity.x *= pow(1.0 - AIR_DRAG, delta)
		var before := feet
		feet += velocity * delta
		var hit := _edge_below(feet.x, before.y - LANDING_GRACE * scale if velocity.y < 400.0 * scale else before.y, feet.y)
		var ground := area_at(feet.x).end.y
		if not hit.is_empty() and hit.y < ground:
			feet.y = hit.y
			support = hit.id
			edge = hit
			_land()
		elif feet.y >= ground:
			feet.y = ground
			_land()
	feet.x = clampf(feet.x, left + 20.0, right - 20.0)


func _land() -> void:
	velocity = Vector2.ZERO
	grounded = true

extends RefCounted
## Verbindung zur App: JSON-Zeilen über Loopback. Port und Schlüssel kommen über die Umgebung.

signal message(data: Dictionary)

var _peer := StreamPeerTCP.new()
var _buffer := PackedByteArray()
var _greeted := false
var _enabled := false


func open() -> void:
	var port := OS.get_environment("OTAKUSOUL_FIGURE_PORT").to_int()
	if port <= 0:
		return
	_enabled = _peer.connect_to_host("127.0.0.1", port) == OK


## Liest alles Wartende; false, sobald die App weg ist (dann beendet sich die Figur).
func poll() -> bool:
	if not _enabled:
		return true
	_peer.poll()
	match _peer.get_status():
		StreamPeerTCP.STATUS_CONNECTING:
			return true
		StreamPeerTCP.STATUS_CONNECTED:
			pass
		_:
			return false
	if not _greeted:
		_greeted = true
		_peer.set_no_delay(true)
		send({"type": "hello", "token": OS.get_environment("OTAKUSOUL_FIGURE_TOKEN"),
			"window": DisplayServer.window_get_native_handle(DisplayServer.WINDOW_HANDLE)})
	var waiting := _peer.get_available_bytes()
	if waiting > 0:
		_buffer.append_array(_peer.get_data(waiting)[1])
		var end := _buffer.find(10)
		while end >= 0:
			var data: Variant = JSON.parse_string(_buffer.slice(0, end).get_string_from_utf8())
			_buffer = _buffer.slice(end + 1)
			if data is Dictionary:
				message.emit(data)
			end = _buffer.find(10)
	return true


func send(data: Dictionary) -> void:
	if _enabled and _peer.get_status() == StreamPeerTCP.STATUS_CONNECTED:
		_peer.put_data((JSON.stringify(data) + "\n").to_utf8_buffer())

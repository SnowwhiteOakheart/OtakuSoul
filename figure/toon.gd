extends RefCounted
## Cartoon-Look für glTF-Figuren wie `toonLook.ts`: Licht in drei Stufen und eine dunkle Umrisslinie.
## Ausgeschnittene und durchscheinende Teile (Haare, Wimpern) bekommen keine Linie.

## Anteil an der Höhe des Pet-Fensters; nach Augenmaß so fein wie `OutlineEffect` mit 0,0035.
const LINE := 0.002

static var _shaders := {}


## `room`: um so viel höher ist die Zeichenfläche als das Pet-Fenster.
static func twin(source: Material, room: float) -> Material:
	var plain := source as BaseMaterial3D
	if plain == null:
		return source
	var solid := plain.transparency == BaseMaterial3D.TRANSPARENCY_DISABLED
	var cut := plain.transparency == BaseMaterial3D.TRANSPARENCY_ALPHA_SCISSOR
	var look := ShaderMaterial.new()
	look.shader = _shader(plain, solid, cut)
	look.render_priority = plain.render_priority
	look.set_shader_parameter("tint", plain.albedo_color)
	look.set_shader_parameter("picture", plain.albedo_texture)
	look.set_shader_parameter("cut_at", plain.alpha_scissor_threshold)
	look.set_shader_parameter("uv_scale", plain.uv1_scale)
	look.set_shader_parameter("uv_offset", plain.uv1_offset)
	if plain.normal_enabled:
		look.set_shader_parameter("bumps", plain.normal_texture)
		look.set_shader_parameter("bump_scale", plain.normal_scale)
	if plain.emission_enabled:
		look.set_shader_parameter("glow", plain.emission * plain.emission_energy_multiplier)
		look.set_shader_parameter("glow_picture", plain.emission_texture)
	if solid:
		var line := ShaderMaterial.new()
		line.shader = _line_shader()
		line.set_shader_parameter("width", LINE / room)
		look.next_pass = line
	return look


static func _shader(plain: BaseMaterial3D, solid: bool, cut: bool) -> Shader:
	var modes := ["specular_disabled", "shadows_disabled"]
	modes.append(["cull_back", "cull_front", "cull_disabled"][plain.cull_mode])
	if not solid and not cut:
		modes.append("depth_draw_never" if plain.depth_draw_mode == BaseMaterial3D.DEPTH_DRAW_DISABLED else "depth_draw_opaque")
	var alpha := "" if solid else "ALPHA = colour.a;"
	if cut:
		alpha += " ALPHA_SCISSOR_THRESHOLD = cut_at;"
	var vertex_colour := "colour *= COLOR;" if plain.vertex_color_use_as_albedo else ""
	var bumps := "NORMAL_MAP = texture(bumps, uv).rgb; NORMAL_MAP_DEPTH = bump_scale;" if plain.normal_enabled else ""
	var code := """shader_type spatial;
render_mode %s;
uniform vec4 tint : source_color = vec4(1.0);
uniform sampler2D picture : source_color, hint_default_white, filter_linear_mipmap, repeat_enable;
uniform sampler2D bumps : hint_normal, filter_linear_mipmap, repeat_enable;
uniform sampler2D glow_picture : source_color, hint_default_white, filter_linear_mipmap, repeat_enable;
uniform vec4 glow : source_color = vec4(0.0, 0.0, 0.0, 1.0);
uniform float bump_scale = 1.0;
uniform float cut_at = 0.5;
uniform vec3 uv_scale = vec3(1.0);
uniform vec3 uv_offset = vec3(0.0);
void fragment() {
	vec2 uv = UV * uv_scale.xy + uv_offset.xy;
	vec4 colour = texture(picture, uv) * tint;
	%s
	ALBEDO = colour.rgb;
	ROUGHNESS = 1.0;
	EMISSION = glow.rgb * texture(glow_picture, uv).rgb;
	%s
	%s
}
void light() {
	float facing = dot(NORMAL, LIGHT) * 0.5 + 0.5;
	float level = facing < 0.3333 ? 0.686 : (facing < 0.6667 ? 0.882 : 1.0);
	DIFFUSE_LIGHT += LIGHT_COLOR * ATTENUATION * level / PI;
}""" % [", ".join(modes), vertex_colour, bumps, alpha]
	return _cached(code)


static func _line_shader() -> Shader:
	return _cached("""shader_type spatial;
render_mode unshaded, cull_front, shadows_disabled;
uniform float width = 0.0035;
void vertex() {
	vec4 here = PROJECTION_MATRIX * MODELVIEW_MATRIX * vec4(VERTEX, 1.0);
	vec4 out_there = PROJECTION_MATRIX * MODELVIEW_MATRIX * vec4(VERTEX + NORMAL, 1.0);
	here.xy += normalize(out_there - here).xy * width * here.w;
	POSITION = here;
}
void fragment() {
	ALBEDO = vec3(0.16, 0.11, 0.14);
}""")


static func _cached(code: String) -> Shader:
	if not _shaders.has(code):
		var shader := Shader.new()
		shader.code = code
		_shaders[code] = shader
	return _shaders[code]

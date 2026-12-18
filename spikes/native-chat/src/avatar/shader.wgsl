// Vereinfachtes MToon: Grundfarbe aus der Textur, harte Licht-/Schattenkante mit der
// Schattenfarbe des Materials, leichter Randlicht-Schimmer in OtakuSoul-Cyan.

struct Globals {
    view_proj: mat4x4<f32>,
    light_dir: vec4<f32>,
    camera_pos: vec4<f32>,
};
@group(0) @binding(0) var<uniform> g: Globals;
@group(0) @binding(1) var<storage, read> bones: array<mat4x4<f32>>;

struct Material {
    color: vec4<f32>,
    shade: vec4<f32>,
    // x: Alpha-Grenze, y: Modus (0 deckend, 1 Maske, 2 Mischen)
    params: vec4<f32>,
};
@group(1) @binding(0) var<uniform> m: Material;
@group(1) @binding(1) var tex: texture_2d<f32>;
@group(1) @binding(2) var samp: sampler;

struct VIn {
    @location(0) pos: vec3<f32>,
    @location(1) normal: vec3<f32>,
    @location(2) uv: vec2<f32>,
    @location(3) joints: vec4<u32>,
    @location(4) weights: vec4<f32>,
};

struct VOut {
    @builtin(position) clip: vec4<f32>,
    @location(0) normal: vec3<f32>,
    @location(1) uv: vec2<f32>,
    @location(2) world: vec3<f32>,
};

@vertex
fn vs_main(v: VIn) -> VOut {
    let skin = v.weights.x * bones[v.joints.x]
        + v.weights.y * bones[v.joints.y]
        + v.weights.z * bones[v.joints.z]
        + v.weights.w * bones[v.joints.w];
    let world = skin * vec4<f32>(v.pos, 1.0);
    var out: VOut;
    out.clip = g.view_proj * world;
    out.normal = normalize((skin * vec4<f32>(v.normal, 0.0)).xyz);
    out.uv = v.uv;
    out.world = world.xyz;
    return out;
}

@fragment
fn fs_main(in: VOut, @builtin(front_facing) front: bool) -> @location(0) vec4<f32> {
    let base = textureSample(tex, samp, in.uv) * m.color;
    if (m.params.y > 0.5 && m.params.y < 1.5 && base.a < m.params.x) {
        discard;
    }
    var n = normalize(in.normal);
    if (!front) {
        n = -n;
    }
    let l = normalize(g.light_dir.xyz);
    let ndl = dot(n, l) * 0.5 + 0.5;
    let lit = smoothstep(0.38, 0.48, ndl);
    var rgb = mix(base.rgb * m.shade.rgb, base.rgb, lit);
    let view = normalize(g.camera_pos.xyz - in.world);
    let rim = pow(1.0 - clamp(dot(n, view), 0.0, 1.0), 4.0);
    rgb += vec3<f32>(0.13, 0.83, 0.93) * rim * 0.12;
    let a = select(1.0, base.a, m.params.y > 1.5);
    return vec4<f32>(rgb, a);
}

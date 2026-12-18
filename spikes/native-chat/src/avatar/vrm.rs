//! Minimaler VRM-Lader (VRM 0.x und 1.0): Knoten, Skins, Meshes, Morph-Targets, Materialien,
//! Humanoid-Knochen und Ausdrücke. Federknochen (Haare, Rock) und Constraints fehlen bewusst.

use std::collections::HashMap;
use std::path::Path;

use anyhow::{Context, Result, bail};
use glam::{Mat4, Quat, Vec3};
use serde_json::Value;

pub struct Node {
    pub parent: Option<usize>,
    pub t: Vec3,
    pub r: Quat,
    pub s: Vec3,
}

pub struct Skin {
    pub joints: Vec<usize>,
    pub inverse_bind: Vec<Mat4>,
}

pub struct Primitive {
    pub positions: Vec<[f32; 3]>,
    pub normals: Vec<[f32; 3]>,
    pub uvs: Vec<[f32; 2]>,
    /// Bereits als Index in die gemeinsame Knochenpalette.
    pub joints: Vec<[u32; 4]>,
    pub weights: Vec<[f32; 4]>,
    pub indices: Vec<u32>,
    /// Positionsdeltas je Morph-Target.
    pub targets: Vec<Vec<[f32; 3]>>,
    pub material: Option<usize>,
}

/// Ein Mesh an einem Knoten (Meshes können mehrfach vorkommen).
pub struct MeshInstance {
    pub node: usize,
    pub mesh: usize,
    pub primitives: Vec<Primitive>,
}

#[derive(Clone, Copy, PartialEq)]
pub enum AlphaMode {
    Opaque,
    Mask,
    Blend,
}

pub struct Material {
    pub color: [f32; 4],
    pub shade: [f32; 3],
    pub texture: Option<usize>,
    pub alpha: AlphaMode,
    pub cutoff: f32,
}

pub struct Bind {
    /// Mesh-Index (VRM 0) oder Knoten-Index (VRM 1), siehe `by_node`.
    pub target: usize,
    pub by_node: bool,
    pub morph: usize,
    pub weight: f32,
}

pub struct Vrm {
    pub version: u8,
    pub nodes: Vec<Node>,
    /// Reihenfolge, in der Eltern vor Kindern stehen.
    pub order: Vec<usize>,
    pub skins: Vec<Skin>,
    /// Startindex jedes Skins in der Palette; danach folgen starre Mesh-Knoten.
    pub skin_offsets: Vec<u32>,
    pub rigid_slots: Vec<(u32, usize)>,
    pub palette_len: usize,
    pub meshes: Vec<MeshInstance>,
    pub materials: Vec<Material>,
    pub images: Vec<image::RgbaImage>,
    pub texture_image: Vec<Option<usize>>,
    pub bones: HashMap<String, usize>,
    pub expressions: HashMap<String, Vec<Bind>>,
}

impl Vrm {
    pub fn load(path: &Path) -> Result<Self> {
        let bytes = std::fs::read(path).with_context(|| format!("{path:?} lesen"))?;
        if bytes.len() < 20 || &bytes[0..4] != b"glTF" {
            bail!("keine GLB-Datei");
        }
        let json_len = u32::from_le_bytes(bytes[12..16].try_into()?) as usize;
        let root: Value = serde_json::from_slice(&bytes[20..20 + json_len])?;
        let gltf = gltf::Gltf::from_slice_without_validation(&bytes)?;
        let blob = gltf.blob.as_deref().context("GLB ohne Binärteil")?;
        let doc = &gltf.document;

        // Knoten und Hierarchie
        let mut nodes: Vec<Node> = doc
            .nodes()
            .map(|n| {
                let (t, r, s) = n.transform().decomposed();
                Node { parent: None, t: Vec3::from(t), r: Quat::from_array(r), s: Vec3::from(s) }
            })
            .collect();
        for n in doc.nodes() {
            for c in n.children() {
                nodes[c.index()].parent = Some(n.index());
            }
        }
        let mut order = Vec::with_capacity(nodes.len());
        let mut stack: Vec<usize> = (0..nodes.len()).filter(|&i| nodes[i].parent.is_none()).collect();
        let children: Vec<Vec<usize>> = doc.nodes().map(|n| n.children().map(|c| c.index()).collect()).collect();
        while let Some(i) = stack.pop() {
            order.push(i);
            stack.extend(children[i].iter().copied());
        }

        // Skins
        let mut skins = Vec::new();
        let mut skin_offsets = Vec::new();
        let mut palette_len = 0u32;
        for skin in doc.skins() {
            let joints: Vec<usize> = skin.joints().map(|j| j.index()).collect();
            let reader = skin.reader(|_| Some(blob));
            let inverse_bind: Vec<Mat4> = reader
                .read_inverse_bind_matrices()
                .map(|it| it.map(|m| Mat4::from_cols_array_2d(&m)).collect())
                .unwrap_or_else(|| vec![Mat4::IDENTITY; joints.len()]);
            skin_offsets.push(palette_len);
            palette_len += joints.len() as u32;
            skins.push(Skin { joints, inverse_bind });
        }

        // Meshes
        let mut meshes = Vec::new();
        let mut rigid_slots = Vec::new();
        for n in doc.nodes() {
            let Some(mesh) = n.mesh() else { continue };
            let (offset, rigid) = match n.skin() {
                Some(s) => (skin_offsets[s.index()], false),
                None => {
                    let slot = palette_len;
                    palette_len += 1;
                    rigid_slots.push((slot, n.index()));
                    (slot, true)
                }
            };
            let mut primitives = Vec::new();
            for p in mesh.primitives() {
                let r = p.reader(|_| Some(blob));
                let Some(positions) = r.read_positions().map(|i| i.collect::<Vec<_>>()) else { continue };
                let count = positions.len();
                let normals = r.read_normals().map(|i| i.collect()).unwrap_or_else(|| vec![[0.0, 1.0, 0.0]; count]);
                let uvs = r.read_tex_coords(0).map(|t| t.into_f32().collect()).unwrap_or_else(|| vec![[0.0; 2]; count]);
                let (joints, weights) = if rigid {
                    (vec![[offset, 0, 0, 0]; count], vec![[1.0, 0.0, 0.0, 0.0]; count])
                } else {
                    let j: Vec<[u32; 4]> = r
                        .read_joints(0)
                        .map(|j| j.into_u16().map(|a| a.map(|x| x as u32 + offset)).collect())
                        .unwrap_or_else(|| vec![[offset; 4]; count]);
                    let w: Vec<[f32; 4]> = r
                        .read_weights(0)
                        .map(|w| w.into_f32().collect())
                        .unwrap_or_else(|| vec![[1.0, 0.0, 0.0, 0.0]; count]);
                    (j, w)
                };
                let indices = r.read_indices().map(|i| i.into_u32().collect()).unwrap_or_else(|| (0..count as u32).collect());
                let targets = r
                    .read_morph_targets()
                    .map(|(pos, _, _)| pos.map(|p| p.collect()).unwrap_or_else(|| vec![[0.0; 3]; count]))
                    .collect();
                primitives.push(Primitive {
                    positions,
                    normals,
                    uvs,
                    joints,
                    weights,
                    indices,
                    targets,
                    material: p.material().index(),
                });
            }
            meshes.push(MeshInstance { node: n.index(), mesh: mesh.index(), primitives });
        }

        // Bilder (PNG/JPEG im Binärteil)
        let mut images = Vec::new();
        for img in doc.images() {
            let decoded = match img.source() {
                gltf::image::Source::View { view, .. } => {
                    let start = view.offset();
                    image::load_from_memory(&blob[start..start + view.length()]).map(|i| i.to_rgba8()).ok()
                }
                gltf::image::Source::Uri { .. } => None,
            };
            images.push(decoded.unwrap_or_else(|| image::RgbaImage::from_pixel(1, 1, image::Rgba([255; 4]))));
        }
        let texture_image = doc.textures().map(|t| t.source().map(|i| i.index())).collect();

        // Materialien; die MToon-Schattenfarbe kommt aus der jeweiligen VRM-Erweiterung.
        let vrm0 = root.pointer("/extensions/VRM").cloned();
        let vrm0_props = vrm0.as_ref().and_then(|v| v["materialProperties"].as_array().cloned()).unwrap_or_default();
        let materials = doc
            .materials()
            .enumerate()
            .map(|(i, m)| {
                let pbr = m.pbr_metallic_roughness();
                let color = pbr.base_color_factor();
                let mut shade = [color[0] * 0.78, color[1] * 0.74, color[2] * 0.86];
                if let Some(s) = root.pointer(&format!("/materials/{i}/extensions/VRMC_materials_mtoon/shadeColorFactor")).and_then(|v| v.as_array()) {
                    shade = [0, 1, 2].map(|k| s.get(k).and_then(Value::as_f64).unwrap_or(0.8) as f32);
                } else if let Some(s) = vrm0_props.get(i).and_then(|p| p.pointer("/vectorProperties/_ShadeColor")).and_then(|v| v.as_array()) {
                    shade = [0, 1, 2].map(|k| s.get(k).and_then(Value::as_f64).unwrap_or(0.8) as f32);
                }
                let alpha = match m.alpha_mode() {
                    gltf::material::AlphaMode::Opaque => AlphaMode::Opaque,
                    gltf::material::AlphaMode::Mask => AlphaMode::Mask,
                    gltf::material::AlphaMode::Blend => AlphaMode::Blend,
                };
                Material {
                    color,
                    shade,
                    texture: pbr.base_color_texture().map(|t| t.texture().index()),
                    alpha,
                    cutoff: m.alpha_cutoff().unwrap_or(0.5),
                }
            })
            .collect();

        // Humanoid und Ausdrücke
        let mut bones = HashMap::new();
        let mut expressions: HashMap<String, Vec<Bind>> = HashMap::new();
        let version;
        if let Some(v1) = root.pointer("/extensions/VRMC_vrm") {
            version = 1;
            if let Some(map) = v1.pointer("/humanoid/humanBones").and_then(Value::as_object) {
                for (name, b) in map {
                    if let Some(n) = b["node"].as_u64() {
                        bones.insert(name.clone(), n as usize);
                    }
                }
            }
            if let Some(map) = v1.pointer("/expressions/preset").and_then(Value::as_object) {
                for (name, e) in map {
                    let binds = e["morphTargetBinds"].as_array().into_iter().flatten().filter_map(|b| {
                        Some(Bind {
                            target: b["node"].as_u64()? as usize,
                            by_node: true,
                            morph: b["index"].as_u64()? as usize,
                            weight: b["weight"].as_f64().unwrap_or(1.0) as f32,
                        })
                    });
                    expressions.insert(name.clone(), binds.collect());
                }
            }
        } else if let Some(v0) = vrm0 {
            version = 0;
            for b in v0.pointer("/humanoid/humanBones").and_then(Value::as_array).into_iter().flatten() {
                if let (Some(name), Some(n)) = (b["bone"].as_str(), b["node"].as_u64()) {
                    bones.insert(name.to_string(), n as usize);
                }
            }
            for g in v0.pointer("/blendShapeMaster/blendShapeGroups").and_then(Value::as_array).into_iter().flatten() {
                let preset = g["presetName"].as_str().filter(|p| !p.is_empty() && *p != "unknown");
                let Some(name) = preset.or(g["name"].as_str()) else { continue };
                // VRM 0 nennt einige Ausdrücke anders als VRM 1.
                let name = match name.to_ascii_lowercase().as_str() {
                    "joy" => "happy".to_string(),
                    "sorrow" => "sad".to_string(),
                    "fun" => "relaxed".to_string(),
                    "a" => "aa".to_string(),
                    other => other.to_string(),
                };
                let binds = g["binds"].as_array().into_iter().flatten().filter_map(|b| {
                    Some(Bind {
                        target: b["mesh"].as_u64()? as usize,
                        by_node: false,
                        morph: b["index"].as_u64()? as usize,
                        weight: (b["weight"].as_f64().unwrap_or(100.0) / 100.0) as f32,
                    })
                });
                expressions.entry(name).or_default().extend(binds);
            }
        } else {
            bail!("keine VRM-Erweiterung gefunden");
        }

        Ok(Self {
            version,
            nodes,
            order,
            skins,
            skin_offsets,
            rigid_slots,
            palette_len: palette_len as usize,
            meshes,
            materials,
            images,
            texture_image,
            bones,
            expressions,
        })
    }

    /// Weltmatrizen aller Knoten für die gegebenen lokalen Rotationen.
    pub fn globals(&self, rotations: &[Quat]) -> Vec<Mat4> {
        let mut g = vec![Mat4::IDENTITY; self.nodes.len()];
        for &i in &self.order {
            let n = &self.nodes[i];
            let local = Mat4::from_scale_rotation_translation(n.s, rotations[i], n.t);
            g[i] = match n.parent {
                Some(p) => g[p] * local,
                None => local,
            };
        }
        g
    }

    /// Knochenpalette für den Shader: Skin-Gelenke, danach starre Mesh-Knoten.
    pub fn palette(&self, globals: &[Mat4]) -> Vec<Mat4> {
        let mut out = vec![Mat4::IDENTITY; self.palette_len];
        for (s, skin) in self.skins.iter().enumerate() {
            let off = self.skin_offsets[s] as usize;
            for (j, &node) in skin.joints.iter().enumerate() {
                out[off + j] = globals[node] * skin.inverse_bind[j];
            }
        }
        for &(slot, node) in &self.rigid_slots {
            out[slot as usize] = globals[node];
        }
        out
    }
}

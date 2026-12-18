//! Der Avatar in reinem Rust: eigener Render-Thread mit wgpu, Pose und Ausdrücke prozedural.
//! Ersetzt für diesen Spike `VrmViewer.tsx` und three-vrm.

mod render;
mod vrm;

use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::time::{Duration, Instant};

use anyhow::Result;
use glam::{Mat4, Quat, Vec3};
use gpui_kit::RenderImage;
use parking_lot::Mutex;

use vrm::Vrm;

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Emotion {
    Neutral,
    Happy,
    Sad,
    Angry,
    Surprised,
    Thinking,
}

impl Emotion {
    pub fn label(self) -> &'static str {
        match self {
            Emotion::Neutral => "Neutral",
            Emotion::Happy => "Glücklich",
            Emotion::Sad => "Traurig",
            Emotion::Angry => "Wütend",
            Emotion::Surprised => "Überrascht",
            Emotion::Thinking => "Nachdenklich",
        }
    }

    fn expression(self) -> Option<&'static str> {
        match self {
            Emotion::Neutral => None,
            Emotion::Happy => Some("happy"),
            Emotion::Sad => Some("sad"),
            Emotion::Angry => Some("angry"),
            Emotion::Surprised => Some("surprised"),
            Emotion::Thinking => Some("relaxed"),
        }
    }
}

struct Control {
    emotion: Mutex<Emotion>,
    talking: AtomicBool,
    /// Breite, Höhe (logische Pixel) und Skalierung als f32-Bits.
    width: AtomicU32,
    height: AtomicU32,
    scale: AtomicU32,
    pub frame_ns: AtomicU64,
}

pub struct AvatarHandle {
    pub frames: flume::Receiver<Arc<RenderImage>>,
    control: Arc<Control>,
}

impl AvatarHandle {
    pub fn spawn(path: PathBuf) -> Result<Self> {
        let control = Arc::new(Control {
            emotion: Mutex::new(Emotion::Neutral),
            talking: AtomicBool::new(false),
            width: AtomicU32::new(560f32.to_bits()),
            height: AtomicU32::new(1100f32.to_bits()),
            scale: AtomicU32::new(1f32.to_bits()),
            frame_ns: AtomicU64::new(0),
        });
        let (tx, rx) = flume::bounded(1);
        let c = control.clone();
        std::thread::Builder::new().name("avatar".into()).spawn(move || {
            if let Err(e) = run(path, c, tx) {
                eprintln!("Avatar-Thread: {e:#}");
            }
        })?;
        Ok(Self { frames: rx, control })
    }

    pub fn set_emotion(&self, e: Emotion) {
        *self.control.emotion.lock() = e;
    }

    pub fn set_talking(&self, on: bool) {
        self.control.talking.store(on, Ordering::Relaxed);
    }

    pub fn set_viewport(&self, w: f32, h: f32, scale: f32) {
        self.control.width.store(w.to_bits(), Ordering::Relaxed);
        self.control.height.store(h.to_bits(), Ordering::Relaxed);
        self.control.scale.store(scale.to_bits(), Ordering::Relaxed);
    }

}

fn run(path: PathBuf, control: Arc<Control>, tx: flume::Sender<Arc<RenderImage>>) -> Result<()> {
    let t0 = Instant::now();
    let mut model = Vrm::load(&path)?;
    let mut renderer = render::Renderer::new(&model)?;
    // Die Texturen liegen jetzt auf der GPU; die dekodierten Kopien im RAM braucht niemand mehr.
    model.images = Vec::new();
    eprintln!(
        "Avatar: {:?} (VRM {}) in {:?} geladen, GPU {}, {} Meshes, {} Ausdrücke",
        path.file_name().unwrap_or_default(),
        model.version,
        t0.elapsed(),
        renderer.adapter_name,
        model.meshes.len(),
        model.expressions.len()
    );

    let rest: Vec<Quat> = model.nodes.iter().map(|n| n.r).collect();
    let rest_globals = model.globals(&rest);
    let bone = |name: &str| model.bones.get(name).copied();
    let world_pos = |name: &str| bone(name).map(|i| rest_globals[i].w_axis.truncate());

    // VRM 0 schaut nach -Z, VRM 1 nach +Z.
    let facing = if model.version == 0 { -1.0 } else { 1.0 };
    let head_y = world_pos("head").map(|p| p.y).unwrap_or(1.4);
    let hips_y = world_pos("hips").map(|p| p.y).unwrap_or(0.9);

    let mut weights: Vec<Vec<f32>> = model
        .meshes
        .iter()
        .map(|m| vec![0.0; m.primitives.first().map(|p| p.targets.len()).unwrap_or(0)])
        .collect();
    let mut expression_level: std::collections::HashMap<&'static str, f32> = Default::default();
    let mut next_blink = 2.5f32;
    let frame = Duration::from_millis(33);

    loop {
        let tick = Instant::now();
        let t = t0.elapsed().as_secs_f32();
        let scale = f32::from_bits(control.scale.load(Ordering::Relaxed)).max(1.0);
        let w = (f32::from_bits(control.width.load(Ordering::Relaxed)) * scale).clamp(64.0, 2048.0) as u32;
        let h = (f32::from_bits(control.height.load(Ordering::Relaxed)) * scale).clamp(64.0, 2048.0) as u32;
        let emotion = *control.emotion.lock();
        let talking = control.talking.load(Ordering::Relaxed);

        // Pose: Arme aus der T-Pose senken, Atmung, leichtes Wiegen.
        let mut rot = rest.clone();
        let mut globals = rest_globals.clone();
        let turn = |rot: &mut Vec<Quat>, globals: &mut Vec<Mat4>, name: &str, world: Quat| {
            let Some(i) = bone(name) else { return };
            let parent = model.nodes[i].parent.map(|p| globals[p].to_scale_rotation_translation().1).unwrap_or(Quat::IDENTITY);
            rot[i] = parent.inverse() * world * parent * rot[i];
            *globals = model.globals(rot);
        };
        let breathe = (t * 1.6).sin();
        for (side, sign) in [("left", 1.0f32), ("right", -1.0f32)] {
            let upper = format!("{side}UpperArm");
            let lower = format!("{side}LowerArm");
            let dir = match (world_pos(&upper), world_pos(&lower)) {
                (Some(a), Some(b)) => (b.x - a.x).signum(),
                _ => sign,
            };
            let down = -dir * (1.18 + breathe * 0.015);
            turn(&mut rot, &mut globals, &upper, Quat::from_rotation_z(down) * Quat::from_rotation_x(0.12 * facing));
            turn(&mut rot, &mut globals, &lower, Quat::from_rotation_x(-0.35 * facing));
        }
        let think = if emotion == Emotion::Thinking { 1.0 } else { 0.0 };
        turn(&mut rot, &mut globals, "spine", Quat::from_rotation_x(breathe * 0.012 * facing) * Quat::from_rotation_z((t * 0.5).sin() * 0.015));
        turn(&mut rot, &mut globals, "neck", Quat::from_rotation_y((t * 0.37).sin() * 0.06));
        turn(
            &mut rot,
            &mut globals,
            "head",
            Quat::from_rotation_z((t * 0.53).sin() * 0.035 + think * 0.16) * Quat::from_rotation_x((t * 0.71).sin() * 0.02 + 0.04 * facing),
        );

        // Ausdrücke weich überblenden
        let mut wanted: Vec<(&'static str, f32)> = vec![("happy", 0.0), ("sad", 0.0), ("angry", 0.0), ("surprised", 0.0), ("relaxed", 0.0)];
        if let Some(e) = emotion.expression() {
            for x in wanted.iter_mut().filter(|x| x.0 == e) {
                x.1 = 0.85;
            }
        }
        let blink_phase = t - next_blink;
        let blink = if (0.0..0.16).contains(&blink_phase) {
            1.0 - (blink_phase / 0.08 - 1.0).abs()
        } else {
            if blink_phase >= 0.16 {
                next_blink = t + 2.5 + (t * 12.9898).sin().abs() * 3.0;
            }
            0.0
        };
        // Bei fröhlichem Gesicht schließen die Augen schon halb; nicht doppelt blinzeln.
        wanted.push(("blink", if emotion == Emotion::Happy { blink * 0.3 } else { blink }));
        wanted.push(("aa", if talking { ((t * 13.0).sin() * 0.5 + 0.5) * 0.7 } else { 0.0 }));

        let mut new_weights: Vec<Vec<f32>> = weights.iter().map(|w| vec![0.0; w.len()]).collect();
        for (name, target) in wanted {
            let level = expression_level.entry(name).or_insert(0.0);
            let speed = if matches!(name, "blink" | "aa") { 1.0 } else { 0.12 };
            *level += (target - *level) * speed;
            if *level < 0.001 {
                continue;
            }
            for b in model.expressions.get(name).into_iter().flatten() {
                for (mi, m) in model.meshes.iter().enumerate() {
                    let hit = if b.by_node { m.node == b.target } else { m.mesh == b.target };
                    if hit && b.morph < new_weights[mi].len() {
                        new_weights[mi][b.morph] = (new_weights[mi][b.morph] + b.weight * *level).min(1.0);
                    }
                }
            }
        }
        for (mi, m) in model.meshes.iter().enumerate() {
            if new_weights[mi] == weights[mi] {
                continue;
            }
            for (pi, p) in m.primitives.iter().enumerate() {
                let mut pos = p.positions.clone();
                for (ti, delta) in p.targets.iter().enumerate() {
                    let wgt = new_weights[mi].get(ti).copied().unwrap_or(0.0);
                    if wgt > 0.0 {
                        for (v, d) in pos.iter_mut().zip(delta) {
                            v[0] += d[0] * wgt;
                            v[1] += d[1] * wgt;
                            v[2] += d[2] * wgt;
                        }
                    }
                }
                renderer.upload_positions(mi, pi, &pos);
            }
        }
        weights = new_weights;

        // Kamera: Kopf bis Oberschenkel, wie in der heutigen Chat-Spalte.
        let aspect = w as f32 / h as f32;
        let fov = 22f32.to_radians();
        let top = head_y + 0.30;
        let bottom = hips_y * 0.38;
        let center_y = (top + bottom) / 2.0;
        let half = (top - bottom) / 2.0;
        let dist = half / (fov / 2.0).tan();
        let eye = Vec3::new(0.0, center_y + 0.05, facing * dist);
        let view = glam::camera::rh::view::look_at_mat4(eye, Vec3::new(0.0, center_y, 0.0), Vec3::Y);
        let proj = glam::camera::rh::proj::directx::perspective(fov, aspect, 0.05, 50.0);
        let palette = model.palette(&globals);
        let bgra = renderer.render(w, h, proj * view, eye, &palette);

        if let Some(buf) = image::ImageBuffer::<image::Rgba<u8>, _>::from_raw(w, h, bgra) {
            let img = Arc::new(RenderImage::new(vec![image::Frame::new(buf)]));
            match tx.try_send(img) {
                Ok(()) | Err(flume::TrySendError::Full(_)) => {}
                Err(flume::TrySendError::Disconnected(_)) => return Ok(()),
            }
        }
        control.frame_ns.store(tick.elapsed().as_nanos() as u64, Ordering::Relaxed);
        if let Some(rest) = frame.checked_sub(tick.elapsed()) {
            std::thread::sleep(rest);
        }
    }
}

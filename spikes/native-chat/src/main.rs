//! Spike: die Chat-Seite von OtakuSoul nativ (GPUI + wgpu), ohne Webview.
//! Start: `OTAKUSOUL_HOME=.home cargo run --release -- "Hatsune Miku"`

extern crate gpui_kit as gpui;

mod avatar;
mod data;
mod llm;
mod ui;

use std::time::Instant;

use std::borrow::Cow;

use gpui_kit::*;

/// Die Icons der App (Lucide) liegen im Spike; gpui-kit bündelt nur 107 davon.
struct SpikeAssets;

impl AssetSource for SpikeAssets {
    fn load(&self, path: &str) -> anyhow::Result<Option<Cow<'static, [u8]>>> {
        let own = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("assets").join(path);
        match std::fs::read(own) {
            Ok(bytes) => Ok(Some(Cow::Owned(bytes))),
            Err(_) => gpui_kit::assets::Assets.load(path),
        }
    }

    fn list(&self, path: &str) -> anyhow::Result<Vec<SharedString>> {
        gpui_kit::assets::Assets.list(path)
    }
}

fn main() {
    let started = Instant::now();
    if otakusoul_lib::modules::paths::isolated_home().is_none() {
        eprintln!("Bitte OTAKUSOUL_HOME auf eine Kopie des Datenordners setzen, damit nichts in Deine echte Datenbank schreibt.");
        std::process::exit(2);
    }
    let character = std::env::args().nth(1).unwrap_or_else(|| "Hatsune Miku".into());
    let profile = match data::load(&character) {
        Ok(p) => p,
        Err(e) => {
            eprintln!("Laden fehlgeschlagen: {e:#}");
            std::process::exit(1);
        }
    };
    eprintln!("Daten geladen nach {:?}: {} Nachrichten", started.elapsed(), profile.messages.len());

    gpui_kit::application().with_assets(SpikeAssets).run(move |cx| {
        gpui_kit::init(cx);
        let bounds = Bounds::centered(None, size(px(1720.), px(1220.)), cx);
        gpui_kit::open_window(
            WindowOptions {
                window_bounds: Some(WindowBounds::Windowed(bounds)),
                titlebar: Some(TitlebarOptions { title: Some("OtakuSoul (nativ)".into()), ..Default::default() }),
                ..Default::default()
            },
            cx,
            move |window, cx| cx.new(|cx| ui::ChatPage::new(profile, started, window, cx)),
        )
        .detach();
    });
}

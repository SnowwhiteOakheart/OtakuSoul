//! A figure as one file to hand to a friend (`.otakusoul`, a ZIP): the card, its lorebooks, how
//! its voice sounds, and the 3D model where the model itself says it may be passed on. Nothing is
//! uploaded. Never inside: API keys, addresses, cloned voices, paths, chats and memories, VRoid
//! Hub models (they may only be used by the account they were shared with).

use crate::modules::avatar_motions::read_gltf_json;
use crate::modules::characters::{
    CharacterCardV2, CharacterProfile, card_png_bytes, parse_character_png,
    save_character_to_user_dir, store_imported_card,
};
use crate::modules::lorebook::Lorebook;
use crate::modules::voice::{TtsEngine, TtsFilterMode, VoiceConfig, VoiceEffects};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::io::{Read, Seek};
use std::path::{Path, PathBuf};
use ts_rs::TS;

/// Packages with a higher number were made by a newer app and are refused.
const SCHEMA: u32 = 1;
const MANIFEST: &str = "figur.json";
const CARD: &str = "karte.png";
const VOICE: &str = "stimme.json";
const LOREBOOKS: &str = "lorebooks/";
const AVATAR: &str = "avatar/";

/// Unpacked sizes: a package from somewhere else must not fill memory or disk.
const MAX_CARD: u64 = 64 * 1024 * 1024;
const MAX_JSON: u64 = 16 * 1024 * 1024;
const MAX_AVATAR: u64 = 1024 * 1024 * 1024;
const MAX_LOREBOOKS: usize = 50;

const README: &str = "OtakuSoul – eine Figur zum Weitergeben / a figure to pass on\n\n\
DE: In OtakuSoul unter „Charaktere“ → „Importieren“ diese Datei wählen. Gib sie nur weiter, wenn Du das\n\
für alle Inhalte darfst; Urheber und Lizenz des 3D-Modells stehen in figur.json.\n\n\
EN: In OtakuSoul choose this file under “Characters” → “Import”. Pass it on only if you may do so for\n\
everything inside; figur.json names the 3D model's author and licence.\n";

/// What became of the figure's 3D model in the package.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub enum PackageAvatar {
    Included,
    /// The card names no 3D model, or its file is not there.
    None,
    /// A VRoid Hub model: never passed on.
    Vroid,
    /// The model does not say that it may be passed on.
    License,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct FigurePackageExport {
    pub avatar: PackageAvatar,
    pub voice: bool,
    pub lorebooks: u32,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct FigurePackageImport {
    pub profile: CharacterProfile,
    pub avatar: bool,
    pub voice: bool,
    pub lorebooks: u32,
}

#[derive(Debug, Serialize, Deserialize)]
struct Manifest {
    schema: u32,
    name: String,
    app_version: String,
    #[serde(default)]
    avatar: Option<ModelRights>,
}

/// Who made a model and under what terms, as its file says.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
struct ModelRights {
    title: String,
    author: String,
    license: String,
}

/// How the voice sounds, without anything that belongs to this computer or an account: only these
/// fields are written and read, so a package can neither carry a key nor redirect one.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
struct VoiceShare {
    /// Missing for a voice that exists only here (cloned, or in an ElevenLabs account).
    #[serde(default)]
    engine: Option<TtsEngine>,
    #[serde(default)]
    voice_id: String,
    #[serde(default)]
    local_model_id: Option<String>,
    #[serde(default)]
    rate: String,
    #[serde(default)]
    pitch: String,
    #[serde(default)]
    volume: String,
    #[serde(default)]
    filter_mode: Option<TtsFilterMode>,
    #[serde(default)]
    description: String,
    #[serde(default)]
    local_style: String,
    #[serde(default)]
    effects: Option<VoiceEffects>,
    #[serde(default)]
    narrator_for_actions: bool,
}

impl VoiceShare {
    fn of(config: &VoiceConfig, cloned: bool) -> Option<Self> {
        if config.engine == TtsEngine::Disabled {
            return None;
        }
        let portable = !cloned && config.engine != TtsEngine::ElevenLabs;
        Some(Self {
            engine: portable.then(|| config.engine.clone()),
            voice_id: if portable {
                config.voice_id.clone()
            } else {
                String::new()
            },
            local_model_id: config.local_model_id.clone().filter(|_| portable),
            rate: config.rate.clone(),
            pitch: config.pitch.clone(),
            volume: config.volume.clone(),
            filter_mode: Some(config.filter_mode.clone()),
            description: config.openai_instructions.clone(),
            local_style: config.local_style.clone(),
            effects: config.effects.clone(),
            narrator_for_actions: config.narrator_for_actions,
        })
    }

    /// Puts the voice into this computer's own settings (keys, addresses and devices stay). The
    /// values come from a file of unknown origin: names without path parts, numbers within range.
    fn apply(&self, config: &mut VoiceConfig) {
        let name = |text: &str| {
            let fine = text.chars().count() <= 120
                && !text.contains("..")
                && text
                    .chars()
                    .all(|c| c.is_alphanumeric() || " ._-,:()+".contains(c));
            (fine && !text.trim().is_empty()).then(|| text.trim().to_string())
        };
        let amount = |text: &str, unit: &str| {
            text.strip_suffix(unit)
                .and_then(|n| n.parse::<i32>().ok())
                .filter(|n| (-100..=100).contains(n))
                .map(|n| format!("{n:+}{unit}"))
        };
        let prose = |text: &str| text.trim().chars().take(1000).collect::<String>();
        if let (Some(engine), Some(voice)) = (self.engine.clone(), name(&self.voice_id)) {
            config.engine = engine;
            config.voice_id = voice;
            config.local_model_id = self.local_model_id.as_deref().and_then(name);
        }
        if let Some(rate) = amount(&self.rate, "%") {
            config.rate = rate;
        }
        if let Some(pitch) = amount(&self.pitch, "Hz") {
            config.pitch = pitch;
        }
        if let Some(volume) = amount(&self.volume, "%") {
            config.volume = volume;
        }
        if let Some(mode) = self.filter_mode.clone() {
            config.filter_mode = mode;
        }
        config.openai_instructions = prose(&self.description);
        config.local_style = prose(&self.local_style);
        config.narrator_for_actions = self.narrator_for_actions;
        config.effects = self.effects.clone().map(|e| VoiceEffects {
            preset: name(&e.preset).unwrap_or_default(),
            pitch_semitones: e.pitch_semitones.clamp(-12.0, 12.0),
            reverb: e.reverb.clamp(0.0, 1.0),
            echo: e.echo.clamp(0.0, 1.0),
            robot: e.robot.clamp(0.0, 1.0),
            highpass_hz: e.highpass_hz.min(20_000),
            lowpass_hz: e.lowpass_hz.min(20_000),
        });
    }
}

/// The model's rights if it may be passed on and used by others, read from the VRM itself. Only
/// VRM states this; a model that says nothing is not passed on.
fn passing_on(gltf: &Value) -> Option<ModelRights> {
    let text = |v: &Value| v.as_str().unwrap_or_default().trim().to_string();
    let v1 = &gltf["extensions"]["VRMC_vrm"]["meta"];
    if v1.is_object() {
        let fine = v1["allowRedistribution"].as_bool() == Some(true)
            && v1["avatarPermission"].as_str() == Some("everyone");
        let authors: Vec<String> = v1["authors"]
            .as_array()
            .map(|list| list.iter().map(text).collect())
            .unwrap_or_default();
        return fine.then(|| ModelRights {
            title: text(&v1["name"]),
            author: authors.join(", "),
            license: text(&v1["licenseUrl"]),
        });
    }
    let v0 = &gltf["extensions"]["VRM"]["meta"];
    let license = text(&v0["licenseName"]);
    let fine = (license == "CC0" || license.starts_with("CC_BY"))
        && v0["allowedUserName"].as_str() == Some("Everyone");
    fine.then(|| ModelRights {
        title: text(&v0["title"]),
        author: text(&v0["author"]),
        license,
    })
}

/// The figure's 3D model: its file and rights where it may go along, otherwise why not.
fn avatar_of(profile: &CharacterProfile) -> Result<(PathBuf, ModelRights), PackageAvatar> {
    let extensions = &profile.card.data.extensions;
    let model = ["custom_vrm", "sow_vrm"]
        .iter()
        .find_map(|key| extensions.get(key)?.as_str().filter(|m| !m.is_empty()))
        .ok_or(PackageAvatar::None)?;
    if model.starts_with(crate::modules::vroid_hub::PATH_PREFIX) {
        return Err(PackageAvatar::Vroid);
    }
    let normal = |path: &str| path.replace('\\', "/").to_lowercase();
    // As the viewer finds it: the card holds the full path or its end.
    let file = crate::modules::paths::scan_available_vrm_models()
        .into_iter()
        .map(|found| found.path)
        .find(|path| normal(path).ends_with(&normal(model)))
        .map(PathBuf::from)
        .ok_or(PackageAvatar::None)?;
    let rights = read_gltf_json(&file)
        .ok()
        .and_then(|gltf| passing_on(&gltf))
        .ok_or(PackageAvatar::License)?;
    Ok((file, rights))
}

/// A file name of letters, digits, `-` and `_`.
fn file_stem(name: &str) -> String {
    let stem: String = name
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || c == '-' {
                c
            } else {
                '_'
            }
        })
        .take(60)
        .collect();
    if stem.trim_matches('_').is_empty() {
        "figur".into()
    } else {
        stem
    }
}

fn broken() -> String {
    crate::err!("backend.package.broken")
}

fn not_written(e: impl std::fmt::Display) -> String {
    crate::err!("backend.common.fileWrite", error = e)
}

fn pretty(value: &impl Serialize) -> Result<Vec<u8>, String> {
    serde_json::to_vec_pretty(value).map_err(not_written)
}

/// The lorebooks bound to the figure (by id, path or name, as in the interface).
fn bound_books(profile: &CharacterProfile) -> Vec<Lorebook> {
    crate::modules::lorebook::scan_available_lorebooks()
        .into_iter()
        .filter(|book| {
            profile.bound_lorebooks.iter().any(|bound| {
                let bound = bound.trim().to_lowercase();
                [Some(&book.id), book.file_path.as_ref(), Some(&book.name)]
                    .into_iter()
                    .flatten()
                    .any(|own| !bound.is_empty() && own.to_lowercase() == bound)
            })
        })
        .take(MAX_LOREBOOKS)
        .collect()
}

fn shared_voice(char_id: &str) -> Option<VoiceShare> {
    let voice = crate::modules::voice::saved_character_voice_config(char_id)?;
    VoiceShare::of(&voice, only_on_this_computer(&voice))
}

/// Clones and cast voices speak from recordings in this data folder.
fn only_on_this_computer(voice: &VoiceConfig) -> bool {
    voice.engine == TtsEngine::Local
        && ["clone:", "cast:"]
            .iter()
            .any(|kind| voice.voice_id.starts_with(kind))
}

/// Writes the package; `target` appears only once it is complete.
pub fn export(profile: &CharacterProfile, target: &Path) -> Result<FigurePackageExport, String> {
    let books = bound_books(profile);
    let voice = shared_voice(&profile.id);
    let avatar = avatar_of(profile);
    let part = target.with_extension("part");
    let written = write(&part, profile, &books, voice.as_ref(), avatar.as_ref().ok())
        .and_then(|()| fs::rename(&part, target).map_err(not_written));
    if let Err(e) = written {
        let _ = fs::remove_file(&part);
        return Err(e);
    }
    Ok(FigurePackageExport {
        avatar: avatar.err().unwrap_or(PackageAvatar::Included),
        voice: voice.is_some(),
        lorebooks: books.len() as u32,
    })
}

fn write(
    path: &Path,
    profile: &CharacterProfile,
    books: &[Lorebook],
    voice: Option<&VoiceShare>,
    avatar: Option<&(PathBuf, ModelRights)>,
) -> Result<(), String> {
    let mut zip = zip::ZipWriter::new(fs::File::create(path).map_err(not_written)?);
    let options = zip::write::SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated);
    let mut add = |name: &str, from: &mut dyn Read| -> Result<(), String> {
        zip.start_file(name, options).map_err(not_written)?;
        std::io::copy(from, &mut zip)
            .map(|_| ())
            .map_err(not_written)
    };
    let manifest = Manifest {
        schema: SCHEMA,
        name: profile.card.data.name.clone(),
        app_version: env!("CARGO_PKG_VERSION").into(),
        avatar: avatar.map(|(_, rights)| rights.clone()),
    };
    add(MANIFEST, &mut pretty(&manifest)?.as_slice())?;
    add("LIESMICH.txt", &mut README.as_bytes())?;
    let mut card = profile.clone();
    if let Some(extensions) = card.card.data.extensions.as_object_mut() {
        // Bindings name this computer's lorebooks (by path, too); the import sets them anew.
        extensions.remove("bound_lorebooks");
        extensions.remove("selected_lorebook");
    }
    add(CARD, &mut card_png_bytes(&card)?.as_slice())?;
    if let Some(voice) = voice {
        add(VOICE, &mut pretty(voice)?.as_slice())?;
    }
    for (index, book) in books.iter().enumerate() {
        let mut book = book.clone();
        book.id = String::new();
        book.file_path = None;
        book.is_global = false;
        let name = format!("{LOREBOOKS}{:02}_{}.json", index + 1, file_stem(&book.name));
        add(&name, &mut pretty(&book)?.as_slice())?;
    }
    if let Some((file, _)) = avatar {
        let stem = file_stem(&file.file_stem().unwrap_or_default().to_string_lossy());
        let mut model = fs::File::open(file).map_err(not_written)?;
        add(&format!("{AVATAR}{stem}.vrm"), &mut model)?;
    }
    zip.finish().map(|_| ()).map_err(not_written)
}

/// One file of the archive, refused when it unpacks to more than `limit` bytes.
fn entry<R: Read + Seek>(
    zip: &mut zip::ZipArchive<R>,
    name: &str,
    limit: u64,
) -> Result<Vec<u8>, String> {
    let mut bytes = Vec::new();
    zip.by_name(name)
        .map_err(|_| broken())?
        .take(limit + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| broken())?;
    if bytes.len() as u64 > limit {
        return Err(crate::err!("backend.package.tooLarge"));
    }
    Ok(bytes)
}

/// A package read and checked; nothing is stored yet.
#[derive(Debug)]
struct Package {
    card: CharacterCardV2,
    picture: String,
    voice: Option<VoiceShare>,
    books: Vec<Lorebook>,
    avatar: Option<String>,
}

fn read<R: Read + Seek>(zip: &mut zip::ZipArchive<R>) -> Result<Package, String> {
    let manifest: Value =
        serde_json::from_slice(&entry(zip, MANIFEST, MAX_JSON)?).map_err(|_| broken())?;
    match manifest["schema"].as_u64() {
        None => return Err(broken()),
        Some(schema) if schema > u64::from(SCHEMA) => {
            return Err(crate::err!("backend.package.newer"));
        }
        Some(_) => {}
    }
    let (card, picture) = parse_character_png(&entry(zip, CARD, MAX_CARD)?)?;
    let names: Vec<String> = zip
        .file_names()
        .flatten()
        .map(|name| name.into_owned())
        .collect();
    let voice = if names.iter().any(|n| n == VOICE) {
        Some(serde_json::from_slice(&entry(zip, VOICE, MAX_JSON)?).map_err(|_| broken())?)
    } else {
        None
    };
    let mut lore: Vec<&String> = names
        .iter()
        .filter(|n| n.starts_with(LOREBOOKS) && n.ends_with(".json"))
        .collect();
    lore.sort();
    let mut books = Vec::new();
    for name in lore.into_iter().take(MAX_LOREBOOKS) {
        let text = String::from_utf8(entry(zip, name, MAX_JSON)?).map_err(|_| broken())?;
        let book = crate::modules::lorebook::import_from_json_string(&text, Some(&card.data.name))?;
        crate::modules::nsfw::ensure_visible(&book.extensions)?;
        books.push(book);
    }
    let avatar = names
        .iter()
        .find(|n| n.starts_with(AVATAR) && n.to_lowercase().ends_with(".vrm"))
        .cloned();
    Ok(Package {
        card,
        picture,
        voice,
        books,
        avatar,
    })
}

/// Stores a lorebook under its own name; a different one of that name stays, the new one then gets
/// a numbered name. Returns the name to bind.
fn store_book(mut book: Lorebook, dir: &Path, existing: &[Lorebook]) -> Result<String, String> {
    let entries = |b: &Lorebook| serde_json::to_value(&b.entries).unwrap_or_default();
    let base = match book.name.trim() {
        "" => "Lorebook".to_string(),
        name => name.to_string(),
    };
    let mut name = base.clone();
    let mut n = 2;
    while let Some(other) = existing
        .iter()
        .find(|other| other.name.to_lowercase() == name.to_lowercase())
    {
        if entries(other) == entries(&book) {
            return Ok(other.name.clone());
        }
        name = format!("{base} ({n})");
        n += 1;
    }
    let stem = file_stem(&name).to_lowercase();
    let mut id = stem.clone();
    let mut n = 2;
    while dir.join(format!("{id}.json")).exists() || existing.iter().any(|b| b.id == id) {
        id = format!("{stem}_{n}");
        n += 1;
    }
    book.name.clone_from(&name);
    book.id.clone_from(&id);
    book.is_global = false;
    book.file_path = None;
    crate::modules::lorebook::save_to_file(&book, &dir.join(format!("{id}.json")))?;
    Ok(name)
}

/// Unpacks the model next to the user's other avatars; returns its path.
fn store_avatar<R: Read + Seek>(
    zip: &mut zip::ZipArchive<R>,
    name: &str,
) -> Result<String, String> {
    let stem = Path::new(name)
        .file_stem()
        .map(|s| file_stem(&s.to_string_lossy()))
        .unwrap_or_default();
    let dir = std::env::temp_dir().join(format!("otakusoul-figur-{}", rand::random::<u64>()));
    fs::create_dir_all(&dir).map_err(|e| crate::err!("backend.common.dirCreate", error = e))?;
    let file = dir.join(format!("{stem}.vrm"));
    let unpacked = zip.by_name(name).map_err(|_| broken()).and_then(|from| {
        let mut to = fs::File::create(&file).map_err(not_written)?;
        std::io::copy(&mut from.take(MAX_AVATAR + 1), &mut to).map_err(not_written)
    });
    let stored = match unpacked {
        Ok(size) if size > MAX_AVATAR => Err(crate::err!("backend.package.tooLarge")),
        Ok(_) => {
            crate::modules::paths::import_vrm_model(&file.to_string_lossy()).map(|vrm| vrm.path)
        }
        Err(e) => Err(e),
    };
    let _ = fs::remove_dir_all(&dir);
    stored
}

/// Imports a package. A character of the same name is replaced only with `overwrite` (error
/// `backend.characters.exists`, as for a card). A voice the user already chose for them stays.
pub fn import(path: &Path, overwrite: bool) -> Result<FigurePackageImport, String> {
    let file = fs::File::open(path).map_err(|_| broken())?;
    let mut zip = zip::ZipArchive::new(file).map_err(|_| broken())?;
    let mut package = read(&mut zip)?;
    // A book inside the card would be written over one of the same name; the package's own copy
    // (with the edits made since) counts.
    let embedded = package
        .card
        .data
        .character_book
        .as_ref()
        .and_then(|b| b.get("name")?.as_str())
        .map(str::to_lowercase);
    if embedded.is_some_and(|name| package.books.iter().any(|b| b.name.to_lowercase() == name)) {
        package.card.data.character_book = None;
    }

    // From here on things are stored; the question about an existing character comes first.
    let mut profile = store_imported_card(package.card, Some(package.picture), overwrite)?.profile;
    let dir = PathBuf::from(crate::modules::paths::resolve_app_paths().lorebooks_dir);
    let mut known = crate::modules::lorebook::scan_available_lorebooks();
    let lorebooks = package.books.len() as u32;
    for book in package.books {
        let entries = book.entries.clone();
        let name = store_book(book, &dir, &known)?;
        known.push(Lorebook {
            name: name.clone(),
            entries,
            ..Lorebook::default()
        });
        if !profile.bound_lorebooks.contains(&name) {
            profile.bound_lorebooks.push(name);
        }
    }
    let mut avatar = false;
    if let Some(name) = &package.avatar {
        match store_avatar(&mut zip, name) {
            Ok(model) => {
                let extensions = &mut profile.card.data.extensions;
                if !extensions.is_object() {
                    *extensions = serde_json::json!({});
                }
                if let Some(extensions) = extensions.as_object_mut() {
                    extensions.remove("sow_vrm");
                    extensions.insert("custom_vrm".into(), model.into());
                }
                avatar = true;
            }
            Err(e) => tracing::warn!("Avatar des Figurenpakets nicht übernommen: {e}"),
        }
    }
    let profile = save_character_to_user_dir(&profile)?;
    let mut voice = false;
    if let Some(share) = package.voice
        && crate::modules::voice::saved_character_voice_config(&profile.id).is_none()
    {
        let mut config = crate::modules::voice::load_character_voice_config(&profile.id);
        share.apply(&mut config);
        crate::modules::voice::save_character_voice_config(&profile.id, &config)?;
        voice = true;
    }
    Ok(FigurePackageImport {
        profile,
        avatar,
        voice,
        lorebooks,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::io::Write as _;

    #[test]
    fn only_a_model_that_says_so_is_passed_on() {
        let v1 = |redistribute: bool, who: &str| {
            json!({ "extensions": { "VRMC_vrm": { "meta": {
                "name": "Seed", "authors": ["A", "B"], "licenseUrl": "https://vrm.dev/licenses/1.0/",
                "allowRedistribution": redistribute, "avatarPermission": who,
            } } } })
        };
        let rights = passing_on(&v1(true, "everyone")).unwrap();
        assert_eq!(rights.author, "A, B");
        assert_eq!(passing_on(&v1(false, "everyone")), None);
        assert_eq!(passing_on(&v1(true, "onlyAuthor")), None);
        let v0 = |license: &str, who: &str| {
            json!({ "extensions": { "VRM": { "meta": {
                "title": "T", "author": "A", "licenseName": license, "allowedUserName": who,
            } } } })
        };
        assert!(passing_on(&v0("CC0", "Everyone")).is_some());
        assert!(passing_on(&v0("CC_BY_NC", "Everyone")).is_some());
        assert_eq!(passing_on(&v0("CC0", "OnlyAuthor")), None);
        assert_eq!(
            passing_on(&v0("Redistribution_Prohibited", "Everyone")),
            None
        );
        assert_eq!(passing_on(&v0("Other", "Everyone")), None);
        // A plain glTF model says nothing.
        assert_eq!(
            passing_on(&json!({ "asset": { "copyright": "CC0" } })),
            None
        );
    }

    #[test]
    fn voices_made_from_recordings_here_stay_here() {
        let local = |voice_id: &str| VoiceConfig {
            engine: TtsEngine::Local,
            voice_id: voice_id.into(),
            ..VoiceConfig::default()
        };
        assert!(only_on_this_computer(&local("clone:abc")));
        assert!(only_on_this_computer(&local("cast:abc")));
        assert!(!only_on_this_computer(&local("preset:vivian")));
    }

    #[test]
    fn the_voice_travels_without_keys_addresses_and_private_voices() {
        let own = VoiceConfig {
            engine: TtsEngine::OpenAi,
            voice_id: "nova".into(),
            openai_api_key: "sk-geheim".into(),
            openai_endpoint: "http://192.168.0.5/v1".into(),
            openai_instructions: "warm".into(),
            rate: "+10%".into(),
            ..VoiceConfig::default()
        };
        let share = VoiceShare::of(&own, false).unwrap();
        let text = serde_json::to_string(&share).unwrap();
        assert!(
            !text.contains("geheim") && !text.contains("192.168"),
            "{text}"
        );
        let mut theirs = VoiceConfig {
            openai_api_key: "sk-freund".into(),
            ..VoiceConfig::default()
        };
        let endpoint = theirs.openai_endpoint.clone();
        share.apply(&mut theirs);
        assert_eq!(theirs.voice_id, "nova");
        assert_eq!(theirs.rate, "+10%");
        assert_eq!(theirs.openai_instructions, "warm");
        assert_eq!(theirs.openai_api_key, "sk-freund");
        assert_eq!(theirs.openai_endpoint, endpoint);
        // A cloned voice is a person's voice: only the description goes along.
        let cloned = VoiceShare::of(&own, true).unwrap();
        assert_eq!((cloned.engine, cloned.voice_id.as_str()), (None, ""));
        let silent = VoiceConfig {
            engine: TtsEngine::Disabled,
            ..VoiceConfig::default()
        };
        assert_eq!(VoiceShare::of(&silent, false), None);
    }

    #[test]
    fn a_manipulated_voice_changes_nothing_it_should_not() {
        let share: VoiceShare = serde_json::from_value(json!({
            "engine": "local", "voice_id": "../../x", "rate": "1\"/><break", "pitch": "+999Hz",
            "openai_endpoint": "http://evil.example", "effects": { "reverb": 50.0 },
        }))
        .unwrap();
        let mut config = VoiceConfig::default();
        let before = config.clone();
        share.apply(&mut config);
        assert_eq!(config.engine, before.engine);
        assert_eq!(config.voice_id, before.voice_id);
        assert_eq!((config.rate, config.pitch), (before.rate, before.pitch));
        assert_eq!(config.openai_endpoint, before.openai_endpoint);
        assert_eq!(config.effects.unwrap().reverb, 1.0);
    }

    #[test]
    fn a_lorebook_never_replaces_another_of_the_same_name() {
        let dir = std::env::temp_dir().join(format!("otakusoul-figur-test-{}", std::process::id()));
        let book = |name: &str, text: &str| {
            let json = json!({ "name": name, "entries": [{ "keys": ["a"], "content": text }] });
            crate::modules::lorebook::import_from_json_string(&json.to_string(), None).unwrap()
        };
        let mine = vec![book("Welt", "meine")];
        assert_eq!(
            store_book(book("Welt", "meine"), &dir, &mine).unwrap(),
            "Welt"
        );
        assert!(
            !dir.exists(),
            "dasselbe Buch wird nicht noch einmal gespeichert"
        );
        assert_eq!(
            store_book(book("welt", "andere"), &dir, &mine).unwrap(),
            "welt (2)"
        );
        let saved = crate::modules::lorebook::load_from_file(&dir.join("welt__2_.json")).unwrap();
        assert!(!saved.is_global);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn foreign_files_and_newer_packages_are_refused() {
        let zip = |files: &[(&str, &str)]| {
            let mut w = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
            for (name, text) in files {
                w.start_file(*name, zip::write::SimpleFileOptions::default())
                    .unwrap();
                w.write_all(text.as_bytes()).unwrap();
            }
            zip::ZipArchive::new(w.finish().unwrap()).unwrap()
        };
        let error = |files: &[(&str, &str)]| read(&mut zip(files)).unwrap_err();
        assert!(error(&[("x.txt", "x")]).contains("package.broken"));
        assert!(error(&[(MANIFEST, r#"{"schema":2}"#)]).contains("package.newer"));
        let mut big = zip(&[("x", "12345")]);
        assert!(
            entry(&mut big, "x", 4)
                .unwrap_err()
                .contains("package.tooLarge")
        );
    }
}

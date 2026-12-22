//! Finding GGUF models on Hugging Face and the starter models of the catalog. Downloads live in
//! `download.rs`, adapters for chat models in `loras.rs`.

mod download;
mod loras;

pub use download::{cancel_gguf_download, download_gguf_file};
pub use loras::{ChatLora, chat_loras, download_chat_lora, is_adult_lora};

use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use ts_rs::TS;

use crate::modules::model_catalog::{Catalog, CatalogModel};

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct HfModelSummary {
    pub id: String,
    pub author: String,
    pub downloads: u64,
    pub likes: u64,
    pub pipeline_tag: Option<String>,
    pub last_modified: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct HfGgufFile {
    pub filename: String,
    pub size_bytes: u64,
    pub sha256: Option<String>,
    pub size_formatted: String,
    pub download_url: String,
    pub quantization: String,
    /// Runtime required to load this particular GGUF ("standard", "prism" or "legacy").
    pub runtime: String,
    pub recommended: bool,
    pub compatibility_note: String,
    /// The files of a model split into several parts (`-00001-of-00004.gguf` …), in order;
    /// empty for a single file. `filename` and `download_url` then name the first part and
    /// `size_bytes` is the size of all parts together.
    #[serde(default)]
    pub parts: Vec<HfGgufPart>,
}

/// One file of a split GGUF model.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct HfGgufPart {
    pub filename: String,
    pub size_bytes: u64,
    pub sha256: Option<String>,
    pub download_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct DownloadProgressEvent {
    pub filename: String,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub percent: f32,
    pub speed_mbps: f32,
    /// Estimated seconds until the download completes; `None` while unknown or when finished.
    pub eta_seconds: Option<u64>,
    pub finished: bool,
    pub error: Option<String>,
}

/// Remaining seconds at the average speed so far; `None` without a known size or progress.
fn estimate_eta(downloaded_bytes: u64, total_bytes: u64, elapsed_secs: f32) -> Option<u64> {
    if total_bytes == 0 || downloaded_bytes == 0 || downloaded_bytes >= total_bytes {
        return None;
    }
    let bytes_per_sec = downloaded_bytes as f64 / f64::from(elapsed_secs);
    Some(((total_bytes - downloaded_bytes) as f64 / bytes_per_sec).ceil() as u64)
}

fn format_bytes(bytes: u64) -> String {
    const KB: u64 = 1024;
    const MB: u64 = KB * 1024;
    const GB: u64 = MB * 1024;

    if bytes >= GB {
        format!("{:.2} GB", bytes as f64 / GB as f64)
    } else if bytes >= MB {
        format!("{:.1} MB", bytes as f64 / MB as f64)
    } else {
        format!("{:.0} KB", bytes as f64 / KB as f64)
    }
}

fn verify_download(
    filename: &str,
    downloaded_bytes: u64,
    expected_size: u64,
    expected_sha256: Option<&str>,
    actual_sha256: &str,
) -> Result<(), String> {
    if expected_size > 0 && downloaded_bytes != expected_size {
        return Err(crate::err!(
            "backend.common.downloadInterrupted",
            error = format!("Erwartet: {expected_size} Bytes, empfangen: {downloaded_bytes} Bytes")
        ));
    }
    if let Some(expected) = expected_sha256
        && actual_sha256 != expected.trim_start_matches("sha256:").to_ascii_lowercase()
    {
        return Err(crate::err!(
            "backend.runtime.checksum",
            file = filename,
            expected = expected,
            actual = actual_sha256
        ));
    }
    Ok(())
}

fn extract_quantization(filename: &str) -> String {
    let lower = filename.to_uppercase();
    let quants = [
        "PQ2_0", "PTQ1_0", "Q2_0_G64", "Q2_G64", "Q4_K_M", "Q4_K_S", "Q4_0", "Q4_1", "Q5_K_M",
        "Q5_K_S", "Q5_0", "Q5_1", "Q8_0", "Q6_K", "Q3_K_M", "Q3_K_S", "Q2_K", "IQ4_XS", "IQ4_NL",
        "IQ3_M", "BF16", "F16",
    ];

    for q in quants {
        if lower.contains(q) {
            return q.to_string();
        }
    }
    "GGUF".to_string()
}

fn classify_gguf(model_id: &str, filename: &str) -> (String, bool, String) {
    let model = model_id.to_ascii_lowercase();
    let file = filename.to_ascii_lowercase();

    if file.contains("pq2_0") || file.contains("ptq1_0") || model.contains("ternary-bonsai-2-") {
        return (
            "prism".to_string(),
            file.contains("pq2_0") && !file.contains("mmproj") && !file.contains("dspark"),
            crate::err!("backend.models.notePrism"),
        );
    }

    // This one filename predates the upstream Q2_0 migration. It deliberately uses an
    // incompatible layout and must not be confused with current, ordinary Q2_0 files.
    if model == "prism-ml/ternary-bonsai-27b-gguf" && file.ends_with("ternary-bonsai-27b-q2_0.gguf")
    {
        return (
            "legacy".to_string(),
            false,
            crate::err!("backend.models.noteLegacy"),
        );
    }

    if file.contains("q2_g64") || file.contains("q2_0_g64") {
        return (
            "standard".to_string(),
            false,
            crate::err!("backend.models.noteG64"),
        );
    }

    (
        "standard".to_string(),
        false,
        crate::err!("backend.models.noteDefault"),
    )
}

pub async fn search_hf_models(query: &str) -> Result<Vec<HfModelSummary>, String> {
    let client = reqwest::Client::new();
    let url = format!(
        "https://huggingface.co/api/models?search={}&filter=gguf&sort=downloads&direction=-1&limit=25",
        urlencoding::encode(query)
    );

    let res = client
        .get(&url)
        .header("User-Agent", "OtakuSoul-Desktop-Client")
        .send()
        .await
        .map_err(|e| crate::err!("backend.models.search", error = e))?;

    if !res.status().is_success() {
        return Err(crate::err!(
            "backend.models.apiStatus",
            status = res.status()
        ));
    }

    let val: serde_json::Value = res
        .json()
        .await
        .map_err(|e| crate::err!("backend.models.parse", error = e))?;

    let mut models = Vec::new();
    if let Some(arr) = val.as_array() {
        for m in arr {
            if let Some(id) = m.get("id").and_then(|s| s.as_str()) {
                let author = m
                    .get("author")
                    .and_then(|s| s.as_str())
                    .unwrap_or("HuggingFace")
                    .to_string();
                let downloads = m.get("downloads").and_then(|d| d.as_u64()).unwrap_or(0);
                let likes = m.get("likes").and_then(|l| l.as_u64()).unwrap_or(0);
                let pipeline_tag = m
                    .get("pipeline_tag")
                    .and_then(|p| p.as_str())
                    .map(|s| s.to_string());
                let last_modified = m
                    .get("lastModified")
                    .and_then(|lm| lm.as_str())
                    .map(|s| s.to_string());

                models.push(HfModelSummary {
                    id: id.to_string(),
                    author,
                    downloads,
                    likes,
                    pipeline_tag,
                    last_modified,
                });
            }
        }
    }

    Ok(models)
}

pub async fn get_hf_model_files(model_id: &str) -> Result<Vec<HfGgufFile>, String> {
    let client = reqwest::Client::new();
    let url = format!("https://huggingface.co/api/models/{}?blobs=true", model_id);

    let res = client
        .get(&url)
        .header("User-Agent", "OtakuSoul-Desktop-Client")
        .send()
        .await
        .map_err(|e| crate::err!("backend.models.filesFetch", error = e))?;

    if !res.status().is_success() {
        return Err(crate::err!(
            "backend.models.filesMissing",
            status = res.status()
        ));
    }

    let val: serde_json::Value = res
        .json()
        .await
        .map_err(|e| crate::err!("backend.models.metadataParse", error = e))?;

    let mut files: Vec<HfGgufFile> = Vec::new();
    if let Some(siblings) = val.get("siblings").and_then(|s| s.as_array()) {
        for s in siblings {
            if let Some(rfilename) = s.get("rfilename").and_then(|f| f.as_str())
                && rfilename.ends_with(".gguf")
            {
                let download_url = format!(
                    "https://huggingface.co/{}/resolve/main/{}",
                    model_id, rfilename
                );
                let size_bytes = s
                    .get("size")
                    .and_then(|sz| sz.as_u64())
                    .or_else(|| {
                        s.get("lfs")
                            .and_then(|l| l.get("size"))
                            .and_then(|sz| sz.as_u64())
                    })
                    .unwrap_or(0);
                let size_formatted = format_bytes(size_bytes);
                let sha256 = s
                    .get("lfs")
                    .and_then(|lfs| lfs.get("oid"))
                    .and_then(|oid| oid.as_str())
                    .map(|oid| oid.trim_start_matches("sha256:").to_ascii_lowercase());
                let quantization = extract_quantization(rfilename);
                let (runtime, recommended, compatibility_note) = classify_gguf(model_id, rfilename);

                files.push(HfGgufFile {
                    filename: rfilename.to_string(),
                    size_bytes,
                    sha256,
                    size_formatted,
                    download_url,
                    quantization,
                    runtime,
                    recommended,
                    compatibility_note,
                    parts: Vec::new(),
                });
            }
        }
    }

    let mut files = bundle_split_files(files);
    // Put the repository's recommended pack first, then keep the remaining list stable.
    files.sort_by(|a, b| {
        b.recommended
            .cmp(&a.recommended)
            .then_with(|| a.filename.cmp(&b.filename))
    });
    Ok(files)
}

/// Replaces the parts of each split model with one entry for the whole model. Splits with a
/// missing part are left out, since llama.cpp cannot load them.
fn bundle_split_files(files: Vec<HfGgufFile>) -> Vec<HfGgufFile> {
    use crate::modules::gguf::split_part;
    use std::collections::BTreeMap;

    let mut single = Vec::new();
    let mut splits: BTreeMap<(String, u32), Vec<(u32, HfGgufFile)>> = BTreeMap::new();
    for file in files {
        match split_part(&file.filename) {
            Some((prefix, index, count)) => splits
                .entry((prefix.to_string(), count))
                .or_default()
                .push((index, file)),
            None => single.push(file),
        }
    }
    for ((_, count), mut parts) in splits {
        parts.sort_by_key(|(index, _)| *index);
        parts.dedup_by_key(|(index, _)| *index);
        if parts.len() != count as usize {
            continue;
        }
        let size_bytes = parts.iter().map(|(_, f)| f.size_bytes).sum();
        let part_list = parts
            .iter()
            .map(|(_, f)| HfGgufPart {
                filename: f.filename.clone(),
                size_bytes: f.size_bytes,
                sha256: f.sha256.clone(),
                download_url: f.download_url.clone(),
            })
            .collect();
        let (_, first) = parts.swap_remove(0);
        single.push(HfGgufFile {
            size_bytes,
            size_formatted: format_bytes(size_bytes),
            sha256: None,
            parts: part_list,
            ..first
        });
    }
    single
}

/// A chat model for getting started, offered by the first-run wizard for the detected GPU.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct StarterModel {
    pub id: String,
    pub name: String,
    pub license: String,
    /// Estimated VRAM with the default context, in MB.
    pub vram_mb: u64,
    /// The largest model that fits the GPU (the smallest one without a GPU).
    pub recommended: bool,
    pub fits_gpu: bool,
    pub installed: bool,
    pub file: HfGgufFile,
    /// Short description per language code.
    pub description: std::collections::HashMap<String, String>,
    /// `open`, `restricted` or `noncommercial` (see `CatalogModel::license_kind`).
    pub license_kind: String,
    /// What the licence restricts, per language code.
    pub license_note: std::collections::HashMap<String, String>,
    pub license_url: String,
    /// Vision projector to download next to the model (`filename` is the name it is saved
    /// under, unique per model); `None` when the model cannot see images.
    pub mmproj: Option<HfGgufFile>,
    pub mmproj_installed: bool,
}

/// Index of the recommended starter for `vram_mb` (0 = no GPU): a preferred one that fits,
/// else the largest that fits, else the smallest; only openly licensed models with `auto_pick`
/// are recommended.
fn recommended_starter(catalog: &Catalog, vram_mb: u64) -> usize {
    let usable = vram_mb.saturating_sub(catalog.desktop_reserve_mb);
    let open = |s: &CatalogModel| s.license_kind() == "open" && s.auto_pick;
    let fits = |s: &CatalogModel| open(s) && s.vram_mb <= usable;
    let models = &catalog.models;
    models
        .iter()
        .position(|s| s.preferred && fits(s))
        .or_else(|| models.iter().rposition(fits))
        .or_else(|| models.iter().position(open))
        .unwrap_or(0)
}

/// The starter models (catalog in `model_catalog`) with install state and the recommendation for
/// this machine's GPU.
pub fn starter_models() -> Vec<StarterModel> {
    let vram = crate::modules::hardware::probe_hardware()
        .primary_gpu()
        .map_or(0, |g| g.total_vram_mb);
    let catalog = crate::modules::model_catalog::catalog();
    let recommended = recommended_starter(&catalog, vram);
    let models_dir = PathBuf::from(crate::modules::paths::resolve_app_paths().bundled_models_dir);
    let usable = vram.saturating_sub(catalog.desktop_reserve_mb);
    catalog
        .models
        .into_iter()
        .enumerate()
        .map(|(i, s)| StarterModel {
            mmproj: s
                .mmproj
                .as_ref()
                .zip(s.mmproj_target())
                .map(|(m, target)| HfGgufFile {
                    size_formatted: format!("{:.2} GB", m.size_bytes as f64 / 1_073_741_824.0),
                    download_url: format!(
                        "https://huggingface.co/{}/resolve/main/{}",
                        s.hf_id, m.file
                    ),
                    filename: target,
                    size_bytes: m.size_bytes,
                    sha256: Some(m.sha256.clone()),
                    quantization: "F16".into(),
                    runtime: s.runtime.clone(),
                    recommended: false,
                    compatibility_note: String::new(),
                    parts: Vec::new(),
                }),
            mmproj_installed: s.mmproj.as_ref().zip(s.mmproj_target()).is_some_and(
                |(m, target)| {
                    std::fs::metadata(models_dir.join(target))
                        .is_ok_and(|f| f.len() == m.size_bytes)
                },
            ),
            license_kind: s.license_kind().to_string(),
            license_url: s
                .license_url
                .clone()
                .unwrap_or_else(|| format!("https://huggingface.co/{}", s.hf_id)),
            license_note: s.license_note.clone(),
            installed: std::fs::metadata(models_dir.join(&s.file))
                .is_ok_and(|m| m.len() == s.size_bytes),
            fits_gpu: s.vram_mb <= usable,
            recommended: i == recommended,
            vram_mb: s.vram_mb,
            file: HfGgufFile {
                size_formatted: format!("{:.1} GB", s.size_bytes as f64 / 1_073_741_824.0),
                download_url: format!("https://huggingface.co/{}/resolve/main/{}", s.hf_id, s.file),
                filename: s.file,
                size_bytes: s.size_bytes,
                sha256: Some(s.sha256),
                quantization: s.quantization,
                runtime: s.runtime,
                recommended: i == recommended,
                compatibility_note: String::new(),
                parts: Vec::new(),
            },
            id: s.id,
            name: s.name,
            license: s.license,
            description: s.description,
        })
        .collect()
}

#[cfg(test)]
mod tests {

    #[test]
    fn adult_adapters_are_hidden_while_18_plus_is_off() {
        let catalog = crate::modules::model_catalog::catalog_from_bundled();
        let dir = std::path::Path::new("/nowhere/chat-loras");
        let all = super::loras::chat_loras_for(&catalog, dir, true);
        let safe = super::loras::chat_loras_for(&catalog, dir, false);
        assert!(all.iter().any(|l| l.nsfw));
        assert!(safe.iter().all(|l| !l.nsfw));
        assert!(
            safe.iter().any(|l| l.kind == "style"),
            "Stil-Adapter bleiben sichtbar"
        );
        let e4b = all.iter().find(|l| l.id == "gemma-4-e4b-heretic").unwrap();
        assert_eq!(e4b.base_files, ["gemma-4-E4B-it-Q4_K_M.gguf"]);
        assert!(!e4b.installed);
        assert!(e4b.path.ends_with("gemma-4-e4b-heretic.gguf"));
        assert_eq!(e4b.size_formatted, "209 KB");
        assert_eq!(e4b.license_kind, "restricted");
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_dropped_connection_resumes_where_it_stopped() {
        // 4 MiB in 12 pieces: more drops than attempts in a row are allowed.
        let data = crate::modules::model_files::noise(4 << 20);
        let url = crate::modules::model_files::serve_flaky(data, 350 * 1024).await;
        let dir = std::env::temp_dir().join(format!("otakusoul-gguf-flaky-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let sha: String = <sha2::Sha256 as sha2::Digest>::digest(data)
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();
        let part = super::HfGgufPart {
            filename: "flaky.gguf".into(),
            size_bytes: data.len() as u64,
            sha256: Some(sha),
            download_url: url,
        };
        let mut progress = super::download::Progress {
            name: "flaky.gguf".into(),
            done_bytes: 0,
            total_bytes: data.len() as u64,
            start: std::time::Instant::now(),
            last_emit: std::time::Instant::now(),
        };
        let partial = super::download::download_part(
            &|_| {},
            &reqwest::Client::new(),
            &part,
            &dir.join("flaky.gguf"),
            &mut progress,
        )
        .await
        .unwrap();
        assert_eq!(std::fs::read(&partial.0).unwrap(), data);
        drop(partial);
        let _ = std::fs::remove_dir_all(dir);
    }

    fn test_part(
        data: &[u8],
        url: String,
        name: &str,
    ) -> (super::HfGgufPart, super::download::Progress) {
        let sha: String = <sha2::Sha256 as sha2::Digest>::digest(data)
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();
        (
            super::HfGgufPart {
                filename: name.into(),
                size_bytes: data.len() as u64,
                sha256: Some(sha),
                download_url: url,
            },
            super::download::Progress {
                name: name.into(),
                done_bytes: 0,
                total_bytes: data.len() as u64,
                start: std::time::Instant::now(),
                last_emit: std::time::Instant::now(),
            },
        )
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_small_part_resumes_over_one_connection() {
        // Below the size for parallel ranges: the single stream resumes by itself.
        let data = crate::modules::model_files::noise(40 * 1024);
        let url = crate::modules::model_files::serve_flaky(data, 10 * 1024).await;
        let dir = std::env::temp_dir().join(format!("otakusoul-gguf-small-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let (part, mut progress) = test_part(data, url, "small.gguf");
        let partial = super::download::download_part(
            &|_| {},
            &reqwest::Client::new(),
            &part,
            &dir.join("small.gguf"),
            &mut progress,
        )
        .await
        .unwrap();
        assert_eq!(std::fs::read(&partial.0).unwrap(), data);
        drop(partial);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn cancelling_a_gguf_download_leaves_nothing_behind() {
        let data = crate::modules::model_files::noise(2 << 20);
        let url = crate::modules::model_files::serve_flaky(data, 64 * 1024).await;
        let dir =
            std::env::temp_dir().join(format!("otakusoul-gguf-cancel-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let (part, mut progress) = test_part(data, url, "cancel-test.gguf");
        super::cancel_gguf_download("cancel-test.gguf");
        let result = super::download::download_part(
            &|_| {},
            &reqwest::Client::new(),
            &part,
            &dir.join("cancel-test.gguf"),
            &mut progress,
        )
        .await;
        assert!(result.is_err_and(|e| e.contains("backend.models.downloadCancelled")));
        assert_eq!(
            std::fs::read_dir(&dir).unwrap().count(),
            0,
            "no partial or range files"
        );
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn a_running_download_cannot_start_twice() {
        let first = super::download::ActiveDownload::claim("double-start-test.gguf").unwrap();
        assert!(super::download::ActiveDownload::claim("double-start-test.gguf").is_none());
        drop(first);
        assert!(super::download::ActiveDownload::claim("double-start-test.gguf").is_some());
    }

    #[test]
    fn starter_recommendation_follows_vram() {
        let catalog = crate::modules::model_catalog::catalog();
        let pick = |vram| {
            catalog.models[recommended_starter(&catalog, vram)]
                .id
                .as_str()
        };
        assert_eq!(pick(0), "gemma-4-e4b", "without a GPU the smallest one");
        assert_eq!(
            pick(4_096),
            "gemma-4-e4b",
            "no tier fits 4 GB, the smallest is offered"
        );
        // Qwen3.5 9B needs a little less memory and stays listed; Gemma wrote better German.
        assert_eq!(pick(8_192), "gemma-4-12b-q3");
        assert_eq!(pick(10_240), "gemma-4-12b");
        // No model is preferred any more: the largest that fits.
        assert_eq!(pick(12_288), "gemma-4-12b");
        // The MoE models only fit partly on 16 GB; there Gemma 4 12B tested better and faster.
        assert_eq!(pick(16_384), "gemma-4-12b");
        // Hearthfire and Qwen3.6 need about the same memory, but are listed only (`auto_pick`).
        assert_eq!(pick(20_480), "gemma-4-26b-a4b");
        assert_eq!(pick(24_576), "gemma-4-31b");
        // Models without an open licence are listed, never picked by themselves.
        assert!(catalog.models.iter().any(|m| m.license_kind() != "open"));
        for vram in [0, 8_192, 12_288, 16_384, 24_576, 49_152] {
            let pick = &catalog.models[recommended_starter(&catalog, vram)];
            assert_eq!(pick.license_kind(), "open");
            assert!(pick.auto_pick, "{}", pick.id);
        }
        for s in &catalog.models {
            assert!(
                s.file.ends_with(&format!("{}.gguf", s.quantization)),
                "{}",
                s.id
            );
            let (runtime, _, _) = classify_gguf(&s.hf_id, &s.file);
            assert_eq!(runtime, s.runtime, "{}", s.id);
        }
    }

    use super::{recommended_starter, verify_download};

    #[test]
    fn rejects_incomplete_or_changed_model_data() {
        let expected = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
        assert!(verify_download("model.gguf", 3, 3, Some(expected), expected).is_ok());
        assert!(verify_download("model.gguf", 2, 3, Some(expected), expected).is_err());
        assert!(verify_download("model.gguf", 3, 3, Some(expected), "wrong").is_err());
    }

    #[test]
    fn estimates_remaining_download_time() {
        // 25 of 100 MB in 5 s → 5 MB/s → 15 s left.
        assert_eq!(super::estimate_eta(25, 100, 5.0), Some(15));
        assert_eq!(super::estimate_eta(0, 100, 5.0), None);
        assert_eq!(super::estimate_eta(100, 100, 5.0), None);
        assert_eq!(super::estimate_eta(10, 0, 5.0), None);
    }

    use super::{classify_gguf, extract_quantization};

    #[test]
    fn identifies_bonsai_runtime_and_safe_fallbacks() {
        let prism = classify_gguf(
            "prism-ml/Ternary-Bonsai-27B-gguf",
            "Ternary-Bonsai-27B-PQ2_0.gguf",
        );
        assert_eq!(prism.0, "prism");
        assert!(prism.1);

        let fallback = classify_gguf(
            "prism-ml/Ternary-Bonsai-27B-gguf",
            "Ternary-Bonsai-27B-Q2_g64.gguf",
        );
        assert_eq!(fallback.0, "standard");
        assert!(!fallback.1);

        let legacy = classify_gguf(
            "prism-ml/Ternary-Bonsai-27B-gguf",
            "Ternary-Bonsai-27B-Q2_0.gguf",
        );
        assert_eq!(legacy.0, "legacy");
    }

    #[test]
    fn reports_prism_quantization_before_generic_q2() {
        assert_eq!(extract_quantization("model-PQ2_0.gguf"), "PQ2_0");
        assert_eq!(extract_quantization("model-Q2_g64.gguf"), "Q2_G64");
    }

    #[test]
    fn bundles_the_parts_of_split_models() {
        let file = |name: &str, size: u64| super::HfGgufFile {
            filename: name.into(),
            size_bytes: size,
            sha256: Some(format!("sha-{name}")),
            size_formatted: String::new(),
            download_url: format!("https://huggingface.co/x/resolve/main/{name}"),
            quantization: "Q4_K_M".into(),
            runtime: "standard".into(),
            recommended: false,
            compatibility_note: String::new(),
            parts: Vec::new(),
        };
        let files = super::bundle_split_files(vec![
            file("Q4_K_M/m-Q4_K_M-00002-of-00002.gguf", 20),
            file("small-Q4_K_M.gguf", 5),
            file("Q4_K_M/m-Q4_K_M-00001-of-00002.gguf", 10),
            // Incomplete: part 2 of 3 is missing.
            file("Q8_0/m-Q8_0-00001-of-00003.gguf", 1),
            file("Q8_0/m-Q8_0-00003-of-00003.gguf", 1),
        ]);
        assert_eq!(files.len(), 2);
        assert!(files[0].parts.is_empty());
        let split = &files[1];
        assert_eq!(split.filename, "Q4_K_M/m-Q4_K_M-00001-of-00002.gguf");
        assert_eq!(split.size_bytes, 30);
        assert_eq!(split.sha256, None);
        let names: Vec<_> = split.parts.iter().map(|p| p.filename.as_str()).collect();
        assert_eq!(
            names,
            [
                "Q4_K_M/m-Q4_K_M-00001-of-00002.gguf",
                "Q4_K_M/m-Q4_K_M-00002-of-00002.gguf"
            ]
        );
        assert_eq!(
            split.parts[1].sha256.as_deref(),
            Some("sha-Q4_K_M/m-Q4_K_M-00002-of-00002.gguf")
        );
    }
}

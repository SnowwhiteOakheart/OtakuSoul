//! Live2D and Inochi2D models, avatar library and emotion classification.

#[tauri::command(async)]
pub fn scan_live2d_models() -> Vec<crate::modules::live2d::ScannedLive2d> {
    crate::modules::live2d::scan_available_live2d_models()
}

#[tauri::command]
pub fn get_live2d_catalog() -> Vec<crate::modules::live2d::Live2dCatalogItem> {
    crate::modules::live2d::get_live2d_catalog()
}

#[tauri::command]
pub async fn download_live2d_model(model_id: String) -> Result<String, String> {
    crate::modules::live2d::download_live2d_model(&model_id).await
}

/// Whether the Live2D Cubism Core (loaded after the user agreed to Live2D's license) is there.
#[tauri::command(async)]
pub fn live2d_core_status() -> bool {
    crate::modules::live2d_core::is_installed()
}

/// The checked Cubism Core text, to run as a script (the release CSP allows it by its hash).
#[tauri::command(async)]
pub fn read_live2d_core() -> Result<String, String> {
    crate::modules::live2d_core::read_core()
}

/// Loads the Cubism Core from Live2D after the user agreed; tells every window once it is there.
#[tauri::command]
pub async fn install_live2d_core(app: tauri::AppHandle) -> Result<(), String> {
    use tauri::Emitter;
    crate::modules::live2d_core::install_core().await?;
    let _ = app.emit(crate::modules::live2d_core::INSTALLED_EVENT, ());
    Ok(())
}

/// Async so the first call (loading the cue words) does not hold up the main thread.
#[tauri::command]
pub async fn classify_text_emotion(text: String) -> crate::modules::emotions::EmotionResult {
    crate::modules::emotions::classify_emotion(&text)
}

#[tauri::command(async)]
pub fn inspect_live2d_zip(
    source_path: String,
) -> Result<Vec<crate::modules::live2d::Live2dZipCandidate>, String> {
    crate::modules::live2d::inspect_live2d_zip(&source_path)
}

#[tauri::command(async)]
pub fn import_live2d_model(
    source_path: String,
    entry_path: Option<String>,
) -> Result<crate::modules::live2d::ScannedLive2d, String> {
    crate::modules::live2d::import_live2d_model(&source_path, entry_path.as_deref())
}

#[tauri::command(async)]
pub fn scan_inochi2d_models() -> Vec<crate::modules::inochi2d::ScannedInochi2d> {
    crate::modules::inochi2d::scan_inochi2d_models()
}

#[tauri::command]
pub fn get_inochi2d_catalog(
    lang: Option<String>,
) -> Vec<crate::modules::inochi2d::Inochi2dCatalogItem> {
    crate::modules::inochi2d::catalog(lang.as_deref().unwrap_or("en"))
}

/// VRM and Live2D models the hub offers (registry from the data repository).
#[tauri::command]
pub fn get_hub_avatars(lang: String) -> Vec<crate::modules::avatar_hub::HubAvatar> {
    crate::modules::avatar_hub::catalog(&lang)
}

/// Downloads a hub avatar into the user's folder (SHA-256 checked); returns the file to open.
#[tauri::command]
pub async fn download_hub_avatar(
    avatar_id: String,
) -> Result<crate::modules::avatar_hub::HubAvatarInstalled, String> {
    crate::modules::avatar_hub::download_hub_avatar(&avatar_id).await
}

/// Ready-made motion sets for 3D avatars (registry from the data repository).
#[tauri::command]
pub fn get_motion_packs(lang: String) -> Vec<crate::modules::motion_packs::MotionPackItem> {
    crate::modules::motion_packs::catalog(&lang)
}

/// Accessories for 3D figures (registry from the data repository), with the path of those downloaded.
#[tauri::command]
pub fn get_accessories(lang: String) -> Vec<crate::modules::accessories::AccessoryItem> {
    crate::modules::accessories::catalog(&lang)
}

/// Downloads an accessory (SHA-256 checked).
#[tauri::command]
pub async fn download_accessory(
    accessory_id: String,
    lang: String,
) -> Result<crate::modules::accessories::AccessoryItem, String> {
    crate::modules::accessories::download_accessory(&accessory_id, &lang).await
}

/// Removes a downloaded accessory.
#[tauri::command(async)]
pub fn delete_accessory(accessory_id: String) -> Result<(), String> {
    crate::modules::accessories::delete_accessory(&accessory_id)
}

/// Downloads a motion set into the animations folder (SHA-256 checked) and gives it its uses.
#[tauri::command]
pub async fn download_motion_pack(
    pack_id: String,
) -> Result<Vec<crate::modules::avatar_motions::AvatarMotion>, String> {
    crate::modules::motion_packs::download_motion_pack(&pack_id).await
}

#[tauri::command]
pub async fn download_inochi2d_model(
    model_id: String,
) -> Result<crate::modules::inochi2d::ScannedInochi2d, String> {
    crate::modules::inochi2d::download_inochi2d_model(&model_id).await
}

/// Imports an Inochi2D puppet (`.inp`, `.inx` or a ZIP with one); file access stays off the main thread.
#[tauri::command]
pub async fn import_inochi2d_model(
    source_path: String,
) -> Result<crate::modules::inochi2d::ScannedInochi2d, String> {
    tauri::async_runtime::spawn_blocking(move || {
        crate::modules::inochi2d::import_inochi2d_model(&source_path)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Hand-made channel and emotion settings of an Inochi2D puppet.
#[tauri::command]
pub fn get_inochi2d_mapping(model_path: String) -> crate::modules::inochi2d::Inochi2dMapping {
    let data_dir = std::path::PathBuf::from(crate::modules::paths::resolve_app_paths().data_dir);
    let key = crate::modules::inochi2d::puppet_key(std::path::Path::new(&model_path));
    crate::modules::inochi2d::mapping_for(&data_dir, &key)
}

#[tauri::command]
pub fn set_inochi2d_mapping(
    model_path: String,
    mapping: crate::modules::inochi2d::Inochi2dMapping,
) -> Result<(), String> {
    let data_dir = std::path::PathBuf::from(crate::modules::paths::resolve_app_paths().data_dir);
    let key = crate::modules::inochi2d::puppet_key(std::path::Path::new(&model_path));
    crate::modules::inochi2d::set_mapping(&data_dir, &key, mapping)
}

#[tauri::command(async)]
pub fn scan_avatar_motions() -> Vec<crate::modules::avatar_motions::AvatarMotion> {
    crate::modules::avatar_motions::scan_avatar_motions()
}

#[tauri::command(async)]
pub fn import_avatar_motion(
    source_path: String,
) -> Result<crate::modules::avatar_motions::AvatarMotion, String> {
    crate::modules::avatar_motions::import_avatar_motion(&source_path)
}

#[tauri::command]
pub fn set_avatar_motion_role(file: String, role: String) -> Result<(), String> {
    crate::modules::avatar_motions::set_avatar_motion_role(&file, &role)
}

#[tauri::command(async)]
pub fn list_model_clips(
    model_path: String,
) -> Result<Vec<crate::modules::avatar_motions::ModelClip>, String> {
    crate::modules::avatar_motions::model_clips(&model_path)
}

#[tauri::command]
pub fn set_model_clip_role(model_path: String, clip: String, role: String) -> Result<(), String> {
    crate::modules::avatar_motions::set_model_clip_role(&model_path, &clip, &role)
}

#[tauri::command]
pub fn set_model_clip_mood(model_path: String, clip: String, mood: String) -> Result<(), String> {
    crate::modules::avatar_motions::set_model_clip_mood(&model_path, &clip, &mood)
}

#[tauri::command]
pub fn set_avatar_motion_mood(file: String, mood: String) -> Result<(), String> {
    crate::modules::avatar_motions::set_avatar_motion_mood(&file, &mood)
}

#[tauri::command]
pub fn get_model_face(
    model_path: String,
) -> Result<crate::modules::avatar_motions::ModelFaceInfo, String> {
    crate::modules::avatar_motions::model_face(&model_path)
}

#[tauri::command]
pub fn set_model_face(
    model_path: String,
    face: crate::modules::avatar_motions::ModelFace,
) -> Result<(), String> {
    crate::modules::avatar_motions::set_model_face(&model_path, face)
}

#[tauri::command]
pub fn delete_avatar_motion(file: String) -> Result<(), String> {
    crate::modules::avatar_motions::delete_avatar_motion(&file)
}

/// Key of an avatar in the name list: a 3D model by its path below the avatar folders, a Live2D
/// model by its folder, an Inochi2D puppet by its file below the puppet folders.
fn avatar_key(kind: crate::modules::avatar_library::AvatarKind, path: &str) -> String {
    use crate::modules::avatar_library::{AvatarKind, key_for};
    if path.starts_with(crate::modules::vroid_hub::PATH_PREFIX) {
        return path.to_string();
    }
    let path = std::path::Path::new(path);
    match kind {
        AvatarKind::Vrm => key_for(path, &crate::modules::paths::avatar_roots()),
        AvatarKind::Live2d => path
            .parent()
            .and_then(|p| p.file_name())
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default(),
        AvatarKind::Inochi2d => key_for(path, &crate::modules::inochi2d::inochi2d_roots()),
    }
}

/// Gives an avatar (`kind` = `vrm`, `live2d` or `inochi2d`) an own name; an empty name restores the original.
#[tauri::command]
pub fn rename_avatar(kind: String, path: String, name: String) -> Result<(), String> {
    let kind = crate::modules::avatar_library::AvatarKind::parse(&kind)?;
    let data_dir = std::path::PathBuf::from(crate::modules::paths::resolve_app_paths().data_dir);
    crate::modules::avatar_library::rename(&data_dir, kind, &avatar_key(kind, &path), &name)
}

/// Stores the preview picture the avatar manager took of a model (`data_url`: WebP or PNG).
#[tauri::command]
pub fn save_avatar_thumbnail(
    kind: String,
    path: String,
    data_url: String,
) -> Result<String, String> {
    let kind = crate::modules::avatar_library::AvatarKind::parse(&kind)?;
    let data_dir = std::path::PathBuf::from(crate::modules::paths::resolve_app_paths().data_dir);
    crate::modules::avatar_library::save_thumbnail(
        &data_dir,
        kind,
        &avatar_key(kind, &path),
        &data_url,
    )
}

/// Moves an imported avatar with its folder to the app's trash.
#[tauri::command]
pub fn delete_avatar(kind: String, path: String) -> Result<(), String> {
    let kind = crate::modules::avatar_library::AvatarKind::parse(&kind)?;
    // A VRoid Hub model: its encrypted file and details go (VRoid Hub keeps it).
    if let Some(id) = crate::modules::vroid_hub::model_id_of(&path) {
        return crate::modules::vroid_hub::remove(id);
    }
    let paths = crate::modules::paths::resolve_app_paths();
    crate::modules::avatar_library::remove(
        std::path::Path::new(&paths.data_dir),
        std::path::Path::new(&paths.trash_dir),
        kind,
        std::path::Path::new(&path),
        &avatar_key(kind, &path),
    )
    .map(|_| ())
}

/// Whether VRoid Hub can be used and who is signed in.
#[tauri::command]
pub fn vroid_status() -> crate::modules::vroid_hub::VroidStatus {
    crate::modules::vroid_hub::status()
}

/// "Sign in with VRoid Hub" in the browser; `language` is for the page shown afterwards.
#[tauri::command]
pub async fn vroid_login(
    app: tauri::AppHandle,
    language: String,
) -> Result<crate::modules::vroid_hub::VroidAccount, String> {
    crate::modules::vroid_hub::login(&app, &language).await
}

/// Ends a sign-in that waits for the browser.
#[tauri::command]
pub fn vroid_login_cancel() {
    crate::modules::vroid_hub::cancel();
}

/// Signs out of VRoid Hub and removes all stored VRoid models.
#[tauri::command]
pub async fn vroid_logout() {
    crate::modules::vroid_hub::logout().await;
}

/// The signed-in user's own and liked models.
#[tauri::command]
pub async fn vroid_models() -> Result<Vec<crate::modules::vroid_hub::VroidModel>, String> {
    crate::modules::vroid_hub::models().await
}

/// Adds a VRoid Hub model to the avatars (stored encrypted).
#[tauri::command]
pub async fn vroid_add_model(id: String) -> Result<crate::modules::paths::ScannedVrm, String> {
    crate::modules::vroid_hub::add(&id).await
}

/// Takes a VRoid Hub model out of the app.
#[tauri::command(async)]
pub fn vroid_remove_model(id: String) -> Result<(), String> {
    crate::modules::vroid_hub::remove(&id)
}

/// Conditions of use and author of an added VRoid Hub model.
#[tauri::command(async)]
pub fn vroid_model_info(id: String) -> Option<crate::modules::vroid_hub::VroidModel> {
    crate::modules::vroid_hub::added_model(&id)
}

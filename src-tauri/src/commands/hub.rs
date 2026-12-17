//! Soul Hub: gateway registries and chub.ai imports.

/// Reload button in the hub: newest commits of the data repositories, and the avatar and
/// music catalogs fetched again (otherwise only read at start).
#[tauri::command]
pub async fn refresh_hub_sources() {
    crate::modules::hub::pin_latest_commits().await;
    tokio::join!(
        crate::modules::avatar_hub::refresh_registry(),
        crate::modules::stage_music::refresh_registry()
    );
}

#[tauri::command]
pub async fn fetch_soul_gateway_registry()
-> Result<Vec<crate::modules::hub::GatewayCharacterEntry>, String> {
    crate::modules::hub::fetch_soul_gateway_registry().await
}

#[tauri::command]
pub async fn import_soul_gateway_character(
    name: String,
    author: String,
    download_url: String,
    overwrite: Option<bool>,
    revision: Option<u32>,
    updated: Option<String>,
) -> Result<crate::modules::hub::CharacterImportResult, String> {
    crate::modules::hub::import_soul_gateway_character(
        &name,
        &author,
        &download_url,
        overwrite.unwrap_or(false),
        revision.unwrap_or(1),
        updated.as_deref().unwrap_or(""),
    )
    .await
}

#[tauri::command]
pub async fn search_chub_characters(
    query: String,
    page: u32,
    first: u32,
    sort: String,
    topics: Option<Vec<String>>,
    nsfw: bool,
) -> Result<crate::modules::hub::ChubSearchResult, String> {
    crate::modules::hub::search_chub_characters(&query, page, first, &sort, topics, nsfw).await
}

#[tauri::command]
pub async fn get_chub_character_details(
    full_path: String,
) -> Result<crate::modules::hub::ChubCharacterDetail, String> {
    crate::modules::hub::get_chub_character_details(&full_path).await
}

#[tauri::command]
pub async fn import_chub_character(
    full_path: String,
    overwrite: Option<bool>,
) -> Result<crate::modules::hub::CharacterImportResult, String> {
    crate::modules::hub::import_chub_character(&full_path, overwrite.unwrap_or(false)).await
}

#[tauri::command]
pub async fn import_character_from_url(
    url: String,
    overwrite: Option<bool>,
) -> Result<crate::modules::hub::CharacterImportResult, String> {
    crate::modules::hub::import_character_from_url(&url, overwrite.unwrap_or(false)).await
}

#[tauri::command]
pub async fn fetch_lorebooks_gateway_registry()
-> Result<Vec<crate::modules::hub::GatewayLorebookEntry>, String> {
    crate::modules::hub::fetch_lorebooks_gateway_registry().await
}

#[tauri::command]
pub async fn import_lorebook_from_gateway(
    download_url: String,
    fallback_name: String,
    revision: Option<u32>,
    updated: Option<String>,
    keep_copy: Option<bool>,
) -> Result<crate::modules::lorebook::Lorebook, String> {
    crate::modules::hub::import_lorebook_from_gateway(
        &download_url,
        &fallback_name,
        revision.unwrap_or(1),
        updated.as_deref().unwrap_or(""),
        keep_copy.unwrap_or(false),
    )
    .await
}

#[tauri::command]
pub async fn fetch_collections_gateway_registry()
-> Result<Vec<crate::modules::hub::GatewayCollectionEntry>, String> {
    crate::modules::hub::fetch_collections_gateway_registry().await
}

#[tauri::command]
pub async fn fetch_stages_gateway_registry()
-> Result<Vec<crate::modules::hub::GatewaySceneEntry>, String> {
    crate::modules::hub::fetch_stages_gateway_registry().await
}

#[tauri::command]
pub async fn import_scene_from_gateway(
    download_url: String,
    fallback_title: String,
    hub_id: Option<String>,
    revision: Option<u32>,
    updated: Option<String>,
) -> Result<crate::modules::stage::SceneState, String> {
    crate::modules::hub::import_scene_from_gateway(
        &download_url,
        &fallback_title,
        hub_id.as_deref().unwrap_or(""),
        revision.unwrap_or(1),
        updated.as_deref().unwrap_or(""),
    )
    .await
}

/// Hub contents installed so far, with their revisions (the hub compares them for updates).
#[tauri::command]
pub fn list_installed_hub_items() -> Vec<crate::modules::hub_installed::InstalledHubItem> {
    crate::modules::hub_installed::list()
}

// ---------------------------------------------------------------------------------------
// Mini-games from the hub (`modules/hub_games.rs`, B17 step 2)
// ---------------------------------------------------------------------------------------

/// The games offered in the hub, with what is installed.
#[tauri::command(async)]
pub fn get_hub_games(lang: String) -> Vec<crate::modules::hub_games::HubGameItem> {
    crate::modules::hub_games::catalog(&lang)
}

/// Loads a hub game (or its newer version), SHA-256 checked.
#[tauri::command]
pub async fn install_hub_game(
    game_id: String,
    lang: String,
) -> Result<crate::modules::hub_games::HubGameItem, String> {
    crate::modules::hub_games::install(&game_id, &lang).await
}

/// Removes an installed hub game.
#[tauri::command(async)]
pub fn remove_hub_game(game_id: String) -> Result<(), String> {
    crate::modules::hub_games::remove(&game_id)
}

// ---------------------------------------------------------------------------------------
// Contributing to the hub (`modules/contribution.rs`)
// ---------------------------------------------------------------------------------------

/// What the hub needs of a character, before it is contributed.
#[tauri::command(async)]
pub fn check_character_contribution(
    profile: crate::modules::characters::CharacterProfile,
) -> Vec<crate::modules::contribution::Finding> {
    crate::modules::contribution::check_character(&profile)
}

/// What the hub needs of a story, before it is contributed.
#[tauri::command(async)]
pub fn check_story_contribution(
    scene_id: String,
) -> Result<Vec<crate::modules::contribution::Finding>, String> {
    let state = crate::modules::stage::load_scene_by_id(&scene_id)?;
    Ok(crate::modules::contribution::check_story(&state.definition))
}

/// Writes the contribution package of a character to `target_path` (a ZIP); the result has the
/// address of the prefilled issue.
#[tauri::command(async)]
pub fn export_character_contribution(
    profile: crate::modules::characters::CharacterProfile,
    info: crate::modules::contribution::SubmissionInfo,
    target_path: String,
) -> Result<crate::modules::contribution::ContributionResult, String> {
    use crate::modules::contribution::{Kind, character_files, check_character, prepare};
    let findings = check_character(&profile);
    let files = character_files(&profile, &info)?;
    let (bytes, result) = prepare(
        Kind::Character,
        &profile.card.data.name,
        &info,
        &findings,
        files,
    )?;
    std::fs::write(&target_path, bytes).map_err(|e| e.to_string())?;
    Ok(result)
}

/// Writes the contribution package of a story to `target_path` (a ZIP).
#[tauri::command(async)]
pub fn export_story_contribution(
    scene_id: String,
    info: crate::modules::contribution::SubmissionInfo,
    target_path: String,
) -> Result<crate::modules::contribution::ContributionResult, String> {
    use crate::modules::contribution::{Kind, check_story, prepare, story_files};
    let state = crate::modules::stage::load_scene_by_id(&scene_id)?;
    let findings = check_story(&state.definition);
    let files = story_files(&state.definition, &info)?;
    let (bytes, result) = prepare(
        Kind::Story,
        &state.definition.title,
        &info,
        &findings,
        files,
    )?;
    std::fs::write(&target_path, bytes).map_err(|e| e.to_string())?;
    Ok(result)
}

/// What the hub needs of a lorebook, before it is contributed.
#[tauri::command(async)]
pub fn check_lorebook_contribution(
    lorebook: crate::modules::lorebook::Lorebook,
) -> Vec<crate::modules::contribution::Finding> {
    crate::modules::contribution::check_lorebook(&lorebook)
}

/// Writes the contribution package of a lorebook to `target_path` (a ZIP).
#[tauri::command(async)]
pub fn export_lorebook_contribution(
    lorebook: crate::modules::lorebook::Lorebook,
    info: crate::modules::contribution::SubmissionInfo,
    target_path: String,
) -> Result<crate::modules::contribution::ContributionResult, String> {
    use crate::modules::contribution::{Kind, check_lorebook, lorebook_files, prepare};
    let findings = check_lorebook(&lorebook);
    let files = lorebook_files(&lorebook, &info)?;
    let (bytes, result) = prepare(Kind::Lorebook, &lorebook.name, &info, &findings, files)?;
    std::fs::write(&target_path, bytes).map_err(|e| e.to_string())?;
    Ok(result)
}

/// What the hub needs of a mini-game script, before it is contributed.
#[tauri::command(async)]
pub fn check_game_contribution(
    game: crate::modules::contribution::GameContribution,
) -> Vec<crate::modules::contribution::Finding> {
    crate::modules::contribution::check_game(&game)
}

/// Writes the contribution package of a mini-game to `target_path` (a ZIP).
#[tauri::command(async)]
pub fn export_game_contribution(
    game: crate::modules::contribution::GameContribution,
    title: String,
    info: crate::modules::contribution::SubmissionInfo,
    target_path: String,
) -> Result<crate::modules::contribution::ContributionResult, String> {
    use crate::modules::contribution::{Kind, check_game, game_files, prepare};
    let findings = check_game(&game);
    let files = game_files(&game, &info)?;
    let (bytes, result) = prepare(Kind::Game, &title, &info, &findings, files)?;
    std::fs::write(&target_path, bytes).map_err(|e| e.to_string())?;
    Ok(result)
}

//! Soul Stage: scenes, folders, turns, dice, world state, clocks and encounters.

use crate::state::AppState;
use tauri::State;

#[tauri::command]
pub fn roll_stage_dice(
    state: State<'_, AppState>,
    formula: String,
    target_dc: Option<i32>,
    combatant_id: Option<String>,
) -> Result<crate::modules::stage::DiceRollResult, String> {
    let mut combatant_clone = None;
    if let Some(id) = combatant_id
        && let Some(c) = state
            .stage_engine
            .get_state()
            .combat
            .combatants
            .iter()
            .find(|c| c.id == id)
    {
        combatant_clone = Some(c.clone());
    }
    crate::modules::stage::roll_dice(&formula, target_dc, combatant_clone.as_ref())
}

#[tauri::command]
pub fn get_stage_state(state: State<'_, AppState>) -> crate::modules::stage::SceneState {
    let scene = state.stage_engine.get_state();
    // An open adult story closes once adult content is off: the engine falls back to its start state.
    if crate::modules::nsfw::ensure_visible(&scene.definition.extensions).is_err() {
        let fresh = crate::modules::stage::StageEngine::new().get_state();
        state.stage_engine.set_state(fresh.clone());
        return fresh;
    }
    scene
}

#[tauri::command]
pub fn stage_upsert_npc(
    state: State<'_, AppState>,
    scene_id: String,
    draft: crate::modules::stage::StageNpcDraft,
) -> Result<crate::modules::stage::SceneState, String> {
    let mut scene = state.stage_engine.get_state();
    if scene.definition.id != scene_id {
        scene = crate::modules::stage::load_scene_by_id(&scene_id)?;
    }
    crate::modules::stage::upsert_npc(&mut scene, draft)?;
    crate::modules::stage::save_scene_state(&scene)?;
    state.stage_engine.set_state(scene.clone());
    Ok(scene)
}

#[tauri::command]
pub fn stage_set_npc_active(
    state: State<'_, AppState>,
    scene_id: String,
    npc_id: String,
    active: bool,
) -> Result<crate::modules::stage::SceneState, String> {
    let mut scene = state.stage_engine.get_state();
    if scene.definition.id != scene_id {
        scene = crate::modules::stage::load_scene_by_id(&scene_id)?;
    }
    crate::modules::stage::set_npc_active(&mut scene, &npc_id, active)?;
    crate::modules::stage::save_scene_state(&scene)?;
    state.stage_engine.set_state(scene.clone());
    Ok(scene)
}

#[tauri::command]
pub fn stage_promote_npc(
    state: State<'_, AppState>,
    scene_id: String,
    npc_id: String,
) -> Result<crate::modules::stage::StageNpcPromotion, String> {
    let mut scene = state.stage_engine.get_state();
    if scene.definition.id != scene_id {
        scene = crate::modules::stage::load_scene_by_id(&scene_id)?;
    }
    let character = crate::modules::stage::promote_npc(&mut scene, &npc_id, &state.memory_db)?;
    crate::modules::stage::save_scene_state(&scene)?;
    state.stage_engine.set_state(scene.clone());
    Ok(crate::modules::stage::StageNpcPromotion { scene, character })
}

#[tauri::command(async)]
pub fn list_stage_scenes() -> Result<Vec<crate::modules::stage::ScenePreview>, String> {
    Ok(crate::modules::stage::scan_available_scenes())
}

#[tauri::command]
pub fn load_stage_scene(
    state: State<'_, AppState>,
    scene_id: String,
) -> Result<crate::modules::stage::SceneState, String> {
    let scene_st = crate::modules::stage::load_scene_by_id(&scene_id)?;
    state.stage_engine.set_state(scene_st.clone());
    Ok(scene_st)
}

#[tauri::command]
pub fn save_stage_scene(
    state: State<'_, AppState>,
    scene_state: crate::modules::stage::SceneState,
) -> Result<(), String> {
    crate::modules::stage::save_scene_state(&scene_state)?;
    state.stage_engine.set_state(scene_state);
    Ok(())
}

#[tauri::command]
pub fn update_stage_scene_definition(
    state: State<'_, AppState>,
    definition: crate::modules::stage::SceneDefinition,
) -> Result<crate::modules::stage::SceneState, String> {
    let active = state.stage_engine.get_state();
    let is_active = active.definition.id == definition.id;
    let mut scene = if is_active {
        active
    } else {
        crate::modules::stage::load_scene_by_id(&definition.id)?
    };
    crate::modules::stage::update_scene_definition(&mut scene, definition);
    crate::modules::stage::save_scene_state(&scene)?;
    if is_active {
        state.stage_engine.set_state(scene.clone());
    }
    Ok(scene)
}

#[tauri::command(async)]
pub fn list_stage_assets() -> std::collections::HashMap<String, Vec<String>> {
    crate::modules::stage::list_stage_assets()
}

/// The scene's ambient sound as `data:` URL.
#[tauri::command]
pub fn get_stage_ambient_audio(name: String) -> Result<String, String> {
    crate::modules::stage::stage_ambient_data_url(&name)
}

/// The Stage's music files per mood: the story's set first (`<data>/music/sets/<set>/<mood>/`),
/// then the general pool (`<data>/music/<mood>/`).
#[tauri::command(async)]
pub fn list_stage_music(set: Option<String>) -> Vec<crate::modules::stage_music::StageMusicTrack> {
    crate::modules::stage_music::list_tracks(set.as_deref())
}

/// The music a scene asks for (moods, captions, vocals) with what is already downloaded.
#[tauri::command(async)]
pub fn get_scene_music_plan(
    definition: crate::modules::stage::SceneDefinition,
) -> crate::modules::story_music::SceneMusicPlan {
    crate::modules::story_music::plan_for_scene(&definition)
}

/// Downloads the tracks the data repository ships for the scene's story; returns how many.
#[tauri::command]
pub async fn ensure_scene_music(
    definition: crate::modules::stage::SceneDefinition,
) -> Result<u32, String> {
    crate::modules::story_music::ensure_scene_music(&definition).await
}

/// Opens the music folder (created with one subfolder per mood).
#[tauri::command]
pub fn open_stage_music_folder(app: tauri::AppHandle) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let dir = crate::modules::stage_music::prepare_dir()?;
    app.opener()
        .open_path(dir.to_string_lossy(), None::<&str>)
        .map_err(|e| crate::err!("backend.common.openFolder", error = e))
}

/// Music packs of the data repository with how many of their tracks are downloaded.
#[tauri::command(async)]
pub fn get_music_packs(lang: String) -> Vec<crate::modules::stage_music::MusicPackInfo> {
    crate::modules::stage_music::catalog(&lang)
}

/// Downloads the missing tracks of a music pack (SHA-256 checked); returns how many.
#[tauri::command]
pub async fn download_music_pack(pack_id: String) -> Result<u32, String> {
    crate::modules::stage_music::download_pack(&pack_id).await
}

#[tauri::command(async)]
pub fn import_stage_asset(file_path: String, kind: String) -> Result<String, String> {
    crate::modules::stage::import_stage_asset(&file_path, &kind)
}

#[tauri::command]
pub fn create_stage_scene(
    state: State<'_, AppState>,
    definition: crate::modules::stage::SceneDefinition,
) -> Result<crate::modules::stage::SceneState, String> {
    let scene_st = crate::modules::stage::create_custom_scene(definition)?;
    state.stage_engine.set_state(scene_st.clone());
    Ok(scene_st)
}

#[tauri::command]
pub fn delete_stage_scene(scene_id: String) -> Result<(), String> {
    crate::modules::stage::delete_scene(&scene_id)
}

#[tauri::command(async)]
pub fn export_stage_markdown(scene_id: String) -> Result<String, String> {
    crate::modules::stage::export_scene_to_markdown(&scene_id)
}

/// The act as a story: an HTML page, or an EPUB book when `target_path` ends in `.epub`, written
/// there (the webview cannot download files itself).
#[tauri::command(async)]
pub fn export_stage_html(scene_id: String, target_path: String) -> Result<(), String> {
    use crate::modules::replay_export::{scene_replay, write_replay};
    let state = crate::modules::stage::load_scene_by_id(&scene_id)?;
    let characters = crate::modules::paths::scan_available_characters();
    let lang = crate::modules::content_lang::ContentLang::current();
    let replay = scene_replay(&state, &characters, &lang);
    write_replay(&replay, &lang, &target_path)
}

/// The act as webtoon panels (pictures as data URLs) for the interface to draw.
#[tauri::command(async)]
pub fn export_stage_webtoon_script(
    scene_id: String,
) -> Result<crate::modules::webtoon::WebtoonScript, String> {
    let state = crate::modules::stage::load_scene_by_id(&scene_id)?;
    let characters = crate::modules::paths::scan_available_characters();
    let lang = crate::modules::content_lang::ContentLang::current();
    Ok(crate::modules::webtoon::webtoon_script(
        &state,
        &characters,
        &lang,
        &|name| crate::modules::stage::get_stage_background_image(name).ok(),
    ))
}

/// Writes the drawn webtoon pages (PNG) to `target_path` (numbered when there are several).
#[tauri::command(async)]
pub fn save_webtoon_pages(target_path: String, pages: Vec<String>) -> Result<Vec<String>, String> {
    crate::modules::webtoon::write_pages(&target_path, &pages)
}

#[tauri::command(async)]
pub fn stage_list_folders() -> Result<Vec<String>, String> {
    crate::modules::stage::list_stage_folders()
}

#[tauri::command]
pub fn stage_create_folder(folder_name: String) -> Result<(), String> {
    crate::modules::stage::create_stage_folder(&folder_name)
}

#[tauri::command]
pub fn stage_move_scene_to_folder(
    state: State<'_, AppState>,
    scene_id: String,
    target_folder: String,
) -> Result<crate::modules::stage::SceneState, String> {
    let res = crate::modules::stage::move_stage_scene_to_folder(&scene_id, &target_folder)?;
    state.stage_engine.set_state(res.clone());
    Ok(res)
}

#[tauri::command]
pub fn stage_delete_folder(folder_name: String) -> Result<(), String> {
    crate::modules::stage::delete_stage_folder(&folder_name)
}

#[tauri::command(async)]
pub fn stage_import_scene_json(
    state: State<'_, AppState>,
    json_content: String,
    target_folder: Option<String>,
) -> Result<crate::modules::stage::SceneState, String> {
    let res =
        crate::modules::stage::import_stage_scene_json(&json_content, target_folder.as_deref())?;
    state.stage_engine.set_state(res.clone());
    Ok(res)
}

#[tauri::command(async)]
pub fn stage_export_scene_json(scene_id: String) -> Result<String, String> {
    crate::modules::stage::export_stage_scene_json(&scene_id)
}

#[tauri::command]
pub fn stage_reset_scene(
    state: State<'_, AppState>,
    scene_id: String,
) -> Result<crate::modules::stage::SceneState, String> {
    // History changes during a running turn would race with it (summaries, NPC memories).
    let _turn = state
        .stage_turn
        .try_lock()
        .map_err(|_| crate::err!("backend.stage.editorBusy"))?;
    let res = crate::modules::stage::reset_stage_scene(&scene_id)?;
    state.stage_engine.set_state(res.clone());
    Ok(res)
}

#[tauri::command]
pub fn stage_edit_message(
    state: State<'_, AppState>,
    scene_id: String,
    message_id: String,
    new_content: String,
) -> Result<crate::modules::stage::SceneState, String> {
    // History changes during a running turn would race with it (summaries, NPC memories).
    let _turn = state
        .stage_turn
        .try_lock()
        .map_err(|_| crate::err!("backend.stage.editorBusy"))?;
    crate::modules::stage::edit_stage_turn_message(
        &state.stage_engine,
        &scene_id,
        &message_id,
        &new_content,
    )
}

#[tauri::command]
pub fn stage_delete_message(
    state: State<'_, AppState>,
    scene_id: String,
    message_id: String,
) -> Result<crate::modules::stage::SceneState, String> {
    // History changes during a running turn would race with it (summaries, NPC memories).
    let _turn = state
        .stage_turn
        .try_lock()
        .map_err(|_| crate::err!("backend.stage.editorBusy"))?;
    crate::modules::stage::delete_stage_turn_message(&state.stage_engine, &scene_id, &message_id)
}

#[tauri::command]
pub async fn stage_regenerate_turn(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    scene_id: String,
) -> Result<crate::modules::stage::SceneState, String> {
    let _turn = state
        .stage_turn
        .try_lock()
        .map_err(|_| crate::err!("backend.stage.editorBusy"))?;
    let emit = stream_emitter(&app);
    crate::modules::stage::regenerate_stage_turn(
        &state.stage_engine,
        &state.stage_inference_client,
        &state.memory_db,
        &scene_id,
        &emit,
    )
    .await
}

/// After a long pause a companion tells what happened between the sessions (see
/// `stage::tell_offscreen`); `None` when nothing is due.
#[tauri::command]
pub async fn stage_tell_offscreen(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    scene_id: String,
) -> Result<Option<crate::modules::stage::SceneState>, String> {
    let Ok(_turn) = state.stage_turn.try_lock() else {
        // A turn is running: the story would race with it, and the pause is over anyway.
        return Ok(None);
    };
    let Some(mut scene) = crate::modules::stage::tell_offscreen(
        &state.stage_engine,
        &state.stage_inference_client,
        &scene_id,
    )
    .await?
    else {
        return Ok(None);
    };
    sync_party_memory(&app, &state, &mut scene)?;
    Ok(Some(scene))
}

#[tauri::command]
pub fn abort_stage_turn(state: State<'_, AppState>) -> Result<(), String> {
    state.stage_inference_client.abort();
    Ok(())
}

/// Forwards live turn text to the UI as `stage-stream` events.
fn stream_emitter(
    app: &tauri::AppHandle,
) -> impl Fn(crate::modules::stage::StageStreamEvent) + Send + Sync + use<> {
    let app = app.clone();
    move |event| {
        let _ = tauri::Emitter::emit(&app, "stage-stream", event);
    }
}

#[tauri::command]
pub fn stage_get_background_image(name: String) -> Result<String, String> {
    crate::modules::stage::get_stage_background_image(&name)
}

#[tauri::command]
pub async fn run_stage_turn(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    request: crate::modules::stage::StageTurnRequest,
) -> Result<crate::modules::stage::SceneState, String> {
    let _turn = state
        .stage_turn
        .try_lock()
        .map_err(|_| crate::err!("backend.stage.editorBusy"))?;
    let emit = stream_emitter(&app);
    let mut scene = crate::modules::stage::execute_stage_turn(
        &state.stage_engine,
        &state.stage_inference_client,
        &state.memory_db,
        request,
        &emit,
    )
    .await?;
    sync_party_memory(&app, &state, &mut scene)?;
    Ok(scene)
}

/// 5e scenes: the player's combat action (`attack:<attack>:<target>` or `dodge`), or `None`
/// to let the engine and the companions play until it is the player's turn again.
#[tauri::command]
pub async fn run_stage_combat(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    scene_id: String,
    action: Option<String>,
) -> Result<crate::modules::stage::SceneState, String> {
    let _turn = state
        .stage_turn
        .try_lock()
        .map_err(|_| crate::err!("backend.stage.editorBusy"))?;
    let emit = stream_emitter(&app);
    crate::modules::stage::execute_combat_turn(
        &state.stage_engine,
        &state.stage_inference_client,
        &scene_id,
        action,
        &emit,
    )
    .await
}

/// 5e scenes with a map, outside fights: one exploration step of the party (`move:x:y`,
/// `use:x:y`, `pick:x:y`, `force:x:y`), or without an action just start exploring.
#[tauri::command]
pub async fn run_stage_exploration(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    scene_id: String,
    action: Option<String>,
) -> Result<crate::modules::stage::SceneState, String> {
    let _turn = state
        .stage_turn
        .try_lock()
        .map_err(|_| crate::err!("backend.stage.editorBusy"))?;
    let emit = stream_emitter(&app);
    crate::modules::stage::execute_exploration(
        &state.stage_engine,
        &state.stage_inference_client,
        &scene_id,
        action,
        &emit,
    )
    .await
}

/// 5e: a party member puts on gear from the inventory (outside fights).
#[tauri::command]
pub fn equip_stage_item(
    state: State<'_, AppState>,
    scene_id: String,
    member_id: String,
    item_id: String,
) -> Result<crate::modules::stage::SceneState, String> {
    change_gear(&state, &scene_id, |scene| {
        crate::modules::stage::equip_item(scene, &member_id, &item_id)
    })
}

/// 5e: a party member takes gear off into the inventory (outside fights).
#[tauri::command]
pub fn unequip_stage_item(
    state: State<'_, AppState>,
    scene_id: String,
    member_id: String,
    srd_id: String,
) -> Result<crate::modules::stage::SceneState, String> {
    change_gear(&state, &scene_id, |scene| {
        crate::modules::stage::unequip_item(scene, &member_id, &srd_id)
    })
}

fn change_gear(
    state: &State<'_, AppState>,
    scene_id: &str,
    change: impl FnOnce(&mut crate::modules::stage::SceneState) -> Result<(), String>,
) -> Result<crate::modules::stage::SceneState, String> {
    let _turn = state
        .stage_turn
        .try_lock()
        .map_err(|_| crate::err!("backend.stage.editorBusy"))?;
    let mut scene = state.stage_engine.get_state();
    if scene.definition.id != scene_id {
        scene = crate::modules::stage::load_scene_by_id(scene_id)?;
    }
    state.stage_engine.push_snapshot(scene_id, scene.clone());
    change(&mut scene)?;
    crate::modules::stage::save_scene_state(&scene)?;
    state.stage_engine.set_state(scene.clone());
    Ok(scene)
}

/// Adventure acts: goes on with the next act, taking the party and inventory along.
#[tauri::command]
pub fn continue_stage_adventure(
    state: State<'_, AppState>,
    scene_id: String,
) -> Result<crate::modules::stage::SceneState, String> {
    let _turn = state
        .stage_turn
        .try_lock()
        .map_err(|_| crate::err!("backend.stage.editorBusy"))?;
    crate::modules::stage::continue_adventure(&state.stage_engine, &scene_id)
}

/// 5e scenes: what the current combatant may do (squares to move to, attacks in reach).
#[tauri::command]
pub fn get_stage_combat_options(
    state: State<'_, AppState>,
) -> crate::modules::stage::rules5e::CombatOptions {
    crate::modules::stage::combat_options(&state.stage_engine.get_state())
}

/// The bundled SRD spells for 5e scenes (names and levels for the character sheet).
#[tauri::command]
pub fn list_srd_spells() -> Vec<crate::modules::stage::rules5e::SpellData> {
    crate::modules::stage::rules5e::spells().to_vec()
}

/// The bundled SRD equipment for 5e scenes (names and values for sheet and inventory).
#[tauri::command]
pub fn list_srd_items() -> Vec<crate::modules::stage::rules5e::ItemData> {
    crate::modules::stage::rules5e::items().to_vec()
}

/// The bundled battle maps for 5e scenes.
#[tauri::command]
pub fn list_battle_maps() -> Vec<crate::modules::stage::rules5e::BattleMap> {
    crate::modules::stage::rules5e::battle_maps().to_vec()
}

/// Lets party members remember what they lived through in the scene: once enough new lines
/// came together, their filtered view runs through the Soul Memory pipeline in the background.
fn sync_party_memory(
    app: &tauri::AppHandle,
    state: &State<'_, AppState>,
    scene: &mut crate::modules::stage::SceneState,
) -> Result<(), String> {
    let batches = crate::modules::stage::take_memory_sync_batches(scene);
    remember_party_batches(app, state, scene, batches).map(|_| ())
}

/// Hands the party's views to the Soul Memory pipeline in the background; returns who gets one.
fn remember_party_batches(
    app: &tauri::AppHandle,
    state: &State<'_, AppState>,
    scene: &mut crate::modules::stage::SceneState,
    batches: Vec<(String, String)>,
) -> Result<Vec<String>, String> {
    use tauri::Manager;
    if batches.is_empty() {
        return Ok(Vec::new());
    }
    let names: Vec<String> = batches.iter().map(|(name, _)| name.clone()).collect();
    crate::modules::stage::save_scene_state(scene)?;
    state.stage_engine.set_state(scene.clone());
    let user_name = if scene.definition.persona.trim().is_empty() {
        "Player".to_string()
    } else {
        scene.definition.persona.clone()
    };
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let llm = crate::modules::stage::StageLlm::from_settings();
        let characters = crate::modules::paths::scan_available_characters();
        let app_state = app.state::<AppState>();
        // One after another: a local model handles a single request at a time anyway.
        for (name, transcript) in batches {
            let Some(character) = characters
                .iter()
                .find(|c| c.card.data.name.eq_ignore_ascii_case(&name))
            else {
                continue;
            };
            let request = crate::modules::memory_pipeline::SoulMemoryPipelineRequest {
                character_id: character.id.clone(),
                user_name: user_name.clone(),
                chat_id: None,
                endpoint_url: llm.endpoint_url.clone(),
                api_key: llm.api_key.clone(),
                model: llm.model.clone(),
                provider: llm.provider.clone(),
                recent_turn_count: None,
                include_diary: Some(false),
                transcript: Some(transcript),
                speaker_names: None,
            };
            if let Err(error) =
                crate::modules::memory_pipeline::execute_soul_memory_pipeline(&app_state, request)
                    .await
            {
                tracing::warn!("Stage memory sync for {name} failed: {error}");
            }
        }
    });
    Ok(names)
}

/// Lets the party remember everything of the open story they have not remembered yet, without
/// waiting for the next batch of lines (e.g. at the end of a session).
#[tauri::command]
pub fn sync_stage_memory_now(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    scene_id: String,
) -> Result<Vec<String>, String> {
    let _turn = state
        .stage_turn
        .try_lock()
        .map_err(|_| crate::err!("backend.stage.editorBusy"))?;
    let mut scene = state.stage_engine.get_state();
    if scene.definition.id != scene_id {
        return Ok(Vec::new());
    }
    let batches = crate::modules::stage::take_memory_sync_batches_from(&mut scene, 1);
    remember_party_batches(&app, &state, &mut scene, batches)
}

#[tauri::command]
pub fn undo_stage_turn(
    state: State<'_, AppState>,
    scene_id: String,
) -> Result<crate::modules::stage::SceneState, String> {
    // History changes during a running turn would race with it (summaries, NPC memories).
    let _turn = state
        .stage_turn
        .try_lock()
        .map_err(|_| crate::err!("backend.stage.editorBusy"))?;
    state.stage_engine.undo_turn(&scene_id)
}

/// Save points of a story, newest first.
#[tauri::command(async)]
pub fn list_stage_checkpoints(
    scene_id: String,
) -> Vec<crate::modules::stage::checkpoints::StageCheckpointInfo> {
    crate::modules::stage::checkpoints::list_checkpoints(&scene_id)
}

/// Keeps the current state of the open story as a named save point.
#[tauri::command]
pub fn create_stage_checkpoint(
    state: State<'_, AppState>,
    scene_id: String,
    name: String,
) -> Result<crate::modules::stage::checkpoints::StageCheckpointInfo, String> {
    let _turn = state
        .stage_turn
        .try_lock()
        .map_err(|_| crate::err!("backend.stage.editorBusy"))?;
    let active = state.stage_engine.get_state();
    let scene = if active.definition.id == scene_id {
        active
    } else {
        crate::modules::stage::load_scene_by_id(&scene_id)?
    };
    crate::modules::stage::checkpoints::create_checkpoint(&scene, &name)
}

/// Goes back to a save point: it becomes the current state of the story (undo steps reset).
#[tauri::command]
pub fn restore_stage_checkpoint(
    state: State<'_, AppState>,
    scene_id: String,
    checkpoint_id: String,
) -> Result<crate::modules::stage::SceneState, String> {
    let _turn = state
        .stage_turn
        .try_lock()
        .map_err(|_| crate::err!("backend.stage.editorBusy"))?;
    let restored = crate::modules::stage::checkpoints::load_checkpoint(&scene_id, &checkpoint_id)?;
    crate::modules::stage::save_scene_state(&restored)?;
    state.stage_engine.clear_snapshots(&scene_id);
    state.stage_engine.set_state(restored.clone());
    Ok(restored)
}

#[tauri::command(async)]
pub fn delete_stage_checkpoint(scene_id: String, checkpoint_id: String) -> Result<(), String> {
    crate::modules::stage::checkpoints::delete_checkpoint(&scene_id, &checkpoint_id)
}

#[tauri::command]
pub async fn rest_stage_party(
    state: State<'_, AppState>,
    scene_id: String,
    rest_type: String,
) -> Result<crate::modules::stage::SceneState, String> {
    let _turn = state
        .stage_turn
        .try_lock()
        .map_err(|_| crate::err!("backend.stage.editorBusy"))?;
    crate::modules::stage::execute_stage_rest(
        &state.stage_engine,
        &state.stage_inference_client,
        &scene_id,
        &rest_type,
    )
    .await
}

#[tauri::command]
pub fn use_stage_inventory_item(
    state: State<'_, AppState>,
    scene_id: String,
    item_id: String,
) -> Result<crate::modules::stage::SceneState, String> {
    state.stage_engine.use_inventory_item(&scene_id, &item_id)
}

#[tauri::command]
pub fn delay_encounter_turn(
    state: State<'_, AppState>,
) -> Result<crate::modules::stage::SceneState, String> {
    let scene = state.stage_engine.delay_turn()?;
    crate::modules::stage::save_scene_state(&scene)?;
    Ok(scene)
}

#[tauri::command]
pub fn update_world_state(
    state: State<'_, AppState>,
    world: crate::modules::stage::WorldState,
) -> Result<(), String> {
    state.stage_engine.update_world(world);
    crate::modules::stage::save_scene_state(&state.stage_engine.get_state())?;
    Ok(())
}

#[tauri::command]
pub fn set_clock_progress(
    state: State<'_, AppState>,
    clock_id: String,
    progress: u32,
) -> Result<(), String> {
    state.stage_engine.set_clock_progress(&clock_id, progress);
    crate::modules::stage::save_scene_state(&state.stage_engine.get_state())?;
    Ok(())
}

#[tauri::command]
pub fn add_clock(
    state: State<'_, AppState>,
    clock: crate::modules::stage::CampaignClock,
) -> Result<(), String> {
    state.stage_engine.add_clock(clock);
    crate::modules::stage::save_scene_state(&state.stage_engine.get_state())?;
    Ok(())
}

#[tauri::command]
pub fn delete_clock(state: State<'_, AppState>, clock_id: String) -> Result<(), String> {
    state.stage_engine.delete_clock(&clock_id);
    crate::modules::stage::save_scene_state(&state.stage_engine.get_state())?;
    Ok(())
}

#[tauri::command]
pub fn start_encounter(state: State<'_, AppState>) -> Result<(), String> {
    state.stage_engine.start_encounter();
    crate::modules::stage::save_scene_state(&state.stage_engine.get_state())?;
    Ok(())
}

#[tauri::command]
pub fn end_encounter(state: State<'_, AppState>) -> Result<(), String> {
    state.stage_engine.end_encounter();
    crate::modules::stage::save_scene_state(&state.stage_engine.get_state())?;
    Ok(())
}

#[tauri::command]
pub fn next_encounter_turn(state: State<'_, AppState>) -> Result<(), String> {
    state.stage_engine.next_turn();
    crate::modules::stage::save_scene_state(&state.stage_engine.get_state())?;
    Ok(())
}

#[tauri::command]
pub fn apply_combatant_delta(
    state: State<'_, AppState>,
    combatant_id: String,
    hp_delta: i32,
    stress_delta: i32,
) -> Result<(), String> {
    state
        .stage_engine
        .apply_combatant_delta(&combatant_id, hp_delta, stress_delta);
    crate::modules::stage::save_scene_state(&state.stage_engine.get_state())?;
    Ok(())
}

#[tauri::command]
pub fn add_combatant_condition(
    state: State<'_, AppState>,
    combatant_id: String,
    condition: crate::modules::stage::CombatCondition,
) -> Result<(), String> {
    state.stage_engine.add_condition(&combatant_id, condition);
    crate::modules::stage::save_scene_state(&state.stage_engine.get_state())?;
    Ok(())
}

#[tauri::command]
pub fn stage_set_combatant_skill(
    state: State<'_, AppState>,
    combatant_id: String,
    skill_name: String,
    value: i32,
) -> Result<(), String> {
    state
        .stage_engine
        .set_combatant_skill(&combatant_id, &skill_name, value);
    crate::modules::stage::save_scene_state(&state.stage_engine.get_state())?;
    Ok(())
}

// ---------------------------------------------------------------------------------------------
// Improvised battle maps (C8, `modules/stage/battlemap.rs`)

/// The scene with this id: the open one (engine), else from disk.
fn scene_by_id(
    state: &AppState,
    scene_id: &str,
) -> Result<crate::modules::stage::SceneState, String> {
    let open = state.stage_engine.get_state();
    if open.definition.id == scene_id {
        Ok(open)
    } else {
        crate::modules::stage::load_scene_by_id(scene_id)
    }
}

/// Installed image models that paint usable maps (empty: the option does not show).
#[tauri::command]
pub fn battle_map_painters() -> Vec<String> {
    let installed = crate::modules::local_image::installed_models();
    crate::modules::stage::battlemap::PAINTERS
        .iter()
        .filter(|id| installed.iter().any(|m| m.id == **id))
        .map(|id| id.to_string())
        .collect()
}

/// The improvised map of the scene's current place, if there is one.
#[tauri::command]
pub fn stage_battle_map(
    state: State<'_, AppState>,
    scene_id: String,
) -> Result<Option<crate::modules::stage::battlemap::ImprovisedMap>, String> {
    let scene = scene_by_id(&state, &scene_id)?;
    if !crate::modules::stage::battlemap::scene_wants_maps(&scene) {
        return Ok(None);
    }
    Ok(crate::modules::stage::battlemap::for_place(
        &scene_id,
        &scene.world.location,
    ))
}

/// Paints the scene's current place with a local Flux model and reads it as a battle map.
/// Returns `None` when there is nothing to do (no place, not 5e, or – unless `force`, the user's
/// own request – a map exists or was thrown away).
#[tauri::command]
pub async fn generate_stage_battle_map(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    scene_id: String,
    force: bool,
) -> Result<Option<crate::modules::stage::battlemap::ImprovisedMap>, String> {
    use crate::modules::stage::battlemap;
    let scene = scene_by_id(&state, &scene_id)?;
    let place = scene.world.location.trim().to_string();
    if !battlemap::scene_wants_maps(&scene)
        || place.is_empty()
        || (!force
            && (battlemap::for_place(&scene_id, &place).is_some()
                || battlemap::discarded(&scene_id, &place)))
    {
        return Ok(None);
    }
    let painter = battle_map_painters()
        .into_iter()
        .next()
        .ok_or_else(|| crate::err!("backend.battlemap.noPainter"))?;
    let prompt = battlemap::prompt(&place, &scene.definition.world_context);
    let config = crate::modules::image_generator::ImageGenerator::load_config();
    let png = state
        .local_image
        .generate(
            &|status| {
                let _ = tauri::Emitter::emit(&app, "local-image-status", status);
            },
            state.llama_manager.clone(),
            crate::modules::local_image::GenerationRequest {
                model_id: &painter,
                strategy: config.vram_strategy,
                prompt: &prompt,
                negative: battlemap::NEGATIVE,
                seed: chrono::Utc::now().timestamp_millis() % 1_000_000,
                loras: &[],
                reference: None,
                size: Some(battlemap::IMAGE_SIZE),
                steps: None,
                cfg_scale: None,
            },
        )
        .await?;
    // Stored under the place it was painted for, even if the party moved on meanwhile.
    let id = scene_id.clone();
    tokio::task::spawn_blocking(move || battlemap::store(&id, &place, &png, &painter))
        .await
        .map_err(|e| e.to_string())?
        .map(Some)
}

/// A picture the user chose as the map of the current place (also used by the E2E tests).
#[tauri::command]
pub fn import_stage_battle_map(
    state: State<'_, AppState>,
    scene_id: String,
    image_path: String,
) -> Result<crate::modules::stage::battlemap::ImprovisedMap, String> {
    let scene = scene_by_id(&state, &scene_id)?;
    if !crate::modules::stage::battlemap::scene_wants_maps(&scene)
        || scene.world.location.trim().is_empty()
    {
        return Err(crate::err!("backend.battlemap.notWanted"));
    }
    let png = std::fs::read(&image_path)
        .map_err(|e| crate::err!("backend.battlemap.image", error = e))?;
    crate::modules::stage::battlemap::store(&scene_id, &scene.world.location, &png, "import")
}

/// Throws the current place's map away; it is not painted again by itself.
#[tauri::command]
pub fn discard_stage_battle_map(
    state: State<'_, AppState>,
    scene_id: String,
) -> Result<(), String> {
    let scene = scene_by_id(&state, &scene_id)?;
    crate::modules::stage::battlemap::discard(&scene_id, &scene.world.location)
}

/// The picture of an improvised map as a data URL (board background, preview).
#[tauri::command]
pub fn stage_battle_map_image(scene_id: String, map_id: String) -> Result<String, String> {
    let bytes = crate::modules::stage::battlemap::image_of(&scene_id, &map_id)
        .ok_or_else(|| crate::err!("backend.battlemap.missing"))?;
    Ok(format!(
        "data:image/png;base64,{}",
        base64::Engine::encode(&base64::engine::general_purpose::STANDARD, bytes)
    ))
}

pub mod commands;
pub mod modules;
pub mod state;

use state::AppState;

/// The asset protocol scope is empty in `tauri.conf.json`; only the app's own data and
/// bundled asset directories are opened here. Files picked through the dialog plugin are
/// added to the scope by the plugin itself.
fn allow_app_asset_dirs(app: &tauri::App) {
    use std::path::PathBuf;
    use tauri::Manager;

    let paths = modules::paths::resolve_app_paths();
    let mut dirs: Vec<PathBuf> = vec![
        PathBuf::from(&paths.data_dir),
        PathBuf::from(&paths.config_dir),
        PathBuf::from(&paths.bundled_presets_dir),
    ];
    if let Some(assets_root) = PathBuf::from(&paths.bundled_vrm_dir).parent() {
        dirs.push(assets_root.to_path_buf());
    }
    if let Ok(resource_dir) = app.path().resource_dir() {
        dirs.push(resource_dir);
    }
    if let Some(exe_dir) = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(PathBuf::from))
    {
        dirs.push(exe_dir.join("assets"));
        dirs.push(exe_dir.join("..").join("assets"));
    }

    let scope = app.asset_protocol_scope();
    for dir in dirs.into_iter().filter(|d| d.is_dir()) {
        if let Err(e) = scope.allow_directory(&dir, true) {
            tracing::warn!(
                "Asset-Verzeichnis {:?} konnte nicht freigegeben werden: {}",
                dir,
                e
            );
        }
    }
}

/// The main window comes from `tauri.conf.json` (`create: false`) and is built here, so an
/// isolated profile also gets its own webview storage (`localStorage`, IndexedDB, cache).
/// Otherwise test runs would share it with each other and with the real installation.
/// macOS ignores the folder (WKWebView has no per-path data store).
fn create_main_window(app: &tauri::App) -> tauri::Result<()> {
    let Some(config) = app.config().app.windows.iter().find(|w| w.label == "main") else {
        return Ok(());
    };
    let mut builder =
        modules::test_window::prepare(tauri::WebviewWindowBuilder::from_config(app, config)?);
    if let Some(home) = modules::paths::isolated_home() {
        builder = builder.data_directory(home.join("webview"));
    }
    builder.build()?;
    Ok(())
}

/// Window state of an isolated profile: only a test that brings its own gets the plugin
/// (`e2e/start-hidden.mjs`).
#[cfg(desktop)]
fn isolated_window_state() -> Option<std::path::PathBuf> {
    let file = modules::paths::isolated_home()?.join("config/window-state.json");
    file.exists().then_some(file)
}

/// Remembers where the windows were.
#[cfg(desktop)]
fn window_state_plugin() -> tauri_plugin_window_state::Builder {
    tauri_plugin_window_state::Builder::default()
        .with_denylist(&[commands::desktop_pet::PET_LABEL])
        // `setup` restores the main window itself: the plugin would show it, also at a hidden start.
        .skip_initial_state("main")
}

/// Whether the window-state plugin has saved a position for this window.
#[cfg(desktop)]
fn saved_window_state_exists(app: &tauri::App, label: &str) -> bool {
    use tauri::Manager;
    use tauri_plugin_window_state::AppHandleExt;
    let Ok(dir) = app.path().app_config_dir() else {
        return false;
    };
    std::fs::read(dir.join(app.handle().filename()))
        .ok()
        .and_then(|bytes| serde_json::from_slice::<serde_json::Value>(&bytes).ok())
        .is_some_and(|state| state.get(label).is_some())
}

/// Centres the window on the monitor under the mouse pointer (else the primary one),
/// shrunk to its work area if it would not fit. `size` is the configured logical size:
/// a window that has not been shown yet still reports 0×0.
#[cfg(desktop)]
fn center_on_active_monitor(window: &tauri::WebviewWindow, size: tauri::LogicalSize<f64>) {
    let monitor = window
        .cursor_position()
        .ok()
        .and_then(|p| window.monitor_from_point(p.x, p.y).ok().flatten())
        .or_else(|| window.primary_monitor().ok().flatten())
        .or_else(|| window.current_monitor().ok().flatten());
    let Some(monitor) = monitor else {
        let _ = window.center();
        return;
    };
    let area = monitor.work_area();
    let size = size.to_physical::<u32>(monitor.scale_factor());
    let width = size.width.min(area.size.width);
    let height = size.height.min(area.size.height);
    if (width, height) != (size.width, size.height) {
        let _ = window.set_size(tauri::PhysicalSize::new(width, height));
    }
    let x = area.position.x + ((area.size.width - width) / 2) as i32;
    let y = area.position.y + ((area.size.height - height) / 2) as i32;
    let _ = window.set_position(tauri::PhysicalPosition::new(x, y));
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Console, in-app log viewer and rotating log file; level via RUST_LOG.
    modules::logger::init_tracing();

    let builder = tauri::Builder::default();

    // An isolated profile (OTAKUSOUL_HOME, end-to-end tests) runs next to a real installation:
    // no single-instance handover and no shared window state.
    #[cfg(desktop)]
    let isolated = crate::modules::paths::isolated_home().is_some();

    // Must be registered first: a second launch hands over to the running instance instead
    // of starting another llama-server that would compete for VRAM.
    #[cfg(desktop)]
    let builder = if isolated {
        match isolated_window_state() {
            Some(file) => builder.plugin(
                window_state_plugin()
                    .with_filename(file.to_string_lossy())
                    .build(),
            ),
            None => builder,
        }
    } else {
        builder
            .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
                // The login entry while the app already runs: nobody asked for the window.
                if !modules::autostart::has_hidden_arg(argv) {
                    modules::main_window::bring_to_front(app);
                }
            }))
            .plugin(window_state_plugin().build())
    };
    // Signed in-app updates; the public key and manifest URL are in tauri.conf.json.
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    // Desktop pet on and off, and talking with it, from anywhere (`commands::desktop_pet::PetKey`).
    #[cfg(desktop)]
    let builder = builder.plugin(
        tauri_plugin_global_shortcut::Builder::new()
            .with_handler(|app, shortcut, event| {
                if event.state == tauri_plugin_global_shortcut::ShortcutState::Pressed {
                    commands::desktop_pet::shortcut_pressed(app, shortcut);
                }
            })
            .build(),
    );

    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .manage(AppState::new())
        .setup(|app| {
            use tauri::Manager;
            if let Ok(resource_dir) = app.path().resource_dir() {
                modules::paths::set_resource_dir(resource_dir);
            }
            // Story texts (every language with a file): shipped copy now, the current one from the data repo in the background.
            modules::content_lang::load_locales();
            tauri::async_runtime::spawn(modules::content_lang::refresh_locales());
            // Interface languages: new or newer ones from the data repository.
            tauri::async_runtime::spawn(modules::ui_locales::refresh_hub(app.handle().clone()));
            // Starter models: the data repository may recommend newer ones than this release.
            tauri::async_runtime::spawn(modules::model_catalog::refresh());
            tauri::async_runtime::spawn(modules::motion_packs::refresh_registry());
            tauri::async_runtime::spawn(modules::accessories::refresh_registry());
            tauri::async_runtime::spawn(modules::hub_games::refresh_registry());
            tauri::async_runtime::spawn(modules::avatar_hub::refresh_registry());
            tauri::async_runtime::spawn(modules::stage_music::refresh_registry());
            tauri::async_runtime::spawn(modules::vroid_hub::sync());
            allow_app_asset_dirs(app);
            create_main_window(app)?;
            // Phone web client: messages from the phone go to the main window as an event; the
            // server comes back by itself when it was running at the last exit.
            modules::mobile::set_app(app.handle().clone());
            {
                let web_server = app.state::<AppState>().web_server.clone();
                tauri::async_runtime::spawn(async move { web_server.autostart().await });
            }
            #[cfg(desktop)]
            commands::desktop_pet::register_shortcuts(app.handle());
            // Linux and the BSDs: a click on a chat notification opens that chat.
            #[cfg(all(
                unix,
                not(any(target_os = "macos", target_os = "android", target_os = "ios"))
            ))]
            commands::app::register_notification_click(app.handle());
            // Attachment files left by failed or stopped sends; in the background.
            let db = app.state::<AppState>().memory_db.clone();
            std::thread::spawn(move || match db.attachment_references() {
                Ok((files, chats)) => {
                    let removed = modules::attachments::remove_orphans(&files, &chats);
                    if removed > 0 {
                        tracing::info!("{removed} verwaiste Anhänge entfernt");
                    }
                }
                Err(e) => tracing::warn!("Anhänge nicht bereinigt: {e}"),
            });
            if let Some(window) = app.get_webview_window("main") {
                // Started at login: the window stays in the tray.
                let hidden = modules::autostart::starts_hidden();
                // The window-state plugin is only registered outside an isolated profile.
                #[cfg(desktop)]
                let restored = (modules::paths::isolated_home().is_none()
                    || isolated_window_state().is_some())
                    && saved_window_state_exists(app, "main");
                #[cfg(desktop)]
                if restored {
                    use tauri_plugin_window_state::{StateFlags, WindowExt};
                    let mut flags = StateFlags::all();
                    if hidden {
                        // Both would put the window on the screen.
                        flags.remove(StateFlags::VISIBLE | StateFlags::FULLSCREEN);
                    }
                    let _ = window.restore_state(flags);
                }
                // First start: otherwise the window may land at the top edge (X11), with its
                // title bar out of reach.
                #[cfg(desktop)]
                if !restored {
                    let size = app
                        .config()
                        .app
                        .windows
                        .iter()
                        .find(|w| w.label == "main")
                        .map_or(tauri::LogicalSize::new(1280.0, 840.0), |w| {
                            tauri::LogicalSize::new(w.width, w.height)
                        });
                    center_on_active_monitor(&window, size);
                }
                // E2E runs: behind the other windows, without taking the focus.
                if hidden {
                    modules::main_window::report(&window);
                } else {
                    modules::test_window::show(&window);
                }

                // Closing hides the window into the tray (setting `close_to_tray`); until the user
                // remembers a choice, the interface asks first (tray or quit).
                let window_clone = window.clone();
                window.on_window_event(move |event| {
                    // Minimized and restored arrive as a resize.
                    if let tauri::WindowEvent::Resized(_) | tauri::WindowEvent::Focused(_) = event {
                        modules::main_window::report(&window_clone);
                    }
                    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        match modules::settings::close_behaviour() {
                            (false, _) => window_clone.app_handle().exit(0),
                            (true, false) => {
                                use tauri::Emitter;
                                let _ = window_clone.emit("close-to-tray-hint", ());
                            }
                            (true, true) => {
                                let _ = modules::main_window::hide(&window_clone);
                            }
                        }
                    }
                });
            }

            #[cfg(desktop)]
            {
                use tauri::menu::{Menu, MenuItem};
                use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

                if let Some(icon) = app.default_window_icon().cloned() {
                    // In the interface language; the first-close hint refers to "Beenden"/"Quit".
                    let language = modules::settings::load_app_settings().app_language;
                    let label = |key: &str, german: &str| {
                        modules::ui_locales::ui_text(&language, key)
                            .unwrap_or_else(|| german.to_string())
                    };
                    let show_label = label("tray.show", "Anzeigen");
                    let pet_label = label("tray.pet", "Desktop-Pet ein/aus");
                    let come_label = label("tray.come", "Komm her");
                    let quit_label = label("tray.quit", "Beenden");
                    let show_i = MenuItem::with_id(app, "show", &show_label, true, None::<&str>)?;
                    let pet_i = MenuItem::with_id(app, "pet", &pet_label, true, None::<&str>)?;
                    let come_i =
                        MenuItem::with_id(app, "pet_come", &come_label, true, None::<&str>)?;
                    let quit_i = MenuItem::with_id(app, "quit", &quit_label, true, None::<&str>)?;
                    let menu = Menu::with_items(app, &[&show_i, &pet_i, &come_i, &quit_i])?;

                    let builder = TrayIconBuilder::new();
                    // macOS draws menu bar icons as templates (black shape, tinted by the system).
                    #[cfg(target_os = "macos")]
                    let builder = match macos_tray_template() {
                        Some(template) => builder.icon_templated(template),
                        None => builder.icon(icon),
                    };
                    #[cfg(not(target_os = "macos"))]
                    let builder = builder.icon(icon);

                    let _tray = builder
                        .menu(&menu)
                        .show_menu_on_left_click(false)
                        .on_menu_event(|app, event| match event.id.as_ref() {
                            "quit" => {
                                app.exit(0);
                            }
                            "show" => {
                                modules::main_window::bring_to_front(app);
                            }
                            "pet" => commands::desktop_pet::request_toggle(app),
                            "pet_come" => commands::desktop_pet::request_come(app),
                            _ => {}
                        })
                        .on_tray_icon_event(|tray, event| match event {
                            TrayIconEvent::Click {
                                button: MouseButton::Left,
                                button_state: MouseButtonState::Up,
                                ..
                            } => commands::desktop_pet::tray_click(tray.app_handle()),
                            // Double click (Windows): the open pet comes to the pointer.
                            TrayIconEvent::DoubleClick {
                                button: MouseButton::Left,
                                ..
                            } => commands::desktop_pet::tray_double_click(tray.app_handle()),
                            _ => {}
                        })
                        .build(app)?;
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::llm::get_hardware_info,
            commands::llm::openrouter_login,
            commands::memory::get_dream_memories,
            commands::memory::get_memory_atlas,
            commands::memory::write_journal_entry,
            commands::llm::openrouter_login_cancel,
            commands::llm::get_layer_recommendation,
            commands::llm::start_llama_server,
            commands::llm::quick_reply,
            commands::llm::list_starter_models,
            commands::llm::list_chat_loras,
            commands::llm::download_chat_lora,
            commands::llm::chat_lora_hidden,
            commands::llm::run_llm_benchmark,
            commands::llm::list_llm_benchmarks,
            commands::llm::clear_llm_benchmarks,
            commands::llm::stop_llama_server,
            commands::llm::get_llama_server_status,
            commands::llm::get_runtime,
            commands::llm::get_previous_runtime,
            commands::llm::rollback_runtime,
            commands::llm::list_runtime_variants,
            commands::llm::install_runtime,
            commands::chat::send_chat_message,
            commands::chat::abort_chat_generation,
            commands::chat::get_last_prompt,
            commands::llm::load_character_card,
            commands::characters::load_lorebook,
            commands::lorebook::list_all_lorebooks,
            commands::lorebook::save_lorebook,
            commands::lorebook::delete_lorebook,
            commands::lorebook::import_lorebook_file,
            commands::lorebook::export_lorebook_file,
            commands::lorebook::evaluate_lorebook_context,
            commands::lorebook::evaluate_multi_lorebooks,
            commands::chat::assemble_prompt,
            commands::chat::list_prompt_templates,
            commands::chat::save_attachment,
            commands::chat::suggest_chat_replies,
            commands::chat::draft_chat_reply,
            commands::chat::expand_macros,
            commands::chat::translate_message,
            commands::chat::get_attachment_data_url,
            commands::app::read_file_binary,
            commands::memory::get_cognitive_overview,
            commands::memory::get_pet_bond,
            commands::memory::save_pet_bond,
            commands::memory::get_prompt_memories,
            commands::memory::search_episodic_memories,
            commands::memory::global_search,
            commands::memory::get_diary_entry,
            commands::memory::get_superseded_memories,
            commands::memory::restore_superseded_memory,
            commands::memory::get_intentions,
            commands::memory::add_intention,
            commands::memory::update_intention,
            commands::memory::set_intention_status,
            commands::memory::delete_intention,
            commands::memory::propose_memory_cleanup,
            commands::memory::apply_memory_cleanup,
            commands::memory::update_psychology,
            commands::memory::update_relationship,
            commands::memory::add_episodic_memory,
            commands::memory::update_episodic_memory,
            commands::memory::forget_episodic_memory,
            commands::memory::set_episodic_memory_pinned,
            commands::memory::confirm_episodic_memory,
            commands::memory::get_memory_history,
            commands::memory::count_memories_from_message,
            commands::memory::add_diary_entry,
            commands::memory::apply_emotional_decay,
            commands::memory::trigger_memory_pipeline,
            commands::memory::get_character_memory_markdown,
            commands::memory::save_character_memory_markdown,
            commands::memory::get_user_memory_markdown,
            commands::memory::save_user_memory_markdown,
            commands::memory::generate_manual_diary_entry,
            commands::memory::backup_memory_state,
            commands::memory::list_memory_backups,
            commands::memory::restore_memory_backup,
            commands::stage::roll_stage_dice,
            commands::stage::get_stage_state,
            commands::stage::stage_upsert_npc,
            commands::stage::stage_set_npc_active,
            commands::stage::stage_promote_npc,
            commands::stage::list_stage_scenes,
            commands::stage::load_stage_scene,
            commands::stage::save_stage_scene,
            commands::stage::create_stage_scene,
            commands::stage::update_stage_scene_definition,
            commands::stage::list_stage_assets,
            commands::stage::import_stage_asset,
            commands::stage::get_stage_ambient_audio,
            commands::stage::list_stage_music,
            commands::stage::get_scene_music_plan,
            commands::stage::ensure_scene_music,
            commands::stage::open_stage_music_folder,
            commands::stage::get_music_packs,
            commands::stage::download_music_pack,
            commands::stage::delete_stage_scene,
            commands::stage::export_stage_markdown,
            commands::stage::export_stage_html,
            commands::stage::export_stage_webtoon_script,
            commands::stage::save_webtoon_pages,
            commands::stage::stage_list_folders,
            commands::stage::stage_create_folder,
            commands::stage::stage_move_scene_to_folder,
            commands::stage::stage_delete_folder,
            commands::stage::stage_import_scene_json,
            commands::stage::stage_export_scene_json,
            commands::stage::stage_reset_scene,
            commands::stage::stage_edit_message,
            commands::stage::stage_delete_message,
            commands::stage::stage_regenerate_turn,
            commands::stage::stage_get_background_image,
            commands::stage::run_stage_turn,
            commands::stage::run_stage_combat,
            commands::stage::run_stage_exploration,
            commands::stage::continue_stage_adventure,
            commands::stage::equip_stage_item,
            commands::stage::unequip_stage_item,
            commands::stage::get_stage_combat_options,
            commands::stage::list_battle_maps,
            commands::stage::battle_map_painters,
            commands::stage::stage_battle_map,
            commands::stage::generate_stage_battle_map,
            commands::stage::import_stage_battle_map,
            commands::stage::discard_stage_battle_map,
            commands::stage::stage_battle_map_image,
            commands::stage::list_srd_spells,
            commands::stage::list_srd_items,
            commands::stage::abort_stage_turn,
            commands::stage::stage_tell_offscreen,
            commands::stage::undo_stage_turn,
            commands::stage::list_stage_checkpoints,
            commands::stage::sync_stage_memory_now,
            commands::stage::create_stage_checkpoint,
            commands::stage::restore_stage_checkpoint,
            commands::stage::delete_stage_checkpoint,
            commands::stage::rest_stage_party,
            commands::stage::use_stage_inventory_item,
            commands::stage::delay_encounter_turn,
            commands::stage::update_world_state,
            commands::stage::set_clock_progress,
            commands::stage::add_clock,
            commands::stage::delete_clock,
            commands::stage::start_encounter,
            commands::stage::end_encounter,
            commands::stage::next_encounter_turn,
            commands::stage::apply_combatant_delta,
            commands::stage::add_combatant_condition,
            commands::stage::stage_set_combatant_skill,
            commands::companion::get_companion_state,
            commands::companion::apply_hormone_interaction,
            commands::companion::request_tool_call,
            commands::companion::resolve_tool_call,
            commands::companion::request_webcam_look,
            commands::companion::peek_webcam_photo,
            commands::companion::list_look_windows,
            commands::companion::discard_look,
            commands::companion::update_companion_settings,
            commands::companion::get_companion_environment_snapshot,
            commands::companion::detect_desktop_window,
            commands::companion::list_mcp_servers,
            commands::companion::save_mcp_servers,
            commands::companion::toggle_mcp_server,
            commands::companion::fetch_mcp_server_tools,
            commands::companion::call_mcp_tool,
            commands::companion::list_companion_plugins,
            commands::companion::save_companion_plugin,
            commands::companion::execute_companion_plugin,
            commands::desktop_pet::toggle_desktop_pet,
            commands::desktop_pet::toggle_pet_guest,
            commands::desktop_pet::toggle_pet_ball,
            commands::desktop_pet::get_pet_shortcut,
            commands::desktop_pet::set_pet_shortcut,
            commands::desktop_pet::summon_pet,
            commands::desktop_pet::show_main_window,
            commands::desktop_pet::show_main_for_consent,
            commands::desktop_pet::get_pet_look_targets,
            commands::desktop_pet::open_pet_picker,
            commands::desktop_pet::finish_pet_picker,
            commands::desktop_pet::set_pet_ignored_apps,
            commands::desktop_pet::get_pet_last_app,
            commands::desktop_pet::pet_remark,
            commands::desktop_pet::game_remark,
            commands::desktop_pet::pet_guest_chat,
            commands::desktop_pet::sample_pet_ambient,
            commands::desktop_pet::pet_input_stamp,
            commands::desktop_pet::nudge_pet_window,
            commands::desktop_pet::pet_hiding_spots,
            commands::desktop_pet::pet_hide_behind,
            commands::desktop_pet::pet_stop_hiding,
            commands::desktop_pet::pet_weather,
            commands::app::get_app_paths,
            commands::app::hide_main_window,
            commands::app::main_window_shown,
            commands::app::autostart_state,
            commands::app::set_autostart,
            commands::app::show_next_start,
            commands::app::notify_chat,
            commands::app::quit_app,
            commands::app::log_frontend,
            commands::app::open_avatar_folder,
            commands::app::list_ui_languages,
            commands::app::load_ui_language,
            commands::app::open_ui_locales_folder,
            commands::app::list_script_games,
            commands::app::open_script_games_folder,
            commands::hub::get_hub_games,
            commands::hub::install_hub_game,
            commands::hub::remove_hub_game,
            commands::hub::check_game_contribution,
            commands::hub::export_game_contribution,
            commands::app::import_ui_language,
            commands::app::remove_ui_language,
            commands::characters::scan_characters,
            commands::app::scan_models,
            commands::app::scan_loras,
            commands::app::scan_vision_projectors,
            commands::app::disk_space,
            commands::app::scan_vrm_models,
            commands::avatar::vroid_status,
            commands::avatar::vroid_login,
            commands::avatar::vroid_login_cancel,
            commands::avatar::vroid_logout,
            commands::avatar::vroid_models,
            commands::avatar::vroid_add_model,
            commands::avatar::vroid_remove_model,
            commands::avatar::vroid_model_info,
            commands::app::import_vrm_model,
            commands::app::list_avatar_model_files,
            commands::app::load_settings,
            commands::app::save_settings,
            commands::characters::save_character_card,
            commands::characters::import_character_file,
            commands::characters::export_character_card,
            commands::characters::export_figure_package,
            commands::characters::import_figure_package,
            commands::characters::delete_character,
            commands::characters::restore_hidden_characters,
            commands::characters::load_personas,
            commands::characters::save_persona,
            commands::characters::delete_persona,
            commands::chat::create_chat_session,
            commands::chat::list_chat_sessions,
            commands::chat::update_chat_style,
            commands::chat::get_chat_session,
            commands::chat::delete_chat_session,
            commands::chat::rename_chat_session,
            commands::chat::update_chat_author_note,
            commands::chat::summarize_chat,
            commands::chat::update_chat_summary,
            commands::chat::get_chat_messages,
            commands::chat::list_chat_bookmarks,
            commands::chat::branch_chat,
            commands::chat::set_chat_bookmark,
            commands::chat::add_chat_message,
            commands::chat::update_chat_message,
            commands::chat::add_message_swipe,
            commands::chat::switch_message_swipe,
            commands::chat::delete_chat_message,
            commands::chat::delete_messages_after,
            commands::chat::export_chat_jsonl,
            commands::chat::export_chat_html,
            commands::hub::check_character_contribution,
            commands::hub::check_story_contribution,
            commands::hub::export_character_contribution,
            commands::hub::export_story_contribution,
            commands::hub::check_lorebook_contribution,
            commands::hub::export_lorebook_contribution,
            commands::chat::import_chat_jsonl,
            commands::chat::set_chat_members,
            commands::chat::set_chat_relations,
            commands::chat::route_group_chat,
            commands::chat::fetch_openrouter_models,
            commands::llm::load_llm_presets,
            commands::llm::save_llm_preset,
            commands::llm::delete_llm_preset,
            commands::llm::search_hf_models,
            commands::llm::get_hf_model_files,
            commands::llm::download_gguf_model,
            commands::llm::cancel_gguf_download,
            commands::llm::get_model_defaults,
            // Voice / TTS
            commands::voice::list_available_voices,
            commands::voice::vad_open,
            commands::voice::vad_process,
            commands::voice::vad_close,
            commands::voice::get_kokoro_installation,
            commands::voice::install_kokoro_model,
            commands::voice::synthesize_speech,
            commands::voice::pet_line_audio,
            commands::voice::prepare_pet_line,
            commands::voice::transcribe_speech,
            commands::voice::list_tts_models,
            commands::voice::omnivoice_voice_terms,
            commands::voice::download_tts_model,
            commands::voice::cancel_tts_model_download,
            commands::voice::list_whisper_models,
            commands::voice::warm_speech_recognition,
            commands::voice::download_whisper_model,
            commands::voice::cancel_whisper_download,
            commands::voice::delete_tts_model,
            commands::voice::get_tts_local_settings,
            commands::voice::save_tts_local_settings,
            commands::voice::list_cloned_voices,
            commands::voice::create_cloned_voice,
            commands::voice::delete_cloned_voice,
            commands::voice::get_voice_cast,
            commands::voice::cast_voice_feelings,
            commands::voice::delete_voice_cast,
            commands::voice::get_character_voice_config,
            commands::voice::save_character_voice_config,
            // Live2D & Emotions
            commands::avatar::scan_live2d_models,
            commands::avatar::get_live2d_catalog,
            commands::avatar::download_live2d_model,
            commands::avatar::live2d_core_status,
            commands::avatar::read_live2d_core,
            commands::avatar::install_live2d_core,
            commands::avatar::classify_text_emotion,
            commands::avatar::inspect_live2d_zip,
            commands::avatar::import_live2d_model,
            commands::avatar::get_hub_avatars,
            commands::avatar::download_hub_avatar,
            commands::avatar::get_motion_packs,
            commands::avatar::get_accessories,
            commands::avatar::download_accessory,
            commands::avatar::delete_accessory,
            commands::avatar::download_motion_pack,
            commands::avatar::scan_avatar_motions,
            commands::avatar::list_model_clips,
            commands::avatar::set_model_clip_role,
            commands::avatar::set_model_clip_mood,
            commands::avatar::get_model_face,
            commands::avatar::set_model_face,
            commands::avatar::set_avatar_motion_mood,
            commands::avatar::import_avatar_motion,
            commands::avatar::set_avatar_motion_role,
            commands::avatar::delete_avatar_motion,
            commands::avatar::rename_avatar,
            commands::avatar::delete_avatar,
            commands::avatar::save_avatar_thumbnail,
            // Soul Hub (Soul Gateway, Chub AI, Lorebooks, Stage Scenarios)
            commands::hub::refresh_hub_sources,
            commands::hub::fetch_soul_gateway_registry,
            commands::hub::import_soul_gateway_character,
            commands::hub::search_chub_characters,
            commands::hub::get_chub_character_details,
            commands::hub::import_chub_character,
            commands::hub::import_character_from_url,
            commands::hub::fetch_lorebooks_gateway_registry,
            commands::hub::import_lorebook_from_gateway,
            commands::hub::fetch_stages_gateway_registry,
            commands::hub::fetch_collections_gateway_registry,
            commands::hub::import_scene_from_gateway,
            commands::hub::list_installed_hub_items,
            // Phase 17: Ecosystem, Backups, Image Gen, Web Client & AI Assistant
            commands::ecosystem::create_profile_backup,
            commands::ecosystem::list_profile_backups,
            commands::ecosystem::restore_profile_backup,
            commands::ecosystem::delete_profile_backup,
            commands::ecosystem::get_sync_config,
            commands::ecosystem::save_sync_config,
            commands::ecosystem::test_sync_target,
            commands::ecosystem::list_sync_snapshots,
            commands::ecosystem::check_sync_updates,
            commands::ecosystem::upload_sync_snapshot,
            commands::ecosystem::restore_sync_snapshot,
            commands::ecosystem::delete_sync_snapshot,
            commands::ecosystem::get_image_gen_config,
            commands::ecosystem::save_image_gen_config,
            commands::ecosystem::build_character_image_prompt,
            commands::ecosystem::generate_image_action,
            commands::ecosystem::list_generated_images,
            commands::ecosystem::write_image_prompt,
            commands::ecosystem::save_stage_background,
            commands::music::list_music_models,
            commands::music::download_music_model,
            commands::music::cancel_music_model_download,
            commands::music::delete_music_model,
            commands::music::generate_scene_music,
            commands::music::cancel_music_generation,
            commands::music::generate_song,
            commands::music::list_songs,
            commands::studio::get_studio_folder,
            commands::studio::set_studio_folder,
            commands::studio::open_studio_folder,
            commands::studio::delete_studio_file,
            commands::studio::list_image_studio_models,
            commands::studio::list_studio_images,
            commands::studio::generate_studio_images,
            commands::studio::cancel_studio_images,
            commands::ecosystem::list_image_models,
            commands::ecosystem::download_image_model,
            commands::ecosystem::cancel_image_model_download,
            commands::ecosystem::delete_image_model,
            commands::ecosystem::list_image_loras,
            commands::ecosystem::download_image_lora,
            commands::ecosystem::delete_image_lora,
            commands::ecosystem::import_image_lora,
            commands::ecosystem::update_image_lora,
            commands::ecosystem::stop_local_image_server,
            commands::ecosystem::get_web_server_config,
            commands::ecosystem::save_web_server_config,
            commands::ecosystem::start_web_server,
            commands::ecosystem::stop_web_server,
            commands::ecosystem::get_web_server_status,
            commands::ecosystem::overlay_push,
            commands::ecosystem::mobile_push,
            commands::ecosystem::regenerate_web_server_token,
            commands::ecosystem::regenerate_overlay_token,
            commands::ecosystem::build_character_wizard_prompt_cmd,
            commands::characters::parse_character_wizard_draft_cmd,
            commands::characters::create_character_from_draft,
            commands::characters::generate_character_draft_llm,
            // Phase 18: Logging & Updates
            commands::characters::get_app_logs,
            commands::app::clear_app_logs,
            commands::app::export_app_logs,
            commands::app::check_for_updates,
        ])
        .build(tauri::generate_context!())
        .expect("error while building OtakuSoul application")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                stop_model_servers(app);
            }
        });
}

/// The menu bar icon on macOS: the cat head as a black template shape.
#[cfg(target_os = "macos")]
fn macos_tray_template() -> Option<tauri::image::Image<'static>> {
    let decoded = image::load_from_memory(include_bytes!("../icons/tray-template.png"))
        .ok()?
        .into_rgba8();
    let (width, height) = decoded.dimensions();
    Some(tauri::image::Image::new_owned(
        decoded.into_raw(),
        width,
        height,
    ))
}

/// Stops the app's model servers before the process ends (tray "Beenden", updater restart).
/// Linux ends them with the app anyway (`PR_SET_PDEATHSIG`); on Windows and macOS they would
/// keep running and hold VRAM. Bounded, so a hanging server can't keep the app alive.
fn stop_model_servers(app: &tauri::AppHandle) {
    use tauri::Manager;
    let state = app.state::<AppState>();
    let (llama, image) = (state.llama_manager.clone(), state.local_image.clone());
    tauri::async_runtime::block_on(async move {
        let stop_all = async {
            let (llm, _, _, _) = tokio::join!(
                llama.stop(),
                image.stop(),
                modules::tts_local::engine().stop(),
                modules::voice::stt_server::stop()
            );
            if let Err(e) = llm {
                tracing::warn!("llama-server beim Beenden nicht gestoppt: {e}");
            }
        };
        if tokio::time::timeout(std::time::Duration::from_secs(8), stop_all)
            .await
            .is_err()
        {
            tracing::warn!("Modellserver beim Beenden nicht rechtzeitig gestoppt");
        }
    });
}

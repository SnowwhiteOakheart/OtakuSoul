//! Soul Stage: tabletop roleplay with a language model as game master.

use base64::prelude::*;
use chrono::Utc;
use parking_lot::RwLock;
use rand::RngExt;
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, VecDeque};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::LazyLock;

use crate::modules::inference::{ChatMessage, ChatRequest, InferenceClient, SamplingParams};
use crate::modules::paths::{resolve_app_paths, scan_available_characters};
use crate::modules::settings::load_app_settings;

pub mod battlemap;
pub mod checkpoints;
mod combat5e;
mod dice;
mod director;
mod engine;
mod explore5e;
mod factions;
#[cfg(test)]
mod golden5e_tests;
mod history;
mod models;
mod npc;
mod offscreen;
mod party;
mod plan;
pub use otakusoul_rules5e as rules5e;
mod scene_search;
mod scenes;
mod secrets;
#[cfg(test)]
mod tests;
mod turn;
mod world;

pub use combat5e::{combat_options, execute_combat_turn};
pub use dice::*;
pub use director::*;
pub use engine::*;
pub use explore5e::{
    continue_adventure, ensure_exploring, equip_item, execute_exploration, unequip_item,
};
pub use factions::*;
pub use models::*;
pub use npc::*;
pub use offscreen::*;
pub use party::*;
pub use plan::*;
pub use scene_search::*;
pub use scenes::*;
pub use secrets::*;
pub use turn::*;
pub use world::*;

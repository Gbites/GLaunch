use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;

pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct StoredTokens {
    #[serde(default)]
    pub encrypted: bool,
    #[serde(default)]
    pub encrypted_dpapi: bool,
    #[serde(default)]
    pub payload: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DecryptedTokens {
    pub mc_access_token: String,
    pub ms_refresh_token: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    pub id: String,
    #[serde(rename = "type")]
    pub kind: String, // "offline" | "msa"
    pub name: String,
    #[serde(default)]
    pub uuid: String,
    #[serde(default)]
    pub xuid: String,
    #[serde(default)]
    pub skin_url: String,
    #[serde(default)]
    pub expires_at: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tokens: Option<StoredTokens>,
}

impl Account {
    pub fn offline(username: &str) -> Self {
        let clean = username.trim();
        let name = if clean.is_empty() { "Player" } else { clean }.to_string();
        Self {
            id: format!("offline:{}", name.to_lowercase()),
            kind: "offline".to_string(),
            name,
            uuid: String::new(),
            xuid: String::new(),
            skin_url: String::new(),
            expires_at: 0,
            tokens: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Instance {
    pub id: String,
    pub name: String,
    pub version_id: String,
    #[serde(default)]
    pub game_dir: String,
    #[serde(default)]
    pub ram_mb: Option<u32>,
    #[serde(default)]
    pub java_path: String,
    #[serde(default)]
    pub jvm_args: String,
    #[serde(default)]
    pub icon_url: String,
    #[serde(default)]
    pub playtime_sec: u64,
    #[serde(default)]
    pub last_played: Option<String>,
    #[serde(default)]
    pub created_at: String,
    // Enriched fields computed at runtime:
    #[serde(skip)]
    pub mc_version: String,
    #[serde(skip)]
    pub loader: String,
    #[serde(skip)]
    pub required_java: u32,
    #[serde(skip)]
    pub missing_version: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedSkin {
    pub id: String,
    pub name: String,
    pub variant: String, // "classic" | "slim"
    #[serde(default)]
    pub data_url: String,
    #[serde(default)]
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ProfileOverride {
    #[serde(default)]
    pub ram_mb: Option<u32>,
    #[serde(default)]
    pub java_path: String,
    #[serde(default)]
    pub jvm_args: String,
    #[serde(default)]
    pub game_dir: String,
    #[serde(default)]
    pub icon_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LauncherConfig {
    pub minecraft_dir: String,
    #[serde(default)]
    pub selected_version_id: String,
    #[serde(default)]
    pub active_account_id: String,
    #[serde(default)]
    pub accounts: Vec<Account>,
    #[serde(default)]
    pub instances: Vec<Instance>,
    #[serde(default)]
    pub saved_skins: Vec<SavedSkin>,
    pub ram_mb: u32,
    pub jvm_preset: String, // "g1gc" | "minimal"
    #[serde(default)]
    pub custom_jvm_args: String,
    #[serde(default)]
    pub use_custom_resolution: bool,
    #[serde(default = "default_width")]
    pub custom_width: u32,
    #[serde(default = "default_height")]
    pub custom_height: u32,
    #[serde(default = "default_launch_behavior")]
    pub launch_behavior: String, // "minimize" | "hide" | "tray" | "keep"
    #[serde(default)]
    pub pinned_versions: Vec<String>,
    #[serde(default)]
    pub profile_overrides: HashMap<String, ProfileOverride>,
    #[serde(default)]
    pub custom_java_paths: Vec<String>,
    #[serde(default)]
    pub last_played: HashMap<String, String>,
    #[serde(default)]
    pub playtime_sec: HashMap<String, u64>,
}

fn default_width() -> u32 {
    1280
}
fn default_height() -> u32 {
    720
}
fn default_launch_behavior() -> String {
    "minimize".to_string()
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
pub struct RgbColor {
    pub r: u8,
    pub g: u8,
    pub b: u8,
}

impl Default for RgbColor {
    fn default() -> Self {
        Self { r: 227, g: 2, b: 0 }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AppearanceSettings {
    pub color_mode: String,   // "monochrome" | "custom" | "rgb"
    pub rgb: RgbColor,
    pub rgb_speed: f32,       // 0.2..4.0
    pub list_style: String,   // "compact" | "card" | "expanded" | "grid"
    pub ui_scale: f32,        // 0.9 | 1.0 | 1.1
    pub surface_theme: String,// "oled" | "graphite" | "grid"
    pub backdrop_preset: String, // "aurora" | "voxel" | "midnight" | "grid" | "graphite" | "oled" | "custom"
    #[serde(default)]
    pub custom_bg_path: String,
    pub backdrop_dim: u8,     // 25..92
    pub backdrop_blur: u8,    // 0..18
    pub corner_style: String, // "sharp" | "default" | "soft"
    pub accent_glow: String,  // "off" | "subtle" | "vibrant"
    pub reduced_motion: bool,
}

impl Default for AppearanceSettings {
    fn default() -> Self {
        Self {
            color_mode: "custom".to_string(),
            rgb: RgbColor { r: 227, g: 2, b: 0 },
            rgb_speed: 1.0,
            list_style: "compact".to_string(),
            ui_scale: 1.0,
            surface_theme: "oled".to_string(),
            backdrop_preset: "aurora".to_string(),
            custom_bg_path: String::new(),
            backdrop_dim: 62,
            backdrop_blur: 0,
            corner_style: "default".to_string(),
            accent_glow: "subtle".to_string(),
            reduced_motion: false,
        }
    }
}

#[derive(Debug, Clone)]
#[allow(dead_code)]
pub struct InstalledVersion {
    pub id: String,
    pub name: String,
    pub mc_version: String,
    pub loader: String,
    pub kind: String,
    pub required_java: u32,
    pub java_component: String,
    pub release_time: String,
    pub last_played: Option<String>,
    pub playtime_sec: u64,
    pub dir_path: PathBuf,
    pub game_dir: PathBuf,
}

#[derive(Debug, Clone)]
#[allow(dead_code)]
pub struct RemoteVersion {
    pub id: String,
    pub kind: String,
    pub url: String,
    pub release_time: String,
    pub fabric_supported: bool,
    pub quilt_supported: bool,
    pub forge_version: String,
    pub neoforge_version: String,
}

#[derive(Debug, Clone)]
#[allow(dead_code)]
pub struct RemoteCatalog {
    pub latest_release: String,
    pub latest_fabric_loader: Option<String>,
    pub latest_quilt_loader: Option<String>,
    pub versions: Vec<RemoteVersion>,
}

#[derive(Debug, Clone)]
pub struct JavaRuntime {
    pub path: String,
    pub raw_version: String,
    pub major: u32,
    pub arch: String,
    pub vendor: String,
}

#[derive(Debug, Clone)]
pub struct QuickPlayWorld {
    pub folder: String,
    pub name: String,
    pub last_played: u64,
}

#[derive(Debug, Clone)]
pub struct QuickPlayServer {
    pub name: String,
    pub ip: String,
}

#[derive(Debug, Clone, Default)]
pub struct QuickPlayTargets {
    pub worlds: Vec<QuickPlayWorld>,
    pub servers: Vec<QuickPlayServer>,
}

#[derive(Debug, Clone)]
#[allow(dead_code)]
pub struct ScreenshotEntry {
    pub file_name: String,
    pub full_path: PathBuf,
    pub size_bytes: u64,
    pub mtime_ms: u64,
}

#[derive(Debug, Clone)]
#[allow(dead_code)]
pub struct CrashReport {
    pub code: String,
    pub title: String,
    pub detail: String,
    pub action_type: String,
    pub action_label: String,
    pub action_data: String,
}

#[derive(Debug, Clone)]
#[allow(dead_code)]
pub struct ProgressState {
    pub stage: String,
    pub message: String,
    pub percent: u8,
}

#[derive(Debug, Clone)]
#[allow(dead_code)]
pub struct InstalledContentItem {
    pub file_name: String,
    pub enabled: bool,
    pub size_bytes: u64,
    pub name: String,
    pub version: String,
    pub mod_id: String,
    pub description: String,
    pub project_id: String,
    pub icon_url: String,
    pub source: String,
}

#[derive(Debug, Clone)]
#[allow(dead_code)]
pub struct ModrinthHit {
    pub project_id: String,
    pub slug: String,
    pub project_type: String,
    pub title: String,
    pub description: String,
    pub author: String,
    pub downloads: u64,
    pub icon_url: String,
}

#[derive(Debug, Clone)]
pub struct ModrinthVersionFile {
    pub url: String,
    pub filename: String,
    pub primary: bool,
    pub sha1: String,
    pub sha512: String,
}

#[derive(Debug, Clone)]
#[allow(dead_code)]
pub struct ModrinthVersion {
    pub id: String,
    pub project_id: String,
    pub name: String,
    pub version_number: String,
    pub version_type: String,
    pub files: Vec<ModrinthVersionFile>,
    pub dependencies: Vec<(String, String, String)>, // (dep_type, project_id, version_id)
}

#[derive(Debug, Clone)]
pub struct ContentUpdateItem {
    pub old_file_name: String,
    pub project_id: String,
    pub version_id: String,
    pub version_number: String,
    pub new_file_name: String,
    pub url: String,
    pub sha1: String,
    pub sha512: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McSkinEntry {
    pub id: Option<String>,
    pub state: Option<String>,
    pub url: Option<String>,
    pub variant: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McCapeEntry {
    pub id: Option<String>,
    pub state: Option<String>,
    pub url: Option<String>,
    pub alias: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McProfile {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub skins: Vec<McSkinEntry>,
    #[serde(default)]
    pub capes: Vec<McCapeEntry>,
}

#[derive(Debug, Clone)]
#[allow(dead_code)]
pub struct AppUpdateAsset {
    pub name: String,
    pub url: String,
    pub size: u64,
}

#[derive(Debug, Clone)]
#[allow(dead_code)]
pub struct AppUpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub up_to_date: bool,
    pub release_url: String,
    pub is_portable: bool,
    pub asset: Option<AppUpdateAsset>,
    pub error: Option<String>,
}

#[derive(Debug, Clone)]
pub struct FreshAuthSession {
    pub updated_account: Option<Account>,
    pub mc_access_token: String,
    pub uuid: String,
    pub xuid: String,
    pub name: String,
}

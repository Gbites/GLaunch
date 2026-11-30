use crate::models::{Account, AppearanceSettings, LauncherConfig, RgbColor};
use crate::util::{atomic_write, dirs_home};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use sysinfo::System;

pub fn detect_system_ram_mb() -> u32 {
    let mut sys = System::new();
    sys.refresh_memory();
    let mb = (sys.total_memory() / (1024 * 1024)) as u32;
    mb.max(2048)
}

pub fn default_app_data_dir() -> PathBuf {
    let base = std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .or_else(|| directories::BaseDirs::new().map(|d| d.config_dir().to_path_buf()))
        .unwrap_or_else(dirs_home);
    base.join("GLaunch")
}

pub fn default_minecraft_dir() -> String {
    let base = std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(dirs_home);
    base.join(".minecraft").to_string_lossy().to_string()
}

pub fn default_config(system_ram_mb: u32) -> LauncherConfig {
    let quarter_gb_chunks = ((system_ram_mb / 4) / 512) * 512;
    let default_ram = quarter_gb_chunks.clamp(2048, 4096);
    let default_acc = Account::offline("Player");

    LauncherConfig {
        minecraft_dir: default_minecraft_dir(),
        selected_version_id: String::new(),
        active_account_id: default_acc.id.clone(),
        accounts: vec![default_acc],
        instances: Vec::new(),
        saved_skins: Vec::new(),
        ram_mb: default_ram,
        jvm_preset: "g1gc".to_string(),
        custom_jvm_args: String::new(),
        use_custom_resolution: false,
        custom_width: 1280,
        custom_height: 720,
        launch_behavior: "minimize".to_string(),
        pinned_versions: Vec::new(),
        profile_overrides: HashMap::new(),
        custom_java_paths: Vec::new(),
        last_played: HashMap::new(),
        playtime_sec: HashMap::new(),
    }
}

pub struct ConfigStore {
    pub user_data_dir: PathBuf,
    pub config_path: PathBuf,
    pub appearance_path: PathBuf,
    pub data: LauncherConfig,
    pub appearance: AppearanceSettings,
}

impl ConfigStore {
    pub fn load(user_data_dir: PathBuf, system_ram_mb: u32) -> Self {
        let config_path = user_data_dir.join("glaunch-config.json");
        let appearance_path = user_data_dir.join("glaunch-appearance.json");
        let data = load_config(&config_path, system_ram_mb);
        let appearance = load_appearance(&appearance_path);
        Self {
            user_data_dir,
            config_path,
            appearance_path,
            data,
            appearance,
        }
    }

    pub fn save_config(&self) -> Result<(), String> {
        let json = serde_json::to_vec_pretty(&self.data).map_err(|e| e.to_string())?;
        atomic_write(&self.config_path, &json)
    }

    pub fn save_appearance(&self) -> Result<(), String> {
        let json = serde_json::to_vec_pretty(&self.appearance).map_err(|e| e.to_string())?;
        atomic_write(&self.appearance_path, &json)
    }
}

fn load_config(path: &Path, system_ram_mb: u32) -> LauncherConfig {
    let mut cfg = fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str::<LauncherConfig>(&s).ok())
        .unwrap_or_else(|| default_config(system_ram_mb));

    if cfg.minecraft_dir.trim().is_empty() {
        cfg.minecraft_dir = default_minecraft_dir();
    }
    if cfg.ram_mb < 512 {
        cfg.ram_mb = default_config(system_ram_mb).ram_mb;
    }
    if cfg.jvm_preset != "minimal" {
        cfg.jvm_preset = "g1gc".to_string();
    }

    // Deduplicate accounts and guarantee at least one
    let mut seen_acc = HashSet::new();
    cfg.accounts.retain(|a| !a.id.is_empty() && !a.name.is_empty() && seen_acc.insert(a.id.clone()));
    if cfg.accounts.is_empty() {
        cfg.accounts.push(Account::offline("Player"));
    }
    if !cfg.accounts.iter().any(|a| a.id == cfg.active_account_id) {
        cfg.active_account_id = cfg.accounts[0].id.clone();
    }

    let mut seen_inst = HashSet::new();
    cfg.instances.retain(|i| !i.id.is_empty() && !i.version_id.is_empty() && seen_inst.insert(i.id.clone()));
    for inst in &mut cfg.instances {
        if inst.name.trim().is_empty() {
            inst.name = inst.version_id.clone();
        }
        if inst.game_dir.is_empty() {
            inst.game_dir = PathBuf::from(&cfg.minecraft_dir)
                .join("instances")
                .join(&inst.id)
                .to_string_lossy()
                .to_string();
        }
    }

    cfg
}

fn load_appearance(path: &Path) -> AppearanceSettings {
    let mut app = fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str::<AppearanceSettings>(&s).ok())
        .unwrap_or_default();

    app.ui_scale = match (app.ui_scale * 10.0).round() as i32 {
        9 => 0.9,
        11 => 1.1,
        _ => 1.0,
    };
    app.backdrop_dim = app.backdrop_dim.clamp(25, 92);
    app.backdrop_blur = app.backdrop_blur.clamp(0, 18);
    app.rgb_speed = app.rgb_speed.clamp(0.2, 4.0);
    if app.backdrop_preset == "custom" && (app.custom_bg_path.is_empty() || !Path::new(&app.custom_bg_path).exists()) {
        app.backdrop_preset = "aurora".to_string();
    }
    app
}

pub fn encode_theme_string(app: &AppearanceSettings) -> String {
    let hex = format!("{:02X}{:02X}{:02X}", app.rgb.r, app.rgb.g, app.rgb.b);
    format!(
        "GLAUNCH:{}:{}:{:.1}:{}:{:.2}:{}:{}:{}",
        app.color_mode,
        hex,
        app.rgb_speed,
        app.list_style,
        app.ui_scale,
        app.surface_theme,
        app.corner_style,
        app.accent_glow
    )
}

pub fn decode_theme_string(input: &str) -> Option<AppearanceSettings> {
    let parts: Vec<&str> = input.trim().split(':').collect();
    if parts.len() < 5 || !parts[0].eq_ignore_ascii_case("GLAUNCH") {
        return None;
    }
    let hex_str = parts[2];
    if hex_str.len() != 6 || !hex_str.chars().all(|c| c.is_ascii_hexdigit()) {
        return None;
    }
    let r = u8::from_str_radix(&hex_str[0..2], 16).ok()?;
    let g = u8::from_str_radix(&hex_str[2..4], 16).ok()?;
    let b = u8::from_str_radix(&hex_str[4..6], 16).ok()?;

    let mut next = AppearanceSettings::default();
    next.color_mode = if matches!(parts[1], "monochrome" | "custom" | "rgb") {
        parts[1].to_string()
    } else {
        "custom".to_string()
    };
    next.rgb = RgbColor { r, g, b };
    next.rgb_speed = parts[3].parse::<f32>().unwrap_or(1.0).clamp(0.2, 4.0);
    next.list_style = if matches!(parts[4], "compact" | "card" | "expanded" | "grid") {
        parts[4].to_string()
    } else {
        "compact".to_string()
    };
    if let Some(sc) = parts.get(5).and_then(|s| s.parse::<f32>().ok()) {
        next.ui_scale = match (sc * 10.0).round() as i32 {
            9 => 0.9,
            11 => 1.1,
            _ => 1.0,
        };
    }
    if let Some(surf) = parts.get(6).copied() {
        if matches!(surf, "oled" | "graphite" | "grid") {
            next.surface_theme = surf.to_string();
        }
    }
    if let Some(rad) = parts.get(7).copied() {
        if matches!(rad, "sharp" | "default" | "soft") {
            next.corner_style = rad.to_string();
        }
    }
    if let Some(glow) = parts.get(8).copied() {
        if matches!(glow, "off" | "subtle" | "vibrant") {
            next.accent_glow = glow.to_string();
        }
    }
    Some(next)
}

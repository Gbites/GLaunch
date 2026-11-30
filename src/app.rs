use crate::config::{default_app_data_dir, detect_system_ram_mb, ConfigStore};
use crate::minecraft::{list_installed_versions, GameEvent};
use crate::models::{
    Account, AppUpdateAsset, AppUpdateInfo, ContentUpdateItem, CrashReport, Instance, InstalledContentItem,
    InstalledVersion, JavaRuntime, McProfile, ModrinthHit, ModrinthVersion, ProfileOverride, ProgressState,
    QuickPlayTargets, RemoteCatalog, SavedSkin, ScreenshotEntry, APP_VERSION,
};
use crate::tray::{TrayAction, TrayController};
use crate::ui::theme::{
    active_accent_rgb, apply_egui_visuals, hairline_stroke, panel_fill, to_color32, BackdropRenderer,
    TEXT_MUTED, TEXT_PRIMARY, TEXT_SUB,
};
use crate::ui::widgets::TextureCache;
use eframe::egui;
use egui::{Color32, Pos2, Sense, Stroke, Vec2, ViewportCommand};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use tokio::sync::mpsc;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NavTab {
    Play,
    Versions,
    Mods,
    Customize,
    Settings,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VersionSubTab {
    Installed,
    Remote,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ModsSubTab {
    Browse,
    Installed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DrawerTab {
    Mods,
    Shaders,
    ResourcePacks,
    Worlds,
    Screenshots,
}

pub enum BgMsg {
    Progress(Option<ProgressState>),
    RemoteCatalog(Result<RemoteCatalog, String>),
    InstalledVersion(Result<String, String>),
    InstanceCreated(Result<Instance, String>),
    ImportedMrpack(Result<Instance, String>),
    JavaInstalled(Result<(), String>),
    ModrinthHits(Result<(u64, Vec<ModrinthHit>), String>),
    ModrinthVersions(Result<Vec<ModrinthVersion>, String>),
    ModrinthInstalled(Result<(String, Vec<InstalledContentItem>), String>),
    ModrinthUpdates(Result<Vec<ContentUpdateItem>, String>),
    MsAuthComplete(Result<Account, String>),
    TextureLoaded(String, Vec<u8>),
    SkinProfile(Result<(String, McProfile), String>),
    SkinUpdated(Result<(String, McProfile), String>),
    UpdateChecked(AppUpdateInfo),
    UpdateInstalled(Result<(), String>),
}

pub struct GLaunchApp {
    pub rt: tokio::runtime::Runtime,
    pub bg_tx: mpsc::UnboundedSender<BgMsg>,
    pub bg_rx: mpsc::UnboundedReceiver<BgMsg>,
    pub game_tx: mpsc::UnboundedSender<GameEvent>,
    pub game_rx: mpsc::UnboundedReceiver<GameEvent>,

    pub config_store: ConfigStore,
    pub system_ram_mb: u32,
    pub versions: Vec<InstalledVersion>,
    pub instances: Vec<Instance>,
    pub runtimes: Vec<JavaRuntime>,

    pub tex_cache: TextureCache,
    pub backdrop: BackdropRenderer,
    pub active_tab: NavTab,

    pub status: String,
    pub active_target_id: Option<String>,
    pub active_is_instance: bool,
    pub active_child_pid: Option<u32>,
    pub tray: Option<TrayController>,
    pub is_tray_hidden: bool,
    pub progress: Option<ProgressState>,
    pub error_banner: String,

    pub logs: Vec<String>,
    pub console_open: bool,
    pub console_level: String,
    pub console_query: String,
    pub copied_report_until: Option<f64>,
    pub crash_report: Option<CrashReport>,

    // Auth & Sidebar
    pub account_menu_open: bool,
    pub offline_input: String,
    pub ms_auth_open: bool,
    pub ms_auth_url_input: String,
    pub ms_auth_loading: bool,
    pub ms_auth_clipboard_seen: String,

    // Play & Instances
    pub play_picker_open: bool,
    pub play_search: String,
    pub quick_play_targets: QuickPlayTargets,
    pub quick_play_selected: String,
    pub quick_play_loaded_dir: String,
    pub drawer_open: bool,
    pub drawer_tab: DrawerTab,
    pub drawer_filter: String,
    pub drawer_items: HashMap<String, Vec<InstalledContentItem>>,
    pub drawer_worlds_backup_msg: String,
    pub drawer_screenshots: Vec<ScreenshotEntry>,
    pub create_inst_open: bool,
    pub new_inst_name: String,
    pub new_inst_base: String,
    pub new_inst_icon: String,
    pub new_inst_clone: bool,
    pub new_inst_fps: bool,
    pub creating_inst: bool,
    pub icon_picker_open: bool,
    pub override_modal_open: bool,
    pub ov_ram_text: String,
    pub ov_java_path: String,
    pub ov_jvm_args: String,
    pub confirm_delete_inst: bool,
    pub export_notice: String,

    // Versions
    pub ver_sub_tab: VersionSubTab,
    pub ver_filter: String,
    pub ver_search: String,
    pub ver_confirm_del: String,
    pub remote_catalog: Option<RemoteCatalog>,
    pub remote_loading: bool,
    pub remote_error: String,
    pub remote_loader: String,
    pub installing_version_id: String,

    // Modrinth
    pub mods_content_type: String,
    pub mods_sub_tab: ModsSubTab,
    pub mods_target_id: String,
    pub mods_match_profile: bool,
    pub mods_install_deps: bool,
    pub mods_query: String,
    pub mods_offset: usize,
    pub mods_total_hits: u64,
    pub mods_hits: Vec<ModrinthHit>,
    pub mods_searching: bool,
    pub mods_error: String,
    pub mods_installed: Vec<InstalledContentItem>,
    pub mods_installed_filter: String,
    pub mods_confirm_del: String,
    pub mods_updates: Vec<ContentUpdateItem>,
    pub mods_checking_updates: bool,
    pub mods_selected_hit: Option<ModrinthHit>,
    pub mods_project_versions: Vec<ModrinthVersion>,
    pub mods_picked_version_id: String,
    pub mods_notice: String,
    pub mods_installing_id: String,

    // Customize
    pub theme_code_input: String,
    pub theme_code_msg: String,

    // Settings
    pub update_info: Option<AppUpdateInfo>,
    pub checking_update: bool,
    pub installing_update: bool,
    pub shortcut_notice: String,
    pub installing_java_comp: String,

    // Skin Studio
    pub skin_modal_account_id: Option<String>,
    pub skin_profile: Option<McProfile>,
    pub skin_loading: bool,
    pub skin_variant: String,
    pub skin_locker_name: String,
    pub skin_rot_x: f32,
    pub skin_rot_y: f32,
    pub skin_msg: String,
    pub skin_busy: bool,

    // Smoke test screenshot capture
    pub smoke_dir: Option<PathBuf>,
    pub smoke_step: usize,
    pub smoke_wait: u8,
    pub smoke_waiting_shot: Option<String>,
}

impl GLaunchApp {
    pub fn new(_cc: &eframe::CreationContext<'_>, smoke_dir: Option<PathBuf>) -> Self {
        let rt = tokio::runtime::Builder::new_multi_thread()
            .enable_all()
            .build()
            .expect("Tokio runtime init failed");
        let (bg_tx, bg_rx) = mpsc::unbounded_channel();
        let (game_tx, game_rx) = mpsc::unbounded_channel();

        let system_ram_mb = detect_system_ram_mb();
        let config_store = ConfigStore::load(default_app_data_dir(), system_ram_mb);

        let mut app = Self {
            rt,
            bg_tx,
            bg_rx,
            game_tx,
            game_rx,
            config_store,
            system_ram_mb,
            versions: Vec::new(),
            instances: Vec::new(),
            runtimes: Vec::new(),
            tex_cache: TextureCache::default(),
            backdrop: BackdropRenderer::default(),
            active_tab: NavTab::Play,
            status: "idle".into(),
            active_target_id: None,
            active_is_instance: false,
            active_child_pid: None,
            tray: None,
            is_tray_hidden: false,
            progress: None,
            error_banner: String::new(),
            logs: Vec::new(),
            console_open: false,
            console_level: "all".into(),
            console_query: String::new(),
            copied_report_until: None,
            crash_report: None,
            account_menu_open: false,
            offline_input: String::new(),
            ms_auth_open: false,
            ms_auth_url_input: String::new(),
            ms_auth_loading: false,
            ms_auth_clipboard_seen: String::new(),
            play_picker_open: false,
            play_search: String::new(),
            quick_play_targets: QuickPlayTargets::default(),
            quick_play_selected: String::new(),
            quick_play_loaded_dir: String::new(),
            drawer_open: false,
            drawer_tab: DrawerTab::Mods,
            drawer_filter: String::new(),
            drawer_items: HashMap::new(),
            drawer_worlds_backup_msg: String::new(),
            drawer_screenshots: Vec::new(),
            create_inst_open: false,
            new_inst_name: String::new(),
            new_inst_base: String::new(),
            new_inst_icon: "block:grass".into(),
            new_inst_clone: false,
            new_inst_fps: false,
            creating_inst: false,
            icon_picker_open: false,
            override_modal_open: false,
            ov_ram_text: String::new(),
            ov_java_path: String::new(),
            ov_jvm_args: String::new(),
            confirm_delete_inst: false,
            export_notice: String::new(),
            ver_sub_tab: VersionSubTab::Installed,
            ver_filter: "all".into(),
            ver_search: String::new(),
            ver_confirm_del: String::new(),
            remote_catalog: None,
            remote_loading: false,
            remote_error: String::new(),
            remote_loader: "vanilla".into(),
            installing_version_id: String::new(),
            mods_content_type: "mod".into(),
            mods_sub_tab: ModsSubTab::Browse,
            mods_target_id: String::new(),
            mods_match_profile: true,
            mods_install_deps: true,
            mods_query: String::new(),
            mods_offset: 0,
            mods_total_hits: 0,
            mods_hits: Vec::new(),
            mods_searching: false,
            mods_error: String::new(),
            mods_installed: Vec::new(),
            mods_installed_filter: String::new(),
            mods_confirm_del: String::new(),
            mods_updates: Vec::new(),
            mods_checking_updates: false,
            mods_selected_hit: None,
            mods_project_versions: Vec::new(),
            mods_picked_version_id: String::new(),
            mods_notice: String::new(),
            mods_installing_id: String::new(),
            theme_code_input: String::new(),
            theme_code_msg: String::new(),
            update_info: None,
            checking_update: false,
            installing_update: false,
            shortcut_notice: String::new(),
            installing_java_comp: String::new(),
            skin_modal_account_id: None,
            skin_profile: None,
            skin_loading: false,
            skin_variant: "classic".into(),
            skin_locker_name: String::new(),
            skin_rot_x: -10.0,
            skin_rot_y: -22.0,
            skin_msg: String::new(),
            skin_busy: false,
            smoke_dir,
            smoke_step: 0,
            smoke_wait: 0,
            smoke_waiting_shot: None,
        };
        app.rescan_versions_and_java();
        app.check_app_update();
        app
    }

    pub fn rescan_versions_and_java(&mut self) {
        let mc_dir = PathBuf::from(&self.config_store.data.minecraft_dir);
        self.versions = list_installed_versions(
            &mc_dir,
            &self.config_store.data.last_played,
            &self.config_store.data.playtime_sec,
        );
        self.runtimes = crate::java::scan_java_runtimes(&mc_dir, &self.config_store.data.custom_java_paths);
        self.rebuild_enriched_instances();
    }

    pub fn rescan_java(&mut self) {
        let mc_dir = PathBuf::from(&self.config_store.data.minecraft_dir);
        self.runtimes = crate::java::scan_java_runtimes(&mc_dir, &self.config_store.data.custom_java_paths);
    }

    fn rebuild_enriched_instances(&mut self) {
        let ver_map: HashMap<String, InstalledVersion> = self.versions.iter().map(|v| (v.id.clone(), v.clone())).collect();
        let mut enriched = Vec::with_capacity(self.config_store.data.instances.len());
        for mut inst in self.config_store.data.instances.clone() {
            if let Some(base) = ver_map.get(&inst.version_id) {
                inst.mc_version = base.mc_version.clone();
                inst.loader = base.loader.clone();
                inst.required_java = base.required_java;
                inst.missing_version = false;
            } else {
                inst.mc_version = "?".into();
                inst.loader = "Unknown".into();
                inst.required_java = 21;
                inst.missing_version = true;
            }
            enriched.push(inst);
        }
        self.instances = enriched;

        let valid: HashSet<String> = self
            .instances
            .iter()
            .map(|i| i.id.clone())
            .chain(self.versions.iter().map(|v| v.id.clone()))
            .collect();
        if !valid.contains(&self.config_store.data.selected_version_id) {
            let next = self
                .instances
                .first()
                .map(|i| i.id.clone())
                .or_else(|| self.versions.first().map(|v| v.id.clone()))
                .unwrap_or_default();
            if !next.is_empty() {
                self.config_store.data.selected_version_id = next;
                let _ = self.config_store.save_config();
            }
        }
    }

    pub fn selected_instance(&self) -> Option<&Instance> {
        let id = &self.config_store.data.selected_version_id;
        self.instances.iter().find(|i| &i.id == id)
    }

    pub fn selected_version(&self) -> Option<&InstalledVersion> {
        if let Some(inst) = self.selected_instance() {
            return self.versions.iter().find(|v| v.id == inst.version_id);
        }
        let id = &self.config_store.data.selected_version_id;
        self.versions.iter().find(|v| &v.id == id).or_else(|| self.versions.first())
    }

    pub fn active_account(&self) -> Option<&Account> {
        let id = &self.config_store.data.active_account_id;
        self.config_store
            .data
            .accounts
            .iter()
            .find(|a| &a.id == id)
            .or_else(|| self.config_store.data.accounts.first())
    }

    pub fn switch_tab(&mut self, tab: NavTab) {
        self.active_tab = tab;
        if tab == NavTab::Mods && self.mods_hits.is_empty() && !self.mods_searching {
            let ver = self.selected_version().map(|v| v.mc_version.clone()).unwrap_or_default();
            let loader = self
                .selected_version()
                .map(|v| v.loader.to_lowercase())
                .unwrap_or_else(|| "fabric".into());
            self.search_modrinth(0, &ver, &loader);
        }
    }

    pub fn select_profile(&mut self, id: &str) {
        self.config_store.data.selected_version_id = id.to_string();
        let _ = self.config_store.save_config();
        self.quick_play_loaded_dir.clear();
        self.confirm_delete_inst = false;
    }

    pub fn toggle_pin(&mut self, id: &str) {
        let pins = &mut self.config_store.data.pinned_versions;
        if let Some(idx) = pins.iter().position(|p| p == id) {
            pins.remove(idx);
        } else {
            pins.push(id.to_string());
        }
        let _ = self.config_store.save_config();
    }

    pub fn set_profile_icon(&mut self, target_id: &str, icon: &str) {
        if let Some(inst) = self.config_store.data.instances.iter_mut().find(|i| i.id == target_id) {
            inst.icon_url = icon.to_string();
        } else {
            let entry = self
                .config_store
                .data
                .profile_overrides
                .entry(target_id.to_string())
                .or_insert_with(ProfileOverride::default);
            entry.icon_url = icon.to_string();
        }
        let _ = self.config_store.save_config();
        self.rebuild_enriched_instances();
    }

    pub fn open_override_modal(&mut self, target_id: &str, current_ram: u32) {
        if let Some(inst) = self.config_store.data.instances.iter().find(|i| i.id == target_id) {
            self.ov_ram_text = inst.ram_mb.map(|v| v.to_string()).unwrap_or_else(|| current_ram.to_string());
            self.ov_java_path = inst.java_path.clone();
            self.ov_jvm_args = inst.jvm_args.clone();
        } else {
            let ov = self.config_store.data.profile_overrides.get(target_id);
            self.ov_ram_text = ov.and_then(|o| o.ram_mb).map(|v| v.to_string()).unwrap_or_default();
            self.ov_java_path = ov.map(|o| o.java_path.clone()).unwrap_or_default();
            self.ov_jvm_args = ov.map(|o| o.jvm_args.clone()).unwrap_or_default();
        }
        self.override_modal_open = true;
    }

    pub fn save_override_modal(&mut self, target_id: &str) {
        let ram_opt = self.ov_ram_text.trim().parse::<u32>().ok().filter(|&n| n >= 512);
        if let Some(inst) = self.config_store.data.instances.iter_mut().find(|i| i.id == target_id) {
            inst.ram_mb = ram_opt;
            inst.java_path = self.ov_java_path.trim().to_string();
            inst.jvm_args = self.ov_jvm_args.trim().to_string();
        } else {
            let entry = self
                .config_store
                .data
                .profile_overrides
                .entry(target_id.to_string())
                .or_insert_with(ProfileOverride::default);
            entry.ram_mb = ram_opt;
            entry.java_path = self.ov_java_path.trim().to_string();
            entry.jvm_args = self.ov_jvm_args.trim().to_string();
        }
        let _ = self.config_store.save_config();
        self.rebuild_enriched_instances();
        self.override_modal_open = false;
    }

    pub fn create_instance(&mut self, copy_from_dir: String) {
        let clean = self.new_inst_name.trim().to_string();
        if clean.is_empty() || self.new_inst_base.is_empty() {
            return;
        }
        let base_id = self.new_inst_base.clone();
        let icon = self.new_inst_icon.clone();
        let fps = self.new_inst_fps;
        let mc_dir = PathBuf::from(&self.config_store.data.minecraft_dir);
        let base_ver = self.versions.iter().find(|v| v.id == base_id).cloned();

        let slug = crate::util::sanitize_slug(&clean, "instance");
        let suffix = format!("{:x}", chrono::Utc::now().timestamp_millis());
        let tail = &suffix[suffix.len().saturating_sub(4)..];
        let id = format!("inst-{slug}-{tail}");
        let game_dir = mc_dir.join("instances").join(&id);
        let _ = fs::create_dir_all(game_dir.join("mods"));

        if !copy_from_dir.is_empty() {
            let src_root = PathBuf::from(copy_from_dir);
            for sub in ["mods", "config", "resourcepacks", "shaderpacks"] {
                let s = src_root.join(sub);
                if s.exists() {
                    let _ = copy_dir_recursive(&s, &game_dir.join(sub));
                }
            }
        }

        let new_inst = Instance {
            id: id.clone(),
            name: clean,
            version_id: base_id,
            game_dir: game_dir.to_string_lossy().to_string(),
            ram_mb: None,
            java_path: String::new(),
            jvm_args: String::new(),
            icon_url: if icon.is_empty() { "block:grass".into() } else { icon },
            playtime_sec: 0,
            last_played: None,
            created_at: chrono::Utc::now().to_rfc3339(),
            mc_version: String::new(),
            loader: String::new(),
            required_java: 21,
            missing_version: false,
        };

        if fps {
            if let Some(bv) = base_ver {
                self.creating_inst = true;
                let tx = self.bg_tx.clone();
                let mods_dir = game_dir.join("mods");
                self.rt.spawn(async move {
                    let tx_p = tx.clone();
                    let _ = crate::modrinth::install_fps_optimization_pack(
                        &mods_dir,
                        &bv.mc_version,
                        &bv.loader.to_lowercase(),
                        &move |p| {
                            let _ = tx_p.send(BgMsg::Progress(Some(p)));
                        },
                    )
                    .await;
                    let _ = tx.send(BgMsg::Progress(None));
                    let _ = tx.send(BgMsg::InstanceCreated(Ok(new_inst)));
                });
                return;
            }
        }

        self.config_store.data.instances.insert(0, new_inst);
        self.config_store.data.selected_version_id = id;
        let _ = self.config_store.save_config();
        self.rebuild_enriched_instances();
        self.create_inst_open = false;
    }

    pub fn create_instance_from_version(&mut self, ver: &InstalledVersion) {
        self.new_inst_name = format!("{} Instance", ver.name);
        self.new_inst_base = ver.id.clone();
        self.new_inst_icon = "block:grass".into();
        self.new_inst_fps = false;
        self.new_inst_clone = false;
        self.create_instance(String::new());
        self.switch_tab(NavTab::Play);
    }

    pub fn delete_instance(&mut self, id: &str, delete_files: bool) {
        let gdir = self.config_store.data.instances.iter().find(|i| i.id == id).map(|i| i.game_dir.clone());
        self.config_store.data.instances.retain(|i| i.id != id);
        self.config_store.data.pinned_versions.retain(|p| p != id);
        if delete_files {
            if let Some(d) = gdir {
                let _ = fs::remove_dir_all(d);
            }
        }
        let _ = self.config_store.save_config();
        self.rebuild_enriched_instances();
    }

    pub fn delete_version(&mut self, version_id: &str) {
        let target = PathBuf::from(&self.config_store.data.minecraft_dir).join("versions").join(version_id);
        let _ = fs::remove_dir_all(target);
        self.config_store.data.pinned_versions.retain(|p| p != version_id);
        let _ = self.config_store.save_config();
        self.rescan_versions_and_java();
    }

    pub fn refresh_drawer_content(&mut self, game_dir: &str) {
        let base = PathBuf::from(game_dir);
        for (sub, ptype) in [("mods", "mod"), ("shaderpacks", "shader"), ("resourcepacks", "resourcepack")] {
            let items = crate::modrinth::list_installed_content(&base.join(sub), ptype);
            self.drawer_items.insert(sub.to_string(), items);
        }
        self.quick_play_targets = crate::nbt::list_quick_play_targets(&base);
        self.drawer_screenshots = list_screenshots(&base);
    }

    pub fn launch_selected(&mut self, explicit_qp: Option<(String, String)>) {
        if self.status != "idle" {
            return;
        }
        let Some(ver) = self.selected_version().cloned() else {
            self.error_banner = "No version selected.".into();
            return;
        };
        let inst = self.selected_instance().cloned();
        let target_id = inst.as_ref().map(|i| i.id.clone()).unwrap_or_else(|| ver.id.clone());
        self.active_target_id = Some(target_id.clone());
        self.active_is_instance = inst.is_some();

        let qp = explicit_qp.or_else(|| {
            if let Some(w) = self.quick_play_selected.strip_prefix("world:") {
                Some(("world".into(), w.into()))
            } else if let Some(s) = self.quick_play_selected.strip_prefix("server:") {
                Some(("server".into(), s.into()))
            } else {
                None
            }
        });

        self.status = "preparing".into();
        self.crash_report = None;
        self.error_banner.clear();
        self.progress = Some(ProgressState {
            stage: "prepare".into(),
            message: format!("Preparing {}...", inst.as_ref().map(|i| i.name.as_str()).unwrap_or(&ver.name)),
            percent: 1,
        });

        let now_iso = chrono::Utc::now().to_rfc3339();
        if let Some(i) = self.config_store.data.instances.iter_mut().find(|i| i.id == target_id) {
            i.last_played = Some(now_iso);
        } else {
            self.config_store.data.last_played.insert(target_id, now_iso);
        }
        let _ = self.config_store.save_config();

        let mut cfg = self.config_store.data.clone();
        let active_acc = self.active_account().cloned();
        let tx = self.game_tx.clone();

        self.rt.spawn(async move {
            let mut session = None;
            if let Some(acc) = active_acc {
                if acc.kind == "msa" {
                    let _ = tx.send(GameEvent::Progress(ProgressState {
                        stage: "auth".into(),
                        message: format!("Verifying Microsoft session for {}...", acc.name),
                        percent: 1,
                    }));
                    match crate::auth::ensure_fresh_minecraft_session(&acc).await {
                        Ok(s) => {
                            if let Some(updated) = &s.updated_account {
                                for a in &mut cfg.accounts {
                                    if a.id == updated.id {
                                        *a = updated.clone();
                                    }
                                }
                            }
                            session = Some(s);
                        }
                        Err(e) => {
                            let _ = tx.send(GameEvent::Log(format!("[ERROR] {e}")));
                            let _ = tx.send(GameEvent::Failed(e));
                            return;
                        }
                    }
                }
            }
            crate::minecraft::launch_minecraft_task(ver, inst, cfg, session, qp, tx).await;
        });
    }

    pub fn kill_game(&mut self) {
        if let Some(pid) = self.active_child_pid {
            crate::util::kill_process_tree(pid);
        }
    }

    pub fn handle_crash_action(&mut self, report: &CrashReport) {
        match report.action_type.as_str() {
            "search-mod" => {
                self.mods_query = report.action_data.clone();
                self.mods_sub_tab = ModsSubTab::Browse;
                self.switch_tab(NavTab::Mods);
                let mc = self.selected_version().map(|v| v.mc_version.clone()).unwrap_or_default();
                let loader = self.selected_version().map(|v| v.loader.to_lowercase()).unwrap_or_else(|| "fabric".into());
                self.search_modrinth(0, &mc, &loader);
            }
            "open-settings" => self.switch_tab(NavTab::Settings),
            "bump-ram" => {
                let add = report.action_data.parse::<u32>().unwrap_or(1024);
                let ceiling = self.system_ram_mb.clamp(4096, 16384);
                self.config_store.data.ram_mb = (self.config_store.data.ram_mb + add).min(ceiling);
                let _ = self.config_store.save_config();
            }
            "open-mods" => {
                self.mods_sub_tab = ModsSubTab::Installed;
                self.mods_installed_filter = report.action_data.clone();
                self.switch_tab(NavTab::Mods);
            }
            _ => self.console_open = true,
        }
        self.crash_report = None;
    }

    pub fn fetch_remote_versions(&mut self) {
        self.remote_loading = true;
        self.remote_error.clear();
        let tx = self.bg_tx.clone();
        self.rt.spawn(async move {
            let res = crate::minecraft::fetch_remote_versions().await;
            let _ = tx.send(BgMsg::RemoteCatalog(res));
        });
    }

    pub fn install_remote_version(&mut self, id: &str, url: &str, loader_type: &str, loader_ver: &str) {
        self.installing_version_id = id.to_string();
        let mc_dir = PathBuf::from(&self.config_store.data.minecraft_dir);
        let (id, url, lt, lv) = (id.to_string(), url.to_string(), loader_type.to_string(), loader_ver.to_string());
        let tx = self.bg_tx.clone();
        self.rt.spawn(async move {
            let tx_p = tx.clone();
            let prog_cb: Arc<dyn Fn(ProgressState) + Send + Sync> = Arc::new(move |p| {
                let _ = tx_p.send(BgMsg::Progress(Some(p)));
            });
            let res = crate::minecraft::install_remote_version(&mc_dir, &id, &url, &lt, &lv, prog_cb).await;
            let _ = tx.send(BgMsg::Progress(None));
            let _ = tx.send(BgMsg::InstalledVersion(res));
        });
    }

    pub fn import_mrpack_file(&mut self, path: &Path) {
        let p = path.to_path_buf();
        let mc_dir = PathBuf::from(&self.config_store.data.minecraft_dir);
        let tx = self.bg_tx.clone();
        self.rt.spawn(async move {
            let tx_p = tx.clone();
            let prog_cb: Arc<dyn Fn(ProgressState) + Send + Sync> = Arc::new(move |prog| {
                let _ = tx_p.send(BgMsg::Progress(Some(prog)));
            });
            let res = crate::modrinth::install_modpack(Some(&p), None, None, "", "", &mc_dir, prog_cb).await;
            let _ = tx.send(BgMsg::Progress(None));
            let _ = tx.send(BgMsg::ImportedMrpack(res));
        });
    }

    pub fn search_modrinth(&mut self, offset: usize, game_ver: &str, loader: &str) {
        self.mods_searching = true;
        self.mods_error.clear();
        self.mods_offset = offset;
        let q = self.mods_query.clone();
        let ptype = self.mods_content_type.clone();
        let gv = if self.mods_match_profile && ptype != "modpack" { game_ver.to_string() } else { String::new() };
        let ldr = if self.mods_match_profile && ptype == "mod" { loader.to_string() } else { String::new() };
        let tx = self.bg_tx.clone();
        self.rt.spawn(async move {
            let res = crate::modrinth::search_content(&q, &ptype, &gv, &ldr, "downloads", 24, offset).await;
            let _ = tx.send(BgMsg::ModrinthHits(res));
        });
    }

    pub fn load_modrinth_versions(&mut self, hit: &ModrinthHit, game_ver: &str, loader: &str) {
        self.mods_selected_hit = Some(hit.clone());
        self.mods_project_versions.clear();
        self.mods_picked_version_id.clear();
        let pid = hit.project_id.clone();
        let ptype = self.mods_content_type.clone();
        let gv = if self.mods_match_profile && ptype != "modpack" { game_ver.to_string() } else { String::new() };
        let ldr = if self.mods_match_profile && ptype == "mod" { loader.to_string() } else { String::new() };
        let tx = self.bg_tx.clone();
        self.rt.spawn(async move {
            let res = crate::modrinth::get_project_versions(&pid, &gv, &ldr, &ptype).await;
            let _ = tx.send(BgMsg::ModrinthVersions(res));
        });
    }

    pub fn install_modrinth_item(&mut self, hit: &ModrinthHit, version_id: &str, game_ver: &str, loader: &str, target_dir: &Path) {
        self.mods_installing_id = hit.project_id.clone();
        self.mods_error.clear();
        self.mods_notice.clear();
        let hit = hit.clone();
        let vid = version_id.to_string();
        let ptype = self.mods_content_type.clone();
        let gv = game_ver.to_string();
        let ldr = loader.to_string();
        let dir = target_dir.to_path_buf();
        let deps = self.mods_install_deps;
        let mc_dir = PathBuf::from(&self.config_store.data.minecraft_dir);
        let tx = self.bg_tx.clone();

        self.rt.spawn(async move {
            let tx_p = tx.clone();
            if ptype == "modpack" {
                let prog_cb: Arc<dyn Fn(ProgressState) + Send + Sync> = Arc::new(move |p| {
                    let _ = tx_p.send(BgMsg::Progress(Some(p)));
                });
                let res = crate::modrinth::install_modpack(
                    None,
                    Some(&hit.project_id),
                    Some(&vid),
                    &hit.title,
                    &hit.icon_url,
                    &mc_dir,
                    prog_cb,
                )
                .await;
                let _ = tx.send(BgMsg::Progress(None));
                let _ = tx.send(BgMsg::ImportedMrpack(res));
            } else {
                let res = crate::modrinth::install_content(
                    &hit.project_id,
                    &ptype,
                    &hit.title,
                    &hit.icon_url,
                    &hit.description,
                    &vid,
                    &gv,
                    &ldr,
                    &dir,
                    deps,
                    &move |p| {
                        let _ = tx_p.send(BgMsg::Progress(Some(p)));
                    },
                )
                .await
                .map(|list| (hit.title.clone(), list));
                let _ = tx.send(BgMsg::Progress(None));
                let _ = tx.send(BgMsg::ModrinthInstalled(res));
            }
        });
    }

    pub fn check_mod_updates(&mut self, dir: &Path, mc_ver: &str, loader: &str) {
        self.mods_checking_updates = true;
        let d = dir.to_path_buf();
        let pt = self.mods_content_type.clone();
        let gv = mc_ver.to_string();
        let ldr = loader.to_string();
        let tx = self.bg_tx.clone();
        self.rt.spawn(async move {
            let res = crate::modrinth::check_content_updates(&d, &pt, &gv, &ldr).await;
            let _ = tx.send(BgMsg::ModrinthUpdates(res));
        });
    }

    pub fn apply_mod_updates(&mut self, dir: &Path) {
        let updates = self.mods_updates.clone();
        let d = dir.to_path_buf();
        let pt = self.mods_content_type.clone();
        let tx = self.bg_tx.clone();
        self.rt.spawn(async move {
            let tx_p = tx.clone();
            let res = crate::modrinth::apply_content_updates(&d, &pt, &updates, &move |p| {
                let _ = tx_p.send(BgMsg::Progress(Some(p)));
            })
            .await
            .map(|list| (format!("Updated {} file(s)", updates.len()), list));
            let _ = tx.send(BgMsg::Progress(None));
            let _ = tx.send(BgMsg::ModrinthInstalled(res));
        });
    }

    pub fn start_microsoft_login_dialog(&mut self) {
        self.ms_auth_url_input.clear();
        self.ms_auth_loading = false;
        self.ms_auth_clipboard_seen = arboard::Clipboard::new().ok().and_then(|mut c| c.get_text().ok()).unwrap_or_default();
        self.ms_auth_open = true;
        let _ = open::that(crate::auth::microsoft_authorize_url());
    }

    pub fn complete_microsoft_login(&mut self, input: &str) {
        self.ms_auth_loading = true;
        let code_url = input.to_string();
        let tx = self.bg_tx.clone();
        self.rt.spawn(async move {
            let res = crate::auth::complete_microsoft_oauth(&code_url).await;
            let _ = tx.send(BgMsg::MsAuthComplete(res));
        });
    }

    pub fn add_offline_account(&mut self, username: &str) {
        let acc = Account::offline(username);
        if !self.config_store.data.accounts.iter().any(|a| a.id == acc.id) {
            self.config_store.data.accounts.push(acc.clone());
        }
        self.config_store.data.active_account_id = acc.id;
        let _ = self.config_store.save_config();
    }

    pub fn switch_account(&mut self, account_id: &str) {
        if self.config_store.data.accounts.iter().any(|a| a.id == account_id) {
            self.config_store.data.active_account_id = account_id.to_string();
            let _ = self.config_store.save_config();
        }
    }

    pub fn remove_account(&mut self, account_id: &str) {
        self.config_store.data.accounts.retain(|a| a.id != account_id);
        if self.config_store.data.accounts.is_empty() {
            self.config_store.data.accounts.push(Account::offline("Player"));
        }
        if self.config_store.data.active_account_id == account_id {
            self.config_store.data.active_account_id = self.config_store.data.accounts[0].id.clone();
        }
        let _ = self.config_store.save_config();
    }

    pub fn open_skin_modal(&mut self, account_id: &str) {
        self.skin_modal_account_id = Some(account_id.to_string());
        self.skin_msg.clear();
        self.skin_profile = None;
        if let Some(acc) = self.config_store.data.accounts.iter().find(|a| a.id == account_id) {
            if acc.kind == "msa" {
                self.fetch_skin_profile(account_id);
            }
        }
    }

    pub fn fetch_skin_profile(&mut self, account_id: &str) {
        let Some(acc) = self.config_store.data.accounts.iter().find(|a| a.id == account_id).cloned() else {
            return;
        };
        if acc.kind != "msa" {
            return;
        }
        self.skin_loading = true;
        let aid = acc.id.clone();
        let tx = self.bg_tx.clone();
        self.rt.spawn(async move {
            let res = async {
                let s = crate::auth::ensure_fresh_minecraft_session(&acc).await?;
                let p = crate::skin::get_minecraft_profile(&s.mc_access_token).await?;
                Ok((aid, p))
            }
            .await;
            let _ = tx.send(BgMsg::SkinProfile(res));
        });
    }

    pub fn upload_skin_file(&mut self, account_id: &str, file_path: &Path) {
        let Some(acc) = self.config_store.data.accounts.iter().find(|a| a.id == account_id).cloned() else {
            return;
        };
        let Ok(bytes) = fs::read(file_path) else {
            self.skin_msg = "Failed reading selected PNG file.".into();
            return;
        };
        let fname = file_path.file_name().and_then(|s| s.to_str()).unwrap_or("skin.png").to_string();
        let variant = self.skin_variant.clone();
        self.skin_busy = true;
        let aid = acc.id.clone();
        let tx = self.bg_tx.clone();
        self.rt.spawn(async move {
            let res = async {
                let s = crate::auth::ensure_fresh_minecraft_session(&acc).await?;
                let p = crate::skin::upload_skin_bytes(&s.mc_access_token, bytes, &fname, &variant).await?;
                Ok((aid, p))
            }
            .await;
            let _ = tx.send(BgMsg::SkinUpdated(res));
        });
    }

    pub fn upload_saved_skin(&mut self, account_id: &str, skin_id: &str) {
        let Some(acc) = self.config_store.data.accounts.iter().find(|a| a.id == account_id).cloned() else {
            return;
        };
        let Some(saved) = self.config_store.data.saved_skins.iter().find(|s| s.id == skin_id).cloned() else {
            return;
        };
        let Some(bytes) = crate::util::decode_base64_data_url(&saved.data_url) else {
            return;
        };
        self.skin_busy = true;
        let aid = acc.id.clone();
        let tx = self.bg_tx.clone();
        self.rt.spawn(async move {
            let res = async {
                let s = crate::auth::ensure_fresh_minecraft_session(&acc).await?;
                let p = crate::skin::upload_skin_bytes(&s.mc_access_token, bytes, &format!("{}.png", saved.name), &saved.variant).await?;
                Ok((aid, p))
            }
            .await;
            let _ = tx.send(BgMsg::SkinUpdated(res));
        });
    }

    pub fn set_active_cape(&mut self, account_id: &str, cape_id: Option<&str>) {
        let Some(acc) = self.config_store.data.accounts.iter().find(|a| a.id == account_id).cloned() else {
            return;
        };
        let cid = cape_id.map(ToString::to_string);
        self.skin_busy = true;
        let aid = acc.id.clone();
        let tx = self.bg_tx.clone();
        self.rt.spawn(async move {
            let res = async {
                let s = crate::auth::ensure_fresh_minecraft_session(&acc).await?;
                let p = crate::skin::set_active_cape(&s.mc_access_token, cid.as_deref()).await?;
                Ok((aid, p))
            }
            .await;
            let _ = tx.send(BgMsg::SkinUpdated(res));
        });
    }

    pub fn save_skin_to_locker(&mut self, file_path: &Path) {
        let Ok(bytes) = fs::read(file_path) else { return };
        let name = if self.skin_locker_name.trim().is_empty() {
            file_path.file_stem().and_then(|s| s.to_str()).unwrap_or("Skin").to_string()
        } else {
            self.skin_locker_name.trim().to_string()
        };
        let entry = SavedSkin {
            id: format!("skin-{:x}", chrono::Utc::now().timestamp_millis()),
            name,
            variant: self.skin_variant.clone(),
            data_url: crate::util::encode_png_data_url(&bytes),
            created_at: chrono::Utc::now().to_rfc3339(),
        };
        self.config_store.data.saved_skins.insert(0, entry);
        self.config_store.data.saved_skins.truncate(24);
        self.skin_locker_name.clear();
        let _ = self.config_store.save_config();
    }

    pub fn delete_saved_skin(&mut self, skin_id: &str) {
        self.config_store.data.saved_skins.retain(|s| s.id != skin_id);
        let _ = self.config_store.save_config();
    }

    pub fn spawn_fetch_skin_texture(&mut self, key: &str, url: &str) {
        if key.is_empty() || url.is_empty() {
            return;
        }
        // Reserve key so we don't fire duplicate fetches
        self.tex_cache.insert_bytes(&egui::Context::default(), key, &[]);
        let k = key.to_string();
        let u = url.to_string();
        let tx = self.bg_tx.clone();
        self.rt.spawn(async move {
            if let Ok(bytes) = crate::skin::fetch_texture_bytes(&u).await {
                let _ = tx.send(BgMsg::TextureLoaded(k, bytes));
            }
        });
    }

    pub fn pick_custom_java(&mut self, exe_path: &Path) {
        if let Some(rt) = crate::java::probe_java_executable(exe_path) {
            if !self.config_store.data.custom_java_paths.contains(&rt.path) {
                self.config_store.data.custom_java_paths.push(rt.path);
                let _ = self.config_store.save_config();
            }
            self.rescan_java();
        } else {
            self.error_banner = "The selected executable is not a valid Java runtime.".into();
        }
    }

    pub fn install_java_runtime(&mut self, component: &str) {
        self.installing_java_comp = component.to_string();
        let mc_dir = PathBuf::from(&self.config_store.data.minecraft_dir);
        let comp = component.to_string();
        let tx = self.bg_tx.clone();
        self.rt.spawn(async move {
            let tx_p = tx.clone();
            let res = crate::java::install_mojang_java_runtime(&mc_dir, &comp, move |p| {
                let _ = tx_p.send(BgMsg::Progress(Some(p)));
            })
            .await
            .map(|_| ());
            let _ = tx.send(BgMsg::Progress(None));
            let _ = tx.send(BgMsg::JavaInstalled(res));
        });
    }

    pub fn check_app_update(&mut self) {
        self.checking_update = true;
        let tx = self.bg_tx.clone();
        self.rt.spawn(async move {
            let info = crate::updater::check_app_update().await;
            let _ = tx.send(BgMsg::UpdateChecked(info));
        });
    }

    pub fn install_app_update(&mut self, asset: AppUpdateAsset) {
        self.installing_update = true;
        let tx = self.bg_tx.clone();
        self.rt.spawn(async move {
            let tx_p = tx.clone();
            let res = crate::updater::download_and_install_update(&asset, &move |p| {
                let _ = tx_p.send(BgMsg::Progress(p));
            })
            .await
            .map(|_| ());
            let _ = tx.send(BgMsg::UpdateInstalled(res));
        });
    }

    pub fn build_debug_report(&self) -> String {
        let user = std::env::var("USERNAME").unwrap_or_default();
        let redact = |s: &str| {
            if user.is_empty() {
                s.to_string()
            } else {
                s.replace(&user, "<USER>")
            }
        };
        let tail: Vec<String> = self.logs.iter().rev().take(60).rev().map(|l| redact(l)).collect();
        let ver_name = self.selected_version().map(|v| format!("{} ({})", v.id, v.loader)).unwrap_or_else(|| "none".into());
        format!(
            "=== GLaunch Debug Report ===\n\
             App Version: {} (Pure Rust)\n\
             OS: Windows\n\
             System RAM: {} MB | Allocated: {} MB ({})\n\
             Selected Profile: {}\n\
             Java Runtimes: {}\n\
             Recent Logs:\n{}",
            APP_VERSION,
            self.system_ram_mb,
            self.config_store.data.ram_mb,
            self.config_store.data.jvm_preset,
            ver_name,
            self.runtimes.len(),
            if tail.is_empty() { "(no logs captured)".into() } else { tail.join("\n") }
        )
    }

    fn process_async_messages(&mut self, ctx: &egui::Context) {
        while let Ok(msg) = self.bg_rx.try_recv() {
            match msg {
                BgMsg::Progress(p) => self.progress = p,
                BgMsg::RemoteCatalog(res) => {
                    self.remote_loading = false;
                    match res {
                        Ok(c) => self.remote_catalog = Some(c),
                        Err(e) => self.remote_error = e,
                    }
                }
                BgMsg::InstalledVersion(res) => {
                    self.installing_version_id.clear();
                    match res {
                        Ok(id) => {
                            self.config_store.data.selected_version_id = id;
                            let _ = self.config_store.save_config();
                            self.rescan_versions_and_java();
                        }
                        Err(e) => self.error_banner = e,
                    }
                }
                BgMsg::InstanceCreated(res) => {
                    self.creating_inst = false;
                    match res {
                        Ok(inst) => {
                            let id = inst.id.clone();
                            self.config_store.data.instances.insert(0, inst);
                            self.config_store.data.selected_version_id = id;
                            let _ = self.config_store.save_config();
                            self.rebuild_enriched_instances();
                            self.create_inst_open = false;
                        }
                        Err(e) => self.error_banner = e,
                    }
                }
                BgMsg::ImportedMrpack(res) => {
                    self.mods_installing_id.clear();
                    match res {
                        Ok(inst) => {
                            let id = inst.id.clone();
                            let name = inst.name.clone();
                            self.config_store.data.instances.insert(0, inst);
                            self.config_store.data.selected_version_id = id;
                            let _ = self.config_store.save_config();
                            self.rescan_versions_and_java();
                            self.mods_notice = format!("Created modpack instance \"{name}\"");
                            self.export_notice = self.mods_notice.clone();
                        }
                        Err(e) => self.error_banner = e,
                    }
                }
                BgMsg::JavaInstalled(res) => {
                    self.installing_java_comp.clear();
                    match res {
                        Ok(()) => self.rescan_java(),
                        Err(e) => self.error_banner = e,
                    }
                }
                BgMsg::ModrinthHits(res) => {
                    self.mods_searching = false;
                    match res {
                        Ok((total, hits)) => {
                            self.mods_total_hits = total;
                            self.mods_hits = hits;
                        }
                        Err(e) => self.mods_error = e,
                    }
                }
                BgMsg::ModrinthVersions(res) => {
                    if let Ok(list) = res {
                        self.mods_picked_version_id = list.first().map(|v| v.id.clone()).unwrap_or_default();
                        self.mods_project_versions = list;
                    }
                }
                BgMsg::ModrinthInstalled(res) => {
                    self.mods_installing_id.clear();
                    match res {
                        Ok((label, list)) => {
                            self.mods_installed = list;
                            self.mods_updates.clear();
                            self.mods_notice = format!("Installed {label}");
                        }
                        Err(e) => self.mods_error = e,
                    }
                }
                BgMsg::ModrinthUpdates(res) => {
                    self.mods_checking_updates = false;
                    match res {
                        Ok(list) => {
                            self.mods_notice = if list.is_empty() {
                                "All tracked items are up to date!".into()
                            } else {
                                format!("Found {} update(s)!", list.len())
                            };
                            self.mods_updates = list;
                        }
                        Err(e) => self.mods_error = e,
                    }
                }
                BgMsg::MsAuthComplete(res) => {
                    self.ms_auth_loading = false;
                    match res {
                        Ok(acc) => {
                            self.config_store.data.accounts.retain(|a| a.id != acc.id);
                            self.config_store.data.active_account_id = acc.id.clone();
                            self.config_store.data.accounts.insert(0, acc);
                            let _ = self.config_store.save_config();
                            self.ms_auth_open = false;
                        }
                        Err(e) => self.error_banner = e,
                    }
                }
                BgMsg::TextureLoaded(k, bytes) => {
                    self.tex_cache.insert_bytes(ctx, &k, &bytes);
                }
                BgMsg::SkinProfile(res) => {
                    self.skin_loading = false;
                    if let Ok((aid, prof)) = res {
                        if let Some(s_url) = prof.skins.iter().find(|s| s.state.as_deref() == Some("ACTIVE")).or(prof.skins.first()).and_then(|s| s.url.clone()) {
                            if let Some(acc) = self.config_store.data.accounts.iter_mut().find(|a| a.id == aid) {
                                acc.skin_url = s_url;
                            }
                            let _ = self.config_store.save_config();
                        }
                        self.skin_profile = Some(prof);
                    }
                }
                BgMsg::SkinUpdated(res) => {
                    self.skin_busy = false;
                    match res {
                        Ok((aid, prof)) => {
                            if let Some(s_url) = prof.skins.iter().find(|s| s.state.as_deref() == Some("ACTIVE")).or(prof.skins.first()).and_then(|s| s.url.clone()) {
                                if let Some(acc) = self.config_store.data.accounts.iter_mut().find(|a| a.id == aid) {
                                    acc.skin_url = s_url;
                                }
                                self.tex_cache.clear_key(&format!("modal_skin:{aid}"));
                                self.tex_cache.clear_key(&format!("acc_skin:{aid}"));
                                let _ = self.config_store.save_config();
                            }
                            self.skin_profile = Some(prof);
                            self.skin_msg = "Profile updated cleanly!".into();
                        }
                        Err(e) => self.skin_msg = e,
                    }
                }
                BgMsg::UpdateChecked(info) => {
                    self.checking_update = false;
                    self.update_info = Some(info);
                }
                BgMsg::UpdateInstalled(res) => {
                    self.installing_update = false;
                    if let Err(e) = res {
                        self.error_banner = e;
                    }
                }
            }
        }

        while let Ok(ev) = self.game_rx.try_recv() {
            match ev {
                GameEvent::Progress(p) => self.progress = Some(p),
                GameEvent::Log(line) => {
                    self.logs.push(line);
                    if self.logs.len() > 250 {
                        let excess = self.logs.len() - 250;
                        self.logs.drain(0..excess);
                    }
                }
                GameEvent::Started(pid) => {
                    self.active_child_pid = Some(pid);
                    self.status = "running".into();
                    self.progress = None;
                    match self.config_store.data.launch_behavior.as_str() {
                        "tray" => {
                            if self.tray.is_none() {
                                self.tray = TrayController::create(true).ok();
                            }
                            if self.tray.is_some() {
                                self.is_tray_hidden = true;
                                ctx.send_viewport_cmd(ViewportCommand::Visible(false));
                            }
                        }
                        "hide" => ctx.send_viewport_cmd(ViewportCommand::Visible(false)),
                        "minimize" => ctx.send_viewport_cmd(ViewportCommand::Minimized(true)),
                        _ => {}
                    }
                }
                GameEvent::Exited(code, game_dir, started_at_ms) => {
                    self.active_child_pid = None;
                    self.status = "idle".into();
                    self.progress = None;
                    let now_ms = chrono::Utc::now().timestamp_millis().max(0) as u64;
                    let elapsed = ((now_ms.saturating_sub(started_at_ms)) / 1000).max(1);
                    if let Some(tid) = &self.active_target_id {
                        if self.active_is_instance {
                            if let Some(i) = self.config_store.data.instances.iter_mut().find(|i| &i.id == tid) {
                                i.playtime_sec += elapsed;
                            }
                        } else {
                            let e = self.config_store.data.playtime_sec.entry(tid.clone()).or_insert(0);
                            *e += elapsed;
                        }
                        let _ = self.config_store.save_config();
                        self.rebuild_enriched_instances();
                    }
                    self.crash_report = crate::crash::analyze_crash(code, &self.logs, &game_dir, started_at_ms);
                    self.logs.push(format!("[GLaunch] Process exited with code {}", code.unwrap_or(0)));
                    self.restore_window(ctx);
                }
                GameEvent::Failed(e) => {
                    self.active_child_pid = None;
                    self.status = "idle".into();
                    self.progress = None;
                    self.error_banner = e;
                    self.restore_window(ctx);
                }
            }
        }

        if let Some(tray) = &self.tray {
            if let Some(action) = tray.poll_action() {
                match action {
                    TrayAction::Show => self.restore_window(ctx),
                    TrayAction::StopGame => self.kill_game(),
                    TrayAction::Quit => ctx.send_viewport_cmd(ViewportCommand::Close),
                }
            }
        }
    }

    fn restore_window(&mut self, ctx: &egui::Context) {
        self.is_tray_hidden = false;
        self.tray = None;
        ctx.send_viewport_cmd(ViewportCommand::Visible(true));
        ctx.send_viewport_cmd(ViewportCommand::Minimized(false));
        ctx.send_viewport_cmd(ViewportCommand::Focus);
    }
}

impl eframe::App for GLaunchApp {
    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        self.process_async_messages(ctx);

        let is_minimized = ctx.input(|i| i.viewport().minimized.unwrap_or(false));
        let time_sec = ctx.input(|i| i.time);
        let accent_rgb = active_accent_rgb(&self.config_store.appearance, time_sec);
        let accent = to_color32(accent_rgb, 255);

        apply_egui_visuals(ctx, &self.config_store.appearance, accent);
        let screen_rect = ctx.screen_rect();

        if self.config_store.appearance.color_mode == "rgb" && !is_minimized && !self.is_tray_hidden {
            ctx.request_repaint_after(std::time::Duration::from_millis(33));
        } else if self.status != "idle" || self.progress.is_some() || self.ms_auth_open || self.is_tray_hidden {
            ctx.request_repaint_after(std::time::Duration::from_millis(200));
        }

        // Custom frameless Title Bar
        egui::TopBottomPanel::top("glaunch_titlebar")
            .exact_height(38.0)
            .frame(egui::Frame::NONE)
            .show(ctx, |ui| {
                let rect = ui.max_rect();
                self.backdrop.draw(ctx, ui.painter(), screen_rect, &self.config_store.appearance, accent_rgb);
                ui.painter().rect_filled(rect, 0.0, panel_fill(&self.config_store.appearance));
                ui.painter().line_segment([Pos2::new(rect.min.x, rect.max.y), Pos2::new(rect.max.x, rect.max.y)], hairline_stroke());

                ui.horizontal_centered(|ui| {
                    ui.add_space(12.0);
                    // Minimal G mark
                    let (mark, _) = ui.allocate_exact_size(Vec2::splat(14.0), Sense::hover());
                    ui.painter().rect_stroke(mark, 2.0, Stroke::new(1.5_f32, accent), egui::StrokeKind::Inside);
                    ui.painter().text(mark.center(), egui::Align2::CENTER_CENTER, "G", egui::FontId::monospace(9.5), accent);

                    ui.label(egui::RichText::new("GLAUNCH").strong().size(11.5).color(TEXT_PRIMARY));
                    ui.label(egui::RichText::new("·").color(TEXT_MUTED));
                    let status_txt = match self.status.as_str() {
                        "preparing" => "PREPARING",
                        "running" => "RUNNING",
                        _ => "READY",
                    };
                    ui.label(egui::RichText::new(status_txt).monospace().size(10.0).color(TEXT_SUB));

                    if let Some(upd) = &self.update_info {
                        if upd.has_update {
                            if ui.small_button(format!("Update v{}", upd.latest_version)).clicked() {
                                self.switch_tab(NavTab::Settings);
                            }
                        }
                    }

                    // Drag spacer
                    let drag_w = (ui.available_width() - 210.0).max(40.0);
                    let (_, drag_resp) = ui.allocate_exact_size(Vec2::new(drag_w, 34.0), Sense::click_and_drag());
                    if drag_resp.drag_started() {
                        ctx.send_viewport_cmd(ViewportCommand::StartDrag);
                    }
                    if drag_resp.double_clicked() {
                        let max = ctx.input(|i| i.viewport().maximized.unwrap_or(false));
                        ctx.send_viewport_cmd(ViewportCommand::Maximized(!max));
                    }

                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        ui.add_space(6.0);
                        if ui.add(egui::Button::new(" X ").frame(false)).clicked() {
                            ctx.send_viewport_cmd(ViewportCommand::Close);
                        }
                        if ui.add(egui::Button::new(" [] ").frame(false)).clicked() {
                            let max = ctx.input(|i| i.viewport().maximized.unwrap_or(false));
                            ctx.send_viewport_cmd(ViewportCommand::Maximized(!max));
                        }
                        if ui.add(egui::Button::new(" - ").frame(false)).clicked() {
                            ctx.send_viewport_cmd(ViewportCommand::Minimized(true));
                        }
                        ui.add_space(8.0);
                        ui.label(egui::RichText::new(format!("V{APP_VERSION} · BY GBITES")).monospace().size(9.5).color(TEXT_MUTED));
                    });
                });
            });

        // Error Banner
        if !self.error_banner.is_empty() {
            egui::TopBottomPanel::top("glaunch_err")
                .frame(egui::Frame::NONE.fill(Color32::from_rgba_unmultiplied(127, 29, 29, 210)).inner_margin(8.0))
                .show(ctx, |ui| {
                    ui.horizontal(|ui| {
                        ui.label(egui::RichText::new(&self.error_banner).size(11.5).color(Color32::from_rgb(254, 202, 202)));
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            if ui.small_button("Dismiss").clicked() {
                                self.error_banner.clear();
                            }
                        });
                    });
                });
        }

        // Main Workspace
        egui::CentralPanel::default()
            .frame(egui::Frame::NONE)
            .show(ctx, |ui| {
                self.backdrop.draw(ctx, ui.painter(), screen_rect, &self.config_store.appearance, accent_rgb);
                ui.horizontal_top(|ui| {
                    crate::ui::sidebar::draw_sidebar(ui, self, accent);
                    ui.vertical(|ui| {
                        let main_h = if self.console_open { (ui.available_height() - 210.0).max(160.0) } else { ui.available_height() };
                        ui.allocate_ui(Vec2::new(ui.available_width(), main_h), |ui| {
                            match self.active_tab {
                                NavTab::Play => crate::ui::play::draw_play_view(ui, self, accent),
                                NavTab::Versions => crate::ui::versions::draw_versions_view(ui, self, accent),
                                NavTab::Mods => crate::ui::mods::draw_mods_view(ui, self, accent),
                                NavTab::Customize => crate::ui::customize::draw_customize_view(ui, self, accent),
                                NavTab::Settings => crate::ui::settings::draw_settings_view(ui, self, accent),
                            }
                        });
                        crate::ui::console::draw_console_drawer(ui, self, accent);
                    });
                });
            });

        crate::ui::skin_modal::draw_skin_modal(ctx, self, accent);
        handle_frameless_resize(ctx);
        self.step_smoke_harness(ctx);
    }
}

impl GLaunchApp {
    fn step_smoke_harness(&mut self, ctx: &egui::Context) {
        let Some(dir) = self.smoke_dir.clone() else { return };
        let _ = fs::create_dir_all(&dir);

        let mut captured = None;
        ctx.input(|i| {
            for ev in &i.raw.events {
                if let egui::Event::Screenshot { image, .. } = ev {
                    captured = Some(image.clone());
                }
            }
        });
        if let (Some(img), Some(fname)) = (captured, self.smoke_waiting_shot.take()) {
            let w = img.width() as u32;
            let h = img.height() as u32;
            let rgba: Vec<u8> = img.pixels.iter().flat_map(|c| c.to_array()).collect();
            let _ = image::save_buffer(dir.join(fname), &rgba, w, h, image::ColorType::Rgba8);
            self.smoke_step += 1;
            self.smoke_wait = 0;
        }

        if self.smoke_waiting_shot.is_some() {
            ctx.request_repaint();
            return;
        }

        self.smoke_wait = self.smoke_wait.saturating_add(1);
        ctx.request_repaint();

        if self.smoke_wait == 1 {
            match self.smoke_step {
                0 => {
                    self.active_tab = NavTab::Play;
                }
                1 => {
                    self.active_tab = NavTab::Versions;
                }
                2 => {
                    self.active_tab = NavTab::Customize;
                }
                3 => {
                    self.config_store.appearance.backdrop_preset = "voxel".into();
                    self.config_store.appearance.corner_style = "soft".into();
                }
                4 => {
                    self.config_store.appearance.backdrop_preset = "aurora".into();
                    self.config_store.appearance.corner_style = "default".into();
                    self.active_tab = NavTab::Mods;
                }
                5 => {
                    self.active_tab = NavTab::Settings;
                }
                6 => {
                    self.active_tab = NavTab::Play;
                    self.skin_modal_account_id = self.config_store.data.accounts.first().map(|a| a.id.clone());
                }
                _ => {
                    ctx.send_viewport_cmd(ViewportCommand::Close);
                }
            }
            return;
        }

        let target_wait = if self.smoke_step == 6 { 18 } else { 4 };
        if self.smoke_wait < target_wait {
            return;
        }

        let shot = match self.smoke_step {
            0 => Some("rust_play.png"),
            1 => Some("rust_versions.png"),
            2 => Some("rust_customize.png"),
            3 => Some("rust_voxel.png"),
            4 => Some("rust_mods.png"),
            5 => Some("rust_settings.png"),
            6 => Some("rust_skin.png"),
            _ => None,
        };
        if let Some(name) = shot {
            self.smoke_waiting_shot = Some(name.into());
            ctx.send_viewport_cmd(ViewportCommand::Screenshot(egui::UserData::default()));
        } else {
            ctx.send_viewport_cmd(ViewportCommand::Close);
        }
    }
}

fn handle_frameless_resize(ctx: &egui::Context) {
    let rect = ctx.screen_rect();
    let pointer = ctx.input(|i| i.pointer.hover_pos());
    let Some(p) = pointer else { return };
    let border = 5.0;
    let left = p.x - rect.min.x < border;
    let right = rect.max.x - p.x < border;
    let top = p.y - rect.min.y < border;
    let bottom = rect.max.y - p.y < border;

    let dir = match (left, right, top, bottom) {
        (true, _, true, _) => Some(egui::ResizeDirection::NorthWest),
        (_, true, true, _) => Some(egui::ResizeDirection::NorthEast),
        (true, _, _, true) => Some(egui::ResizeDirection::SouthWest),
        (_, true, _, true) => Some(egui::ResizeDirection::SouthEast),
        (true, _, _, _) => Some(egui::ResizeDirection::West),
        (_, true, _, _) => Some(egui::ResizeDirection::East),
        (_, _, true, _) => Some(egui::ResizeDirection::North),
        (_, _, _, true) => Some(egui::ResizeDirection::South),
        _ => None,
    };
    if let Some(d) = dir {
        ctx.set_cursor_icon(match d {
            egui::ResizeDirection::North | egui::ResizeDirection::South => egui::CursorIcon::ResizeVertical,
            egui::ResizeDirection::East | egui::ResizeDirection::West => egui::CursorIcon::ResizeHorizontal,
            egui::ResizeDirection::NorthWest | egui::ResizeDirection::SouthEast => egui::CursorIcon::ResizeNwSe,
            egui::ResizeDirection::NorthEast | egui::ResizeDirection::SouthWest => egui::CursorIcon::ResizeNeSw,
        });
        if ctx.input(|i| i.pointer.primary_pressed()) {
            ctx.send_viewport_cmd(ViewportCommand::BeginResize(d));
        }
    }
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> std::io::Result<()> {
    fs::create_dir_all(dst)?;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let target = dst.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_dir_recursive(&entry.path(), &target)?;
        } else {
            fs::copy(entry.path(), target)?;
        }
    }
    Ok(())
}

fn list_screenshots(game_dir: &Path) -> Vec<ScreenshotEntry> {
    let dir = game_dir.join("screenshots");
    let Ok(entries) = fs::read_dir(&dir) else {
        return Vec::new();
    };
    let mut items = Vec::new();
    for entry in entries.flatten() {
        let p = entry.path();
        if !p.is_file() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        if !name.to_lowercase().ends_with(".png") {
            continue;
        }
        let meta = fs::metadata(&p).ok();
        let size_bytes = meta.as_ref().map(|m| m.len()).unwrap_or(0);
        let mtime_ms = meta
            .and_then(|m| m.modified().ok())
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        items.push(ScreenshotEntry {
            file_name: name,
            full_path: p,
            size_bytes,
            mtime_ms,
        });
    }
    items.sort_by(|a, b| b.mtime_ms.cmp(&a.mtime_ms));
    items.truncate(36);
    items
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::{decode_theme_string, encode_theme_string};
    use crate::crash::analyze_crash;
    use crate::minecraft::{maven_to_path, offline_uuid};
    use crate::models::AppearanceSettings;

    #[test]
    fn offline_uuid_matches_mojang_v3() {
        assert_eq!(offline_uuid("Player"), "a01e3843-e521-3998-958a-f459800e4d11");
        assert_eq!(offline_uuid("Gbites").len(), 36);
    }

    #[test]
    fn nbt_parses_compound_and_strings() {
        use crate::nbt::parse_nbt_bytes;
        // Root Compound "" -> Compound "Data" { String "LevelName"="MyWorld", Long "LastPlayed"=42 } End, End
        let mut buf: Vec<u8> = vec![10, 0, 0];
        buf.extend_from_slice(&[10, 0, 4]);
        buf.extend_from_slice(b"Data");
        buf.extend_from_slice(&[8, 0, 9]);
        buf.extend_from_slice(b"LevelName");
        buf.extend_from_slice(&[0, 7]);
        buf.extend_from_slice(b"MyWorld");
        buf.extend_from_slice(&[4, 0, 10]);
        buf.extend_from_slice(b"LastPlayed");
        buf.extend_from_slice(&42i64.to_be_bytes());
        buf.push(0); // end Data
        buf.push(0); // end Root
        let tag = parse_nbt_bytes(&buf).expect("parse nbt");
        let root = tag.as_compound().unwrap();
        let data = root.get("Data").unwrap().as_compound().unwrap();
        assert_eq!(data.get("LevelName").unwrap().as_str(), Some("MyWorld"));
        assert_eq!(data.get("LastPlayed").unwrap().as_long(), Some(42));
    }

    #[test]
    fn rules_match_windows_allow_and_deny() {
        use crate::minecraft::rules_match;
        let rules = vec![
            serde_json::json!({ "action": "allow", "os": { "name": "windows" } }),
            serde_json::json!({ "action": "disallow", "os": { "name": "osx" } }),
        ];
        assert!(rules_match(Some(&rules), &HashMap::new()));
        let osx_only = vec![serde_json::json!({ "action": "allow", "os": { "name": "osx" } })];
        assert!(!rules_match(Some(&osx_only), &HashMap::new()));
    }

    #[test]
    fn maven_coords_resolve_cleanly() {
        assert_eq!(
            maven_to_path("org.lwjgl:lwjgl:3.3.3:natives-windows"),
            "org/lwjgl/lwjgl/3.3.3/lwjgl-3.3.3-natives-windows.jar"
        );
        assert_eq!(
            maven_to_path("net.fabricmc:tiny-mappings-parser:0.3.0+build.17"),
            "net/fabricmc/tiny-mappings-parser/0.3.0+build.17/tiny-mappings-parser-0.3.0+build.17.jar"
        );
    }

    #[test]
    fn theme_code_roundtrip() {
        let mut ap = AppearanceSettings::default();
        ap.color_mode = "rgb".into();
        ap.corner_style = "soft".into();
        ap.ui_scale = 1.1;
        let code = encode_theme_string(&ap);
        let decoded = decode_theme_string(&code).expect("decode theme");
        assert_eq!(decoded.color_mode, "rgb");
        assert_eq!(decoded.corner_style, "soft");
        assert!((decoded.ui_scale - 1.1).abs() < 0.01);
    }

    #[test]
    fn crash_analyzer_detects_missing_dep_and_oom() {
        let rep = analyze_crash(
            Some(1),
            &["Mod 'iris' requires 'sodium'".to_string()],
            Path::new("nonexistent"),
            0,
        )
        .expect("missing dep");
        assert_eq!(rep.code, "missing-dep");
        assert_eq!(rep.action_data, "sodium");

        let oom = analyze_crash(
            Some(1),
            &["Exception in thread main java.lang.OutOfMemoryError".to_string()],
            Path::new("nonexistent"),
            0,
        )
        .expect("oom");
        assert_eq!(oom.code, "oom");
    }

    #[test]
    fn extract_oauth_code_handles_url_and_raw() {
        assert_eq!(
            crate::auth::extract_oauth_code("https://login.live.com/oauth20_desktop.srf?code=M.R3_BAY.abc-123&lc=1033").as_deref(),
            Some("M.R3_BAY.abc-123")
        );
        assert_eq!(
            crate::auth::extract_oauth_code("M.R3_BAY.rawcode123").as_deref(),
            Some("M.R3_BAY.rawcode123")
        );
    }
}

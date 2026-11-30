use crate::minecraft::ensure_minecraft_and_loader;
use crate::models::{
    ContentUpdateItem, Instance, InstalledContentItem, InstalledVersion, ModrinthHit, ModrinthVersion,
    ModrinthVersionFile, ProgressState,
};
use crate::util::{atomic_write, download_file_verified, http_client, run_pool, sanitize_slug, sha1_file};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet, VecDeque};
use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use zip::write::SimpleFileOptions;
use zip::ZipWriter;

const MODRINTH_API: &str = "https://api.modrinth.com/v2";
const META_FILENAME: &str = ".glaunch-mods.json";

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct ModMetaEntry {
    #[serde(default)]
    project_id: String,
    #[serde(default)]
    version_id: String,
    #[serde(default)]
    version_number: String,
    #[serde(default)]
    title: String,
    #[serde(default)]
    description: String,
    #[serde(default)]
    icon_url: String,
    #[serde(default)]
    installed_at: String,
}

#[derive(Debug, Clone, Default)]
struct JarMeta {
    mod_id: String,
    name: String,
    version: String,
    description: String,
}

pub fn content_ext(project_type: &str) -> &'static str {
    match project_type {
        "shader" | "resourcepack" => ".zip",
        _ => ".jar",
    }
}

pub fn content_subdir(project_type: &str) -> Option<&'static str> {
    match project_type {
        "mod" => Some("mods"),
        "shader" => Some("shaderpacks"),
        "resourcepack" => Some("resourcepacks"),
        _ => None,
    }
}

fn read_content_meta(target_dir: &Path) -> HashMap<String, ModMetaEntry> {
    fs::read_to_string(target_dir.join(META_FILENAME))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn write_content_meta(target_dir: &Path, meta: &HashMap<String, ModMetaEntry>) -> Result<(), String> {
    let bytes = serde_json::to_vec_pretty(meta).map_err(|e| e.to_string())?;
    atomic_write(&target_dir.join(META_FILENAME), &bytes)
}

fn base_filename(name: &str) -> &str {
    name.strip_suffix(".disabled").unwrap_or(name)
}

fn inspect_jar_metadata(jar_path: &Path) -> Option<JarMeta> {
    let file = File::open(jar_path).ok()?;
    let mut zip = zip::ZipArchive::new(file).ok()?;
    for candidate in [
        "fabric.mod.json",
        "mcmod.info",
        "META-INF/mods.toml",
        "META-INF/neoforge.mods.toml",
    ] {
        let Ok(mut entry) = zip.by_name(candidate) else { continue };
        if entry.size() > 512 * 1024 {
            continue;
        }
        let mut text = String::new();
        if entry.read_to_string(&mut text).is_err() {
            continue;
        }
        if candidate == "fabric.mod.json" {
            if let Ok(v) = serde_json::from_str::<Value>(&text) {
                return Some(JarMeta {
                    mod_id: v["id"].as_str().unwrap_or("").to_string(),
                    name: v["name"].as_str().or_else(|| v["id"].as_str()).unwrap_or("").to_string(),
                    version: v["version"].as_str().unwrap_or("").to_string(),
                    description: v["description"].as_str().unwrap_or("").to_string(),
                });
            }
        } else if candidate == "mcmod.info" {
            if let Ok(v) = serde_json::from_str::<Value>(&text) {
                let info = v.as_array().and_then(|a| a.first()).or_else(|| v["modList"].as_array().and_then(|a| a.first()));
                if let Some(info) = info {
                    return Some(JarMeta {
                        mod_id: info["modid"].as_str().unwrap_or("").to_string(),
                        name: info["name"].as_str().or_else(|| info["modid"].as_str()).unwrap_or("").to_string(),
                        version: info["version"].as_str().unwrap_or("").to_string(),
                        description: info["description"].as_str().unwrap_or("").to_string(),
                    });
                }
            }
        } else {
            let pick = |pat: &str| -> String {
                regex::Regex::new(pat)
                    .ok()
                    .and_then(|r| r.captures(&text))
                    .and_then(|c| c.get(1))
                    .map(|m| m.as_str().to_string())
                    .unwrap_or_default()
            };
            let mod_id = pick(r#"modId\s*=\s*"([^"]+)""#);
            let disp = pick(r#"displayName\s*=\s*"([^"]+)""#);
            let ver = pick(r#"version\s*=\s*"([^"]+)""#);
            return Some(JarMeta {
                name: if disp.is_empty() { mod_id.clone() } else { disp },
                mod_id,
                version: if ver.contains("${") { String::new() } else { ver },
                description: String::new(),
            });
        }
    }
    None
}

pub fn list_installed_content(target_dir: &Path, project_type: &str) -> Vec<InstalledContentItem> {
    if !target_dir.exists() {
        return Vec::new();
    }
    let ext = content_ext(project_type);
    let disabled_ext = format!("{ext}.disabled");
    let meta = read_content_meta(target_dir);
    let Ok(entries) = fs::read_dir(target_dir) else {
        return Vec::new();
    };

    let mut items = Vec::new();
    for entry in entries.flatten() {
        if !entry.file_type().map(|t| t.is_file()).unwrap_or(false) {
            continue;
        }
        let file_name = entry.file_name().to_string_lossy().to_string();
        let lower = file_name.to_lowercase();
        let enabled = lower.ends_with(ext);
        let disabled = lower.ends_with(&disabled_ext);
        if !enabled && !disabled {
            continue;
        }

        let full_path = entry.path();
        let size_bytes = fs::metadata(&full_path).map(|m| m.len()).unwrap_or(0);
        let base_key = base_filename(&file_name);
        let tracked = meta.get(base_key).or_else(|| meta.get(&file_name));
        let jar_meta = if project_type == "mod" {
            inspect_jar_metadata(&full_path)
        } else {
            None
        };

        let fallback_name = base_key
            .strip_suffix(ext)
            .or_else(|| base_key.strip_suffix(&ext.to_uppercase()))
            .unwrap_or(base_key)
            .to_string();

        items.push(InstalledContentItem {
            name: tracked
                .map(|t| t.title.clone())
                .filter(|s| !s.is_empty())
                .or_else(|| jar_meta.as_ref().map(|j| j.name.clone()).filter(|s| !s.is_empty()))
                .unwrap_or(fallback_name),
            version: tracked
                .map(|t| t.version_number.clone())
                .filter(|s| !s.is_empty())
                .or_else(|| jar_meta.as_ref().map(|j| j.version.clone()))
                .unwrap_or_default(),
            mod_id: jar_meta.as_ref().map(|j| j.mod_id.clone()).unwrap_or_default(),
            description: tracked
                .map(|t| t.description.clone())
                .filter(|s| !s.is_empty())
                .or_else(|| jar_meta.as_ref().map(|j| j.description.clone()))
                .unwrap_or_default(),
            project_id: tracked.map(|t| t.project_id.clone()).unwrap_or_default(),
            icon_url: tracked.map(|t| t.icon_url.clone()).unwrap_or_default(),
            source: if tracked.is_some() { "modrinth".into() } else { "local".into() },
            file_name,
            enabled,
            size_bytes,
        });
    }

    items.sort_by(|a, b| {
        b.enabled
            .cmp(&a.enabled)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    items
}

pub fn toggle_content(target_dir: &Path, file_name: &str, project_type: &str) -> Result<Vec<InstalledContentItem>, String> {
    let src = target_dir.join(file_name);
    if !src.exists() {
        return Err(format!("File not found: {file_name}"));
    }
    let next_name = if let Some(stripped) = file_name.strip_suffix(".disabled") {
        stripped.to_string()
    } else {
        format!("{file_name}.disabled")
    };
    fs::rename(&src, target_dir.join(next_name)).map_err(|e| e.to_string())?;
    Ok(list_installed_content(target_dir, project_type))
}

pub fn delete_content(target_dir: &Path, file_name: &str, project_type: &str) -> Result<Vec<InstalledContentItem>, String> {
    let target = target_dir.join(file_name);
    if target.exists() {
        fs::remove_file(&target).map_err(|e| e.to_string())?;
    }
    let mut meta = read_content_meta(target_dir);
    let base_key = base_filename(file_name).to_string();
    if meta.remove(&base_key).is_some() || meta.remove(file_name).is_some() {
        let _ = write_content_meta(target_dir, &meta);
    }
    Ok(list_installed_content(target_dir, project_type))
}

pub fn add_local_content(
    target_dir: &Path,
    file_paths: &[PathBuf],
    project_type: &str,
) -> Result<(usize, Vec<InstalledContentItem>), String> {
    fs::create_dir_all(target_dir).map_err(|e| e.to_string())?;
    let ext = content_ext(project_type);
    let disabled_ext = format!("{ext}.disabled");
    let mut count = 0;

    for src in file_paths {
        if !src.exists() {
            continue;
        }
        let Some(fname) = src.file_name().and_then(|s| s.to_str()) else { continue };
        let lower = fname.to_lowercase();
        if !lower.ends_with(ext) && !lower.ends_with(&disabled_ext) {
            continue;
        }
        fs::copy(src, target_dir.join(fname)).map_err(|e| e.to_string())?;
        count += 1;
    }

    Ok((count, list_installed_content(target_dir, project_type)))
}

pub async fn search_content(
    query: &str,
    project_type: &str,
    game_version: &str,
    loader: &str,
    sort: &str,
    limit: usize,
    offset: usize,
) -> Result<(u64, Vec<ModrinthHit>), String> {
    let safe_type = if matches!(project_type, "mod" | "shader" | "resourcepack" | "modpack") {
        project_type
    } else {
        "mod"
    };
    let mut facets = vec![vec![format!("project_type:{safe_type}")]];
    if !game_version.is_empty() {
        facets.push(vec![format!("versions:{game_version}")]);
    }
    let lower_loader = loader.to_lowercase();
    if safe_type == "mod" && matches!(lower_loader.as_str(), "fabric" | "forge" | "neoforge" | "quilt") {
        facets.push(vec![format!("categories:{lower_loader}")]);
    }

    let facets_json = serde_json::to_string(&facets).map_err(|e| e.to_string())?;
    let idx = if sort.is_empty() { "downloads" } else { sort };
    let url = format!(
        "{MODRINTH_API}/search?query={}&facets={}&index={}&limit={}&offset={}",
        urlencoding::encode(query.trim()),
        urlencoding::encode(&facets_json),
        urlencoding::encode(idx),
        limit,
        offset
    );

    let data: Value = http_client()
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Modrinth search error: {e}"))?
        .error_for_status()
        .map_err(|e| format!("Modrinth search HTTP error: {e}"))?
        .json()
        .await
        .map_err(|e| e.to_string())?;

    let total_hits = data["total_hits"].as_u64().unwrap_or(0);
    let hits = data["hits"]
        .as_array()
        .map(|arr| {
            arr.iter()
                .filter_map(|h| {
                    Some(ModrinthHit {
                        project_id: h["project_id"].as_str()?.to_string(),
                        slug: h["slug"].as_str().unwrap_or("").to_string(),
                        project_type: h["project_type"].as_str().unwrap_or(safe_type).to_string(),
                        title: h["title"].as_str().unwrap_or("").to_string(),
                        description: h["description"].as_str().unwrap_or("").to_string(),
                        author: h["author"].as_str().unwrap_or("").to_string(),
                        downloads: h["downloads"].as_u64().unwrap_or(0),
                        icon_url: h["icon_url"].as_str().unwrap_or("").to_string(),
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    Ok((total_hits, hits))
}

fn parse_modrinth_version(v: &Value) -> Option<ModrinthVersion> {
    let files = v["files"]
        .as_array()
        .map(|arr| {
            arr.iter()
                .filter_map(|f| {
                    Some(ModrinthVersionFile {
                        url: f["url"].as_str()?.to_string(),
                        filename: f["filename"].as_str()?.to_string(),
                        primary: f["primary"].as_bool().unwrap_or(false),
                        sha1: f["hashes"]["sha1"].as_str().unwrap_or("").to_string(),
                        sha512: f["hashes"]["sha512"].as_str().unwrap_or("").to_string(),
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    let dependencies = v["dependencies"]
        .as_array()
        .map(|arr| {
            arr.iter()
                .filter_map(|d| {
                    Some((
                        d["dependency_type"].as_str()?.to_string(),
                        d["project_id"].as_str().unwrap_or("").to_string(),
                        d["version_id"].as_str().unwrap_or("").to_string(),
                    ))
                })
                .collect()
        })
        .unwrap_or_default();

    Some(ModrinthVersion {
        id: v["id"].as_str()?.to_string(),
        project_id: v["project_id"].as_str().unwrap_or("").to_string(),
        name: v["name"].as_str().unwrap_or("").to_string(),
        version_number: v["version_number"].as_str().unwrap_or("").to_string(),
        version_type: v["version_type"].as_str().unwrap_or("release").to_string(),
        files,
        dependencies,
    })
}

pub async fn get_project_versions(
    project_id: &str,
    game_version: &str,
    loader: &str,
    project_type: &str,
) -> Result<Vec<ModrinthVersion>, String> {
    let mut query_parts = Vec::new();
    let lower_loader = loader.to_lowercase();
    if project_type == "mod" && matches!(lower_loader.as_str(), "fabric" | "forge" | "neoforge" | "quilt") {
        let j = serde_json::to_string(&[lower_loader]).unwrap();
        query_parts.push(format!("loaders={}", urlencoding::encode(&j)));
    }
    if !game_version.is_empty() && project_type != "modpack" {
        let j = serde_json::to_string(&[game_version]).unwrap();
        query_parts.push(format!("game_versions={}", urlencoding::encode(&j)));
    }
    let qs = query_parts.join("&");
    let url = format!(
        "{MODRINTH_API}/project/{}/version{}",
        urlencoding::encode(project_id),
        if qs.is_empty() { String::new() } else { format!("?{qs}") }
    );

    let arr: Vec<Value> = http_client()
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Modrinth versions error: {e}"))?
        .error_for_status()
        .map_err(|e| format!("Modrinth versions HTTP error: {e}"))?
        .json()
        .await
        .map_err(|e| e.to_string())?;
    Ok(arr.iter().filter_map(parse_modrinth_version).collect())
}

fn pick_best_version(versions: &[ModrinthVersion]) -> Option<ModrinthVersion> {
    versions
        .iter()
        .find(|v| v.version_type == "release")
        .or_else(|| versions.iter().find(|v| v.version_type == "beta"))
        .or_else(|| versions.first())
        .cloned()
}

pub async fn install_content(
    project_id: &str,
    project_type: &str,
    project_title: &str,
    icon_url: &str,
    description: &str,
    version_id: &str,
    game_version: &str,
    loader: &str,
    target_dir: &Path,
    install_deps: bool,
    on_progress: &(dyn Fn(ProgressState) + Send + Sync),
) -> Result<Vec<InstalledContentItem>, String> {
    fs::create_dir_all(target_dir).map_err(|e| e.to_string())?;
    let client = http_client();
    let mut meta = read_content_meta(target_dir);
    let mut installed_pids: HashSet<String> = meta
        .values()
        .map(|m| m.project_id.clone())
        .filter(|s| !s.is_empty())
        .collect();

    let mut visited = HashSet::new();
    let mut queue = VecDeque::from([(
        project_id.to_string(),
        version_id.to_string(),
        project_title.to_string(),
        icon_url.to_string(),
        description.to_string(),
        true,
    )]);

    while let Some((pid, vid, title, ic, desc, is_root)) = queue.pop_front() {
        if pid.is_empty() || !visited.insert(pid.clone()) {
            continue;
        }
        if !is_root && installed_pids.contains(&pid) {
            continue;
        }

        on_progress(ProgressState {
            stage: "modrinth".into(),
            message: format!("Resolving {}...", if title.is_empty() { &pid } else { &title }),
            percent: 15,
        });

        let target_ver = if !vid.is_empty() {
            let v: Value = client
                .get(format!("{MODRINTH_API}/version/{}", urlencoding::encode(&vid)))
                .send()
                .await
                .map_err(|e| e.to_string())?
                .json()
                .await
                .map_err(|e| e.to_string())?;
            parse_modrinth_version(&v)
        } else {
            let candidates = get_project_versions(&pid, game_version, loader, project_type).await?;
            pick_best_version(&candidates)
        };

        let Some(ver) = target_ver else {
            if is_root {
                return Err(format!("No compatible Modrinth release found for {} ({game_version} {loader}).", if title.is_empty() { &pid } else { &title }));
            }
            continue;
        };

        let Some(file) = ver.files.iter().find(|f| f.primary).or_else(|| ver.files.first()) else {
            if is_root {
                return Err("Selected Modrinth version has no downloadable file.".into());
            }
            continue;
        };

        let (proj_title, proj_icon, proj_desc) = if title.is_empty() {
            let resp = client
                .get(format!("{MODRINTH_API}/project/{}", urlencoding::encode(&pid)))
                .send()
                .await
                .ok();
            let val = match resp {
                Some(r) if r.status().is_success() => r.json::<Value>().await.unwrap_or_default(),
                _ => Value::Null,
            };
            (
                val["title"].as_str().unwrap_or(&pid).to_string(),
                val["icon_url"].as_str().unwrap_or("").to_string(),
                val["description"].as_str().unwrap_or("").to_string(),
            )
        } else {
            (title, ic, desc)
        };

        let dest = target_dir.join(&file.filename);
        if !(!is_root && dest.exists()) {
            on_progress(ProgressState {
                stage: "modrinth".into(),
                message: format!("Downloading {}...", file.filename),
                percent: 55,
            });
            download_file_verified(&file.url, &dest, &file.sha1, &file.sha512, 3).await?;
            meta.insert(
                file.filename.clone(),
                ModMetaEntry {
                    project_id: pid.clone(),
                    version_id: ver.id.clone(),
                    version_number: ver.version_number.clone(),
                    title: proj_title,
                    description: proj_desc,
                    icon_url: proj_icon,
                    installed_at: chrono::Utc::now().to_rfc3339(),
                },
            );
            installed_pids.insert(pid.clone());
        }

        if project_type == "mod" && install_deps {
            for (dtype, dep_pid, dep_vid) in ver.dependencies {
                if dtype == "required" && !dep_pid.is_empty() && !visited.contains(&dep_pid) {
                    queue.push_back((dep_pid, dep_vid, String::new(), String::new(), String::new(), false));
                }
            }
        }
    }

    write_content_meta(target_dir, &meta)?;
    on_progress(ProgressState {
        stage: "modrinth".into(),
        message: "Installation complete".into(),
        percent: 100,
    });
    Ok(list_installed_content(target_dir, project_type))
}

pub async fn install_fps_optimization_pack(
    target_dir: &Path,
    game_version: &str,
    loader: &str,
    on_progress: &(dyn Fn(ProgressState) + Send + Sync),
) -> Result<Vec<InstalledContentItem>, String> {
    let lower = loader.to_lowercase();
    let slugs: &[&str] = if lower == "forge" || lower == "neoforge" {
        &["embeddium", "ferritecore", "entityculling"]
    } else {
        &["sodium", "lithium", "ferrite-core", "entityculling", "modmenu"]
    };
    let eff_loader = if lower == "quilt" { "fabric" } else { &lower };

    for (idx, slug) in slugs.iter().enumerate() {
        on_progress(ProgressState {
            stage: "modrinth".into(),
            message: format!("Installing FPS pack ({}/{}): {slug}...", idx + 1, slugs.len()),
            percent: (((idx + 1) * 90) / slugs.len()) as u8,
        });
        let _ = install_content(
            slug,
            "mod",
            slug,
            "",
            "",
            "",
            game_version,
            eff_loader,
            target_dir,
            true,
            on_progress,
        )
        .await;
    }

    on_progress(ProgressState {
        stage: "complete".into(),
        message: "FPS pack ready".into(),
        percent: 100,
    });
    Ok(list_installed_content(target_dir, "mod"))
}

pub async fn check_content_updates(
    target_dir: &Path,
    project_type: &str,
    game_version: &str,
    loader: &str,
) -> Result<Vec<ContentUpdateItem>, String> {
    if !target_dir.exists() {
        return Ok(Vec::new());
    }
    let ext = content_ext(project_type);
    let mut hash_to_file = HashMap::new();

    if let Ok(entries) = fs::read_dir(target_dir) {
        for entry in entries.flatten() {
            if !entry.file_type().map(|t| t.is_file()).unwrap_or(false) {
                continue;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            if !name.to_lowercase().ends_with(ext) {
                continue;
            }
            if let Ok(sha1) = sha1_file(&entry.path()) {
                hash_to_file.insert(sha1, name);
            }
        }
    }
    if hash_to_file.is_empty() {
        return Ok(Vec::new());
    }

    let lower = loader.to_lowercase();
    let loaders: Vec<&str> = if project_type == "mod" {
        if matches!(lower.as_str(), "fabric" | "forge" | "neoforge" | "quilt") {
            vec![lower.as_str()]
        } else {
            vec!["fabric"]
        }
    } else if project_type == "shader" {
        vec!["iris", "optifine", "minecraft"]
    } else {
        vec!["minecraft"]
    };

    let hashes: Vec<&String> = hash_to_file.keys().collect();
    let body = json!({
        "hashes": hashes,
        "algorithm": "sha1",
        "loaders": loaders,
        "game_versions": if game_version.is_empty() { vec![] } else { vec![game_version] }
    });

    let map: HashMap<String, Value> = http_client()
        .post(format!("{MODRINTH_API}/version_files/update"))
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Update check error: {e}"))?
        .error_for_status()
        .map_err(|e| format!("Update check HTTP error: {e}"))?
        .json()
        .await
        .map_err(|e| e.to_string())?;

    let mut updates = Vec::new();
    for (old_hash, latest_v) in map {
        let Some(old_name) = hash_to_file.get(&old_hash) else { continue };
        let Some(ver) = parse_modrinth_version(&latest_v) else { continue };
        let Some(file) = ver.files.iter().find(|f| f.primary).or_else(|| ver.files.first()) else {
            continue;
        };
        if !file.sha1.is_empty() && !file.sha1.eq_ignore_ascii_case(&old_hash) {
            updates.push(ContentUpdateItem {
                old_file_name: old_name.clone(),
                project_id: ver.project_id,
                version_id: ver.id,
                version_number: ver.version_number,
                new_file_name: file.filename.clone(),
                url: file.url.clone(),
                sha1: file.sha1.clone(),
                sha512: file.sha512.clone(),
            });
        }
    }
    Ok(updates)
}

pub async fn apply_content_updates(
    target_dir: &Path,
    project_type: &str,
    updates: &[ContentUpdateItem],
    on_progress: &(dyn Fn(ProgressState) + Send + Sync),
) -> Result<Vec<InstalledContentItem>, String> {
    let mut meta = read_content_meta(target_dir);
    let total = updates.len().max(1);

    for (idx, upd) in updates.iter().enumerate() {
        on_progress(ProgressState {
            stage: "modrinth".into(),
            message: format!("Updating {} ({}/{})...", upd.old_file_name, idx + 1, total),
            percent: (((idx + 1) * 90) / total) as u8,
        });
        let dest = target_dir.join(&upd.new_file_name);
        download_file_verified(&upd.url, &dest, &upd.sha1, &upd.sha512, 3).await?;

        let prev = meta.remove(&upd.old_file_name).unwrap_or_default();
        if upd.old_file_name != upd.new_file_name {
            let _ = fs::remove_file(target_dir.join(&upd.old_file_name));
        }

        meta.insert(
            upd.new_file_name.clone(),
            ModMetaEntry {
                project_id: if upd.project_id.is_empty() { prev.project_id } else { upd.project_id.clone() },
                version_id: upd.version_id.clone(),
                version_number: upd.version_number.clone(),
                title: if prev.title.is_empty() { upd.new_file_name.clone() } else { prev.title },
                description: prev.description,
                icon_url: prev.icon_url,
                installed_at: chrono::Utc::now().to_rfc3339(),
            },
        );
    }

    write_content_meta(target_dir, &meta)?;
    on_progress(ProgressState {
        stage: "modrinth".into(),
        message: format!("Updated {} item(s)", updates.len()),
        percent: 100,
    });
    Ok(list_installed_content(target_dir, project_type))
}

pub async fn install_modpack(
    mrpack_path: Option<&Path>,
    project_id: Option<&str>,
    version_id: Option<&str>,
    project_title: &str,
    icon_url: &str,
    minecraft_dir: &Path,
    on_progress: Arc<dyn Fn(ProgressState) + Send + Sync>,
) -> Result<Instance, String> {
    let mut temp_file: Option<PathBuf> = None;
    let pack_path: PathBuf;
    let pack_file_name: String;

    if let Some(p) = mrpack_path {
        pack_path = p.to_path_buf();
        pack_file_name = p.file_name().and_then(|s| s.to_str()).unwrap_or("modpack.mrpack").to_string();
    } else if let Some(pid) = project_id {
        on_progress(ProgressState {
            stage: "modpack".into(),
            message: "Fetching modpack metadata...".into(),
            percent: 5,
        });
        let ver = if let Some(vid) = version_id.filter(|s| !s.is_empty()) {
            let v: Value = http_client()
                .get(format!("{MODRINTH_API}/version/{}", urlencoding::encode(vid)))
                .send()
                .await
                .map_err(|e| e.to_string())?
                .json()
                .await
                .map_err(|e| e.to_string())?;
            parse_modrinth_version(&v)
        } else {
            let list = get_project_versions(pid, "", "", "modpack").await?;
            pick_best_version(&list)
        }
        .ok_or("Modpack version unavailable")?;

        let file = ver
            .files
            .iter()
            .find(|f| f.primary)
            .or_else(|| ver.files.first())
            .ok_or("Modpack has no downloadable .mrpack file")?;
        pack_file_name = file.filename.clone();
        let tmp = std::env::temp_dir().join(format!("glaunch-{}.mrpack", chrono::Utc::now().timestamp_millis()));
        on_progress(ProgressState {
            stage: "modpack".into(),
            message: format!("Downloading {pack_file_name}..."),
            percent: 12,
        });
        download_file_verified(&file.url, &tmp, &file.sha1, &file.sha512, 3).await?;
        temp_file = Some(tmp.clone());
        pack_path = tmp;
    } else {
        return Err("Provide either a Modrinth project ID or local .mrpack path".into());
    }

    let res = async {
        let index: Value = {
            let f = File::open(&pack_path).map_err(|e| e.to_string())?;
            let mut zip = zip::ZipArchive::new(f).map_err(|e| e.to_string())?;
            let mut entry = zip
                .by_name("modrinth.index.json")
                .map_err(|_| "Invalid .mrpack: missing modrinth.index.json".to_string())?;
            let mut s = String::new();
            entry.read_to_string(&mut s).map_err(|e| e.to_string())?;
            serde_json::from_str(&s).map_err(|e| e.to_string())?
        };

        let deps = &index["dependencies"];
        let mc_version = deps["minecraft"]
            .as_str()
            .ok_or("Invalid modpack: missing minecraft dependency")?;
        let (loader_type, loader_version) = if let Some(v) = deps["fabric-loader"].as_str() {
            ("fabric", v)
        } else if let Some(v) = deps["neoforge"].as_str() {
            ("neoforge", v)
        } else if let Some(v) = deps["forge"].as_str() {
            ("forge", v)
        } else {
            ("vanilla", "")
        };

        on_progress(ProgressState {
            stage: "modpack".into(),
            message: format!("Preparing Minecraft {mc_version} ({loader_type})..."),
            percent: 20,
        });
        let version_profile_id =
            ensure_minecraft_and_loader(minecraft_dir, mc_version, loader_type, loader_version, on_progress.clone()).await?;

        let display_name = if !project_title.is_empty() {
            project_title.trim().to_string()
        } else {
            index["name"]
                .as_str()
                .map(|s| s.trim().to_string())
                .unwrap_or_else(|| pack_file_name.trim_end_matches(".mrpack").to_string())
        };
        let slug = sanitize_slug(&display_name, "modpack");
        let suffix = format!("{:x}", chrono::Utc::now().timestamp_millis());
        let tail = &suffix[suffix.len().saturating_sub(4)..];
        let instance_id = format!("inst-{slug}-{tail}");
        let instance_dir = minecraft_dir.join("instances").join(&instance_id);
        fs::create_dir_all(&instance_dir).map_err(|e| e.to_string())?;

        let files: Vec<(String, String, String, String)> = index["files"]
            .as_array()
            .map(|arr| {
                arr.iter()
                    .filter(|f| f["env"]["client"].as_str() != Some("unsupported"))
                    .filter_map(|f| {
                        let rel = f["path"].as_str()?.trim_start_matches(['/', '\\']).to_string();
                        if rel.is_empty() || rel.contains("..") {
                            return None;
                        }
                        let url = f["downloads"].as_array()?.first()?.as_str()?.to_string();
                        Some((
                            url,
                            rel,
                            f["hashes"]["sha1"].as_str().unwrap_or("").to_string(),
                            f["hashes"]["sha512"].as_str().unwrap_or("").to_string(),
                        ))
                    })
                    .collect()
            })
            .unwrap_or_default();

        if !files.is_empty() {
            let total = files.len();
            let done = Arc::new(AtomicUsize::new(0));
            let base = instance_dir.clone();
            let p = on_progress.clone();
            run_pool(files, 6, move |(url, rel, s1, s512)| {
                let dest = base.join(&rel);
                let done = done.clone();
                let p = p.clone();
                async move {
                    download_file_verified(&url, &dest, &s1, &s512, 3).await?;
                    let c = done.fetch_add(1, Ordering::Relaxed) + 1;
                    if c % 4 == 0 || c == total {
                        p(ProgressState {
                            stage: "modpack".into(),
                            message: format!("Downloading pack files ({c}/{total})..."),
                            percent: 40 + ((c * 48) / total.max(1)) as u8,
                        });
                    }
                    Ok(())
                }
            })
            .await?;
        }

        on_progress(ProgressState {
            stage: "modpack".into(),
            message: "Extracting pack overrides...".into(),
            percent: 92,
        });
        let f = File::open(&pack_path).map_err(|e| e.to_string())?;
        let mut zip = zip::ZipArchive::new(f).map_err(|e| e.to_string())?;
        for idx in 0..zip.len() {
            let Ok(mut entry) = zip.by_index(idx) else { continue };
            if entry.is_dir() {
                continue;
            }
            let ename = entry.name().to_string();
            let rel = ename
                .strip_prefix("overrides/")
                .or_else(|| ename.strip_prefix("client-overrides/"));
            let Some(rel) = rel else { continue };
            if rel.is_empty() || rel.contains("..") {
                continue;
            }
            let out_path = instance_dir.join(rel);
            if let Some(parent) = out_path.parent() {
                let _ = fs::create_dir_all(parent);
            }
            if let Ok(mut out) = File::create(&out_path) {
                let _ = io::copy(&mut entry, &mut out);
            }
        }

        on_progress(ProgressState {
            stage: "complete".into(),
            message: format!("Installed {display_name}"),
            percent: 100,
        });

        Ok(Instance {
            id: instance_id,
            name: display_name,
            version_id: version_profile_id,
            game_dir: instance_dir.to_string_lossy().to_string(),
            ram_mb: None,
            java_path: String::new(),
            jvm_args: String::new(),
            icon_url: if icon_url.is_empty() { "block:grass".into() } else { icon_url.into() },
            playtime_sec: 0,
            last_played: None,
            created_at: chrono::Utc::now().to_rfc3339(),
            mc_version: mc_version.into(),
            loader: loader_type.into(),
            required_java: 21,
            missing_version: false,
        })
    }
    .await;

    if let Some(tmp) = temp_file {
        let _ = fs::remove_file(tmp);
    }
    res
}

fn add_dir_to_zip(zip: &mut ZipWriter<File>, base_dir: &Path, sub_dir: &Path, zip_prefix: &str) -> Result<(), String> {
    let Ok(entries) = fs::read_dir(sub_dir) else { return Ok(()) };
    for entry in entries.flatten() {
        let fname = entry.file_name().to_string_lossy().to_string();
        if fname == META_FILENAME {
            continue;
        }
        let full = entry.path();
        if entry.file_type().map(|t| t.is_dir()).unwrap_or(false) {
            add_dir_to_zip(zip, base_dir, &full, zip_prefix)?;
        } else if entry.file_type().map(|t| t.is_file()).unwrap_or(false) {
            let rel = full
                .strip_prefix(base_dir)
                .unwrap_or(&full)
                .to_string_lossy()
                .replace('\\', "/");
            let entry_name = if zip_prefix.is_empty() {
                rel
            } else {
                format!("{zip_prefix}/{rel}")
            };
            zip.start_file(entry_name, SimpleFileOptions::default())
                .map_err(|e| e.to_string())?;
            let mut f = File::open(&full).map_err(|e| e.to_string())?;
            io::copy(&mut f, zip).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

pub fn export_instance_mrpack(
    instance_name: &str,
    version: &InstalledVersion,
    game_dir: &Path,
    dest_path: &Path,
) -> Result<(), String> {
    let out_file = File::create(dest_path).map_err(|e| e.to_string())?;
    let mut zip = ZipWriter::new(out_file);

    let mut deps = serde_json::Map::new();
    deps.insert("minecraft".into(), json!(version.mc_version));
    let lower_loader = version.loader.to_lowercase();
    if lower_loader == "fabric" {
        if let Some(rest) = version.id.strip_prefix("fabric-loader-") {
            if let Some(lver) = rest.split('-').next() {
                deps.insert("fabric-loader".into(), json!(lver));
            }
        }
    } else if lower_loader == "neoforge" {
        deps.insert("neoforge".into(), json!(version.id.trim_start_matches("neoforge-")));
    }

    let index = json!({
        "formatVersion": 1,
        "game": "minecraft",
        "versionId": "1.0.0",
        "name": instance_name,
        "dependencies": deps,
        "files": []
    });

    zip.start_file("modrinth.index.json", SimpleFileOptions::default())
        .map_err(|e| e.to_string())?;
    zip.write_all(serde_json::to_string_pretty(&index).unwrap().as_bytes())
        .map_err(|e| e.to_string())?;

    for folder in ["mods", "resourcepacks", "shaderpacks", "config"] {
        let dir = game_dir.join(folder);
        if dir.exists() {
            add_dir_to_zip(&mut zip, game_dir, &dir, "overrides")?;
        }
    }
    let options_txt = game_dir.join("options.txt");
    if options_txt.is_file() {
        zip.start_file("overrides/options.txt", SimpleFileOptions::default())
            .map_err(|e| e.to_string())?;
        let mut f = File::open(options_txt).map_err(|e| e.to_string())?;
        io::copy(&mut f, &mut zip).map_err(|e| e.to_string())?;
    }
    zip.finish().map_err(|e| e.to_string())?;
    Ok(())
}

pub fn backup_world_zip(game_dir: &Path, folder: &str) -> Result<(PathBuf, String, PathBuf), String> {
    let world_dir = game_dir.join("saves").join(folder);
    if !world_dir.exists() {
        return Err(format!("World folder \"{folder}\" not found."));
    }
    let backups_dir = game_dir.join("backups");
    fs::create_dir_all(&backups_dir).map_err(|e| e.to_string())?;
    let stamp = chrono::Local::now().format("%Y-%m-%dT%H-%M-%S");
    let safe_name = sanitize_slug(folder, "world");
    let file_name = format!("{safe_name}-{stamp}.zip");
    let backup_path = backups_dir.join(&file_name);

    let out_file = File::create(&backup_path).map_err(|e| e.to_string())?;
    let mut zip = ZipWriter::new(out_file);
    add_dir_to_zip(&mut zip, &world_dir, &world_dir, folder)?;
    zip.finish().map_err(|e| e.to_string())?;
    Ok((backup_path, file_name, backups_dir))
}

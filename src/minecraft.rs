use crate::java::{component_for_major, install_mojang_java_runtime, scan_java_runtimes, select_java_for_requirement};
use crate::models::{
    FreshAuthSession, Instance, InstalledVersion, LauncherConfig, ProgressState, RemoteCatalog, RemoteVersion,
    APP_VERSION,
};
use crate::util::{atomic_write, download_file_verified, http_client, run_pool, split_command_args};
use md5::{Digest as _, Md5};
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command as TokioCommand;
use tokio::sync::mpsc;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

const VERSION_MANIFEST_URL: &str = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";
const FABRIC_GAME_URL: &str = "https://meta.fabricmc.net/v2/versions/game";
const FABRIC_LOADER_URL: &str = "https://meta.fabricmc.net/v2/versions/loader";
const QUILT_GAME_URL: &str = "https://meta.quiltmc.org/v3/versions/game";
const QUILT_LOADER_URL: &str = "https://meta.quiltmc.org/v3/versions/loader";
const FORGE_PROMOS_URL: &str = "https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json";
const NEOFORGE_META_URL: &str = "https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge";

pub fn offline_uuid(username: &str) -> String {
    let mut h = Md5::new();
    h.update(format!("OfflinePlayer:{username}").as_bytes());
    let mut bytes: [u8; 16] = h.finalize().into();
    bytes[6] = (bytes[6] & 0x0f) | 0x30;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    let hex_str = hex::encode(bytes);
    format!(
        "{}-{}-{}-{}-{}",
        &hex_str[0..8],
        &hex_str[8..12],
        &hex_str[12..16],
        &hex_str[16..20],
        &hex_str[20..32]
    )
}

pub fn maven_to_path(coords: &str) -> String {
    let (main_part, ext) = coords.split_once('@').unwrap_or((coords, "jar"));
    let parts: Vec<&str> = main_part.split(':').collect();
    if parts.len() < 3 {
        return main_part.to_string();
    }
    let group_path = parts[0].replace('.', "/");
    let artifact = parts[1];
    let version = parts[2];
    let classifier = parts.get(3).copied();
    let file_name = if let Some(cls) = classifier {
        format!("{artifact}-{version}-{cls}.{ext}")
    } else {
        format!("{artifact}-{version}.{ext}")
    };
    format!("{group_path}/{artifact}/{version}/{file_name}")
}

fn library_key(lib: &Value) -> String {
    let Some(name) = lib["name"].as_str() else {
        return lib.to_string();
    };
    let (main_part, _) = name.split_once('@').unwrap_or((name, ""));
    let parts: Vec<&str> = main_part.split(':').collect();
    let group = parts.first().copied().unwrap_or("");
    let artifact = parts.get(1).copied().unwrap_or("");
    let cls = parts.get(3).copied().unwrap_or("");
    let is_native = lib["natives"]["windows"].is_string();
    format!("{group}:{artifact}:{cls}:{}", if is_native { "native" } else { "lib" })
}

pub fn rules_match(rules: Option<&Vec<Value>>, features: &HashMap<&str, bool>) -> bool {
    let Some(list) = rules else {
        return true;
    };
    if list.is_empty() {
        return true;
    }
    let mut allowed = false;
    let is_64 = cfg!(target_arch = "x86_64");

    for rule in list {
        let mut matches = true;
        if let Some(os_obj) = rule.get("os").and_then(|v| v.as_object()) {
            if let Some(name) = os_obj.get("name").and_then(|v| v.as_str()) {
                if name != "windows" {
                    matches = false;
                }
            }
            if let Some(arch) = os_obj.get("arch").and_then(|v| v.as_str()) {
                if arch == "x86" && is_64 {
                    matches = false;
                }
                if (arch == "x64" || arch == "amd64") && !is_64 {
                    matches = false;
                }
            }
        }
        if matches {
            if let Some(feat_obj) = rule.get("features").and_then(|v| v.as_object()) {
                for (k, v) in feat_obj {
                    let expected = v.as_bool().unwrap_or(false);
                    let actual = features.get(k.as_str()).copied().unwrap_or(false);
                    if actual != expected {
                        matches = false;
                        break;
                    }
                }
            }
        }
        if matches {
            allowed = rule["action"].as_str() == Some("allow");
        }
    }
    allowed
}

fn classify_version(id: &str, json: &Value, root_parent_id: &str) -> (&'static str, &'static str, String) {
    let lower_id = id.to_lowercase();
    let main = json["mainClass"].as_str().unwrap_or("").to_lowercase();
    let mc = if root_parent_id.is_empty() {
        id.to_string()
    } else {
        root_parent_id.to_string()
    };

    if lower_id.contains("quilt") || main.contains("quiltmc") {
        ("quilt", "Quilt", mc)
    } else if lower_id.contains("fabric") || main.contains("fabricmc") {
        ("fabric", "Fabric", mc)
    } else if lower_id.contains("optifine") || main.contains("optifine") {
        ("optifine", "OptiFine", mc)
    } else if lower_id.contains("neoforge") {
        ("forge", "NeoForge", mc)
    } else if lower_id.contains("forge") || main.contains("fml") || main.contains("cpw.mods") {
        ("forge", "Forge", mc)
    } else if json["type"].as_str() == Some("snapshot") {
        ("snapshot", "Snapshot", mc)
    } else {
        ("release", "Vanilla", mc)
    }
}

fn read_version_json(minecraft_dir: &Path, version_id: &str) -> Option<Value> {
    let p = minecraft_dir.join("versions").join(version_id).join(format!("{version_id}.json"));
    let s = fs::read_to_string(p).ok()?;
    serde_json::from_str(&s).ok()
}

#[allow(dead_code)]
pub struct MergedVersion {
    pub id: String,
    pub kind_type: String,
    pub main_class: String,
    pub minecraft_arguments: Option<String>,
    pub jvm_args: Vec<Value>,
    pub game_args: Vec<Value>,
    pub asset_index: Option<Value>,
    pub assets: Option<String>,
    pub downloads_client: Option<Value>,
    pub jar_id: String,
    pub libraries: Vec<Value>,
}

pub fn resolve_version_chain(minecraft_dir: &Path, version_id: &str) -> Result<MergedVersion, String> {
    let mut visited = HashSet::new();
    let mut chain = Vec::new();
    let mut current = Some(version_id.to_string());

    while let Some(cid) = current {
        if !visited.insert(cid.clone()) {
            return Err(format!("Circular inheritsFrom detected at {cid}"));
        }
        let json = read_version_json(minecraft_dir, &cid)
            .ok_or_else(|| format!("Missing version JSON for \"{cid}\" in {}\\versions", minecraft_dir.display()))?;
        current = json["inheritsFrom"].as_str().map(ToString::to_string);
        chain.push(json);
    }
    chain.reverse(); // root -> leaf

    let mut main_class = String::new();
    let mut minecraft_arguments = None;
    let mut jvm_args = Vec::new();
    let mut game_args = Vec::new();
    let mut asset_index = None;
    let mut assets = None;
    let mut downloads_client = None;

    for node in &chain {
        if let Some(mc) = node["mainClass"].as_str() {
            main_class = mc.to_string();
        }
        if !node["assetIndex"].is_null() {
            asset_index = Some(node["assetIndex"].clone());
        }
        if let Some(a) = node["assets"].as_str() {
            assets = Some(a.to_string());
        }
        if !node["downloads"]["client"].is_null() {
            downloads_client = Some(node["downloads"]["client"].clone());
        }
        if let Some(ma) = node["minecraftArguments"].as_str() {
            minecraft_arguments = Some(ma.to_string());
        }
        if let Some(arr) = node["arguments"]["jvm"].as_array() {
            jvm_args.extend(arr.clone());
        }
        if let Some(arr) = node["arguments"]["game"].as_array() {
            game_args.extend(arr.clone());
        }
    }

    let mut seen_libs = HashSet::new();
    let mut libraries = Vec::new();
    for node in chain.iter().rev() {
        if let Some(libs) = node["libraries"].as_array() {
            for lib in libs {
                if seen_libs.insert(library_key(lib)) {
                    libraries.push(lib.clone());
                }
            }
        }
    }

    let mut jar_id = chain[0]["id"].as_str().unwrap_or(version_id).to_string();
    for node in chain.iter().rev() {
        if let Some(cid) = node["jar"].as_str().or_else(|| node["id"].as_str()) {
            let candidate_jar = minecraft_dir.join("versions").join(cid).join(format!("{cid}.jar"));
            let has_real_jar = fs::metadata(&candidate_jar).map(|m| m.len() > 1024).unwrap_or(false);
            if has_real_jar || !node["downloads"]["client"].is_null() {
                jar_id = cid.to_string();
                break;
            }
        }
    }

    Ok(MergedVersion {
        id: version_id.to_string(),
        kind_type: chain.last().and_then(|v| v["type"].as_str()).unwrap_or("release").to_string(),
        main_class,
        minecraft_arguments,
        jvm_args,
        game_args,
        asset_index,
        assets,
        downloads_client,
        jar_id,
        libraries,
    })
}

pub fn list_installed_versions(
    minecraft_dir: &Path,
    last_played: &HashMap<String, String>,
    playtime_sec: &HashMap<String, u64>,
) -> Vec<InstalledVersion> {
    let versions_dir = minecraft_dir.join("versions");
    let Ok(entries) = fs::read_dir(&versions_dir) else {
        return Vec::new();
    };

    let mut out = Vec::new();
    for entry in entries.flatten() {
        if !entry.file_type().map(|t| t.is_dir()).unwrap_or(false) {
            continue;
        }
        let id = entry.file_name().to_string_lossy().to_string();
        let Some(json) = read_version_json(minecraft_dir, &id) else {
            continue;
        };

        let mut root_json = json.clone();
        let mut parent_id = json["inheritsFrom"].as_str().map(ToString::to_string);
        let mut seen = HashSet::from([id.clone()]);
        while let Some(pid) = parent_id {
            if !seen.insert(pid.clone()) {
                break;
            }
            if let Some(pjson) = read_version_json(minecraft_dir, &pid) {
                parent_id = pjson["inheritsFrom"].as_str().map(ToString::to_string);
                root_json = pjson;
            } else {
                break;
            }
        }

        let root_id = root_json["id"].as_str().unwrap_or(&id);
        let (kind, loader, mc_version) = classify_version(&id, &json, root_id);
        let required_java = json["javaVersion"]["majorVersion"]
            .as_u64()
            .or_else(|| root_json["javaVersion"]["majorVersion"].as_u64())
            .unwrap_or(8) as u32;
        let java_component = json["javaVersion"]["component"]
            .as_str()
            .or_else(|| root_json["javaVersion"]["component"].as_str())
            .unwrap_or_else(|| component_for_major(required_java))
            .to_string();

        out.push(InstalledVersion {
            name: id.clone(),
            mc_version,
            loader: loader.to_string(),
            kind: kind.to_string(),
            required_java,
            java_component,
            release_time: json["releaseTime"]
                .as_str()
                .or_else(|| json["time"].as_str())
                .unwrap_or("")
                .to_string(),
            last_played: last_played.get(&id).cloned(),
            playtime_sec: playtime_sec.get(&id).copied().unwrap_or(0),
            dir_path: entry.path(),
            game_dir: minecraft_dir.to_path_buf(),
            id,
        });
    }

    let weight = |k: &str| -> u8 {
        match k {
            "fabric" => 0,
            "quilt" => 1,
            "optifine" => 2,
            "forge" => 3,
            "release" => 4,
            "snapshot" => 5,
            _ => 9,
        }
    };
    out.sort_by(|a, b| {
        weight(&a.kind)
            .cmp(&weight(&b.kind))
            .then_with(|| b.release_time.cmp(&a.release_time))
    });
    out
}

fn resolve_forge_map(promos_json: &Value) -> HashMap<String, String> {
    let mut map = HashMap::new();
    let Some(promos) = promos_json["promos"].as_object() else {
        return map;
    };
    for (k, v) in promos {
        let Some(ver) = v.as_str() else { continue };
        if let Some(mc) = k.strip_suffix("-recommended") {
            map.insert(mc.to_string(), ver.to_string());
        } else if let Some(mc) = k.strip_suffix("-latest") {
            map.entry(mc.to_string()).or_insert_with(|| ver.to_string());
        }
    }
    map
}

fn resolve_neoforge_map(versions_json: &Value) -> HashMap<String, String> {
    let mut map: HashMap<String, String> = HashMap::new();
    let Some(arr) = versions_json["versions"].as_array() else {
        return map;
    };
    for val in arr {
        let Some(v) = val.as_str() else { continue };
        let parts: Vec<&str> = v.split('.').collect();
        if parts.len() < 2 {
            continue;
        }
        let Ok(major) = parts[0].parse::<u32>() else { continue };
        let Ok(minor) = parts[1].parse::<u32>() else { continue };
        let mc = if minor == 0 {
            format!("1.{major}")
        } else {
            format!("1.{major}.{minor}")
        };
        let is_beta = v.contains("-beta") || v.contains("-alpha");
        if is_beta {
            if let Some(prev) = map.get(&mc) {
                if !prev.contains("-beta") {
                    continue;
                }
            }
        }
        map.insert(mc, v.to_string());
    }
    map
}

pub async fn fetch_remote_versions() -> Result<RemoteCatalog, String> {
    let client = http_client();
    let (mj_res, fg_res, fl_res, qg_res, ql_res, fp_res, nf_res) = tokio::join!(
        client.get(VERSION_MANIFEST_URL).send(),
        client.get(FABRIC_GAME_URL).send(),
        client.get(FABRIC_LOADER_URL).send(),
        client.get(QUILT_GAME_URL).send(),
        client.get(QUILT_LOADER_URL).send(),
        client.get(FORGE_PROMOS_URL).send(),
        client.get(NEOFORGE_META_URL).send()
    );

    let mojang: Value = mj_res
        .map_err(|e| format!("Failed fetching Mojang manifest: {e}"))?
        .error_for_status()
        .map_err(|e| format!("Mojang manifest HTTP error: {e}"))?
        .json()
        .await
        .map_err(|e| e.to_string())?;

    let mut fabric_set = HashSet::new();
    if let Ok(r) = fg_res {
        if let Ok(Value::Array(arr)) = r.json().await {
            for item in arr {
                if let Some(v) = item["version"].as_str() {
                    fabric_set.insert(v.to_string());
                }
            }
        }
    }

    let mut latest_fabric = None;
    if let Ok(r) = fl_res {
        if let Ok(Value::Array(arr)) = r.json().await {
            latest_fabric = arr
                .iter()
                .find(|l| l["stable"].as_bool() == Some(true))
                .or_else(|| arr.first())
                .and_then(|l| l["version"].as_str())
                .map(ToString::to_string);
        }
    }

    let mut quilt_set = HashSet::new();
    if let Ok(r) = qg_res {
        if let Ok(Value::Array(arr)) = r.json().await {
            for item in arr {
                if let Some(v) = item["version"].as_str() {
                    quilt_set.insert(v.to_string());
                }
            }
        }
    }

    let mut latest_quilt = None;
    if let Ok(r) = ql_res {
        if let Ok(Value::Array(arr)) = r.json().await {
            latest_quilt = arr
                .iter()
                .find(|l| !l["version"].as_str().unwrap_or("").contains("beta"))
                .or_else(|| arr.first())
                .and_then(|l| l["version"].as_str())
                .map(ToString::to_string);
        }
    }

    let forge_map = match fp_res {
        Ok(r) if r.status().is_success() => r.json::<Value>().await.ok().map(|v| resolve_forge_map(&v)).unwrap_or_default(),
        _ => HashMap::new(),
    };

    let neoforge_map = match nf_res {
        Ok(r) if r.status().is_success() => r.json::<Value>().await.ok().map(|v| resolve_neoforge_map(&v)).unwrap_or_default(),
        _ => HashMap::new(),
    };

    let versions = mojang["versions"]
        .as_array()
        .map(|arr| {
            arr.iter()
                .filter_map(|v| {
                    let id = v["id"].as_str()?.to_string();
                    Some(RemoteVersion {
                        fabric_supported: fabric_set.contains(&id),
                        quilt_supported: quilt_set.contains(&id),
                        forge_version: forge_map.get(&id).cloned().unwrap_or_default(),
                        neoforge_version: neoforge_map.get(&id).cloned().unwrap_or_default(),
                        kind: v["type"].as_str().unwrap_or("release").to_string(),
                        url: v["url"].as_str().unwrap_or("").to_string(),
                        release_time: v["releaseTime"].as_str().unwrap_or("").to_string(),
                        id,
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    Ok(RemoteCatalog {
        latest_release: mojang["latest"]["release"].as_str().unwrap_or("").to_string(),
        latest_fabric_loader: latest_fabric,
        latest_quilt_loader: latest_quilt,
        versions,
    })
}

pub async fn ensure_version_files(
    minecraft_dir: &Path,
    version_id: &str,
    game_dir: &Path,
    on_progress: Arc<dyn Fn(ProgressState) + Send + Sync>,
) -> Result<(MergedVersion, Vec<PathBuf>, PathBuf, PathBuf, String), String> {
    let merged = resolve_version_chain(minecraft_dir, version_id)?;
    let libraries_dir = minecraft_dir.join("libraries");
    let natives_dir = minecraft_dir.join("bin").join(format!("{version_id}-natives"));
    fs::create_dir_all(&natives_dir).map_err(|e| e.to_string())?;

    let jar_path = minecraft_dir
        .join("versions")
        .join(&merged.jar_id)
        .join(format!("{}.jar", merged.jar_id));
    let jar_ok = fs::metadata(&jar_path).map(|m| m.len() > 1024).unwrap_or(false);
    if !jar_ok {
        let client_dl = merged
            .downloads_client
            .as_ref()
            .and_then(|c| c["url"].as_str())
            .ok_or_else(|| format!("Missing client JAR ({}) and no download URL", jar_path.display()))?;
        let sha1 = merged
            .downloads_client
            .as_ref()
            .and_then(|c| c["sha1"].as_str())
            .unwrap_or("");
        on_progress(ProgressState {
            stage: "download".into(),
            message: format!("Downloading {}.jar...", merged.jar_id),
            percent: 5,
        });
        download_file_verified(client_dl, &jar_path, sha1, "", 3).await?;
    }

    let empty_features = HashMap::new();
    let mut classpath = Vec::new();
    let mut cp_set = HashSet::new();
    let mut pending_downloads: Vec<(String, PathBuf, String)> = Vec::new();
    let mut pending_natives: Vec<(PathBuf, Vec<String>)> = Vec::new();

    for lib in &merged.libraries {
        let rules = lib["rules"].as_array();
        if !rules_match(rules, &empty_features) {
            continue;
        }
        let native_tpl = lib["natives"]["windows"].as_str();
        let has_artifact = !lib["downloads"]["artifact"].is_null();
        if native_tpl.is_none() || has_artifact {
            let rel_path = lib["downloads"]["artifact"]["path"]
                .as_str()
                .map(ToString::to_string)
                .unwrap_or_else(|| maven_to_path(lib["name"].as_str().unwrap_or("")));
            let local_jar = libraries_dir.join(&rel_path);
            if cp_set.insert(local_jar.clone()) {
                classpath.push(local_jar.clone());
            }
            if !local_jar.exists() {
                let url = lib["downloads"]["artifact"]["url"]
                    .as_str()
                    .map(ToString::to_string)
                    .or_else(|| {
                        lib["url"]
                            .as_str()
                            .map(|base| format!("{}/{}", base.trim_end_matches('/'), rel_path))
                    })
                    .unwrap_or_else(|| format!("https://libraries.minecraft.net/{rel_path}"));
                let sha1 = lib["downloads"]["artifact"]["sha1"]
                    .as_str()
                    .unwrap_or("")
                    .to_string();
                pending_downloads.push((url, local_jar, sha1));
            }
        }

        if let Some(tpl) = native_tpl {
            let arch_bits = if cfg!(target_arch = "x86_64") { "64" } else { "32" };
            let cls = tpl.replace("${arch}", arch_bits);
            if let Some(info) = lib["downloads"]["classifiers"].get(&cls) {
                if let Some(npath) = info["path"].as_str() {
                    let njar = libraries_dir.join(npath);
                    if !njar.exists() {
                        if let Some(url) = info["url"].as_str() {
                            let sha1 = info["sha1"].as_str().unwrap_or("").to_string();
                            pending_downloads.push((url.to_string(), njar.clone(), sha1));
                        }
                    }
                    let excludes = lib["extract"]["exclude"]
                        .as_array()
                        .map(|a| a.iter().filter_map(|v| v.as_str().map(ToString::to_string)).collect())
                        .unwrap_or_else(|| vec!["META-INF/".to_string()]);
                    pending_natives.push((njar, excludes));
                }
            }
        }
    }
    classpath.push(jar_path);

    if !pending_downloads.is_empty() {
        let total = pending_downloads.len();
        let done = Arc::new(AtomicUsize::new(0));
        on_progress(ProgressState {
            stage: "libraries".into(),
            message: format!("Downloading {total} libraries..."),
            percent: 10,
        });
        let p = on_progress.clone();
        run_pool(pending_downloads, 10, move |(url, dest, sha1)| {
            let done = done.clone();
            let p = p.clone();
            async move {
                download_file_verified(&url, &dest, &sha1, "", 3).await?;
                let c = done.fetch_add(1, Ordering::Relaxed) + 1;
                if c % 3 == 0 || c == total {
                    p(ProgressState {
                        stage: "libraries".into(),
                        message: format!("Libraries {c}/{total}"),
                        percent: 10 + ((c * 35) / total.max(1)) as u8,
                    });
                }
                Ok(())
            }
        })
        .await?;
    }

    if !pending_natives.is_empty() {
        on_progress(ProgressState {
            stage: "natives".into(),
            message: "Extracting native libraries...".into(),
            percent: 48,
        });
        for (njar, excludes) in pending_natives {
            let Ok(f) = File::open(&njar) else { continue };
            let Ok(mut zip) = zip::ZipArchive::new(f) else { continue };
            for idx in 0..zip.len() {
                let Ok(mut entry) = zip.by_index(idx) else { continue };
                if entry.is_dir() {
                    continue;
                }
                let name = entry.name().to_string();
                if name.contains("..") || excludes.iter().any(|ex| name.starts_with(ex)) {
                    continue;
                }
                let out_path = natives_dir.join(&name);
                if !out_path.exists() {
                    if let Some(parent) = out_path.parent() {
                        let _ = fs::create_dir_all(parent);
                    }
                    if let Ok(mut out) = File::create(&out_path) {
                        let _ = io::copy(&mut entry, &mut out);
                    }
                }
            }
        }
    }

    let assets_dir = minecraft_dir.join("assets");
    let asset_index_id = merged
        .asset_index
        .as_ref()
        .and_then(|v| v["id"].as_str())
        .or(merged.assets.as_deref())
        .unwrap_or("legacy")
        .to_string();
    let index_path = assets_dir.join("indexes").join(format!("{asset_index_id}.json"));
    if !index_path.exists() {
        if let Some(idx_url) = merged.asset_index.as_ref().and_then(|v| v["url"].as_str()) {
            let sha1 = merged
                .asset_index
                .as_ref()
                .and_then(|v| v["sha1"].as_str())
                .unwrap_or("");
            on_progress(ProgressState {
                stage: "assets".into(),
                message: format!("Fetching asset index {asset_index_id}..."),
                percent: 52,
            });
            download_file_verified(idx_url, &index_path, sha1, "", 3).await?;
        }
    }

    let mut effective_assets_root = assets_dir.clone();
    if let Ok(raw_idx) = fs::read_to_string(&index_path) {
        if let Ok(index_json) = serde_json::from_str::<Value>(&raw_idx) {
            let objects = index_json["objects"].as_object().cloned().unwrap_or_default();
            let mut missing = Vec::new();
            for (_name, meta) in &objects {
                let Some(hash) = meta["hash"].as_str() else { continue };
                if hash.len() < 2 {
                    continue;
                }
                let prefix = &hash[0..2];
                let dest = assets_dir.join("objects").join(prefix).join(hash);
                if !dest.exists() {
                    missing.push((
                        format!("https://resources.download.minecraft.net/{prefix}/{hash}"),
                        dest,
                        hash.to_string(),
                    ));
                }
            }

            if !missing.is_empty() {
                let total = missing.len();
                let done = Arc::new(AtomicUsize::new(0));
                on_progress(ProgressState {
                    stage: "assets".into(),
                    message: format!("Downloading {total} game assets..."),
                    percent: 55,
                });
                let p = on_progress.clone();
                run_pool(missing, 16, move |(url, dest, hash)| {
                    let done = done.clone();
                    let p = p.clone();
                    async move {
                        download_file_verified(&url, &dest, &hash, "", 3).await?;
                        let c = done.fetch_add(1, Ordering::Relaxed) + 1;
                        if c % 25 == 0 || c == total {
                            p(ProgressState {
                                stage: "assets".into(),
                                message: format!("Assets {c}/{total}"),
                                percent: 55 + ((c * 40) / total.max(1)) as u8,
                            });
                        }
                        Ok(())
                    }
                })
                .await?;
            }

            let is_virtual = index_json["virtual"].as_bool() == Some(true);
            let map_res = index_json["map_to_resources"].as_bool() == Some(true);
            if is_virtual || map_res {
                let target_root = if map_res {
                    game_dir.join("resources")
                } else {
                    assets_dir.join("virtual").join(&asset_index_id)
                };
                for (name, meta) in &objects {
                    let Some(hash) = meta["hash"].as_str() else { continue };
                    if hash.len() < 2 {
                        continue;
                    }
                    let src = assets_dir.join("objects").join(&hash[0..2]).join(hash);
                    let dest = target_root.join(name);
                    if src.exists() && !dest.exists() {
                        if let Some(parent) = dest.parent() {
                            let _ = fs::create_dir_all(parent);
                        }
                        let _ = fs::copy(&src, &dest);
                    }
                }
                if is_virtual {
                    effective_assets_root = target_root;
                }
            }
        }
    }

    on_progress(ProgressState {
        stage: "ready".into(),
        message: "Files verified".into(),
        percent: 98,
    });
    Ok((merged, classpath, natives_dir, effective_assets_root, asset_index_id))
}

async fn install_meta_loader_profile(
    minecraft_dir: &Path,
    mc_version: &str,
    loader_label: &str,
    meta_base: &str,
    loader_list_url: &str,
    loader_ver: &str,
    id_prefix: &str,
    on_progress: &(dyn Fn(ProgressState) + Send + Sync),
) -> Result<String, String> {
    let client = http_client();
    let ver = if !loader_ver.is_empty() {
        loader_ver.to_string()
    } else {
        let arr: Vec<Value> = client
            .get(loader_list_url)
            .send()
            .await
            .map_err(|e| format!("{loader_label} versions error: {e}"))?
            .error_for_status()
            .map_err(|e| e.to_string())?
            .json()
            .await
            .map_err(|e| e.to_string())?;
        arr.iter()
            .find(|l| l["stable"].as_bool() == Some(true) || !l["version"].as_str().unwrap_or("").contains("beta"))
            .or_else(|| arr.first())
            .and_then(|l| l["version"].as_str())
            .map(ToString::to_string)
            .ok_or_else(|| format!("No {loader_label} version found"))?
    };

    on_progress(ProgressState {
        stage: "manifest".into(),
        message: format!("Fetching {loader_label} {ver}..."),
        percent: 4,
    });

    let prof_url = format!(
        "{meta_base}/versions/loader/{}/{}/profile/json",
        urlencoding::encode(mc_version),
        urlencoding::encode(&ver)
    );
    let prof_json: Value = client
        .get(&prof_url)
        .send()
        .await
        .map_err(|e| format!("{loader_label} profile error: {e}"))?
        .error_for_status()
        .map_err(|e| format!("{loader_label} profile unavailable for {mc_version}: {e}"))?
        .json()
        .await
        .map_err(|e| e.to_string())?;

    let final_id = prof_json["id"]
        .as_str()
        .map(ToString::to_string)
        .unwrap_or_else(|| format!("{id_prefix}-{ver}-{mc_version}"));
    let json_path = minecraft_dir.join("versions").join(&final_id).join(format!("{final_id}.json"));
    let pretty = serde_json::to_vec_pretty(&prof_json).map_err(|e| e.to_string())?;
    atomic_write(&json_path, &pretty)?;
    Ok(final_id)
}

pub async fn install_remote_version(
    minecraft_dir: &Path,
    version_id: &str,
    version_url: &str,
    loader_type: &str,
    loader_version: &str,
    on_progress: Arc<dyn Fn(ProgressState) + Send + Sync>,
) -> Result<String, String> {
    let eff = loader_type.to_lowercase();
    if eff == "neoforge" || eff == "forge" {
        if loader_version.is_empty() {
            return Err(format!("No compatible {eff} build supplied for {version_id}."));
        }
        return ensure_minecraft_and_loader(minecraft_dir, version_id, &eff, loader_version, on_progress).await;
    }

    on_progress(ProgressState {
        stage: "manifest".into(),
        message: format!("Fetching {version_id} metadata..."),
        percent: 2,
    });
    let v_json: Value = http_client()
        .get(version_url)
        .send()
        .await
        .map_err(|e| format!("Failed fetching version JSON for {version_id}: {e}"))?
        .error_for_status()
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;

    let v_path = minecraft_dir
        .join("versions")
        .join(version_id)
        .join(format!("{version_id}.json"));
    atomic_write(&v_path, &serde_json::to_vec_pretty(&v_json).map_err(|e| e.to_string())?)?;

    let final_id = if eff == "fabric" {
        install_meta_loader_profile(
            minecraft_dir,
            version_id,
            "Fabric",
            "https://meta.fabricmc.net/v2",
            FABRIC_LOADER_URL,
            loader_version,
            "fabric-loader",
            on_progress.as_ref(),
        )
        .await?
    } else if eff == "quilt" {
        install_meta_loader_profile(
            minecraft_dir,
            version_id,
            "Quilt",
            "https://meta.quiltmc.org/v3",
            QUILT_LOADER_URL,
            loader_version,
            "quilt-loader",
            on_progress.as_ref(),
        )
        .await?
    } else {
        version_id.to_string()
    };

    ensure_version_files(minecraft_dir, &final_id, minecraft_dir, on_progress.clone()).await?;
    on_progress(ProgressState {
        stage: "complete".into(),
        message: format!("Installed {final_id}"),
        percent: 100,
    });
    Ok(final_id)
}

pub async fn ensure_minecraft_and_loader(
    minecraft_dir: &Path,
    mc_version: &str,
    loader_type: &str,
    loader_version: &str,
    on_progress: Arc<dyn Fn(ProgressState) + Send + Sync>,
) -> Result<String, String> {
    let empty_map = HashMap::new();
    let empty_pt = HashMap::new();
    let installed = list_installed_versions(minecraft_dir, &empty_map, &empty_pt);

    let ensure_base_vanilla = || async {
        if installed.iter().any(|v| v.id == mc_version) {
            return Ok::<(), String>(());
        }
        let remote = fetch_remote_versions().await?;
        let target = remote
            .versions
            .iter()
            .find(|v| v.id == mc_version)
            .ok_or_else(|| format!("Minecraft {mc_version} not found in Mojang manifest."))?;
        Box::pin(install_remote_version(
            minecraft_dir,
            mc_version,
            &target.url,
            "vanilla",
            "",
            on_progress.clone(),
        ))
        .await?;
        Ok(())
    };

    if loader_type == "fabric" && !loader_version.is_empty() {
        let expected = format!("fabric-loader-{loader_version}-{mc_version}");
        if installed.iter().any(|v| v.id == expected) {
            return Ok(expected);
        }
        let remote = fetch_remote_versions().await?;
        let target = remote
            .versions
            .iter()
            .find(|v| v.id == mc_version)
            .ok_or_else(|| format!("Minecraft {mc_version} not found in Mojang manifest."))?;
        return Box::pin(install_remote_version(
            minecraft_dir,
            mc_version,
            &target.url,
            "fabric",
            loader_version,
            on_progress,
        ))
        .await;
    }

    if loader_type == "neoforge" && !loader_version.is_empty() {
        let expected = format!("neoforge-{loader_version}");
        if installed.iter().any(|v| v.id == expected) {
            return Ok(expected);
        }
        ensure_base_vanilla().await?;
        let prof_file = minecraft_dir.join("launcher_profiles.json");
        if !prof_file.exists() {
            let _ = atomic_write(&prof_file, br#"{"profiles":{}}"#);
        }

        let installer_url = format!(
            "https://maven.neoforged.net/releases/net/neoforged/neoforge/{loader_version}/neoforge-{loader_version}-installer.jar"
        );
        let installer_path = std::env::temp_dir().join(format!("neoforge-{loader_version}-installer.jar"));
        on_progress(ProgressState {
            stage: "loader".into(),
            message: format!("Downloading NeoForge {loader_version}..."),
            percent: 35,
        });
        download_file_verified(&installer_url, &installer_path, "", "", 3).await?;

        let runtimes = scan_java_runtimes(minecraft_dir, &[]);
        let java_exe = select_java_for_requirement(&runtimes, 21, "")
            .map(|r| r.path.clone())
            .unwrap_or_else(|| "java".to_string());
        on_progress(ProgressState {
            stage: "loader".into(),
            message: format!("Running NeoForge {loader_version} installer..."),
            percent: 55,
        });

        let mut cmd = Command::new(&java_exe);
        cmd.arg("-jar")
            .arg(&installer_path)
            .arg("--installClient")
            .arg(minecraft_dir);
        #[cfg(windows)]
        cmd.creation_flags(crate::util::CREATE_NO_WINDOW);
        let out = cmd.output().map_err(|e| format!("Failed launching NeoForge installer: {e}"))?;
        let _ = fs::remove_file(&installer_path);
        if !out.status.success() {
            return Err(format!(
                "NeoForge installer failed: {}",
                String::from_utf8_lossy(&out.stderr)
            ));
        }
        return Ok(expected);
    }

    if loader_type == "forge" && !loader_version.is_empty() {
        if let Some(m) = installed
            .iter()
            .find(|v| v.mc_version == mc_version && v.kind == "forge" && v.id.contains(loader_version))
        {
            return Ok(m.id.clone());
        }
        ensure_base_vanilla().await?;
        let prof_file = minecraft_dir.join("launcher_profiles.json");
        if !prof_file.exists() {
            let _ = atomic_write(&prof_file, br#"{"profiles":{}}"#);
        }

        let forge_ver = format!("{mc_version}-{loader_version}");
        let installer_url = format!(
            "https://maven.minecraftforge.net/net/minecraftforge/forge/{forge_ver}/forge-{forge_ver}-installer.jar"
        );
        let installer_path = std::env::temp_dir().join(format!("forge-{forge_ver}-installer.jar"));
        on_progress(ProgressState {
            stage: "loader".into(),
            message: format!("Downloading Forge {forge_ver}..."),
            percent: 35,
        });
        download_file_verified(&installer_url, &installer_path, "", "", 3).await?;

        let runtimes = scan_java_runtimes(minecraft_dir, &[]);
        let java_exe = select_java_for_requirement(&runtimes, 17, "")
            .map(|r| r.path.clone())
            .unwrap_or_else(|| "java".to_string());
        on_progress(ProgressState {
            stage: "loader".into(),
            message: format!("Running Forge {forge_ver} installer..."),
            percent: 55,
        });

        let mut cmd = Command::new(&java_exe);
        cmd.arg("-jar")
            .arg(&installer_path)
            .arg("--installClient")
            .arg(minecraft_dir);
        #[cfg(windows)]
        cmd.creation_flags(crate::util::CREATE_NO_WINDOW);
        let out = cmd.output().map_err(|e| format!("Failed launching Forge installer: {e}"))?;
        let _ = fs::remove_file(&installer_path);
        if !out.status.success() {
            return Err(format!(
                "Forge installer failed: {}",
                String::from_utf8_lossy(&out.stderr)
            ));
        }

        let after = list_installed_versions(minecraft_dir, &empty_map, &empty_pt);
        let created = after
            .into_iter()
            .find(|v| v.mc_version == mc_version && v.kind == "forge" && v.id.contains(loader_version))
            .ok_or_else(|| format!("Forge {forge_ver} finished installing, but version profile was not found."))?;
        return Ok(created.id);
    }

    if installed.iter().any(|v| v.id == mc_version) {
        return Ok(mc_version.to_string());
    }
    let remote = fetch_remote_versions().await?;
    let target = remote
        .versions
        .iter()
        .find(|v| v.id == mc_version)
        .ok_or_else(|| format!("Minecraft {mc_version} not found in Mojang manifest."))?;
    Box::pin(install_remote_version(
        minecraft_dir,
        mc_version,
        &target.url,
        "vanilla",
        "",
        on_progress,
    ))
    .await
}

fn replace_vars(input: &str, vars: &HashMap<&str, String>) -> String {
    let mut out = input.to_string();
    for (k, v) in vars {
        let token = format!("${{{k}}}");
        if out.contains(&token) {
            out = out.replace(&token, v);
        }
    }
    out
}

fn collect_arg_values(
    list: &[Value],
    features: &HashMap<&str, bool>,
    vars: &HashMap<&str, String>,
) -> Vec<String> {
    let mut out = Vec::new();
    for item in list {
        if let Some(s) = item.as_str() {
            out.push(replace_vars(s, vars));
        } else if item.is_object() {
            if rules_match(item["rules"].as_array(), features) {
                if let Some(s) = item["value"].as_str() {
                    out.push(replace_vars(s, vars));
                } else if let Some(arr) = item["value"].as_array() {
                    for v in arr {
                        if let Some(s) = v.as_str() {
                            out.push(replace_vars(s, vars));
                        }
                    }
                }
            }
        }
    }
    out
}

#[derive(Debug)]
pub enum GameEvent {
    Progress(ProgressState),
    Log(String),
    Started(u32),
    Exited(Option<i32>, PathBuf, u64),
    Failed(String),
}

pub async fn launch_minecraft_task(
    version: InstalledVersion,
    instance: Option<Instance>,
    config: LauncherConfig,
    auth_session: Option<FreshAuthSession>,
    quick_play: Option<(String, String)>, // ("world"|"server", value)
    tx: mpsc::UnboundedSender<GameEvent>,
) {
    let started_at_ms = chrono::Utc::now().timestamp_millis().max(0) as u64;
    let tx_prog = tx.clone();
    let on_progress: Arc<dyn Fn(ProgressState) + Send + Sync> = Arc::new(move |p| {
        let _ = tx_prog.send(GameEvent::Progress(p));
    });

    let result: Result<(tokio::process::Child, PathBuf), String> = async {
        let override_cfg = config.profile_overrides.get(&version.id);
        let ram_mb = instance
            .as_ref()
            .and_then(|i| i.ram_mb)
            .or_else(|| override_cfg.and_then(|o| o.ram_mb))
            .unwrap_or(config.ram_mb.max(512));

        let active_acc = config
            .accounts
            .iter()
            .find(|a| a.id == config.active_account_id)
            .or_else(|| config.accounts.first());
        let username = auth_session
            .as_ref()
            .map(|s| s.name.clone())
            .or_else(|| active_acc.map(|a| a.name.clone()))
            .unwrap_or_else(|| "Player".into());
        let is_msa = auth_session.is_some();

        let custom_jvm_raw = instance
            .as_ref()
            .map(|i| i.jvm_args.as_str())
            .filter(|s| !s.is_empty())
            .or_else(|| override_cfg.map(|o| o.jvm_args.as_str()).filter(|s| !s.is_empty()))
            .unwrap_or(config.custom_jvm_args.as_str());
        let custom_jvm_args = split_command_args(custom_jvm_raw);

        let minecraft_dir = PathBuf::from(&config.minecraft_dir);
        let game_dir = instance
            .as_ref()
            .map(|i| PathBuf::from(&i.game_dir))
            .or_else(|| override_cfg.filter(|o| !o.game_dir.is_empty()).map(|o| PathBuf::from(&o.game_dir)))
            .unwrap_or_else(|| minecraft_dir.clone());
        fs::create_dir_all(&game_dir).map_err(|e| e.to_string())?;

        on_progress(ProgressState {
            stage: "java".into(),
            message: "Checking Java runtime...".into(),
            percent: 2,
        });

        let preferred_java = instance
            .as_ref()
            .map(|i| i.java_path.as_str())
            .filter(|s| !s.is_empty())
            .or_else(|| override_cfg.map(|o| o.java_path.as_str()).filter(|s| !s.is_empty()))
            .unwrap_or("");
        let runtimes = scan_java_runtimes(&minecraft_dir, &config.custom_java_paths);
        let java_found = if let Some(r) = select_java_for_requirement(&runtimes, version.required_java, preferred_java) {
            r.clone()
        } else {
            let comp = component_for_major(version.required_java);
            let _ = tx.send(GameEvent::Log(format!(
                "[GLaunch] Missing Java {}; installing Mojang runtime ({comp})...",
                version.required_java
            )));
            let p_clone = on_progress.clone();
            install_mojang_java_runtime(&minecraft_dir, comp, move |p| p_clone(p)).await?
        };

        let _ = tx.send(GameEvent::Log(format!(
            "[GLaunch] Using Java {} ({})",
            java_found.raw_version, java_found.path
        )));

        let (merged, classpath, natives_dir, assets_dir, asset_index_id) =
            ensure_version_files(&minecraft_dir, &version.id, &game_dir, on_progress.clone()).await?;

        let uuid = auth_session
            .as_ref()
            .map(|s| s.uuid.clone())
            .unwrap_or_else(|| offline_uuid(&username));
        let token = auth_session
            .as_ref()
            .map(|s| s.mc_access_token.clone())
            .unwrap_or_else(|| "0".into());
        let xuid = auth_session
            .as_ref()
            .map(|s| s.xuid.clone())
            .unwrap_or_else(|| "0".into());

        let qp_world = quick_play.as_ref().filter(|(k, _)| k == "world").map(|(_, v)| v.clone()).unwrap_or_default();
        let qp_server = quick_play.as_ref().filter(|(k, _)| k == "server").map(|(_, v)| v.clone()).unwrap_or_default();

        let mut features = HashMap::new();
        features.insert("is_demo_user", false);
        features.insert("has_custom_resolution", config.use_custom_resolution && config.custom_width > 0 && config.custom_height > 0);
        features.insert("has_quick_plays_support", false);
        features.insert("is_quick_play_singleplayer", !qp_world.is_empty());
        features.insert("is_quick_play_multiplayer", !qp_server.is_empty());
        features.insert("is_quick_play_realms", false);

        let cp_str = classpath
            .iter()
            .map(|p| p.to_string_lossy().to_string())
            .collect::<Vec<_>>()
            .join(";");

        let mut vars = HashMap::new();
        vars.insert("auth_player_name", username.clone());
        vars.insert("version_name", version.id.clone());
        vars.insert("game_directory", game_dir.to_string_lossy().to_string());
        vars.insert("assets_root", assets_dir.to_string_lossy().to_string());
        vars.insert("assets_index_name", asset_index_id);
        vars.insert("auth_uuid", uuid);
        vars.insert("auth_access_token", token);
        vars.insert("clientid", "0".into());
        vars.insert("auth_xuid", xuid);
        vars.insert("user_properties", "{}".into());
        vars.insert("user_type", if is_msa { "msa".into() } else { "legacy".into() });
        vars.insert("version_type", merged.kind_type.clone());
        vars.insert("natives_directory", natives_dir.to_string_lossy().to_string());
        vars.insert("launcher_name", "GLaunch".into());
        vars.insert("launcher_version", APP_VERSION.to_string());
        vars.insert("classpath", cp_str.clone());
        vars.insert("resolution_width", config.custom_width.to_string());
        vars.insert("resolution_height", config.custom_height.to_string());
        vars.insert("quickPlaySingleplayer", qp_world);
        vars.insert("quickPlayMultiplayer", qp_server.clone());

        let mut jvm_args = vec![format!("-Xmx{ram_mb}M"), format!("-Xms{}M", ram_mb.min(512))];
        if config.jvm_preset == "g1gc" {
            jvm_args.push("-XX:+UseG1GC".into());
            jvm_args.push("-XX:+ParallelRefProcEnabled".into());
            jvm_args.push("-XX:MaxGCPauseMillis=200".into());
        }
        jvm_args.extend(custom_jvm_args);

        if !merged.jvm_args.is_empty() {
            jvm_args.extend(collect_arg_values(&merged.jvm_args, &features, &vars));
        } else {
            jvm_args.push(format!("-Djava.library.path={}", natives_dir.display()));
            jvm_args.push("-Dminecraft.launcher.brand=GLaunch".into());
            jvm_args.push(format!("-Dminecraft.launcher.version={APP_VERSION}"));
            jvm_args.push("-cp".into());
            jvm_args.push(cp_str);
        }

        let mut game_args = Vec::new();
        if let Some(mc_args) = &merged.minecraft_arguments {
            game_args = split_command_args(&replace_vars(mc_args, &vars));
            if features["has_custom_resolution"] {
                game_args.push("--width".into());
                game_args.push(config.custom_width.to_string());
                game_args.push("--height".into());
                game_args.push(config.custom_height.to_string());
            }
            if !qp_server.is_empty() {
                let mut parts = qp_server.splitn(2, ':');
                if let Some(h) = parts.next().filter(|s| !s.is_empty()) {
                    game_args.push("--server".into());
                    game_args.push(h.into());
                }
                if let Some(p) = parts.next().filter(|s| !s.is_empty()) {
                    game_args.push("--port".into());
                    game_args.push(p.into());
                }
            }
        } else if !merged.game_args.is_empty() {
            game_args = collect_arg_values(&merged.game_args, &features, &vars);
        }

        let mut final_args = jvm_args;
        final_args.push(merged.main_class.clone());
        final_args.extend(game_args);

        on_progress(ProgressState {
            stage: "launch".into(),
            message: format!("Launching {}...", version.id),
            percent: 100,
        });
        let _ = tx.send(GameEvent::Log(format!(
            "[GLaunch] Launching {} ({}) as {} ({ram_mb} MB)",
            version.id, merged.main_class, username
        )));

        let mut cmd = TokioCommand::new(&java_found.path);
        cmd.args(&final_args)
            .current_dir(&game_dir)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        let child = cmd.spawn().map_err(|e| format!("Failed starting Java process: {e}"))?;
        Ok((child, game_dir))
    }
    .await;

    match result {
        Err(e) => {
            let _ = tx.send(GameEvent::Log(format!("[ERROR] {e}")));
            let _ = tx.send(GameEvent::Failed(e));
        }
        Ok((mut child, game_dir)) => {
            if let Some(pid) = child.id() {
                let _ = tx.send(GameEvent::Started(pid));
            }
            if let Some(stdout) = child.stdout.take() {
                let tx_out = tx.clone();
                tokio::spawn(async move {
                    let mut lines = BufReader::new(stdout).lines();
                    while let Ok(Some(line)) = lines.next_line().await {
                        if !line.trim().is_empty() {
                            let _ = tx_out.send(GameEvent::Log(line));
                        }
                    }
                });
            }
            if let Some(stderr) = child.stderr.take() {
                let tx_err = tx.clone();
                tokio::spawn(async move {
                    let mut lines = BufReader::new(stderr).lines();
                    while let Ok(Some(line)) = lines.next_line().await {
                        if !line.trim().is_empty() {
                            let _ = tx_err.send(GameEvent::Log(format!("[STDERR] {line}")));
                        }
                    }
                });
            }
            let code = child.wait().await.ok().and_then(|s| s.code());
            let _ = tx.send(GameEvent::Exited(code, game_dir, started_at_ms));
        }
    }
}

use crate::models::{JavaRuntime, ProgressState};
use crate::util::{download_file_verified, http_client, run_pool, sha1_file};
use serde_json::Value;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

const MOJANG_JAVA_MANIFEST_URL: &str =
    "https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json";

pub fn component_for_major(major: u32) -> &'static str {
    match major {
        8 => "jre-legacy",
        16 => "java-runtime-alpha",
        17 => "java-runtime-gamma",
        25 => "java-runtime-epsilon",
        _ => "java-runtime-delta",
    }
}

pub fn parse_java_version(output: &str) -> (String, u32, String, String) {
    let raw_version = regex::Regex::new(r#"version\s+"([^"]+)""#)
        .ok()
        .and_then(|r| r.captures(output))
        .and_then(|c| c.get(1))
        .map(|m| m.as_str().to_string())
        .unwrap_or_default();

    let major = if let Some(rest) = raw_version.strip_prefix("1.") {
        rest.split('.').next().and_then(|s| s.parse::<u32>().ok()).unwrap_or(0)
    } else if !raw_version.is_empty() {
        raw_version
            .split(|c: char| !c.is_ascii_digit())
            .next()
            .and_then(|s| s.parse::<u32>().ok())
            .unwrap_or(0)
    } else {
        0
    };

    let lower = output.to_lowercase();
    let arch = if lower.contains("64-bit") || lower.contains("amd64") || lower.contains("x86_64") {
        "x64".to_string()
    } else {
        "x86".to_string()
    };

    let vendor = if lower.contains("temurin") {
        "Eclipse Temurin"
    } else if lower.contains("java(tm)") {
        "Oracle HotSpot"
    } else if lower.contains("zulu") {
        "Azul Zulu"
    } else if lower.contains("microsoft") {
        "Microsoft OpenJDK"
    } else if lower.contains("corretto") {
        "Amazon Corretto"
    } else {
        "OpenJDK"
    }
    .to_string();

    (raw_version, major, arch, vendor)
}

pub fn probe_java_executable(java_exe: &Path) -> Option<JavaRuntime> {
    if !java_exe.exists() {
        return None;
    }
    let canonical = fs::canonicalize(java_exe).unwrap_or_else(|_| java_exe.to_path_buf());
    let path_str = canonical.to_string_lossy().trim_start_matches(r"\\?\").to_string();

    let mut cmd = Command::new(&path_str);
    cmd.arg("-version");
    #[cfg(windows)]
    cmd.creation_flags(crate::util::CREATE_NO_WINDOW);

    let out = cmd.output().ok()?;
    let combined = format!(
        "{}\n{}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    );
    let (raw_version, major, arch, vendor) = parse_java_version(&combined);
    if major == 0 {
        return None;
    }
    Some(JavaRuntime {
        path: path_str,
        raw_version,
        major,
        arch,
        vendor,
    })
}

pub fn collect_java_candidates(minecraft_dir: &Path, custom_paths: &[String]) -> Vec<PathBuf> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    let mut add = |p: PathBuf| {
        if p.exists() {
            let key = p.to_string_lossy().to_lowercase();
            if seen.insert(key) {
                out.push(p);
            }
        }
    };

    for p in custom_paths {
        add(PathBuf::from(p));
    }
    if let Some(jh) = std::env::var_os("JAVA_HOME") {
        add(PathBuf::from(jh).join("bin").join("java.exe"));
    }

    for root in [
        minecraft_dir.join("runtime"),
        PathBuf::from(r"C:\Program Files (x86)\Minecraft Launcher\runtime"),
    ] {
        if let Ok(entries) = fs::read_dir(&root) {
            for entry in entries.flatten() {
                if !entry.file_type().map(|t| t.is_dir()).unwrap_or(false) {
                    continue;
                }
                let comp = entry.path();
                let name = entry.file_name();
                add(comp.join("windows-x64").join("bin").join("java.exe"));
                add(comp.join("windows-x64").join(&name).join("bin").join("java.exe"));
                add(comp.join("windows-x86").join("bin").join("java.exe"));
                add(comp.join("bin").join("java.exe"));
            }
        }
    }

    for root in [
        r"C:\Program Files\Eclipse Adoptium",
        r"C:\Program Files\Java",
        r"C:\Program Files\Microsoft",
        r"C:\Program Files\Zulu",
        r"C:\Program Files\Amazon Corretto",
        r"C:\Program Files\BellSoft",
        r"C:\Program Files\Semeru",
    ] {
        if let Ok(entries) = fs::read_dir(root) {
            for entry in entries.flatten() {
                if entry.file_type().map(|t| t.is_dir()).unwrap_or(false) {
                    add(entry.path().join("bin").join("java.exe"));
                }
            }
        }
    }

    if let Some(path_env) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path_env) {
            add(dir.join("java.exe"));
        }
    }

    out
}

pub fn scan_java_runtimes(minecraft_dir: &Path, custom_paths: &[String]) -> Vec<JavaRuntime> {
    let candidates = collect_java_candidates(minecraft_dir, custom_paths);
    let mut runtimes: Vec<JavaRuntime> = candidates
        .into_iter()
        .filter_map(|p| probe_java_executable(&p))
        .collect();
    runtimes.sort_by(|a, b| {
        b.major
            .cmp(&a.major)
            .then_with(|| (b.arch == "x64").cmp(&(a.arch == "x64")))
    });
    runtimes
}

pub fn select_java_for_requirement<'a>(
    runtimes: &'a [JavaRuntime],
    required_major: u32,
    preferred_path: &str,
) -> Option<&'a JavaRuntime> {
    if !preferred_path.trim().is_empty() {
        let pref = PathBuf::from(preferred_path);
        if let Some(exact) = runtimes.iter().find(|r| Path::new(&r.path) == pref.as_path()) {
            return Some(exact);
        }
    }

    let x64: Vec<&JavaRuntime> = runtimes.iter().filter(|r| r.arch == "x64").collect();
    let pool: Vec<&JavaRuntime> = if x64.is_empty() {
        runtimes.iter().collect()
    } else {
        x64
    };

    if let Some(exact) = pool.iter().copied().find(|r| r.major == required_major) {
        return Some(exact);
    }

    if required_major == 8 {
        return None;
    }
    if required_major == 17 {
        return pool.into_iter().find(|r| (17..=21).contains(&r.major));
    }
    if required_major >= 21 {
        return pool.into_iter().find(|r| r.major >= required_major);
    }
    None
}

pub async fn install_mojang_java_runtime<F>(
    minecraft_dir: &Path,
    component: &str,
    on_progress: F,
) -> Result<JavaRuntime, String>
where
    F: Fn(ProgressState) + Send + Sync + 'static,
{
    let progress = Arc::new(on_progress);
    progress(ProgressState {
        stage: "java".into(),
        message: format!("Fetching Java runtime manifest ({component})..."),
        percent: 2,
    });

    let client = http_client();
    let manifest: Value = client
        .get(MOJANG_JAVA_MANIFEST_URL)
        .send()
        .await
        .map_err(|e| format!("Mojang Java manifest error: {e}"))?
        .error_for_status()
        .map_err(|e| format!("Mojang Java manifest HTTP error: {e}"))?
        .json()
        .await
        .map_err(|e| format!("Mojang Java manifest parse error: {e}"))?;

    let list_url = manifest["windows-x64"][component]
        .as_array()
        .and_then(|arr| arr.first())
        .and_then(|item| item["manifest"]["url"].as_str())
        .ok_or_else(|| format!("Mojang runtime component \"{component}\" unavailable for windows-x64"))?;

    let files_json: Value = client
        .get(list_url)
        .send()
        .await
        .map_err(|e| format!("Runtime file list error: {e}"))?
        .error_for_status()
        .map_err(|e| format!("Runtime file list HTTP error: {e}"))?
        .json()
        .await
        .map_err(|e| format!("Runtime file list parse error: {e}"))?;

    let files_map = files_json["files"]
        .as_object()
        .ok_or_else(|| "Malformed Mojang Java files object".to_string())?;

    let target_base = minecraft_dir
        .join("runtime")
        .join(component)
        .join("windows-x64")
        .join(component);
    fs::create_dir_all(&target_base).map_err(|e| e.to_string())?;

    let mut file_tasks = Vec::new();
    for (rel, meta) in files_map {
        match meta["type"].as_str() {
            Some("directory") => {
                let _ = fs::create_dir_all(target_base.join(rel));
            }
            Some("file") => {
                if let Some(url) = meta["downloads"]["raw"]["url"].as_str() {
                    let sha1 = meta["downloads"]["raw"]["sha1"].as_str().unwrap_or("").to_string();
                    file_tasks.push((rel.clone(), url.to_string(), sha1));
                }
            }
            _ => {}
        }
    }

    let total = file_tasks.len().max(1);
    let completed = Arc::new(AtomicUsize::new(0));
    let comp_name = component.to_string();
    let base_clone = target_base.clone();
    let prog_clone = progress.clone();

    run_pool(file_tasks, 12, move |(rel, url, sha1)| {
        let base = base_clone.clone();
        let done_counter = completed.clone();
        let p = prog_clone.clone();
        let cname = comp_name.clone();
        async move {
            let dest = base.join(&rel);
            let valid = dest.exists()
                && !sha1.is_empty()
                && sha1_file(&dest)
                    .map(|h| h.eq_ignore_ascii_case(&sha1))
                    .unwrap_or(false);
            if !valid {
                download_file_verified(&url, &dest, &sha1, "", 3).await?;
            }
            let c = done_counter.fetch_add(1, Ordering::Relaxed) + 1;
            if c % 15 == 0 || c == total {
                let pct = ((c * 100) / total).min(100) as u8;
                p(ProgressState {
                    stage: "java".into(),
                    message: format!("Installing {cname} ({c}/{total})"),
                    percent: pct,
                });
            }
            Ok(())
        }
    })
    .await?;

    let java_exe = target_base.join("bin").join("java.exe");
    probe_java_executable(&java_exe)
        .ok_or_else(|| format!("Installed runtime at {} did not respond to -version", java_exe.display()))
}

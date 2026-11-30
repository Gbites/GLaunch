use crate::models::{AppUpdateAsset, AppUpdateInfo, ProgressState, APP_VERSION};
use crate::util::http_client;
use futures_util::StreamExt;
use serde_json::Value;
use std::fs::{self, File};
use std::io::Write;
use std::path::PathBuf;
use std::process::Command;

fn cmp_semver(a: &str, b: &str) -> i32 {
    let parse = |s: &str| -> [u32; 3] {
        let clean = s.trim().trim_start_matches(['v', 'V']);
        let mut out = [0u32; 3];
        for (i, part) in clean.split('.').take(3).enumerate() {
            let digits: String = part.chars().take_while(|c| c.is_ascii_digit()).collect();
            out[i] = digits.parse().unwrap_or(0);
        }
        out
    };
    let pa = parse(a);
    let pb = parse(b);
    for i in 0..3 {
        if pa[i] != pb[i] {
            return if pa[i] > pb[i] { 1 } else { -1 };
        }
    }
    0
}

pub async fn check_app_update() -> AppUpdateInfo {
    let current = APP_VERSION.to_string();
    let fallback = |err: &str| AppUpdateInfo {
        current_version: current.clone(),
        latest_version: current.clone(),
        has_update: false,
        up_to_date: false,
        release_url: "https://github.com/Gbites/GLaunch/releases".into(),
        is_portable: false,
        asset: None,
        error: Some(err.into()),
    };

    let Ok(resp) = http_client()
        .get("https://api.github.com/repos/Gbites/GLaunch/releases/latest")
        .send()
        .await
    else {
        return fallback("Offline");
    };
    if !resp.status().is_success() {
        return fallback(&format!("HTTP {}", resp.status()));
    }
    let Ok(rel) = resp.json::<Value>().await else {
        return fallback("Malformed release payload");
    };

    let tag = rel["tag_name"]
        .as_str()
        .unwrap_or("")
        .trim()
        .trim_start_matches(['v', 'V'])
        .to_string();
    let has_update = !tag.is_empty() && cmp_semver(&tag, &current) > 0;

    let assets = rel["assets"].as_array().cloned().unwrap_or_default();
    let preferred = assets
        .iter()
        .find(|a| a["name"].as_str().unwrap_or("").to_lowercase().contains("setup.exe"))
        .or_else(|| {
            assets
                .iter()
                .find(|a| a["name"].as_str().unwrap_or("").to_lowercase().ends_with(".exe"))
        });

    let asset = preferred.and_then(|a| {
        Some(AppUpdateAsset {
            name: a["name"].as_str()?.to_string(),
            url: a["browser_download_url"].as_str()?.to_string(),
            size: a["size"].as_u64().unwrap_or(0),
        })
    });

    AppUpdateInfo {
        current_version: current.clone(),
        latest_version: if tag.is_empty() { current } else { tag },
        has_update,
        up_to_date: !has_update,
        release_url: rel["html_url"]
            .as_str()
            .unwrap_or("https://github.com/Gbites/GLaunch/releases")
            .to_string(),
        is_portable: false,
        asset,
        error: None,
    }
}

pub async fn download_and_install_update(
    asset: &AppUpdateAsset,
    on_progress: &(dyn Fn(Option<ProgressState>) + Send + Sync),
) -> Result<PathBuf, String> {
    let parsed = reqwest::Url::parse(&asset.url).map_err(|_| "Invalid update URL".to_string())?;
    let host = parsed.host_str().unwrap_or("");
    let allowed = matches!(
        host,
        "github.com" | "objects.githubusercontent.com" | "release-assets.githubusercontent.com"
    );
    if parsed.scheme() != "https" || !allowed {
        return Err("Untrusted update host.".into());
    }

    let safe_name: String = PathBuf::from(&asset.name)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("GLaunch-Setup.exe")
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '.' || c == '_' || c == '-' { c } else { '_' })
        .collect();
    if !safe_name.to_lowercase().ends_with(".exe") {
        return Err("Update package must be a Windows .exe installer.".into());
    }

    let dest = std::env::temp_dir().join(&safe_name);
    let tmp = std::env::temp_dir().join(format!("{safe_name}.{}.part", chrono::Utc::now().timestamp_millis()));

    on_progress(Some(ProgressState {
        stage: "update".into(),
        message: "Connecting to GitHub Releases...".into(),
        percent: 2,
    }));

    let resp = http_client()
        .get(&asset.url)
        .send()
        .await
        .map_err(|e| {
            on_progress(None);
            format!("Update download error: {e}")
        })?;
    if !resp.status().is_success() {
        on_progress(None);
        return Err(format!("Update download failed (HTTP {})", resp.status()));
    }

    let total_bytes = resp.content_length().unwrap_or(0);
    let mut downloaded: u64 = 0;
    let mut last_emit = std::time::Instant::now();
    let mut out = File::create(&tmp).map_err(|e| e.to_string())?;
    let mut stream = resp.bytes_stream();

    while let Some(chunk) = stream.next().await {
        let chunk = match chunk {
            Ok(c) => c,
            Err(e) => {
                let _ = fs::remove_file(&tmp);
                on_progress(None);
                return Err(format!("Stream error: {e}"));
            }
        };
        if let Err(e) = out.write_all(&chunk) {
            let _ = fs::remove_file(&tmp);
            on_progress(None);
            return Err(format!("Write error: {e}"));
        }
        downloaded += chunk.len() as u64;
        if last_emit.elapsed().as_millis() >= 120 {
            last_emit = std::time::Instant::now();
            let pct = if total_bytes > 0 {
                ((downloaded * 100) / total_bytes).min(99) as u8
            } else {
                50
            };
            let mb_done = downloaded as f64 / (1024.0 * 1024.0);
            let total_lbl = if total_bytes > 0 {
                format!(" / {:.1} MB", total_bytes as f64 / (1024.0 * 1024.0))
            } else {
                " MB".to_string()
            };
            on_progress(Some(ProgressState {
                stage: "update".into(),
                message: format!("Downloading {safe_name} ({mb_done:.1}{total_lbl})..."),
                percent: pct,
            }));
        }
    }
    drop(out);

    if downloaded < 128 * 1024 {
        let _ = fs::remove_file(&tmp);
        on_progress(None);
        return Err("Downloaded update file looks incomplete.".into());
    }
    if dest.exists() {
        let _ = fs::remove_file(&dest);
    }
    fs::rename(&tmp, &dest).map_err(|e| e.to_string())?;
    on_progress(Some(ProgressState {
        stage: "update".into(),
        message: format!("Launching {safe_name}..."),
        percent: 100,
    }));

    if safe_name.to_lowercase().contains("portable") {
        if let Some(dir) = dest.parent() {
            let _ = open::that(dir);
        }
    } else {
        let _ = Command::new(&dest).spawn();
    }
    Ok(dest)
}

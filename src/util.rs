use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use futures_util::StreamExt;
use sha1::{Digest as _, Sha1};
use sha2::Sha512;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Arc;
use tokio::sync::Semaphore;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub fn http_client() -> reqwest::Client {
    static CLIENT: std::sync::OnceLock<reqwest::Client> = std::sync::OnceLock::new();
    CLIENT
        .get_or_init(|| {
            reqwest::Client::builder()
                .user_agent(format!("GLaunch/{} (pure-rust-launcher)", crate::models::APP_VERSION))
                .timeout(std::time::Duration::from_secs(60))
                .build()
                .unwrap_or_else(|_| reqwest::Client::new())
        })
        .clone()
}

pub fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed creating {}: {e}", parent.display()))?;
    }
    let tmp = path.with_extension(format!("tmp.{}", std::process::id()));
    fs::write(&tmp, bytes).map_err(|e| format!("Failed writing temp file: {e}"))?;
    if path.exists() {
        let _ = fs::remove_file(path);
    }
    fs::rename(&tmp, path).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("Failed finalizing {}: {e}", path.display())
    })
}

pub fn sha1_file(path: &Path) -> Result<String, String> {
    let mut f = File::open(path).map_err(|e| format!("Failed opening {}: {e}", path.display()))?;
    let mut hasher = Sha1::new();
    let mut buf = vec![0u8; 64 * 1024];
    loop {
        let n = f.read(&mut buf).map_err(|e| format!("Read error: {e}"))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(hex::encode(hasher.finalize()))
}

pub async fn download_file_verified(
    url: &str,
    dest: &Path,
    expected_sha1: &str,
    expected_sha512: &str,
    retries: usize,
) -> Result<(), String> {
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("mkdir failed: {e}"))?;
    }

    let client = http_client();
    let attempts = retries.max(1);
    let mut last_err = String::new();

    for attempt in 1..=attempts {
        let tmp = dest.with_file_name(format!(
            "{}.{}.{}.tmp",
            dest.file_name().and_then(|s| s.to_str()).unwrap_or("dl"),
            std::process::id(),
            attempt
        ));

        let res = async {
            let resp = client
                .get(url)
                .send()
                .await
                .map_err(|e| format!("GET {url}: {e}"))?;
            if !resp.status().is_success() {
                return Err(format!("HTTP {} for {url}", resp.status()));
            }

            let mut file = File::create(&tmp).map_err(|e| format!("create tmp failed: {e}"))?;
            let mut sha1_h = (!expected_sha1.is_empty()).then(Sha1::new);
            let mut sha512_h = (!expected_sha512.is_empty()).then(Sha512::new);

            let mut stream = resp.bytes_stream();
            while let Some(chunk) = stream.next().await {
                let chunk = chunk.map_err(|e| format!("stream error: {e}"))?;
                file.write_all(&chunk).map_err(|e| format!("write error: {e}"))?;
                if let Some(h) = &mut sha1_h {
                    h.update(&chunk);
                }
                if let Some(h) = &mut sha512_h {
                    h.update(&chunk);
                }
            }
            file.flush().map_err(|e| format!("flush error: {e}"))?;
            drop(file);

            if let Some(h) = sha512_h {
                let got = hex::encode(h.finalize());
                if !got.eq_ignore_ascii_case(expected_sha512) {
                    return Err(format!("SHA512 mismatch for {}", dest.display()));
                }
            } else if let Some(h) = sha1_h {
                let got = hex::encode(h.finalize());
                if !got.eq_ignore_ascii_case(expected_sha1) {
                    return Err(format!("SHA1 mismatch for {}", dest.display()));
                }
            }

            if dest.exists() {
                let _ = fs::remove_file(dest);
            }
            fs::rename(&tmp, dest).map_err(|e| format!("rename failed: {e}"))?;
            Ok(())
        }
        .await;

        match res {
            Ok(()) => return Ok(()),
            Err(e) => {
                let _ = fs::remove_file(&tmp);
                last_err = e;
                if attempt < attempts {
                    tokio::time::sleep(std::time::Duration::from_millis((attempt as u64) * 350)).await;
                }
            }
        }
    }

    Err(last_err)
}

pub async fn run_pool<T, F, Fut>(items: Vec<T>, concurrency: usize, worker: F) -> Result<(), String>
where
    T: Send + 'static,
    F: Fn(T) -> Fut + Send + Sync + 'static,
    Fut: std::future::Future<Output = Result<(), String>> + Send + 'static,
{
    let sem = Arc::new(Semaphore::new(concurrency.max(1)));
    let worker = Arc::new(worker);
    let mut handles = Vec::with_capacity(items.len());

    for item in items {
        let permit = sem.clone().acquire_owned().await.map_err(|e| e.to_string())?;
        let w = worker.clone();
        handles.push(tokio::spawn(async move {
            let res = w(item).await;
            drop(permit);
            res
        }));
    }

    for h in handles {
        h.await.map_err(|e| format!("Task join failed: {e}"))??;
    }
    Ok(())
}

pub fn format_playtime(seconds: u64) -> String {
    if seconds == 0 {
        return "0m".to_string();
    }
    if seconds < 60 {
        return format!("{seconds}s");
    }
    let mins = seconds / 60;
    if mins < 60 {
        return format!("{mins}m");
    }
    let hrs = mins / 60;
    let rem = mins % 60;
    if rem > 0 {
        format!("{hrs}h {rem}m")
    } else {
        format!("{hrs}h")
    }
}

pub fn format_downloads(n: u64) -> String {
    if n >= 1_000_000 {
        format!("{:.1}M", n as f64 / 1_000_000.0)
    } else if n >= 1_000 {
        format!("{:.1}K", n as f64 / 1_000.0)
    } else {
        n.to_string()
    }
}

pub fn format_bytes(bytes: u64) -> String {
    if bytes == 0 {
        return "0 B".to_string();
    }
    if bytes >= 1024 * 1024 {
        format!("{:.1} MB", bytes as f64 / (1024.0 * 1024.0))
    } else {
        format!("{} KB", (bytes / 1024).max(1))
    }
}

pub fn split_command_args(input: &str) -> Vec<String> {
    let mut args = Vec::new();
    let mut current = String::new();
    let mut in_quotes = false;
    let mut has_token = false;

    for ch in input.chars() {
        match ch {
            '"' => {
                in_quotes = !in_quotes;
                has_token = true;
            }
            c if c.is_whitespace() && !in_quotes => {
                if has_token {
                    args.push(std::mem::take(&mut current));
                    has_token = false;
                }
            }
            c => {
                current.push(c);
                has_token = true;
            }
        }
    }
    if has_token {
        args.push(current);
    }
    args
}

pub fn open_folder(path: &Path) -> Result<(), String> {
    fs::create_dir_all(path).map_err(|e| format!("mkdir {}: {e}", path.display()))?;
    open::that(path).map_err(|e| format!("Failed opening {}: {e}", path.display()))
}

pub fn create_windows_shortcut(location: &str) -> Result<PathBuf, String> {
    let base_dir = if location == "startmenu" {
        let appdata = std::env::var_os("APPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(dirs_home);
        appdata.join("Microsoft").join("Windows").join("Start Menu").join("Programs")
    } else {
        dirs_home().join("Desktop")
    };
    fs::create_dir_all(&base_dir).map_err(|e| e.to_string())?;
    let shortcut_path = base_dir.join("GLaunch.lnk");
    let exe_path = std::env::current_exe().map_err(|e| e.to_string())?;
    let work_dir = exe_path.parent().unwrap_or_else(|| Path::new("."));

    let esc = |p: &Path| p.to_string_lossy().replace('\'', "''");
    let ps = format!(
        "$ws = New-Object -ComObject WScript.Shell; \
         $s = $ws.CreateShortcut('{sp}'); \
         $s.TargetPath = '{tp}'; \
         $s.WorkingDirectory = '{wd}'; \
         $s.IconLocation = '{tp},0'; \
         $s.Description = 'GLaunch Minecraft Launcher'; \
         $s.Save()",
        sp = esc(&shortcut_path),
        tp = esc(&exe_path),
        wd = esc(work_dir)
    );

    let mut cmd = Command::new("powershell.exe");
    cmd.args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &ps]);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let out = cmd.output().map_err(|e| format!("PowerShell error: {e}"))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).to_string());
    }
    Ok(shortcut_path)
}

pub fn kill_process_tree(pid: u32) {
    let mut cmd = Command::new("taskkill");
    cmd.args(["/pid", &pid.to_string(), "/T", "/F"]);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    let _ = cmd.spawn();
}

pub fn dirs_home() -> PathBuf {
    directories::BaseDirs::new()
        .map(|d| d.home_dir().to_path_buf())
        .unwrap_or_else(|| PathBuf::from("."))
}

pub fn decode_base64_data_url(data_url: &str) -> Option<Vec<u8>> {
    let (_, b64) = data_url.split_once(',')?;
    B64.decode(b64.trim()).ok()
}

pub fn encode_png_data_url(png_bytes: &[u8]) -> String {
    format!("data:image/png;base64,{}", B64.encode(png_bytes))
}

#[cfg(windows)]
pub fn dpapi_protect(plain: &[u8]) -> Result<Vec<u8>, String> {
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{
        CryptProtectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    let mut in_blob = CRYPT_INTEGER_BLOB {
        cbData: plain.len() as u32,
        pbData: plain.as_ptr() as *mut u8,
    };
    let mut out_blob = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: std::ptr::null_mut(),
    };

    let ok = unsafe {
        CryptProtectData(
            &mut in_blob,
            std::ptr::null(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut out_blob,
        )
    };
    if ok == 0 {
        return Err("Windows DPAPI CryptProtectData failed".to_string());
    }
    let slice = unsafe { std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize) };
    let res = slice.to_vec();
    unsafe {
        LocalFree(out_blob.pbData as _);
    }
    Ok(res)
}

#[cfg(windows)]
pub fn dpapi_unprotect(cipher: &[u8]) -> Result<Vec<u8>, String> {
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{
        CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    let mut in_blob = CRYPT_INTEGER_BLOB {
        cbData: cipher.len() as u32,
        pbData: cipher.as_ptr() as *mut u8,
    };
    let mut out_blob = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: std::ptr::null_mut(),
    };

    let ok = unsafe {
        CryptUnprotectData(
            &mut in_blob,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut out_blob,
        )
    };
    if ok == 0 {
        return Err("Windows DPAPI CryptUnprotectData failed".to_string());
    }
    let slice = unsafe { std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize) };
    let res = slice.to_vec();
    unsafe {
        LocalFree(out_blob.pbData as _);
    }
    Ok(res)
}

#[cfg(not(windows))]
pub fn dpapi_protect(plain: &[u8]) -> Result<Vec<u8>, String> {
    Ok(plain.to_vec())
}

#[cfg(not(windows))]
pub fn dpapi_unprotect(cipher: &[u8]) -> Result<Vec<u8>, String> {
    Ok(cipher.to_vec())
}

pub fn format_relative_time(iso: Option<&str>) -> String {
    let Some(s) = iso else {
        return "Never".to_string();
    };
    let Ok(dt) = chrono::DateTime::parse_from_rfc3339(s) else {
        return "Never".to_string();
    };
    let secs = (chrono::Utc::now().timestamp() - dt.timestamp()).max(0) as u64;
    if secs < 60 {
        "Just now".to_string()
    } else if secs < 3600 {
        format!("{}m ago", secs / 60)
    } else if secs < 86400 {
        format!("{}h ago", secs / 3600)
    } else {
        format!("{}d ago", secs / 86400)
    }
}

pub fn sanitize_slug(input: &str, fallback: &str) -> String {
    let mut out = String::new();
    let mut last_dash = true;
    for ch in input.to_lowercase().chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch);
            last_dash = false;
        } else if !last_dash {
            out.push('-');
            last_dash = true;
        }
    }
    let trimmed = out.trim_matches('-').to_string();
    if trimmed.is_empty() {
        fallback.to_string()
    } else {
        trimmed
    }
}

pub fn cache_wallpaper_image(src_path: &Path, user_data_dir: &Path) -> Result<String, String> {
    let img = image::open(src_path).map_err(|e| format!("Could not read wallpaper image: {e}"))?;
    let (w, h) = (img.width().max(1), img.height().max(1));
    let scale = (1440.0f32 / w as f32).min(900.0f32 / h as f32).min(1.0);
    let resized = if scale < 1.0 {
        img.resize(
            ((w as f32) * scale).round().max(1.0) as u32,
            ((h as f32) * scale).round().max(1.0) as u32,
            image::imageops::FilterType::Triangle,
        )
    } else {
        img
    };
    fs::create_dir_all(user_data_dir).map_err(|e| e.to_string())?;
    let dest = user_data_dir.join("wallpaper-cache.jpg");
    let mut out = File::create(&dest).map_err(|e| e.to_string())?;
    let mut enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 88);
    enc.encode_image(&resized.to_rgb8()).map_err(|e| format!("Failed encoding wallpaper: {e}"))?;
    Ok(dest.to_string_lossy().to_string())
}

pub fn pick_icon_data_url(src_path: &Path) -> Result<String, String> {
    let img = image::open(src_path).map_err(|e| format!("Could not read icon image: {e}"))?;
    let resized = if img.width() > 96 || img.height() > 96 {
        img.resize_exact(96, 96, image::imageops::FilterType::Triangle)
    } else {
        img
    };
    let mut buf = std::io::Cursor::new(Vec::new());
    resized
        .write_to(&mut buf, image::ImageFormat::Png)
        .map_err(|e| format!("Failed encoding icon PNG: {e}"))?;
    Ok(encode_png_data_url(&buf.into_inner()))
}

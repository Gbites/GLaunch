use crate::models::CrashReport;
use regex::Regex;
use std::fs;
use std::path::Path;
use std::time::UNIX_EPOCH;

pub fn read_recent_crash_report(game_dir: &Path, started_at_ms: u64) -> String {
    let crash_dir = game_dir.join("crash-reports");
    let Ok(entries) = fs::read_dir(&crash_dir) else {
        return String::new();
    };

    let mut candidates = Vec::new();
    for entry in entries.flatten() {
        let p = entry.path();
        if p.extension().and_then(|s| s.to_str()) != Some("txt") {
            continue;
        }
        let mtime_ms = fs::metadata(&p)
            .and_then(|m| m.modified())
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        if mtime_ms + 5000 >= started_at_ms {
            candidates.push((mtime_ms, p));
        }
    }
    candidates.sort_by(|a, b| b.0.cmp(&a.0));
    if let Some((_, latest)) = candidates.first() {
        if let Ok(text) = fs::read_to_string(latest) {
            return text.chars().take(12000).collect();
        }
    }
    String::new()
}

pub fn analyze_crash(
    exit_code: Option<i32>,
    logs: &[String],
    game_dir: &Path,
    started_at_ms: u64,
) -> Option<CrashReport> {
    let report = read_recent_crash_report(game_dir, started_at_ms);
    let tail_start = logs.len().saturating_sub(150);
    let combined = format!("{}\n{}", logs[tail_start..].join("\n"), report);

    if combined.trim().is_empty() && exit_code == Some(0) {
        return None;
    }

    // 1. Missing mod dependency
    let dep_re1 = Regex::new(r"(?i)Mod '([^']+)'[^\n]*requires[^\n]*'([^']+)'").ok();
    let dep_re2 = Regex::new(r"(?i)Could not find required mod:[^\n]*requires\s*\{([^}\s]+)").ok();
    let dep_re3 = Regex::new(r"(?i)Missing or unsupported mandatory dependencies:\s*[\r\n]+\s*Mod ID:\s*'([^']+)'").ok();

    if let Some(m) = dep_re1.as_ref().and_then(|r| r.captures(&combined)) {
        if let Some(missing) = m.get(2).or_else(|| m.get(1)) {
            let q = missing.as_str().to_string();
            return Some(CrashReport {
                code: "missing-dep".into(),
                title: format!("Missing required dependency: {q}"),
                detail: "One of your installed mods requires this library mod to start.".into(),
                action_type: "search-mod".into(),
                action_label: format!("Search \"{q}\""),
                action_data: q,
            });
        }
    }
    for r in [dep_re2, dep_re3].into_iter().flatten() {
        if let Some(cap) = r.captures(&combined) {
            if let Some(m) = cap.get(1) {
                let q = m.as_str().to_string();
                return Some(CrashReport {
                    code: "missing-dep".into(),
                    title: format!("Missing required dependency: {q}"),
                    detail: "One of your installed mods requires this library mod to start.".into(),
                    action_type: "search-mod".into(),
                    action_label: format!("Search \"{q}\""),
                    action_data: q,
                });
            }
        }
    }

    // 2. Java mismatch
    let cls_re = Regex::new(r"(?i)class file version\s+(\d+)\.\d+").ok();
    let cap_major = cls_re
        .as_ref()
        .and_then(|r| r.captures(&combined))
        .and_then(|c| c.get(1))
        .and_then(|m| m.as_str().parse::<i32>().ok());
    if cap_major.is_some() || combined.to_lowercase().contains("unsupportedclassversionerror") {
        let java_major = cap_major.map(|c| (c - 44).max(8)).unwrap_or(21);
        return Some(CrashReport {
            code: "java-mismatch".into(),
            title: format!("Java version mismatch (needs Java {java_major})"),
            detail: "The selected Java runtime is incompatible with this Minecraft version or mod.".into(),
            action_type: "open-settings".into(),
            action_label: "Open Java Settings".into(),
            action_data: java_major.to_string(),
        });
    }

    // 3. OutOfMemoryError
    if combined.to_lowercase().contains("java.lang.outofmemoryerror") {
        return Some(CrashReport {
            code: "oom".into(),
            title: "Out of memory (OutOfMemoryError)".into(),
            detail: "Minecraft ran out of allocated heap memory.".into(),
            action_type: "bump-ram".into(),
            action_label: "Increase RAM (+1 GB)".into(),
            action_data: "1024".into(),
        });
    }

    // 4. Duplicate mods
    let dup_re1 = Regex::new(r"(?i)Duplicate mod\s+([a-z0-9_-]+)").ok();
    let dup_re2 = Regex::new(r"(?i)Mod ID\s+'([^']+)'\s+from[^\n]*conflicts").ok();
    for r in [dup_re1, dup_re2].into_iter().flatten() {
        if let Some(m) = r.captures(&combined).and_then(|c| c.get(1)) {
            let name = m.as_str().to_string();
            return Some(CrashReport {
                code: "duplicate-mod".into(),
                title: format!("Duplicate or conflicting mod: {name}"),
                detail: "Two JARs in your mods folder provide the same mod ID.".into(),
                action_type: "open-mods".into(),
                action_label: "Manage Mods".into(),
                action_data: name,
            });
        }
    }

    // 5. Graphics / GLFW
    let lower = combined.to_lowercase();
    if lower.contains("glfw error")
        || lower.contains("pixel format not accelerated")
        || lower.contains("wgl: the driver does not appear to support opengl")
    {
        return Some(CrashReport {
            code: "gpu-driver".into(),
            title: "Graphics / OpenGL initialization failed".into(),
            detail: "Update your GPU driver or check display scaling / custom resolution settings.".into(),
            action_type: "open-console".into(),
            action_label: "View Logs".into(),
            action_data: String::new(),
        });
    }

    // 6. Generic crash
    if let Some(code) = exit_code {
        if code != 0 && code != 130 && code != 143 {
            return Some(CrashReport {
                code: "crash".into(),
                title: format!("Minecraft exited unexpectedly (code {code})"),
                detail: if report.is_empty() {
                    "Inspect console output for details.".into()
                } else {
                    "A crash report was saved to crash-reports/.".into()
                },
                action_type: "open-console".into(),
                action_label: "Inspect Console".into(),
                action_data: String::new(),
            });
        }
    }

    None
}

use std::env;
use std::path::PathBuf;
use std::process::Command;

fn find_windows_kit_rc() -> Option<PathBuf> {
    let kits_bin = PathBuf::from(r"C:\Program Files (x86)\Windows Kits\10\bin");
    let entries = std::fs::read_dir(kits_bin).ok()?;
    let mut candidates: Vec<PathBuf> = entries
        .flatten()
        .map(|e| e.path().join("x64").join("rc.exe"))
        .filter(|p| p.is_file())
        .collect();
    candidates.sort();
    candidates.pop()
}

fn main() {
    println!("cargo:rerun-if-changed=assets/app.rc");
    println!("cargo:rerun-if-changed=assets/icon.ico");

    if env::var("CARGO_CFG_WINDOWS").is_ok() {
        let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap());
        let target_env = env::var("CARGO_CFG_TARGET_ENV").unwrap_or_default();

        if target_env == "gnu" {
            let obj = out_dir.join("app_rc.o");
            if let Ok(status) = Command::new("windres")
                .args(["assets/app.rc", "-O", "coff", "-o"])
                .arg(&obj)
                .status()
            {
                if status.success() {
                    println!("cargo:rustc-link-arg={}", obj.display());
                }
            }
        } else if target_env == "msvc" {
            let res = out_dir.join("app_rc.res");
            let rc_exe = env::var_os("RC")
                .map(PathBuf::from)
                .filter(|p| p.exists())
                .or_else(find_windows_kit_rc)
                .unwrap_or_else(|| PathBuf::from("rc.exe"));
            if let Ok(status) = Command::new(rc_exe)
                .args(["/nologo", "/I", "assets", "/fo"])
                .arg(&res)
                .arg("assets/app.rc")
                .status()
            {
                if status.success() {
                    println!("cargo:rustc-link-arg={}", res.display());
                }
            }
        }
    }
}

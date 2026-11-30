# GLaunch

A minimalist, ultra-low-memory desktop Minecraft launcher built from the ground up in **Pure Rust** (`eframe` / `egui`) — **Made by Gbites**.

- **Website:** https://gbites.github.io/GLaunch/
- **Latest Release (Windows `.exe`):** https://github.com/Gbites/GLaunch/releases/latest
- **All Releases:** https://github.com/Gbites/GLaunch/releases
- **Support / Contact:** Discord **`gbite`** or [GitHub Issues](https://github.com/Gbites/GLaunch/issues)

![GLaunch Play View](./docs/assets/screen-play.png)

---

## What's New in v3.0.0 (Pure Rust Rewrite)

1. **100% Pure Rust Native Desktop App (Zero Electron, Zero Chromium, Zero Node.js)**: Completely recoded in native Rust using `eframe` / `egui` (`glow` OpenGL), `tokio`, `reqwest`, `zip`, `tray-icon`, and Win32 DPAPI. Ships as a single standalone **`~6.6 MB`** (`6,953,984` bytes) executable with **zero non-system DLL dependencies**.
2. **Ultra-Low Memory Footprint**: Measured idle private commit drops to **`75.0 MB`** (Working Set **`158.7 MB`**) in a single native OS process — down from **`180.3 MB` / `297.9 MB`** in tuned Electron v2.0.0 and **`543.6 MB` / `621.3 MB`** in baseline launchers.
3. **Full Feature Parity in Native Code**:
   - **Dedicated Customize Studio Tab**: Built-in **Aurora Aura**, **Voxel Dusk**, **Midnight Peak**, **Tech Grid**, **Graphite**, and **Pure OLED** backdrops, **Put Custom Photo** wallpaper picker (automatically resized to a low-RAM `1440px` JPEG), **Darkness Overlay** & cached **Backdrop Blur** sliders, smooth continuous HSV wheel + Dynamic RGB + **Shareable `GLAUNCH:...` Theme Codes**, **Sharp / Balanced / Soft** corners, **Accent Glow**, and **UI Scale**.
   - **5-Loader Installers & `.mrpack` Packs**: Install **Vanilla**, **Fabric**, **Quilt**, **NeoForge**, and **Forge** plus import/export `.mrpack` modpacks directly in native async tasks.
   - **Pure Rust 3D Skin & Capes Studio**: Interactive OpenGL/egui 3D drag-to-rotate player & cape preview (`Front` / `Back (Cape)` views), Mojang PNG upload (`Classic 4px` / `Slim 3px`), **Saved Skins Locker**, and 1-click cape switching.
   - **1-Click FPS Boost Pack & Content Drawer**: Auto-installs `Sodium`, `Lithium`, `FerriteCore`, `EntityCulling`, and `ModMenu` (or NeoForge/Forge equivalents), plus inline **Mods**, **Shaders**, **Resource Packs**, **Worlds** (1-click `.zip` backups), and **Screenshots** viewer.
   - **Microsoft Xbox Live & Offline Accounts**: Native browser OAuth + automatic clipboard redirect URL capture (`00000000402b5328`), encrypted at rest with Windows DPAPI (`CryptProtectData`), alongside Offline profiles and Session Playtime tracking.
   - **Crash Analyzer, NBT Quick-Play, Tray Mode & GitHub Self-Updater**: Parses `level.dat` & `servers.dat` binary NBT, filters live console logs with 1-click anonymized Debug Bundles, hides cleanly to Windows system tray during gameplay, installs official Mojang Java 8–25 runtimes, and updates directly from GitHub Releases.
4. **Legacy Electron v2.0.0 Preserved**: The complete prior Electron + React codebase stays archived inside [`legacy-electron/`](./legacy-electron/) and on the [`backup/electron-v2`](https://github.com/Gbites/GLaunch/tree/backup/electron-v2) branch.

---

## Screenshots

| **Modrinth Hub** | **Versions & Loaders** |
| :---: | :---: |
| ![Modrinth Hub](./docs/assets/screen-mods.png) | ![Versions & Loaders](./docs/assets/screen-versions.png) |
| **Customize Studio & RGB** | **3D Skin & Capes Studio** |
| ![Customize Studio](./docs/assets/screen-settings.png) | ![Skin & Capes Modal](./docs/assets/screen-skins.png) |

---

## Getting Started (Build from Source)

### Prerequisites
- **Rust toolchain (`stable`)** via [rustup.rs](https://rustup.rs) (`cargo`, `rustc`)
- **Windows 10/11 (x64)** (MSVC Build Tools or MinGW-w64 UCRT toolchain; optional **NSIS** for generating `Setup.exe`)

### Build, Test & Run
```bash
git clone https://github.com/Gbites/GLaunch.git
cd GLaunch
cargo test
cargo run --release
```

### Cargo Commands

| Command | Description |
| :--- | :--- |
| `cargo test` | Run unit tests (offline UUIDs, Maven coordinate resolver, NBT parser, rule matcher, theme codes, crash analyzer, OAuth code extraction) |
| `cargo check --all-targets` | Verify formatting & compile targets cleanly |
| `cargo run --release` | Build and launch optimized native Pure Rust desktop launcher |
| `cargo build --release` | Produce standalone `target/release/glaunch.exe` (~6.6 MB, zero external DLLs) |

---

## Project Structure

```text
Glaunch/
├── .github/
│   ├── ISSUE_TEMPLATE/         # Bug report & feature request templates
│   └── workflows/ci.yml        # GitHub Actions Cargo check/test, Portable + NSIS Setup CI
├── assets/
│   ├── app.rc                  # Windows resource script (embeds application icon)
│   ├── icon.ico / icon.png     # App icon assets
├── installer/
│   └── glaunch.nsi             # NSIS script to build GLaunch-Setup.exe
├── src/
│   ├── main.rs                 # Win32 entry point, single-instance icon setup & window launch
│   ├── app.rs                  # Root state machine, async task pump & smoke capture harness
│   ├── auth.rs                 # Microsoft OAuth -> Xbox Live -> XSTS -> Minecraft profile
│   ├── config.rs               # DPAPI-protected accounts, settings & appearance persistence
│   ├── crash.rs                # Crash report & log root-cause analyzer
│   ├── java.rs                 # Local JDK/JRE scanner & Mojang Java 8–25 downloader
│   ├── minecraft.rs            # Multi-loader manifest engine, streaming downloads & launch
│   ├── models.rs               # Core domain structs & serialization models
│   ├── modrinth.rs             # Modrinth search, dependency graph, .mrpack & JAR central-dir reader
│   ├── nbt.rs                  # Binary NBT parser for Quick-Play worlds & servers
│   ├── skin.rs                 # Mojang skin PNG upload, profile refresh & cape API
│   ├── tray.rs                 # Native Windows system tray integration
│   ├── updater.rs              # GitHub Releases version check & installer/portable downloader
│   ├── util.rs                 # Win32 DPAPI crypto, streaming SHA-1/SHA-512 & image resizers
│   └── ui/                     # Native egui views (play, versions, mods, customize, settings, sidebar, console, skin_modal, widgets, theme)
├── docs/                       # GitHub Pages showcase & temporary browser sandbox demo
├── legacy-electron/            # Preserved v2.0.0 Electron + React backup archive
├── build.rs                    # Windres / MSVC rc.exe icon resource linker
├── Cargo.toml
└── Cargo.lock
```

---

## Security & Architecture Notes
- Zero embedded browser engine (`Zero Electron / WebView`), eliminating Chromium IPC/renderer attack surfaces and background RAM overhead.
- Microsoft OAuth access and refresh tokens are encrypted at rest via Windows **DPAPI** (`CryptProtectData` / `CryptUnprotectData`).
- User launcher configuration is stored in `%APPDATA%\glaunch\` outside the repository; `.minecraft` profiles, mods, and instances stay cleanly in `%APPDATA%\.minecraft\`.

---

## License

Released under the [MIT License](LICENSE) — Made by **Gbites**.

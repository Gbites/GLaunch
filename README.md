# GLaunch

A minimalist, low-memory desktop Minecraft launcher built with **Electron**, **React**, **Vite**, and **Tailwind CSS** — **Made by Gbites**.

- **Supported Platforms:** **Windows 10/11 (x64)**, **macOS Apple Silicon (`arm64`)**, **macOS Intel (`x64`)**, and **Linux (x64 AppImage & `.deb`)**
- **Website:** https://gbites.github.io/GLaunch/
- **Latest Release:** https://github.com/Gbites/GLaunch/releases/latest
- **All Releases:** https://github.com/Gbites/GLaunch/releases
- **Support / Contact:** Discord **`gbite`** or [GitHub Issues](https://github.com/Gbites/GLaunch/issues)

![GLaunch Play View](./docs/assets/screen-play.png)

---

## What's New in v2.1.2

1. **Separate macOS Intel (`x64`) Support**: Added a dedicated native `macos-15-intel` CI build producing separate **macOS Intel (`x64`)** `.dmg` and `.zip` binaries alongside **macOS Apple Silicon (`arm64`)**, **Windows x64**, and **Linux x64**.

---

## Previously in v2.1.0

1. **Linux & macOS Support**: Full cross-platform support for **Windows x64**, **macOS (Apple Silicon `arm64` & Intel `x64`)**, and **Linux (`x64` AppImage & `.deb`)** — including OS-native Minecraft directories, Java runtime scanning & Mojang POSIX symlinks/chmod (`jre.bundle`), native `rules`/natives handling (`-XstartOnFirstThread` on macOS), macOS `hiddenInset` traffic-light title bar, Linux `.desktop` & macOS `.app` shortcuts, cross-platform updater asset selection, and a 3-OS GitHub Actions release matrix.
2. **Fixed Microsoft Sign-In Crash**: Fixed the native Electron `0xC0000005` crash when closing the Microsoft OAuth window after sign-in by removing `in-process-gpu` / `renderer-process-limit=1` / `enable-low-end-device-mode`, raising the V8 heap cap (`--max-old-space-size=128`), deferring OAuth window teardown, and adding safe error guards for `loadURL`, `safeStorage`, popups, `#fragment` redirects, and renderer recovery.

---

## Previously in v2.0.0

1. **Dedicated Customize Studio Tab & Custom Photo Wallpapers**: Moved all visual styling out of Settings into a dedicated **Customize** tab in the left navigation bar — complete with **Aurora Aura**, **Voxel Dusk**, **Midnight Peak**, **Tech Grid**, **Graphite**, and **Pure OLED** presets, a native **Put Custom Photo** image picker (automatically resized to a crisp low-RAM `1440px` JPEG on desktop), configurable **Darkness Overlay** (`25%–92%`) & **Backdrop Blur** (`0px–18px`), translucent glass headers/cards, plus **Sharp / Balanced / Soft** corners (bug-fixed!), **Accent Glow**, **UI Scale**, and **Shareable `GLAUNCH:...` Theme Codes**.
2. **Multi-Loader Installers (5 Loaders)**: Directly install **Vanilla**, **Fabric**, **Quilt**, **NeoForge** (stable-prioritized), and **Forge** from **Versions -> Install New**.
3. **1-Click FPS Boost Pack**: Auto-installs `Sodium`, `Lithium`, `FerriteCore`, `EntityCulling`, and `ModMenu` (or NeoForge/Forge equivalents) when creating an instance.
4. **Expanded Instance Content Drawer**: Manage **Mods**, **Shaders**, **Resource Packs**, **Worlds** (with 1-click `.zip` backups), and **Screenshots** gallery inline in **Play**.
5. **Session Playtime Telemetry**: Automatically tracks hours and minutes played per version and isolated instance.
6. **Tray Mode (`lowest RAM`)**: Unloads the Electron renderer window while Minecraft is running and restores cleanly from the Windows tray or on game exit.
7. **3D Skin Viewer & Saved Locker**: Pure-CSS interactive **3D drag-to-rotate** player & cape preview alongside Front/Back views plus a local **Saved Skins Locker**.
8. **Console Log Filters & Support Bundle**: Filter live logs by **All / Errors / Warn** or keyword search, and copy an anonymized 1-click **Debug Report** for bug reports or Discord support (`gbite`).
9. **In-App One-Click Self-Updater & Temporary Live Web Demo**: Title bar update pill and Settings updater stream-download `Setup.exe` cleanly from GitHub Releases (with live progress bar) and launch the installer directly from inside GLaunch, while keeping idle memory around **`~100 MB`** (down from **`~300 MB`**). Plus an interactive, zero-persistence, file-upload-disabled **Live Web Demo** right on [gbites.github.io/GLaunch](https://gbites.github.io/GLaunch/)!

---

## Screenshots

| **Modrinth Hub** | **Versions & Loaders** |
| :---: | :---: |
| ![Modrinth Hub](./docs/assets/screen-mods.png) | ![Versions & Loaders](./docs/assets/screen-versions.png) |
| **Customize Studio & Wallpapers** | **Skin & Capes Studio** |
| ![Customize Studio](./docs/assets/screen-settings.png) | ![Skin & Capes Modal](./docs/assets/screen-skins.png) |

---

## Features

### Game & Profile Management
- **Auto-Discovery & Multi-Loader Installer**: Scans `.minecraft/versions` and directly installs **Vanilla**, **Fabric**, **Quilt**, **NeoForge**, and **Forge** releases or snapshots inside **Versions -> Install New**.
- **Isolated Instances, 1-Click FPS Pack & Custom Block Icons**: Create isolated per-instance folders with optional 1-click **FPS Boost Pack** (`Sodium`, `Lithium`, `FerriteCore`, `EntityCulling`, `ModMenu` / Forge equivalents), **Export / Import `.mrpack`**, inline per-instance **Mods / Shaders / Resource Packs / Worlds (1-click `.zip` backups) / Screenshots**, per-profile **Playtime Tracking**, and a default **Grass Block** icon switchable across 8 pixel block presets or any custom image.
- **Microsoft Xbox Live & Offline Accounts**: Full Microsoft OAuth -> Xbox Live -> XSTS -> Minecraft authentication flow (with encrypted OS token storage via `electron.safeStorage`), account switcher popover, and offline profile support.
- **3D Skin Viewer, Saved Locker & Cape Studio**: Pure-CSS **3D drag-to-rotate** skin and cape preview plus **Front / Back** views, PNG upload (`Classic 4px` / `Slim 3px`), a **Saved Skins Locker** for instant switching, and one-click cape equip.
- **Quick-Play, Tray Mode & Support Diagnostics**: Reads binary NBT `level.dat` and `servers.dat` for Quick-Play, supports **Tray mode** (unloads renderer while playing), filters live **Console** logs (`All / Errors / Warn` + search), copies 1-click anonymized **Debug Report** bundles, checks **GitHub Releases** for updates, and diagnoses crashes automatically.
- **Automatic Java Management**: Detects local JDKs/JREs (Java 8/17/21/25) and installs missing official Mojang Java runtimes on demand.

### Modrinth Hub
- Browse, search, version-pick, and install **Mods**, **Shaders**, **Resource Packs**, and **Modpacks** (`.mrpack`) directly from Modrinth.
- **Auto-Dependencies**: Resolves required Modrinth dependencies automatically for mods.
- **Installed Content & Batch Updates**: Toggle mods/packs `.disabled`, delete files safely, read local JAR metadata (`fabric.mod.json`, `mcmod.info`, `mods.toml`, `neoforge.mods.toml`), and batch-check/update via SHA-1 hashing.

### Appearance & Customization
- **Real-Time Accent Color Picker & Theme Codes**: Interactive HSV color wheel, brightness slider, `R / G / B` sliders and numeric (`0–255`) inputs, quick swatches, contrast-aware text color (`--accent-fg`), and **Shareable `GLAUNCH:...` Theme Codes** to copy or import presets.
- **Dynamic RGB Cycle**: Continuous hue cycle across all UI accents with adjustable cycle speed (`0.2×–4.0×`), throttled cleanly and paused automatically when minimized or hidden.
- **Dedicated Customize Studio, Custom Photo & Surfaces**: Switch between **Aurora Aura**, **Voxel Dusk**, **Midnight Peak**, **Tech Grid**, **Graphite**, and **Pure OLED** backdrops or pick any **Custom Photo** wallpaper (resized cleanly to a low-RAM `1440px` JPEG) with configurable **Darkness Overlay** (`25%–92%`) & **Backdrop Blur** (`0px–18px`), **Sharp / Balanced / Soft** corner radii, **Accent Glow** (`Off / Subtle / Vibrant`), **Minimal Motion (Low RAM)**, **Compact / Stacked Card / Large / Grid** list layouts, and Chromium zoom density (`90% · 100% · 110%`).

### Low-Memory Architecture
- **Chromium, V8 & Lazy Loading**: Hardware-acceleration disabled with `--in-process-gpu`, `--enable-low-end-device-mode`, `--num-raster-threads=1`, `--optimize-for-size --max-old-space-size=64`, background networking/component updaters disabled, single-instance lock, route-level `React.lazy()` code splitting, deferred Electron service module requires, post-paint cache trimming, and optional **Tray mode** unload while playing.
- **Streaming File I/O**: Downloads stream directly to disk with chunked hash verification instead of buffering full files in RAM, and mod JAR metadata reads only the ZIP Central Directory + metadata JSON/TOML entries.
- **Memory Footprint**: Idle RAM usage reduced from **~300 MB** down to **~100 MB** via single-process GPU flags, lazy module/route loading, post-paint cache trimming, and tray unload while in-game.

---

## Getting Started

### Prerequisites
- **Node.js 18+** (tested with Node 20–24)
- **npm**
- **Windows 10/11 (x64)**, **macOS (arm64 / x64)**, or **Linux (x64)**

### Install & Run
```bash
git clone https://github.com/Gbites/GLaunch.git
cd GLaunch
npm install
npm start
```

> **macOS note:** Release `.dmg` / `.zip` builds are unsigned. On first launch, right-click `GLaunch.app` → **Open**, or run `xattr -cr /Applications/GLaunch.app` if Gatekeeper displays a warning.  
> **Linux note:** After downloading `.AppImage`, make it executable (`chmod +x GLaunch-*-Linux-x64.AppImage`) and run it, or install the `.deb` package (`sudo dpkg -i GLaunch-*-Linux-x64.deb`).

### Development Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Vite renderer dev server (`http://localhost:5173`) |
| `npm run build` | Build production renderer bundle into `dist/` |
| `npm run build:demo` | Build temporary browser demo bundle into `docs/demo/` |
| `npm run check:main` | Syntax-check all Electron `.cjs` main & service modules |
| `npm run test:platform` | Run cross-platform unit tests (`platform.cjs`, rules, Maven, UUIDs) |
| `npm start` | Build renderer bundle and launch Electron desktop window |
| `npm run package` | Build unpacked Windows x64 folder in `release/GLaunch-win32-x64/` |
| `npm run release:win` | Build Windows x64 `Setup.exe` & `Portable.exe` in `release/` |
| `npm run release:mac:arm64` | Build macOS Apple Silicon (`arm64`) `.dmg` & `.zip` packages in `release/` |
| `npm run release:mac:x64` | Build macOS Intel (`x64`) `.dmg` & `.zip` packages in `release/` |
| `npm run release:linux` | Build Linux x64 `.AppImage` & `.deb` packages in `release/` |

> On Windows PowerShell during development, if `ELECTRON_RUN_AS_NODE` is set in your terminal environment, clear it before launching Electron manually (`Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue`), or use `GLaunch.bat`.

---

## Project Structure

```text
Glaunch/
├── .github/
│   ├── ISSUE_TEMPLATE/         # Bug report & feature request templates
│   └── workflows/ci.yml        # GitHub Actions syntax check, build & package workflow
├── electron/
│   ├── main.cjs                # Window lifecycle, single-instance lock, memory trimming, IPC
│   ├── preload.cjs             # contextBridge API (window.glaunch)
│   ├── icon.ico / icon.png     # App icon assets
│   └── services/
│       ├── configStore.cjs     # User settings, accounts & instance persistence
│       ├── crashAnalyzer.cjs   # Crash report & log diagnosis
│       ├── javaManager.cjs     # Local Java discovery & Mojang runtime installer
│       ├── microsoftAuth.cjs   # Microsoft -> Xbox Live -> XSTS -> Minecraft OAuth
│       ├── minecraftEngine.cjs # Version manifest, dependency download & game launch
│       ├── modrinthService.cjs # Modrinth search, dependency resolution, .mrpack & JAR reader
│       ├── nbtReader.cjs       # Binary NBT reader for Quick-Play worlds & servers
│       ├── platform.cjs        # Cross-platform OS/arch paths, process kill, updater & shortcut helpers
│       └── skinService.cjs     # Mojang profile skin upload & cape switching
├── src/
│   ├── components/             # React UI views & controls
│   ├── utils/                  # Appearance theme provider, list layout helpers, texture loader
│   ├── App.jsx                 # Root navigation & throttled log buffer
│   ├── index.css               # Tailwind styles, animations & dynamic accent variables
│   └── main.jsx                # React mount & Latin webfont imports
├── CONTRIBUTING.md
├── LICENSE
└── package.json
```

---

## Security & Architecture Notes
- Renderer runs with `contextIsolation: true`, `nodeIntegration: false`, and strict `Content-Security-Policy` headers in `index.html`.
- Microsoft OAuth tokens and refresh tokens are encrypted at rest via Electron `safeStorage` when available on the OS.
- User launcher configuration is stored outside the repository in Electron's OS `userData` folder (`glaunch-config.json`); default Minecraft directories follow OS conventions (`%APPDATA%\.minecraft` on Windows, `~/Library/Application Support/minecraft` on macOS, `~/.minecraft` on Linux).

---

## License

Released under the [MIT License](LICENSE) — Made by **Gbites**.

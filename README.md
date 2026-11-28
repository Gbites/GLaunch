# GLaunch

A minimalist, low-memory desktop Minecraft launcher built with **Electron**, **React**, **Vite**, and **Tailwind CSS** — **Made by Gbites**.

- **Website:** https://gbites.github.io/GLaunch-MINECRAFT-OPEN-SOURCE-LAUNCHER/
- **Downloads (Windows `.exe`):** https://github.com/Gbites/GLaunch-MINECRAFT-OPEN-SOURCE-LAUNCHER/releases

![GLaunch Play View](./docs/assets/screen-play.png)

---

## Screenshots

| **Modrinth Hub** | **Versions & Loaders** |
| :---: | :---: |
| ![Modrinth Hub](./docs/assets/screen-mods.png) | ![Versions & Loaders](./docs/assets/screen-versions.png) |
| **Appearance & Dynamic RGB** | **Skin & Capes Studio** |
| ![Appearance Settings](./docs/assets/screen-settings.png) | ![Skin & Capes Modal](./docs/assets/screen-skins.png) |

---

## Features

### Game & Profile Management
- **Auto-Discovery & Isolated Instances**: Scans existing `.minecraft/versions` (Vanilla, Snapshot, Fabric, OptiFine, Forge, NeoForge) and lets you install official Mojang versions (with optional **Fabric Loader** checkbox) or create isolated per-instance directories with **Export / Import `.mrpack`**.
- **Per-Instance Mod Lists & Custom Block Icons**: Each instance maintains its own isolated `mods/` folder with an inline **Mods** manager in the Play view (add local `.jar` files, browse Modrinth targeted directly to that instance, toggle `.disabled`, or remove mods) plus a default Minecraft-style **Grass Block** icon switchable across 8 pixel block presets or any custom uploaded image.
- **Microsoft Xbox Live & Offline Accounts**: Full Microsoft OAuth -> Xbox Live -> XSTS -> Minecraft authentication flow (with encrypted OS token storage via `electron.safeStorage`), account switcher popover, and offline profile support.
- **Skin & Cape Manager**: Built-in **Front / Back** skin and cape pixel preview renderer, PNG skin upload (`Classic 4px` / `Slim 3px`), and one-click cape switching for Microsoft accounts.
- **Quick-Play & Smart Diagnostics**: Reads binary NBT `level.dat` and `servers.dat` files for direct world/server launch targets, plus automatic crash log analysis with actionable recovery suggestions.
- **Automatic Java Management**: Detects local JDKs/JREs (Java 8/17/21/25) and installs missing official Mojang Java runtimes on demand.

### Modrinth Hub
- Browse, search, version-pick, and install **Mods**, **Shaders**, **Resource Packs**, and **Modpacks** (`.mrpack`) directly from Modrinth.
- **Auto-Dependencies**: Resolves required Modrinth dependencies automatically for mods.
- **Installed Content & Batch Updates**: Toggle mods/packs `.disabled`, delete files safely, read local JAR metadata (`fabric.mod.json`, `mcmod.info`, `mods.toml`, `neoforge.mods.toml`), and batch-check/update via SHA-1 hashing.

### Appearance & Customization
- **Real-Time Accent Color Picker**: Interactive HSV color wheel, brightness slider, `R / G / B` sliders and numeric (`0–255`) inputs, quick swatches, and contrast-aware text color (`--accent-fg`).
- **Dynamic RGB Cycle**: Continuous hue cycle across all UI accents with adjustable cycle speed (`0.2×–4.0×`), throttled cleanly and paused automatically when minimized or hidden.
- **List Layout Presets**: Switch **Versions** and **Modrinth** lists between **Compact**, **Stacked Card**, **Large**, and **Grid** views (`localStorage` persisted).

### Low-Memory Architecture
- **Chromium & V8 Footprint Tuning**: Hardware-acceleration disabled with `--in-process-gpu`, `--enable-low-end-device-mode`, `--optimize-for-size`, spellcheck/bfcache disabled, Latin-subset fonts, single-instance lock, and automatic renderer/session cache trimming when launching or minimizing.
- **Streaming File I/O**: Downloads stream directly to disk with chunked hash verification instead of buffering full files in RAM, and mod JAR metadata reads only the ZIP Central Directory + metadata JSON/TOML entries.
- **Measured Footprint**: Reduced idle Windows memory from **621.3 MB Working Set / 543.6 MB Private Bytes** (4 processes) to **304.4 MB Working Set / 148.6 MB Private Bytes** (3 processes).

---

## Getting Started

### Prerequisites
- **Node.js 18+** (tested with Node 22)
- **npm**
- **Windows 10/11 (x64)** for `.exe` packaging and Windows runtime/shortcut support

### Install & Run
```bash
git clone https://github.com/Gbites/GLaunch-MINECRAFT-OPEN-SOURCE-LAUNCHER.git
cd GLaunch-MINECRAFT-OPEN-SOURCE-LAUNCHER
npm install
npm start
```

### Development Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Vite renderer dev server (`http://localhost:5173`) |
| `npm run build` | Build production renderer bundle into `dist/` |
| `npm run check:main` | Syntax-check all Electron `.cjs` main & service modules |
| `npm start` | Build renderer bundle and launch Electron desktop window |
| `npm run package` | Build unpacked Windows x64 folder in `release/GLaunch-win32-x64/` |
| `npm run release` | Build Windows x64 installer (`Setup.exe`) & standalone `Portable.exe` in `release/` |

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
- User launcher configuration is stored outside the repository in Electron's OS `userData` folder (`glaunch-config.json`).

---

## License

Released under the [MIT License](LICENSE) — Made by **Gbites**.

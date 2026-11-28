# Contributing to GLaunch

Thank you for contributing to GLaunch!

## Local Development

### Prerequisites
- **Node.js 18+** (tested on Node 20+)
- **npm**
- Windows 10/11 (primary target for desktop `.exe` packaging)

### Setup
```bash
git clone https://github.com/Gbites/GLaunch-MINECRAFT-OPEN-SOURCE-LAUNCHER.git
cd GLaunch-MINECRAFT-OPEN-SOURCE-LAUNCHER
npm install
```

### Running in Development
Start Vite + Electron together in separate terminals, or build and launch directly:
```bash
# Build renderer & launch Electron
npm start
```
For hot-reload UI development:
```bash
# Terminal 1
npm run dev

# Terminal 2 (PowerShell)
$env:VITE_DEV_SERVER_URL="http://localhost:5173"; npx electron .
```

### Packaging a Standalone Windows Build
```bash
npm run package
```
Output is written to `release/GLaunch-win32-x64/GLaunch.exe` (ignored by Git).

## Project Layout
- `electron/main.cjs` — Electron BrowserWindow lifecycle, Chromium memory tuning, and IPC handlers
- `electron/preload.cjs` — Safe `contextBridge` API (`window.glaunch`)
- `electron/services/` — Minecraft engine, Java runtime manager, Microsoft Xbox Live auth, Modrinth hub, skin API, NBT Quick-Play reader, crash analyzer, and config store
- `src/` — React 19 + Tailwind CSS v3 renderer UI (`PlayView`, `VersionsView`, `ModsView`, `SettingsView`, `SkinModal`, `ColorPickerPanel`)

## Pull Request Checklist
- Keep `contextIsolation: true` and `nodeIntegration: false` intact; expose new backend capabilities strictly via `electron/preload.cjs`.
- Run `npm run check:main` and `npm run build` cleanly before opening a PR.
- Avoid committing secrets, `dist/`, `release/`, `node_modules/`, or machine-specific `.lnk` files.

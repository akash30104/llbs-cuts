# LLBS Cuts — Desktop App for Video Trimming, Cropping & Presets

A lightweight cross-platform desktop app (`llbs-cuts`) built with Electron, Vite, React, TypeScript, Tailwind CSS, Zustand, FFmpeg, and an animated MCP AI control bridge.

## Quick Setup on Another Laptop (Windows / macOS)

All reference videos, default presets, `.cube` 3D LUTs, 140 Mixkit starter B-rolls, trending Tamil music tracks, YuNet face detection model, fonts, and pre-compiled `dist/`, `dist-electron/`, and `dist-mcp/` bundles are included directly in this repository (`node_modules/` and installer `.exe` outputs stay excluded because Electron binaries exceed GitHub's 100 MB file limit).

### Windows (1-Click Setup & Launch)
```bat
git clone https://github.com/akash30104/llbs-cuts.git
cd llbs-cuts
setup.bat
start.bat
```

### macOS / Linux
```bash
git clone https://github.com/akash30104/llbs-cuts.git
cd llbs-cuts
chmod +x setup.sh && ./setup.sh
npx electron .
```

## Features
- **Import**: Open dialog or drag-and-drop (`.mp4`, `.mov`, `.mkv`, `.webm`), automatic metadata inspection via FFprobe/FFmpeg.
- **Timeline & Trim**: Interactive playhead, draggable Start/End handles, bidirectional `mm:ss.ms` inputs, background thumbnail strip, playback constrained to selected range, and `I` / `O` / `Space` shortcuts.
- **Cut**: Split into clips at playhead (`S`), select & delete clips, join remaining clips on export.
- **Crop**: Draggable/resizable 8-handle overlay with `Free`, `9:16`, `1:1`, `4:5`, and `16:9` aspect locks, window-resize-safe source pixel mapping, and even-dimension enforcement.
- **Presets & AI Reel Engine**: Built-in & custom locked reference presets with active-speaker YuNet framing, code-switched English/Tanglish Whisper subtitles, ducked Tamil trending BGM, topic-matched B-rolls, and Reference Color Matching + `.cube` 3D LUT grading (`color-matcher`, `color_transfer`, `scikit-image`, `colour-science`, FFmpeg `lut3d`).
- **Swarm Rebuild (Cursor Agent Mode)**: Edit LLBS Cuts from plain-English instructions inside the app (`Swarm` tab or `/swarm ...`), run tests, rebuild bundles, roll back, relaunch, and push commits to GitHub.
- **Export**: Local H.264/AAC MP4 export via bundled `ffmpeg-static` with quality presets (CRF 18/23/28), optional hardware acceleration with software fallback, live progress, and cancellation.
- **AI Control (MCP + Animated Cursor)**: Localhost token-authenticated WebSocket bridge + stdio MCP server + curved animated AI cursor, single-step Undo/Redo, pause/stop controls, speed settings, and AI activity log.

## Development

```bash
npm install
npm run dev
```

## Tests & Typecheck

```bash
npm run typecheck
npm test
npm run build:mcp
```

## Build Installers

### macOS (`.dmg`)
```bash
npm run build:mac
```
Outputs `release/LLBS-Cuts-<version>-<arch>.dmg`.

### Windows (`.exe` NSIS installer)
```bash
npm run build:win
```
Outputs `release/LLBS-Cuts-Setup-<version>.exe`.

Or build for the current OS:
```bash
npm run build
```

## Connect Antigravity

1. Build the MCP bridge (included in `npm run compile` / `npm run build`):
   ```bash
   npm run build:mcp
   ```
2. Launch **LLBS Cuts** (`npm run dev` or the packaged app).
3. Click **Connect AI** in the top bar to copy the ready-to-paste MCP configuration, or paste the following into Antigravity's MCP settings:

```json
{
  "mcpServers": {
    "llbs-cuts": {
      "command": "node",
      "args": ["/Users/<you>/.../dist-mcp/server.js"]
    }
  }
}
```

### Path Notes
- **macOS**: Use forward slashes, e.g. `/Users/<you>/llbs-cuts/dist-mcp/server.js` (or `/Applications/LLBS Cuts.app/Contents/Resources/dist-mcp/server.js` when packaged).
- **Windows**: Use escaped backslashes (or forward slashes) in JSON, e.g. `C:\\Users\\<you>\\llbs-cuts\\dist-mcp\\server.js` (or `C:\\Program Files\\LLBS Cuts\\resources\\dist-mcp\\server.js` when packaged).
- Keep **LLBS Cuts** open while the AI edits; if LLBS Cuts is closed, MCP tools return `"Open LLBS Cuts first."`.

## Replacing the App Icon
If you design a new logo, replace these three files in `build/` (or regenerate `.icns` and `.ico` from your 1024x1024 PNG):
- `build/icon.png` (1024x1024 source PNG)
- `build/icon.icns` (macOS app & DMG icon)
- `build/icon.ico` (Windows app & NSIS installer icon)

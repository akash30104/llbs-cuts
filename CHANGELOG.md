# Changelog

All notable changes to LLBS Cuts will be documented in this file.

## [1.0.0] - 2026-11-25

### Added
- **Core Editor (Phase 1)**: Local MP4/MOV/MKV/WebM import, timeline scrubbing, draggable Start/End trim handles synced with `mm:ss.ms` inputs, clip splitting and deletion, 8-handle source-pixel crop overlay with `Free`, `9:16`, `1:1`, `4:5`, and `16:9` aspect locks, and local FFmpeg H.264/AAC export with progress and cancel.
- **AI Control & MCP Bridge (Phase 2)**: Token-authenticated localhost WebSocket bridge, bundled stdio MCP server (`dist-mcp/server.js`) with 19 tools, curved animated AI cursor overlay, single-step undo/redo, pause-on-user-input, `Esc` cancellation, cursor speed settings, and AI activity log.
- **Reference Presets (Phase 3)**: Built-in social presets, reference video analysis (metadata, 3% aspect snapping, 10% thumbnail, 3s looping hover preview, scene-cut rhythm detection), Review Preset modal, search/tags/sort, export/import packs, and animated AI preset execution.
- **Polish & Reliability (Phase 4)**: First-run welcome & interactive tutorial, validated Settings dialog (quality CRF, hardware acceleration with software fallback, dark/light/system themes), rotating local logs with path redaction, crash autosave/restore, global error boundary & error modal, native menu bar, shortcuts dialog, About & FFmpeg license notice, and macOS/Windows icons.

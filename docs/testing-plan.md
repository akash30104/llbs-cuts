# LLBS Cuts — User Testing Plan

## Goal
Validate installation, core editing (timestamps, cut, crop), presets, and Antigravity AI cursor control with real users before broad public launch.

## Participants (5–8 Users)
Recruit from the content & product team:
- **2–3 Editors** (daily Premiere/Resolve/CapCut users)
- **2 Social Media Managers** (Reels / Shorts / feed crops)
- **1–2 Content Creators / Founder** (mixed technical comfort)
- Ensure a mix of **macOS** (Apple Silicon & Intel) and **Windows 10/11** machines.

## Environment Setup
- Fresh user account or clean desktop environment without developer tools pre-configured.
- Provide 2 sample test clips (one 16:9 landscape clip >= 20s, one 9:16 fast-cut reference clip).
- Record screen + audio (with participant consent) and keep a stopwatch for task timing.

## Tasks (7 Core Tasks)
1. **Install & Launch**: Download from the website, open the unsigned build (`Right-click > Open` on macOS / `More info > Run anyway` on Windows), complete or skip the welcome tour.
2. **Open Video**: Open the 16:9 sample video using "Open video" or drag-and-drop.
3. **Trim (00:05 to 00:12)**: Set Start to `00:05.000` and End to `00:12.000` using handles, inputs, or `I`/`O` shortcuts.
4. **Crop to 9:16**: Select the `9:16` aspect button (or drag crop handles) and verify framing.
5. **Export**: Export to MP4 and play the exported file in QuickTime / Windows Media Player.
6. **Apply a Preset**: Switch to the **Presets** tab, preview and apply **Quick 15s Reel** (or create a preset from the reference clip), then press Undo (`Ctrl/Cmd+Z`).
7. **Connect Antigravity & Run One Prompt**: Open **Connect AI**, copy config into Antigravity, verify the green Connected indicator, and run: *"Trim from 5 seconds to 12 seconds, crop to 9:16, and export."*

## Success Criteria
- ≥ 80% of participants complete Tasks 1–6 unassisted.
- Zero unhandled crashes or silent export failures.
- Participants understand how to pause/stop (`Esc`) the AI cursor and undo an AI edit.

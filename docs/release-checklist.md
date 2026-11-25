# LLBS Cuts Release Checklist

1. **Bump Version**:
   - Update `"version"` in `package.json` (and `website/package.json` if needed).
2. **Update Changelog**:
   - Add a new `## [x.y.z] - YYYY-MM-DD` section at the top of `CHANGELOG.md`.
3. **Run Checks & Tests**:
   - `npm run typecheck`
   - `npm test` (`vitest run`)
   - `npm run build:mcp`
   - `cd website && npm run build`
4. **Build Installers**:
   - macOS: `npm run build:mac` -> verify `release/LLBS-Cuts-<version>-arm64.dmg` (and `x64` on Intel/CI)
   - Windows: `npm run build:win` -> verify `release/LLBS-Cuts-Setup-<version>.exe`
   - Confirm `ffmpeg` and `dist-mcp/server.js` are unpacked and executable inside packaged resources.
5. **Clean-Machine Verification**:
   - Install on a clean Mac & clean Windows PC.
   - Test: Open video, Trim 5s–12s, Crop 9:16, Export, playback verification.
   - Test: Connect Antigravity using the **Connect AI** path from the installed app and run a prompt.
6. **Publish GitHub Release**:
   - Tag release (`git tag v<version> && git push origin v<version>`).
   - Upload `.dmg`, `.exe`, and auto-updater metadata files (`latest-mac.yml`, `latest.yml`, `.blockmap`).
   - Verify auto-update detection from previous version (`1.0.0` -> `1.0.1`).
7. **Update Website**:
   - Push to `main` so `.github/workflows/deploy-website.yml` deploys `website/dist` to GitHub Pages.
   - Verify the Download page detects OS and links to the latest GitHub Release assets.

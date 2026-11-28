import fs from 'node:fs';
import path from 'node:path';

function copyDirRecursive(srcDir: string, dstDir: string): void {
  fs.mkdirSync(dstDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, dstPath);
    } else if (entry.isFile() && !fs.existsSync(dstPath)) {
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

function rewritePresetAssetPaths(presetsDir: string, legacyDir: string, newDir: string): void {
  if (!fs.existsSync(presetsDir)) return;
  const escapedLegacy = JSON.stringify(legacyDir).slice(1, -1);
  const escapedNew = JSON.stringify(newDir).slice(1, -1);
  for (const entry of fs.readdirSync(presetsDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    const filePath = path.join(presetsDir, entry.name);
    try {
      let updated = fs.readFileSync(filePath, 'utf8');
      let changed = false;
      if (escapedLegacy !== legacyDir && updated.includes(escapedLegacy)) {
        updated = updated.split(escapedLegacy).join(escapedNew);
        changed = true;
      }
      if (updated.includes(legacyDir)) {
        updated = updated.split(legacyDir).join(newDir);
        changed = true;
      }
      if (changed) {
        fs.writeFileSync(filePath, updated, 'utf8');
      }
    } catch {
      // ignore unreadable/invalid preset JSON; Zod handles it on load
    }
  }
}

/**
 * One-time non-destructive migration of settings, presets, autosave, and logs
 * from the legacy "CutCraft" userData folder into "LLBS Cuts".
 */
export function migrateLegacyUserData(legacyDir: string, newDir: string): boolean {
  const marker = path.join(newDir, '.migrated-from-cutcraft');
  if (!fs.existsSync(legacyDir) || fs.existsSync(marker)) {
    return false;
  }

  fs.mkdirSync(newDir, { recursive: true });

  const singleFiles = ['settings.json', 'autosave.json'];
  for (const file of singleFiles) {
    const src = path.join(legacyDir, file);
    const dst = path.join(newDir, file);
    if (fs.existsSync(src) && !fs.existsSync(dst)) {
      fs.copyFileSync(src, dst);
    }
  }

  const dirs = ['presets', 'logs'];
  for (const dir of dirs) {
    const src = path.join(legacyDir, dir);
    const dst = path.join(newDir, dir);
    if (fs.existsSync(src)) {
      copyDirRecursive(src, dst);
    }
  }

  rewritePresetAssetPaths(path.join(newDir, 'presets'), legacyDir, newDir);
  fs.writeFileSync(marker, new Date().toISOString(), 'utf8');
  return true;
}

"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.migrateLegacyUserData = migrateLegacyUserData;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
function copyDirRecursive(srcDir, dstDir) {
    node_fs_1.default.mkdirSync(dstDir, { recursive: true });
    for (const entry of node_fs_1.default.readdirSync(srcDir, { withFileTypes: true })) {
        const srcPath = node_path_1.default.join(srcDir, entry.name);
        const dstPath = node_path_1.default.join(dstDir, entry.name);
        if (entry.isDirectory()) {
            copyDirRecursive(srcPath, dstPath);
        }
        else if (entry.isFile() && !node_fs_1.default.existsSync(dstPath)) {
            node_fs_1.default.copyFileSync(srcPath, dstPath);
        }
    }
}
function rewritePresetAssetPaths(presetsDir, legacyDir, newDir) {
    if (!node_fs_1.default.existsSync(presetsDir))
        return;
    const escapedLegacy = JSON.stringify(legacyDir).slice(1, -1);
    const escapedNew = JSON.stringify(newDir).slice(1, -1);
    for (const entry of node_fs_1.default.readdirSync(presetsDir, { withFileTypes: true })) {
        if (!entry.isFile() || !entry.name.endsWith('.json'))
            continue;
        const filePath = node_path_1.default.join(presetsDir, entry.name);
        try {
            let updated = node_fs_1.default.readFileSync(filePath, 'utf8');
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
                node_fs_1.default.writeFileSync(filePath, updated, 'utf8');
            }
        }
        catch {
            // ignore unreadable/invalid preset JSON; Zod handles it on load
        }
    }
}
/**
 * One-time non-destructive migration of settings, presets, autosave, and logs
 * from the legacy "CutCraft" userData folder into "LLBS Cuts".
 */
function migrateLegacyUserData(legacyDir, newDir) {
    const marker = node_path_1.default.join(newDir, '.migrated-from-cutcraft');
    if (!node_fs_1.default.existsSync(legacyDir) || node_fs_1.default.existsSync(marker)) {
        return false;
    }
    node_fs_1.default.mkdirSync(newDir, { recursive: true });
    const singleFiles = ['settings.json', 'autosave.json'];
    for (const file of singleFiles) {
        const src = node_path_1.default.join(legacyDir, file);
        const dst = node_path_1.default.join(newDir, file);
        if (node_fs_1.default.existsSync(src) && !node_fs_1.default.existsSync(dst)) {
            node_fs_1.default.copyFileSync(src, dst);
        }
    }
    const dirs = ['presets', 'logs'];
    for (const dir of dirs) {
        const src = node_path_1.default.join(legacyDir, dir);
        const dst = node_path_1.default.join(newDir, dir);
        if (node_fs_1.default.existsSync(src)) {
            copyDirRecursive(src, dst);
        }
    }
    rewritePresetAssetPaths(node_path_1.default.join(newDir, 'presets'), legacyDir, newDir);
    node_fs_1.default.writeFileSync(marker, new Date().toISOString(), 'utf8');
    return true;
}
//# sourceMappingURL=migration.js.map
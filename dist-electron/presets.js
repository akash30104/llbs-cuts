"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setPresetsRootOverride = setPresetsRootOverride;
exports.getPresetsRootDir = getPresetsRootDir;
exports.getPresetAssetsDir = getPresetAssetsDir;
exports.ensureBuiltInPresets = ensureBuiltInPresets;
exports.loadAllPresets = loadAllPresets;
exports.savePreset = savePreset;
exports.touchPresetLastUsed = touchPresetLastUsed;
exports.duplicatePreset = duplicatePreset;
exports.deletePreset = deletePreset;
exports.exportPresetToFile = exportPresetToFile;
exports.importPresetsFromFile = importPresetsFromFile;
const node_crypto_1 = __importDefault(require("node:crypto"));
const node_fs_1 = __importDefault(require("node:fs"));
const node_os_1 = __importDefault(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
const electron_1 = require("electron");
const presetSchema_1 = require("./presetSchema");
let presetsRootOverride = null;
function setPresetsRootOverride(dir) {
    presetsRootOverride = dir;
}
function getPresetsRootDir() {
    if (presetsRootOverride)
        return presetsRootOverride;
    return node_path_1.default.join(electron_1.app.getPath('userData'), 'presets');
}
function getPresetAssetsDir(presetId) {
    const base = node_path_1.default.join(getPresetsRootDir(), 'assets');
    return presetId ? node_path_1.default.join(base, presetId) : base;
}
function makeGradientSvg(title, badge, colorA, colorB) {
    const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
  <defs>
    <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${colorA}" />
      <stop offset="100%" stop-color="${colorB}" />
    </linearGradient>
  </defs>
  <rect width="640" height="360" fill="url(#g)" />
  <circle cx="520" cy="80" r="110" fill="rgba(255,255,255,0.08)" />
  <circle cx="110" cy="300" r="90" fill="rgba(0,0,0,0.16)" />
  <text x="40" y="170" fill="#ffffff" font-family="system-ui, -apple-system, sans-serif" font-size="34" font-weight="700">${esc(title)}</text>
  <rect x="40" y="196" width="140" height="36" rx="18" fill="rgba(0,0,0,0.38)" />
  <text x="110" y="220" text-anchor="middle" fill="#ffffff" font-family="ui-monospace, monospace" font-size="18" font-weight="600">${esc(badge)}</text>
</svg>`;
}
const LEGACY_GENERIC_IDS = [
    'builtin-instagram-reel',
    'builtin-youtube-short',
    'builtin-square-post',
    'builtin-portrait-post',
    'builtin-youtube-16-9',
    'builtin-quick-15s-reel',
];
const BUILTIN_SPECS = [
    {
        id: 'ref-5-viral',
        name: 'Ref 5 — Viral Kinetic',
        description: 'ref5-style: 9:16, #FFF200/#0A0A0A, 70% B-roll, 1s reset pause, -14 LUFS.',
        aspect: '9:16',
        lengthMode: 'max',
        seconds: 90,
        rhythmMode: 'pattern',
        shotLengths: [2.5, 3.0, 2.5, 3.5],
        tags: ['ref5', 'viral', '9:16', 'kinetic'],
        colorA: '#0A0A0A',
        colorB: '#27272A',
        accentText: '#FFF200',
        relativeRefVideo: 'ref5_assembled_video.mp4',
    },
    {
        id: 'ref-3-kinetic',
        name: 'Ref 3 — Minimalist Letterbox',
        description: '1080x608 middle-third 16:9 window on black 9:16, Impact white subs, -14 LUFS.',
        aspect: '9:16',
        lengthMode: 'max',
        seconds: 90,
        rhythmMode: 'none',
        shotLengths: [],
        tags: ['ref3', 'letterbox', '9:16', 'minimal'],
        colorA: '#111111',
        colorB: '#292524',
        accentText: '#FFFFFF',
        relativeRefVideo: node_path_1.default.join('references', 'ref3', 'reference_3_source.mp4'),
    },
    {
        id: 'ref-4-split',
        name: 'Ref 4 — Split-Screen Highlight',
        description: '50/50 Host/Guest MCU split + 3-6s B-roll cutaways, #FFD700 center banner, -14 LUFS.',
        aspect: '9:16',
        lengthMode: 'max',
        seconds: 90,
        rhythmMode: 'pattern',
        shotLengths: [4.5, 3.0, 4.5, 3.0],
        tags: ['ref4', 'split-screen', '9:16', 'b-roll'],
        colorA: '#18181B',
        colorB: '#422006',
        accentText: '#FFD700',
    },
    {
        id: 'ref-11-banner',
        name: 'Ref 11 — Orange Banner Word',
        description: '#FF8400 header banner, 1080x940 window, 0.6s B&W hook, MyHandwriting subs, -14 LUFS.',
        aspect: '9:16',
        lengthMode: 'max',
        seconds: 90,
        rhythmMode: 'pattern',
        shotLengths: [5.0, 4.5, 5.0],
        tags: ['ref11', 'orange', '9:16', 'banner'],
        colorA: '#9A3412',
        colorB: '#0A0A0A',
        accentText: '#FF8400',
    },
    {
        id: 'ref-header-banner',
        name: 'Reel Editor — Dual Banner',
        description: '#EA8207 two-line header banner, zero-yellow orange subs, 1080x940 window, -14 LUFS.',
        aspect: '9:16',
        lengthMode: 'max',
        seconds: 60,
        rhythmMode: 'pattern',
        shotLengths: [5.5, 5.0, 5.5],
        tags: ['reel-editor', 'banner', '9:16', 'podcast'],
        colorA: '#7C2D12',
        colorB: '#18181B',
        accentText: '#EA8207',
    },
];
function getReelEditorRootDir() {
    const candidates = [
        process.env.LLBS_REEL_EDITOR_DIR,
        typeof process.resourcesPath === 'string'
            ? node_path_1.default.join(process.resourcesPath, 'reel-engine')
            : undefined,
        node_path_1.default.resolve(__dirname, '..', 'reel-engine'),
        node_path_1.default.resolve(process.cwd(), 'reel-engine'),
        node_path_1.default.join(node_os_1.default.homedir(), '.gemini', 'antigravity', 'scratch', 'reel-editor'),
    ];
    for (const dir of candidates) {
        if (dir && node_fs_1.default.existsSync(dir))
            return dir;
    }
    return node_path_1.default.join(node_os_1.default.homedir(), '.gemini', 'antigravity', 'scratch', 'reel-editor');
}
function ensureBuiltInPresets() {
    const root = getPresetsRootDir();
    node_fs_1.default.mkdirSync(root, { recursive: true });
    // Clean up old generic placeholder presets so only user's Reel Editor Style References remain
    for (const legacyId of LEGACY_GENERIC_IDS) {
        const legacyJson = node_path_1.default.join(root, `${legacyId}.json`);
        if (node_fs_1.default.existsSync(legacyJson)) {
            node_fs_1.default.rmSync(legacyJson, { force: true });
        }
        const legacyAssets = getPresetAssetsDir(legacyId);
        if (node_fs_1.default.existsSync(legacyAssets)) {
            node_fs_1.default.rmSync(legacyAssets, { recursive: true, force: true });
        }
    }
    const reelEditorRoot = getReelEditorRootDir();
    for (const spec of BUILTIN_SPECS) {
        const jsonPath = node_path_1.default.join(root, `${spec.id}.json`);
        const assetDir = getPresetAssetsDir(spec.id);
        const thumbPath = node_path_1.default.join(assetDir, 'thumbnail.svg');
        if (!node_fs_1.default.existsSync(thumbPath)) {
            node_fs_1.default.mkdirSync(assetDir, { recursive: true });
            const badge = spec.lengthMode === 'keep'
                ? spec.aspect
                : `${spec.aspect} · ${spec.lengthMode === 'max' ? '≤' : ''}${spec.seconds}s`;
            node_fs_1.default.writeFileSync(thumbPath, makeGradientSvg(spec.name, badge, spec.colorA, spec.accentText || spec.colorB), 'utf8');
        }
        const refVideoFull = spec.relativeRefVideo
            ? node_path_1.default.join(reelEditorRoot, spec.relativeRefVideo)
            : undefined;
        const resolvedRefVideo = refVideoFull && node_fs_1.default.existsSync(refVideoFull) ? refVideoFull : undefined;
        if (!node_fs_1.default.existsSync(jsonPath)) {
            const preset = {
                version: 1,
                id: spec.id,
                name: spec.name,
                description: spec.description,
                createdAt: '2026-01-01T00:00:00.000Z',
                builtIn: true,
                reference: {
                    ...(resolvedRefVideo ? { videoPath: resolvedRefVideo } : {}),
                    thumbnailPath: thumbPath,
                    duration: spec.seconds,
                    width: 1080,
                    height: 1920,
                },
                crop: {
                    aspect: spec.aspect,
                    anchor: 'center',
                },
                length: {
                    mode: spec.lengthMode,
                    seconds: spec.seconds,
                },
                rhythm: {
                    mode: spec.rhythmMode,
                    shotLengths: spec.shotLengths,
                },
                tags: spec.tags,
            };
            node_fs_1.default.writeFileSync(jsonPath, JSON.stringify(preset, null, 2), 'utf8');
        }
    }
    // Seed bundled default locked reference presets (Orange Banner & Stubborn Heart ❤️)
    // so anyone downloading LLBS Cuts gets both locked references with portable local asset paths.
    const defaultPresetsDir = node_path_1.default.join(reelEditorRoot, 'default-presets');
    if (!presetsRootOverride && node_fs_1.default.existsSync(defaultPresetsDir)) {
        const dpEntries = node_fs_1.default.readdirSync(defaultPresetsDir, { withFileTypes: true });
        for (const entry of dpEntries) {
            if (!entry.isFile() || !entry.name.endsWith('.json'))
                continue;
            const srcJson = node_path_1.default.join(defaultPresetsDir, entry.name);
            try {
                const raw = JSON.parse(node_fs_1.default.readFileSync(srcJson, 'utf8'));
                const parsedSeed = presetSchema_1.PresetSchema.safeParse(raw);
                if (!parsedSeed.success)
                    continue;
                const presetData = parsedSeed.data;
                const pid = presetData.id;
                const dstJson = node_path_1.default.join(root, `${pid}.json`);
                const srcAssetDir = node_path_1.default.join(defaultPresetsDir, 'assets', pid);
                const dstAssetDir = getPresetAssetsDir(pid);
                if (node_fs_1.default.existsSync(srcAssetDir)) {
                    node_fs_1.default.mkdirSync(dstAssetDir, { recursive: true });
                    for (const assetFile of node_fs_1.default.readdirSync(srcAssetDir)) {
                        const sf = node_path_1.default.join(srcAssetDir, assetFile);
                        const df = node_path_1.default.join(dstAssetDir, assetFile);
                        if (!node_fs_1.default.statSync(sf).isFile())
                            continue;
                        if (!node_fs_1.default.existsSync(df) || (assetFile.endsWith('.cube') && node_fs_1.default.statSync(sf).size !== node_fs_1.default.statSync(df).size)) {
                            node_fs_1.default.copyFileSync(sf, df);
                        }
                    }
                }
                const resolveLocalAsset = (val) => {
                    if (!val)
                        return undefined;
                    const filePart = node_path_1.default.basename(val);
                    const localCandidate = node_path_1.default.join(dstAssetDir, filePart);
                    if (node_fs_1.default.existsSync(localCandidate))
                        return localCandidate;
                    return node_fs_1.default.existsSync(val) ? val : undefined;
                };
                const resolveRefVideo = (val) => {
                    if (!val)
                        return undefined;
                    const filePart = node_path_1.default.basename(val);
                    for (const cand of [
                        node_path_1.default.join(dstAssetDir, filePart),
                        node_path_1.default.join(reelEditorRoot, 'references', filePart),
                        node_path_1.default.join(reelEditorRoot, filePart),
                        val,
                    ]) {
                        if (cand && node_fs_1.default.existsSync(cand))
                            return node_path_1.default.resolve(cand);
                    }
                    return undefined;
                };
                const refVideoResolved = resolveRefVideo(presetData.reference.videoPath);
                const thumbResolved = resolveLocalAsset(presetData.reference.thumbnailPath);
                const prevResolved = resolveLocalAsset(presetData.reference.previewPath);
                const lutResolved = resolveLocalAsset(presetData.styleProfile?.colorGrade?.cubeLutPath);
                const portablePreset = {
                    ...presetData,
                    locked: presetData.locked ?? false,
                    reference: {
                        ...presetData.reference,
                        ...(refVideoResolved ? { videoPath: refVideoResolved } : {}),
                        ...(thumbResolved ? { thumbnailPath: thumbResolved } : {}),
                        ...(prevResolved ? { previewPath: prevResolved } : {}),
                    },
                    ...(presetData.styleProfile
                        ? {
                            styleProfile: {
                                ...presetData.styleProfile,
                                ...(presetData.styleProfile.colorGrade
                                    ? {
                                        colorGrade: {
                                            ...presetData.styleProfile.colorGrade,
                                            ...(lutResolved ? { cubeLutPath: lutResolved } : {}),
                                        },
                                    }
                                    : {}),
                            },
                        }
                        : {}),
                };
                const isWeakGrade = (f) => f === 'eq=contrast=1.06:saturation=1.02' || f === 'eq=contrast=1.10:saturation=1.12';
                let shouldWrite = !node_fs_1.default.existsSync(dstJson);
                if (!shouldWrite) {
                    try {
                        const cur = presetSchema_1.PresetSchema.safeParse(JSON.parse(node_fs_1.default.readFileSync(dstJson, 'utf8')));
                        if (!cur.success ||
                            (Boolean(presetData.locked) && !cur.data.locked) ||
                            (thumbResolved && (!cur.data.reference.thumbnailPath || !node_fs_1.default.existsSync(cur.data.reference.thumbnailPath))) ||
                            (refVideoResolved && (!cur.data.reference.videoPath || !node_fs_1.default.existsSync(cur.data.reference.videoPath))) ||
                            (isWeakGrade(cur.data.styleProfile?.colorGrade?.ffmpegFilter) &&
                                !isWeakGrade(presetData.styleProfile?.colorGrade?.ffmpegFilter)) ||
                            (presetData.styleProfile?.colorGrade && !cur.data.styleProfile?.colorGrade)) {
                            shouldWrite = true;
                        }
                    }
                    catch {
                        shouldWrite = true;
                    }
                }
                if (shouldWrite) {
                    node_fs_1.default.writeFileSync(dstJson, JSON.stringify(portablePreset, null, 2), 'utf8');
                }
            }
            catch {
                // ignore malformed default preset file
            }
        }
    }
}
function loadAllPresets() {
    ensureBuiltInPresets();
    const root = getPresetsRootDir();
    const entries = node_fs_1.default.readdirSync(root, { withFileTypes: true });
    const presets = [];
    const warnings = [];
    for (const entry of entries) {
        if (!entry.isFile() || !entry.name.endsWith('.json'))
            continue;
        const filePath = node_path_1.default.join(root, entry.name);
        try {
            const raw = JSON.parse(node_fs_1.default.readFileSync(filePath, 'utf8'));
            const parsed = presetSchema_1.PresetSchema.safeParse(raw);
            if (!parsed.success) {
                warnings.push(`Invalid preset (${entry.name}): schema validation failed.`);
                continue;
            }
            presets.push(parsed.data);
        }
        catch {
            warnings.push(`Invalid preset (${entry.name}): corrupted JSON.`);
        }
    }
    return { presets, warnings };
}
function savePreset(presetInput) {
    const parsed = presetSchema_1.PresetSchema.parse(presetInput);
    const root = getPresetsRootDir();
    node_fs_1.default.mkdirSync(root, { recursive: true });
    const filePath = node_path_1.default.join(root, `${parsed.id}.json`);
    if (node_fs_1.default.existsSync(filePath)) {
        try {
            const existing = presetSchema_1.PresetSchema.safeParse(JSON.parse(node_fs_1.default.readFileSync(filePath, 'utf8')));
            if (existing.success && existing.data.locked) {
                throw new Error('Locked reference preset cannot be overwritten. Duplicate it instead.');
            }
        }
        catch (err) {
            if (err instanceof Error && /locked/i.test(err.message)) {
                throw err;
            }
        }
    }
    node_fs_1.default.writeFileSync(filePath, JSON.stringify(parsed, null, 2), 'utf8');
    return parsed;
}
function touchPresetLastUsed(presetId) {
    const filePath = node_path_1.default.join(getPresetsRootDir(), `${presetId}.json`);
    if (!node_fs_1.default.existsSync(filePath))
        return null;
    const raw = JSON.parse(node_fs_1.default.readFileSync(filePath, 'utf8'));
    const parsed = presetSchema_1.PresetSchema.parse(raw);
    const updated = { ...parsed, lastUsedAt: new Date().toISOString() };
    node_fs_1.default.writeFileSync(filePath, JSON.stringify(updated, null, 2), 'utf8');
    return updated;
}
function duplicatePreset(presetId) {
    const sourceFile = node_path_1.default.join(getPresetsRootDir(), `${presetId}.json`);
    if (!node_fs_1.default.existsSync(sourceFile)) {
        throw new Error(`Preset "${presetId}" not found.`);
    }
    const source = presetSchema_1.PresetSchema.parse(JSON.parse(node_fs_1.default.readFileSync(sourceFile, 'utf8')));
    const newId = node_crypto_1.default.randomUUID();
    const newAssetsDir = getPresetAssetsDir(newId);
    node_fs_1.default.mkdirSync(newAssetsDir, { recursive: true });
    let thumbnailPath = source.reference.thumbnailPath;
    let previewPath = source.reference.previewPath;
    if (thumbnailPath && node_fs_1.default.existsSync(thumbnailPath)) {
        const destThumb = node_path_1.default.join(newAssetsDir, node_path_1.default.basename(thumbnailPath));
        node_fs_1.default.copyFileSync(thumbnailPath, destThumb);
        thumbnailPath = destThumb;
    }
    if (previewPath && node_fs_1.default.existsSync(previewPath)) {
        const destPrev = node_path_1.default.join(newAssetsDir, node_path_1.default.basename(previewPath));
        node_fs_1.default.copyFileSync(previewPath, destPrev);
        previewPath = destPrev;
    }
    const copy = {
        ...source,
        id: newId,
        name: `${source.name} Copy`,
        createdAt: new Date().toISOString(),
        builtIn: false,
        locked: false,
        reference: {
            ...source.reference,
            thumbnailPath,
            previewPath,
        },
    };
    return savePreset(copy);
}
function deletePreset(presetId) {
    const filePath = node_path_1.default.join(getPresetsRootDir(), `${presetId}.json`);
    if (!node_fs_1.default.existsSync(filePath)) {
        throw new Error(`Preset "${presetId}" not found.`);
    }
    const parsed = presetSchema_1.PresetSchema.parse(JSON.parse(node_fs_1.default.readFileSync(filePath, 'utf8')));
    if (parsed.locked) {
        throw new Error('Locked reference preset cannot be deleted. Duplicate it instead.');
    }
    if (parsed.builtIn) {
        throw new Error('Built-in presets cannot be deleted. You can duplicate it instead.');
    }
    node_fs_1.default.unlinkSync(filePath);
    const assetDir = getPresetAssetsDir(presetId);
    if (node_fs_1.default.existsSync(assetDir)) {
        node_fs_1.default.rmSync(assetDir, { recursive: true, force: true });
    }
}
function exportPresetToFile(presetId, outputPath) {
    const filePath = node_path_1.default.join(getPresetsRootDir(), `${presetId}.json`);
    if (!node_fs_1.default.existsSync(filePath)) {
        throw new Error(`Preset "${presetId}" not found.`);
    }
    const parsed = presetSchema_1.PresetSchema.parse(JSON.parse(node_fs_1.default.readFileSync(filePath, 'utf8')));
    const exportable = {
        ...parsed,
        builtIn: false,
    };
    node_fs_1.default.writeFileSync(node_path_1.default.resolve(outputPath), JSON.stringify(exportable, null, 2), 'utf8');
}
function importPresetsFromFile(inputPath) {
    const resolved = node_path_1.default.resolve(inputPath);
    if (!node_fs_1.default.existsSync(resolved)) {
        throw new Error(`Import file not found: ${resolved}`);
    }
    const raw = JSON.parse(node_fs_1.default.readFileSync(resolved, 'utf8'));
    const imported = [];
    const warnings = [];
    // Support single preset, array of presets, or { version: 1, presets: [...] } pack
    let candidates = [];
    if (Array.isArray(raw)) {
        candidates = raw;
    }
    else if (raw && typeof raw === 'object' && Array.isArray(raw.presets)) {
        const pack = presetSchema_1.PresetPackSchema.safeParse(raw);
        if (pack.success) {
            candidates = pack.data.presets;
        }
        else {
            candidates = raw.presets;
        }
    }
    else {
        candidates = [raw];
    }
    for (let i = 0; i < candidates.length; i++) {
        const parsed = presetSchema_1.PresetSchema.safeParse(candidates[i]);
        if (!parsed.success) {
            warnings.push(`Invalid preset at item #${i + 1}: skipped.`);
            continue;
        }
        const newId = node_crypto_1.default.randomUUID();
        const saved = savePreset({
            ...parsed.data,
            id: newId,
            builtIn: false,
            createdAt: new Date().toISOString(),
        });
        imported.push(saved);
    }
    if (imported.length === 0 && warnings.length > 0) {
        throw new Error(warnings[0]);
    }
    return { imported, warnings };
}
//# sourceMappingURL=presets.js.map
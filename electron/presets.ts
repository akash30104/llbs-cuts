import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app } from 'electron';
import { type Preset, type PresetLoadResult, PresetPackSchema, PresetSchema } from './presetSchema';

let presetsRootOverride: string | null = null;

export function setPresetsRootOverride(dir: string | null): void {
  presetsRootOverride = dir;
}

export function getPresetsRootDir(): string {
  if (presetsRootOverride) return presetsRootOverride;
  return path.join(app.getPath('userData'), 'presets');
}

export function getPresetAssetsDir(presetId?: string): string {
  const base = path.join(getPresetsRootDir(), 'assets');
  return presetId ? path.join(base, presetId) : base;
}

function makeGradientSvg(title: string, badge: string, colorA: string, colorB: string): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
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

interface BuiltInSpec {
  id: string;
  name: string;
  description: string;
  aspect: string;
  lengthMode: 'exact' | 'max' | 'keep';
  seconds: number;
  rhythmMode: 'none' | 'even' | 'pattern';
  shotLengths: number[];
  tags: string[];
  colorA: string;
  colorB: string;
  accentText?: string;
  relativeRefVideo?: string;
}

const LEGACY_GENERIC_IDS = [
  'builtin-instagram-reel',
  'builtin-youtube-short',
  'builtin-square-post',
  'builtin-portrait-post',
  'builtin-youtube-16-9',
  'builtin-quick-15s-reel',
];

const BUILTIN_SPECS: BuiltInSpec[] = [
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
    relativeRefVideo: path.join('references', 'ref3', 'reference_3_source.mp4'),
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

function getReelEditorRootDir(): string {
  const candidates = [
    process.env.LLBS_REEL_EDITOR_DIR,
    typeof process.resourcesPath === 'string'
      ? path.join(process.resourcesPath, 'reel-engine')
      : undefined,
    path.resolve(__dirname, '..', 'reel-engine'),
    path.resolve(process.cwd(), 'reel-engine'),
    path.join(os.homedir(), '.gemini', 'antigravity', 'scratch', 'reel-editor'),
  ];
  for (const dir of candidates) {
    if (dir && fs.existsSync(dir)) return dir;
  }
  return path.join(os.homedir(), '.gemini', 'antigravity', 'scratch', 'reel-editor');
}

export function ensureBuiltInPresets(): void {
  const root = getPresetsRootDir();
  fs.mkdirSync(root, { recursive: true });

  // Clean up old generic placeholder presets so only user's Reel Editor Style References remain
  for (const legacyId of LEGACY_GENERIC_IDS) {
    const legacyJson = path.join(root, `${legacyId}.json`);
    if (fs.existsSync(legacyJson)) {
      fs.rmSync(legacyJson, { force: true });
    }
    const legacyAssets = getPresetAssetsDir(legacyId);
    if (fs.existsSync(legacyAssets)) {
      fs.rmSync(legacyAssets, { recursive: true, force: true });
    }
  }

  const reelEditorRoot = getReelEditorRootDir();

  for (const spec of BUILTIN_SPECS) {
    const jsonPath = path.join(root, `${spec.id}.json`);
    const assetDir = getPresetAssetsDir(spec.id);
    const thumbPath = path.join(assetDir, 'thumbnail.svg');

    if (!fs.existsSync(thumbPath)) {
      fs.mkdirSync(assetDir, { recursive: true });
      const badge =
        spec.lengthMode === 'keep'
          ? spec.aspect
          : `${spec.aspect} · ${spec.lengthMode === 'max' ? '≤' : ''}${spec.seconds}s`;
      fs.writeFileSync(
        thumbPath,
        makeGradientSvg(spec.name, badge, spec.colorA, spec.accentText || spec.colorB),
        'utf8'
      );
    }

    const refVideoFull = spec.relativeRefVideo
      ? path.join(reelEditorRoot, spec.relativeRefVideo)
      : undefined;
    const resolvedRefVideo = refVideoFull && fs.existsSync(refVideoFull) ? refVideoFull : undefined;

    if (!fs.existsSync(jsonPath)) {
      const preset: Preset = {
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
      fs.writeFileSync(jsonPath, JSON.stringify(preset, null, 2), 'utf8');
    }
  }

  // Seed bundled default locked reference presets (Orange Banner & Stubborn Heart ❤️)
  // so anyone downloading LLBS Cuts gets both locked references with portable local asset paths.
  const defaultPresetsDir = path.join(reelEditorRoot, 'default-presets');
  if (!presetsRootOverride && fs.existsSync(defaultPresetsDir)) {
    const dpEntries = fs.readdirSync(defaultPresetsDir, { withFileTypes: true });
    for (const entry of dpEntries) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      const srcJson = path.join(defaultPresetsDir, entry.name);
      try {
        const raw = JSON.parse(fs.readFileSync(srcJson, 'utf8'));
        const parsedSeed = PresetSchema.safeParse(raw);
        if (!parsedSeed.success) continue;
        const presetData = parsedSeed.data;
        const pid = presetData.id;
        const dstJson = path.join(root, `${pid}.json`);
        const srcAssetDir = path.join(defaultPresetsDir, 'assets', pid);
        const dstAssetDir = getPresetAssetsDir(pid);
        if (fs.existsSync(srcAssetDir)) {
          fs.mkdirSync(dstAssetDir, { recursive: true });
          for (const assetFile of fs.readdirSync(srcAssetDir)) {
            const sf = path.join(srcAssetDir, assetFile);
            const df = path.join(dstAssetDir, assetFile);
            if (!fs.statSync(sf).isFile()) continue;
            if (!fs.existsSync(df) || (assetFile.endsWith('.cube') && fs.statSync(sf).size !== fs.statSync(df).size)) {
              fs.copyFileSync(sf, df);
            }
          }
        }
        const resolveLocalAsset = (val?: string): string | undefined => {
          if (!val) return undefined;
          const filePart = path.basename(val);
          const localCandidate = path.join(dstAssetDir, filePart);
          if (fs.existsSync(localCandidate)) return localCandidate;
          return fs.existsSync(val) ? val : undefined;
        };
        const resolveRefVideo = (val?: string): string | undefined => {
          if (!val) return undefined;
          const filePart = path.basename(val);
          for (const cand of [
            path.join(dstAssetDir, filePart),
            path.join(reelEditorRoot, 'references', filePart),
            path.join(reelEditorRoot, filePart),
            val,
          ]) {
            if (cand && fs.existsSync(cand)) return path.resolve(cand);
          }
          return undefined;
        };
        const refVideoResolved = resolveRefVideo(presetData.reference.videoPath);
        const thumbResolved = resolveLocalAsset(presetData.reference.thumbnailPath);
        const prevResolved = resolveLocalAsset(presetData.reference.previewPath);
        const lutResolved = resolveLocalAsset(presetData.styleProfile?.colorGrade?.cubeLutPath);

        const portablePreset: Preset = {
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

        const isWeakGrade = (f?: string) =>
          f === 'eq=contrast=1.06:saturation=1.02' || f === 'eq=contrast=1.10:saturation=1.12';
        let shouldWrite = !fs.existsSync(dstJson);
        if (!shouldWrite) {
          try {
            const cur = PresetSchema.safeParse(JSON.parse(fs.readFileSync(dstJson, 'utf8')));
            if (
              !cur.success ||
              (Boolean(presetData.locked) && !cur.data.locked) ||
              (thumbResolved && (!cur.data.reference.thumbnailPath || !fs.existsSync(cur.data.reference.thumbnailPath))) ||
              (refVideoResolved && (!cur.data.reference.videoPath || !fs.existsSync(cur.data.reference.videoPath))) ||
              (isWeakGrade(cur.data.styleProfile?.colorGrade?.ffmpegFilter) &&
                !isWeakGrade(presetData.styleProfile?.colorGrade?.ffmpegFilter)) ||
              (presetData.styleProfile?.colorGrade && !cur.data.styleProfile?.colorGrade)
            ) {
              shouldWrite = true;
            }
          } catch {
            shouldWrite = true;
          }
        }
        if (shouldWrite) {
          fs.writeFileSync(dstJson, JSON.stringify(portablePreset, null, 2), 'utf8');
        }
      } catch {
        // ignore malformed default preset file
      }
    }
  }
}

export function loadAllPresets(): PresetLoadResult {
  ensureBuiltInPresets();
  const root = getPresetsRootDir();
  const entries = fs.readdirSync(root, { withFileTypes: true });
  const presets: Preset[] = [];
  const warnings: string[] = [];

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    const filePath = path.join(root, entry.name);
    try {
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      const parsed = PresetSchema.safeParse(raw);
      if (!parsed.success) {
        warnings.push(`Invalid preset (${entry.name}): schema validation failed.`);
        continue;
      }
      presets.push(parsed.data);
    } catch {
      warnings.push(`Invalid preset (${entry.name}): corrupted JSON.`);
    }
  }

  return { presets, warnings };
}

export function savePreset(presetInput: Preset): Preset {
  const parsed = PresetSchema.parse(presetInput);
  const root = getPresetsRootDir();
  fs.mkdirSync(root, { recursive: true });
  const filePath = path.join(root, `${parsed.id}.json`);
  if (fs.existsSync(filePath)) {
    try {
      const existing = PresetSchema.safeParse(JSON.parse(fs.readFileSync(filePath, 'utf8')));
      if (existing.success && existing.data.locked) {
        throw new Error('Locked reference preset cannot be overwritten. Duplicate it instead.');
      }
    } catch (err) {
      if (err instanceof Error && /locked/i.test(err.message)) {
        throw err;
      }
    }
  }
  fs.writeFileSync(filePath, JSON.stringify(parsed, null, 2), 'utf8');
  return parsed;
}

export function touchPresetLastUsed(presetId: string): Preset | null {
  const filePath = path.join(getPresetsRootDir(), `${presetId}.json`);
  if (!fs.existsSync(filePath)) return null;
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const parsed = PresetSchema.parse(raw);
  const updated: Preset = { ...parsed, lastUsedAt: new Date().toISOString() };
  fs.writeFileSync(filePath, JSON.stringify(updated, null, 2), 'utf8');
  return updated;
}

export function duplicatePreset(presetId: string): Preset {
  const sourceFile = path.join(getPresetsRootDir(), `${presetId}.json`);
  if (!fs.existsSync(sourceFile)) {
    throw new Error(`Preset "${presetId}" not found.`);
  }
  const source = PresetSchema.parse(JSON.parse(fs.readFileSync(sourceFile, 'utf8')));
  const newId = crypto.randomUUID();
  const newAssetsDir = getPresetAssetsDir(newId);
  fs.mkdirSync(newAssetsDir, { recursive: true });

  let thumbnailPath = source.reference.thumbnailPath;
  let previewPath = source.reference.previewPath;

  if (thumbnailPath && fs.existsSync(thumbnailPath)) {
    const destThumb = path.join(newAssetsDir, path.basename(thumbnailPath));
    fs.copyFileSync(thumbnailPath, destThumb);
    thumbnailPath = destThumb;
  }
  if (previewPath && fs.existsSync(previewPath)) {
    const destPrev = path.join(newAssetsDir, path.basename(previewPath));
    fs.copyFileSync(previewPath, destPrev);
    previewPath = destPrev;
  }

  const copy: Preset = {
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

export function deletePreset(presetId: string): void {
  const filePath = path.join(getPresetsRootDir(), `${presetId}.json`);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Preset "${presetId}" not found.`);
  }
  const parsed = PresetSchema.parse(JSON.parse(fs.readFileSync(filePath, 'utf8')));
  if (parsed.locked) {
    throw new Error('Locked reference preset cannot be deleted. Duplicate it instead.');
  }
  if (parsed.builtIn) {
    throw new Error('Built-in presets cannot be deleted. You can duplicate it instead.');
  }
  fs.unlinkSync(filePath);
  const assetDir = getPresetAssetsDir(presetId);
  if (fs.existsSync(assetDir)) {
    fs.rmSync(assetDir, { recursive: true, force: true });
  }
}

export function exportPresetToFile(presetId: string, outputPath: string): void {
  const filePath = path.join(getPresetsRootDir(), `${presetId}.json`);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Preset "${presetId}" not found.`);
  }
  const parsed = PresetSchema.parse(JSON.parse(fs.readFileSync(filePath, 'utf8')));
  const exportable: Preset = {
    ...parsed,
    builtIn: false,
  };
  fs.writeFileSync(path.resolve(outputPath), JSON.stringify(exportable, null, 2), 'utf8');
}

export function importPresetsFromFile(inputPath: string): { imported: Preset[]; warnings: string[] } {
  const resolved = path.resolve(inputPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Import file not found: ${resolved}`);
  }
  const raw = JSON.parse(fs.readFileSync(resolved, 'utf8'));
  const imported: Preset[] = [];
  const warnings: string[] = [];

  // Support single preset, array of presets, or { version: 1, presets: [...] } pack
  let candidates: unknown[] = [];
  if (Array.isArray(raw)) {
    candidates = raw;
  } else if (raw && typeof raw === 'object' && Array.isArray((raw as { presets?: unknown[] }).presets)) {
    const pack = PresetPackSchema.safeParse(raw);
    if (pack.success) {
      candidates = pack.data.presets;
    } else {
      candidates = (raw as { presets: unknown[] }).presets;
    }
  } else {
    candidates = [raw];
  }

  for (let i = 0; i < candidates.length; i++) {
    const parsed = PresetSchema.safeParse(candidates[i]);
    if (!parsed.success) {
      warnings.push(`Invalid preset at item #${i + 1}: skipped.`);
      continue;
    }
    const newId = crypto.randomUUID();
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

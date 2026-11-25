import crypto from 'node:crypto';
import fs from 'node:fs';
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
  tags: string[];
  colorA: string;
  colorB: string;
}

const BUILTIN_SPECS: BuiltInSpec[] = [
  {
    id: 'builtin-instagram-reel',
    name: 'Instagram Reel 9:16',
    description: 'Vertical 9:16 framing, capped at 90 seconds.',
    aspect: '9:16',
    lengthMode: 'max',
    seconds: 90,
    tags: ['instagram', 'reels', 'vertical'],
    colorA: '#833ab4',
    colorB: '#fd1d1d',
  },
  {
    id: 'builtin-youtube-short',
    name: 'YouTube Short 9:16',
    description: 'Vertical 9:16 framing, capped at 60 seconds.',
    aspect: '9:16',
    lengthMode: 'max',
    seconds: 60,
    tags: ['youtube', 'shorts', 'vertical'],
    colorA: '#b91c1c',
    colorB: '#18181b',
  },
  {
    id: 'builtin-square-post',
    name: 'Square Post 1:1',
    description: 'Centered 1:1 square crop, keeps original length.',
    aspect: '1:1',
    lengthMode: 'keep',
    seconds: 0,
    tags: ['square', 'feed', 'social'],
    colorA: '#4f46e5',
    colorB: '#0ea5e9',
  },
  {
    id: 'builtin-portrait-post',
    name: 'Portrait Post 4:5',
    description: 'Centered 4:5 feed portrait crop, keeps original length.',
    aspect: '4:5',
    lengthMode: 'keep',
    seconds: 0,
    tags: ['portrait', 'instagram', 'feed'],
    colorA: '#0f766e',
    colorB: '#10b981',
  },
  {
    id: 'builtin-youtube-16-9',
    name: 'YouTube 16:9',
    description: 'Widescreen 16:9 framing, keeps original length.',
    aspect: '16:9',
    lengthMode: 'keep',
    seconds: 0,
    tags: ['youtube', 'landscape', 'widescreen'],
    colorA: '#1d4ed8',
    colorB: '#1e1b4b',
  },
  {
    id: 'builtin-quick-15s-reel',
    name: 'Quick 15s Reel',
    description: 'Vertical 9:16 crop trimmed to an exact 15-second reel.',
    aspect: '9:16',
    lengthMode: 'exact',
    seconds: 15,
    tags: ['reels', 'fast', '15s'],
    colorA: '#d97706',
    colorB: '#be123c',
  },
];

export function ensureBuiltInPresets(): void {
  const root = getPresetsRootDir();
  fs.mkdirSync(root, { recursive: true });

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
      fs.writeFileSync(thumbPath, makeGradientSvg(spec.name, badge, spec.colorA, spec.colorB), 'utf8');
    }

    if (!fs.existsSync(jsonPath)) {
      const preset: Preset = {
        version: 1,
        id: spec.id,
        name: spec.name,
        description: spec.description,
        createdAt: '2026-01-01T00:00:00.000Z',
        builtIn: true,
        reference: {
          thumbnailPath: thumbPath,
          duration: spec.seconds,
          width: spec.aspect === '16:9' ? 1920 : 1080,
          height: spec.aspect === '9:16' ? 1920 : spec.aspect === '4:5' ? 1350 : 1080,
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
          mode: 'none',
          shotLengths: [],
        },
        tags: spec.tags,
      };
      fs.writeFileSync(jsonPath, JSON.stringify(preset, null, 2), 'utf8');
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

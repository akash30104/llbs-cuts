import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { planPresetApplication } from '../../presets/applyEngine';
import type { Preset } from '../../presets/schema';
import { useEditorStore } from '../../store/useEditorStore';
import { clearProject, editEngine } from '../index';
import type { ProjectState } from '../../vite-env';

vi.mock('electron', () => ({
  app: { getPath: () => os.tmpdir() },
}));

import {
  deletePreset,
  duplicatePreset,
  exportPresetToFile,
  importPresetsFromFile,
  loadAllPresets,
  savePreset,
  setPresetsRootOverride,
} from '../../../electron/presets';

function makePreset(overrides: Partial<Preset> = {}): Preset {
  return {
    version: 1,
    id: 'p1',
    name: 'Test Preset',
    description: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    reference: { duration: 15, width: 1080, height: 1920 },
    crop: { aspect: '9:16', anchor: 'center' },
    length: { mode: 'exact', seconds: 15 },
    rhythm: { mode: 'none', shotLengths: [] },
    tags: [],
    ...overrides,
  };
}

function makeProject(overrides: Partial<ProjectState> = {}): ProjectState {
  return {
    sourcePath: '/tmp/video.mp4',
    duration: 30,
    width: 1920,
    height: 1080,
    fps: 30,
    clips: [{ id: 'clip-1', start: 0, end: 30 }],
    crop: null,
    ...overrides,
  };
}

describe('planPresetApplication', () => {
  it('sets no crop when source video already matches preset aspect', () => {
    const preset = makePreset({
      crop: { aspect: '9:16', anchor: 'center' },
      length: { mode: 'keep', seconds: 0 },
    });
    const project = makeProject({ width: 1080, height: 1920, duration: 20, clips: [{ id: 'clip-1', start: 0, end: 20 }] });

    const plan = planPresetApplication(preset, project);
    expect(plan.targetCrop).toBeNull();
    expect(plan.operations.some((op) => op.type === 'setCrop')).toBe(false);
    expect(plan.warnings).toEqual([]);
  });

  it('warns and keeps full video when video is shorter than exact preset length', () => {
    const preset = makePreset({
      length: { mode: 'exact', seconds: 15 },
      crop: { aspect: 'free', anchor: 'center' },
    });
    const project = makeProject({ duration: 9, clips: [{ id: 'clip-1', start: 0, end: 9 }] });

    const plan = planPresetApplication(preset, project);
    expect(plan.targetRange).toEqual({ start: 0, end: 9 });
    expect(plan.warnings.length).toBe(1);
    expect(plan.warnings[0]).toContain('shorter than preset length');
  });

  it('produces no splits when rhythm mode is none', () => {
    const preset = makePreset({
      length: { mode: 'max', seconds: 12 },
      rhythm: { mode: 'none', shotLengths: [] },
    });
    const project = makeProject({ duration: 30 });

    const plan = planPresetApplication(preset, project);
    expect(plan.splitTimes).toEqual([]);
    expect(plan.operations.map((o) => o.type)).toEqual(['setTrim', 'setCrop']);
    expect(plan.targetCrop).toEqual({ x: 657, y: 0, width: 606, height: 1080 });
  });

  it('repeats pattern until trimmed length is filled and trims last shot to fit', () => {
    const preset = makePreset({
      crop: { aspect: 'free', anchor: 'center' },
      length: { mode: 'exact', seconds: 5 },
      rhythm: { mode: 'pattern', shotLengths: [1.5, 1.0] },
    });
    const project = makeProject({ duration: 20 });

    const plan = planPresetApplication(preset, project);
    // Cuts: 1.5, 2.5, 4.0 -> remaining tail 1.0s (>= 0.3s)
    expect(plan.splitTimes).toEqual([1.5, 2.5, 4]);
    expect(plan.operations.map((o) => o.type)).toEqual([
      'setTrim',
      'splitAt',
      'splitAt',
      'splitAt',
    ]);
  });

  it('merges very short last shot (< 0.3s) into previous shot', () => {
    const preset = makePreset({
      crop: { aspect: 'free', anchor: 'center' },
      length: { mode: 'exact', seconds: 4.2 },
      rhythm: { mode: 'pattern', shotLengths: [2.0, 2.0] },
    });
    const project = makeProject({ duration: 10 });

    const plan = planPresetApplication(preset, project);
    // First split at 2.0; second split at 4.0 would leave 0.2s (< 0.3s), so 4.0 is omitted!
    expect(plan.splitTimes).toEqual([2]);
  });

  it('places crop by anchor (top/bottom/left/right) with even dimensions', () => {
    const preset = makePreset({
      crop: { aspect: '9:16', anchor: 'right' },
      length: { mode: 'keep', seconds: 0 },
    });
    const project = makeProject({ width: 1920, height: 1080 });
    const plan = planPresetApplication(preset, project);
    expect(plan.targetCrop).toEqual({ x: 1314, y: 0, width: 606, height: 1080 });
  });
});

describe('preset storage & validation', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'llbs-cuts-presets-'));
    setPresetsRootOverride(tmpDir);
  });

  afterEach(() => {
    setPresetsRootOverride(null);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('ships 5 Reel Editor style references, removes legacy generic presets, handles broken JSON safely, and supports duplicate/export/import', () => {
    // Seed a legacy generic preset to verify cleanup
    fs.writeFileSync(path.join(tmpDir, 'builtin-instagram-reel.json'), '{"version":1}', 'utf8');

    const initial = loadAllPresets();
    expect(initial.presets).toHaveLength(5);
    expect(initial.presets.some((p) => p.id === 'ref-5-viral')).toBe(true);
    expect(initial.presets.some((p) => p.id === 'builtin-instagram-reel')).toBe(false);
    expect(initial.warnings).toEqual([]);

    // Corrupt JSON file must be skipped with warning, never crash
    fs.writeFileSync(path.join(tmpDir, 'broken.json'), '{bad json', 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'invalid.json'), JSON.stringify({ version: 99 }), 'utf8');

    const withBad = loadAllPresets();
    expect(withBad.presets).toHaveLength(5);
    expect(withBad.warnings).toHaveLength(2);

    // Built-in cannot be deleted
    expect(() => deletePreset('ref-5-viral')).toThrow();

    // Duplicate creates editable non-built-in copy
    const copy = duplicatePreset('ref-5-viral');
    expect(copy.builtIn).toBe(false);
    expect(copy.name).toContain('Copy');

    // Export and import preset pack (write to separate dir outside presets root)
    const ioDir = fs.mkdtempSync(path.join(os.tmpdir(), 'llbs-cuts-io-'));
    const exportedFile = path.join(ioDir, 'exported.json');
    exportPresetToFile(copy.id, exportedFile);
    const packFile = path.join(ioDir, 'pack.json');
    fs.writeFileSync(
      packFile,
      JSON.stringify({ version: 1, presets: [JSON.parse(fs.readFileSync(exportedFile, 'utf8'))] }),
      'utf8'
    );
    const imported = importPresetsFromFile(packFile);
    expect(imported.imported).toHaveLength(1);
    fs.rmSync(ioDir, { recursive: true, force: true });

    // Non-built-in can be deleted
    deletePreset(copy.id);
    expect(loadAllPresets().presets.some((p) => p.id === copy.id)).toBe(false);

    // Locked reference preset blocks overwrite & deletion, while duplicate creates editable unlocked copy
    const lockedRef = makePreset({ id: 'locked-ref-1', name: 'Locked Orange Banner', builtIn: false, locked: true });
    savePreset(lockedRef);
    expect(() => savePreset({ ...lockedRef, name: 'Modified' })).toThrow(/locked/i);
    expect(() => deletePreset('locked-ref-1')).toThrow(/locked/i);
    const unlockedCopy = duplicatePreset('locked-ref-1');
    expect(unlockedCopy.locked).toBe(false);
    expect(unlockedCopy.builtIn).toBe(false);
  });
});

describe('editEngine.applyPreset single undo step', () => {
  it('applies trim, rhythm splits, and crop in one undo step', async () => {
    clearProject();
    await editEngine.loadVideo('/tmp/wide.mp4', async (p) => ({
      sourcePath: p,
      duration: 30,
      width: 1920,
      height: 1080,
      fps: 30,
      hasAudio: true,
    }));

    const preset = makePreset({
      crop: { aspect: '9:16', anchor: 'center' },
      length: { mode: 'exact', seconds: 6 },
      rhythm: { mode: 'pattern', shotLengths: [2, 2] },
    });

    const { state, warnings } = editEngine.applyPreset(preset);
    expect(warnings).toEqual([]);
    expect(state.clips).toHaveLength(3);
    expect(state.crop).toEqual({ x: 657, y: 0, width: 606, height: 1080 });

    // One undo reverses trim, splits, and crop altogether
    editEngine.undo();
    const reverted = useEditorStore.getState().project;
    expect(reverted.clips).toEqual([{ id: 'clip-1', start: 0, end: 30 }]);
    expect(reverted.crop).toBeNull();
  });
});

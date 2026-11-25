import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: { getPath: () => os.tmpdir() },
}));

import { migrateLegacyUserData } from '../../../electron/migration';
import { loadAllPresets, setPresetsRootOverride } from '../../../electron/presets';
import { loadSettings, setSettingsPathOverride } from '../../../electron/settings';
import { readRestorableAutosave, setAutosavePathOverride } from '../../../electron/autosave';

describe('legacy userData migration (CutCraft -> LLBS Cuts)', () => {
  let root: string;
  let oldDir: string;
  let newDir: string;
  let sampleVideo: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'llbs-migrate-'));
    oldDir = path.join(root, 'CutCraft');
    newDir = path.join(root, 'LLBS Cuts');
    sampleVideo = path.join(root, 'clip.mp4');
    fs.writeFileSync(sampleVideo, 'video', 'utf8');
  });

  afterEach(() => {
    setPresetsRootOverride(null);
    setSettingsPathOverride(null);
    setAutosavePathOverride(null);
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('migrates settings, presets (with rewritten asset paths), and autosave without deleting legacy folder', () => {
    // Seed legacy CutCraft data
    fs.mkdirSync(path.join(oldDir, 'presets', 'assets', 'p-custom'), { recursive: true });
    fs.writeFileSync(
      path.join(oldDir, 'settings.json'),
      JSON.stringify({ version: 1, cursorSpeed: 'fast', theme: 'light', tutorialCompleted: true }),
      'utf8'
    );
    fs.writeFileSync(
      path.join(oldDir, 'autosave.json'),
      JSON.stringify({
        cleanExit: false,
        savedAt: '2026-01-01T00:00:00.000Z',
        cropAspect: '9:16',
        project: {
          sourcePath: sampleVideo,
          duration: 15,
          width: 1920,
          height: 1080,
          fps: 30,
          clips: [{ id: 'clip-1', start: 2, end: 10 }],
          crop: null,
        },
      }),
      'utf8'
    );
    const oldThumb = path.join(oldDir, 'presets', 'assets', 'p-custom', 'thumb.jpg');
    fs.writeFileSync(oldThumb, 'jpg', 'utf8');
    fs.writeFileSync(
      path.join(oldDir, 'presets', 'p-custom.json'),
      JSON.stringify({
        version: 1,
        id: 'p-custom',
        name: 'My Custom Preset',
        description: '',
        createdAt: '2026-01-01T00:00:00.000Z',
        reference: { thumbnailPath: oldThumb, duration: 10, width: 1080, height: 1920 },
        crop: { aspect: '9:16', anchor: 'center' },
        length: { mode: 'exact', seconds: 10 },
        rhythm: { mode: 'none', shotLengths: [] },
        tags: ['custom'],
      }),
      'utf8'
    );

    const migrated = migrateLegacyUserData(oldDir, newDir);
    expect(migrated).toBe(true);

    // Legacy folder kept intact
    expect(fs.existsSync(path.join(oldDir, 'settings.json'))).toBe(true);

    // Verify new folder loads settings, presets, and autosave cleanly
    setSettingsPathOverride(path.join(newDir, 'settings.json'));
    setPresetsRootOverride(path.join(newDir, 'presets'));
    setAutosavePathOverride(path.join(newDir, 'autosave.json'));

    const settingsRes = loadSettings();
    expect(settingsRes.settings.cursorSpeed).toBe('fast');
    expect(settingsRes.settings.theme).toBe('light');

    const presetsRes = loadAllPresets();
    const custom = presetsRes.presets.find((p) => p.id === 'p-custom');
    expect(custom).toBeTruthy();
    expect(custom!.reference.thumbnailPath).toBe(
      path.join(newDir, 'presets', 'assets', 'p-custom', 'thumb.jpg')
    );
    expect(fs.existsSync(custom!.reference.thumbnailPath!)).toBe(true);

    const autosaveRes = readRestorableAutosave();
    expect(autosaveRes).not.toBeNull();
    expect(autosaveRes!.project.clips[0]).toEqual({ id: 'clip-1', start: 2, end: 10 });

    // Second run is a no-op
    expect(migrateLegacyUserData(oldDir, newDir)).toBe(false);
  });
});

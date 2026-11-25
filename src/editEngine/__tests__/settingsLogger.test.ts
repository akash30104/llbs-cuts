import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: { getPath: () => os.tmpdir() },
}));

import { buildFfmpegArgs } from '../../../electron/ffmpeg';
import { logger, sanitizeLogText, setLogsDirOverride } from '../../../electron/logger';
import {
  loadSettings,
  resetSettings,
  saveSettings,
  setSettingsPathOverride,
} from '../../../electron/settings';
import { qualityToCrf } from '../../../electron/settingsSchema';

describe('settings validation & recovery', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'llbs-cuts-settings-'));
    setSettingsPathOverride(path.join(tmpDir, 'settings.json'));
    setLogsDirOverride(path.join(tmpDir, 'logs'));
  });

  afterEach(() => {
    setSettingsPathOverride(null);
    setLogsDirOverride(null);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('creates defaults, updates values, resets, and recovers from corrupted JSON', () => {
    const initial = loadSettings();
    expect(initial.wasReset).toBe(false);
    expect(initial.settings.cursorSpeed).toBe('normal');
    expect(initial.settings.exportQuality).toBe('high');

    const saved = saveSettings({
      cursorSpeed: 'fast',
      exportQuality: 'small',
      theme: 'light',
      hardwareAcceleration: true,
    });
    expect(saved.cursorSpeed).toBe('fast');
    expect(saved.exportQuality).toBe('small');
    expect(saved.theme).toBe('light');

    // Corrupt settings file -> resets cleanly without crashing
    fs.writeFileSync(path.join(tmpDir, 'settings.json'), '{broken json', 'utf8');
    const recovered = loadSettings();
    expect(recovered.wasReset).toBe(true);
    expect(recovered.settings.cursorSpeed).toBe('normal');

    // Reset all settings
    saveSettings({ theme: 'light' });
    const afterReset = resetSettings();
    expect(afterReset.theme).toBe('dark');
  });

  it('maps export quality to CRF and hardware encoder flags', () => {
    expect(qualityToCrf('high')).toBe(18);
    expect(qualityToCrf('balanced')).toBe(23);
    expect(qualityToCrf('small')).toBe(28);

    const args = buildFfmpegArgs(
      {
        sourcePath: '/tmp/in.mp4',
        duration: 10,
        width: 1920,
        height: 1080,
        fps: 30,
        hasAudio: true,
        clips: [{ id: 'clip-1', start: 0, end: 10 }],
        crop: null,
      },
      '/tmp/out.mp4',
      { crf: 23, videoEncoder: 'h264_videotoolbox' }
    );
    expect(args).toContain('h264_videotoolbox');
  });
});

describe('logger sanitization & writing', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'llbs-cuts-logs-'));
    setLogsDirOverride(path.join(tmpDir, 'logs'));
  });

  afterEach(() => {
    setLogsDirOverride(null);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('redacts full private video paths down to file basenames', () => {
    const sanitized = sanitizeLogText('Opened /Users/alice/Movies/secret/family.mp4');
    expect(sanitized).not.toContain('/Users/alice/Movies/secret');
    expect(sanitized).toContain('family.mp4');

    logger.info('Opened /Users/alice/Movies/private_clip.mov');
    const recent = logger.readRecentLogLines(10);
    expect(recent).toHaveLength(1);
    expect(recent[0]).toContain('private_clip.mov');
    expect(recent[0]).not.toContain('/Users/alice');
  });
});

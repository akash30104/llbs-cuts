import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: { getPath: () => os.tmpdir() },
}));

import {
  clearAutosave,
  markAutosaveCleanExit,
  readRestorableAutosave,
  setAutosavePathOverride,
  writeAutosave,
} from '../../../electron/autosave';
import { buildFfmpegArgs, startFfmpegExport } from '../../../electron/ffmpeg';
import { clearProject, editEngine } from '../index';
import { useEditorStore } from '../../store/useEditorStore';

describe('autosave & crash recovery', () => {
  let tmpDir: string;
  let fakeVideo: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'llbs-cuts-autosave-'));
    fakeVideo = path.join(tmpDir, 'video.mp4');
    fs.writeFileSync(fakeVideo, 'fake', 'utf8');
    setAutosavePathOverride(path.join(tmpDir, 'autosave.json'));
  });

  afterEach(() => {
    setAutosavePathOverride(null);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('restores crashed session and ignores clean-exit sessions', () => {
    const proj = {
      sourcePath: fakeVideo,
      duration: 20,
      width: 1920,
      height: 1080,
      fps: 30,
      clips: [{ id: 'clip-1', start: 5, end: 12 }],
      crop: null,
    };

    writeAutosave(proj, '9:16', false);
    const restored = readRestorableAutosave();
    expect(restored).not.toBeNull();
    expect(restored!.cropAspect).toBe('9:16');
    expect(restored!.project.clips[0]).toEqual({ id: 'clip-1', start: 5, end: 12 });

    markAutosaveCleanExit();
    expect(readRestorableAutosave()).toBeNull();

    // Missing source file should not offer restore
    writeAutosave(proj, 'free', false);
    fs.unlinkSync(fakeVideo);
    expect(readRestorableAutosave()).toBeNull();

    clearAutosave();
  });
});

describe('edge case warnings & export checks', () => {
  it('records warnings for no-audio, VFR, odd dimensions, and >2h videos', async () => {
    clearProject();
    await editEngine.loadVideo('/tmp/edge.mp4', async (p) => ({
      sourcePath: p,
      duration: 7500,
      width: 1081,
      height: 1920,
      fps: 30,
      hasAudio: false,
      isVfr: true,
      fileSizeBytes: 1000,
    }));

    const warnings = useEditorStore.getState().videoWarnings;
    expect(warnings.length).toBe(4);

    // Odd source dimensions without crop add auto-pad filter
    const args = buildFfmpegArgs(useEditorStore.getState().project, '/tmp/out.mp4');
    expect(args).toContain('pad=ceil(iw/2)*2:ceil(ih/2)*2');
  });

  it('rejects export immediately if source video was moved or deleted', async () => {
    await expect(
      startFfmpegExport(
        {
          sourcePath: '/tmp/definitely_missing_123456.mp4',
          duration: 10,
          width: 1920,
          height: 1080,
          fps: 30,
          clips: [{ id: 'clip-1', start: 0, end: 10 }],
          crop: null,
        },
        '/tmp/out.mp4',
        () => {}
      ).promise
    ).rejects.toThrow(/moved or deleted/i);
  });
});

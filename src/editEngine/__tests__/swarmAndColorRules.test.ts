import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: { getPath: () => os.tmpdir(), relaunch: vi.fn(), exit: vi.fn() },
}));

import { buildFfmpegFilterFromGrade } from '../../../electron/referenceAnalyzer';
import { AppSettingsSchema } from '../../../electron/settingsSchema';
import { resolveStyleTransitionsEnabled } from '../../../electron/skillsAndRefs';
import {
  isValidLlbsRepoRoot,
  resolveSafeRepoFile,
  rollbackLastSwarmRun,
  runSwarmRebuild,
  selectContextFilesForInstruction,
  setSwarmBackupDirOverride,
} from '../../../electron/swarmRebuild';

describe('Swarm Rebuild & Color Rules', () => {
  let tmpRoot: string;

  beforeEach(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'llbs-swarm-test-'));
    setSwarmBackupDirOverride(path.join(tmpRoot, 'backups'));
  });

  afterEach(() => {
    setSwarmBackupDirOverride(null);
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('disables visual transitions for ref-backseat-qa while preserving transitions elsewhere', () => {
    expect(resolveStyleTransitionsEnabled('ref-backseat-qa', true)).toBe(false);
    expect(resolveStyleTransitionsEnabled('ref-backseat-qa', undefined)).toBe(false);
    expect(resolveStyleTransitionsEnabled('ref-cardone-glow', true)).toBe(true);
    expect(resolveStyleTransitionsEnabled('ref-cardone-glow', undefined)).toBe(true);
    expect(resolveStyleTransitionsEnabled('ref-white-banner-2027', false)).toBe(false);
  });

  it('rejects path traversal and validates repo root structure', () => {
    const repo = path.join(tmpRoot, 'repo');
    fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
    fs.mkdirSync(path.join(repo, 'electron'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ name: 'llbs-cuts' }), 'utf8');

    expect(isValidLlbsRepoRoot(repo)).toBe(true);
    expect(resolveSafeRepoFile(repo, 'src/App.tsx')).toBe(path.join(repo, 'src', 'App.tsx'));
    expect(() => resolveSafeRepoFile(repo, '../outside.txt')).toThrow(/escapes repository/i);
    expect(() => resolveSafeRepoFile(repo, '/etc/passwd')).toThrow(/Unsafe file path/i);
  });

  it('selects relevant context files for color and pipeline instructions', () => {
    const repo = path.join(tmpRoot, 'repo-ctx');
    fs.mkdirSync(path.join(repo, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(repo, 'src', 'components'), { recursive: true });
    fs.mkdirSync(path.join(repo, 'electron'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ name: 'llbs-cuts' }), 'utf8');
    fs.writeFileSync(path.join(repo, 'scripts', 'color_lut_engine.py'), '# lut', 'utf8');
    fs.writeFileSync(path.join(repo, 'scripts', 'auto_reel_pipeline.py'), '# pipe', 'utf8');

    const picked = selectContextFilesForInstruction(repo, 'adjust color lut contrast saturation');
    expect(picked[0]).toBe('scripts/color_lut_engine.py');
  });

  it('applies local deterministic patch with backup snapshot and rolls back cleanly', async () => {
    const repo = path.join(tmpRoot, 'repo-local');
    fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
    fs.mkdirSync(path.join(repo, 'electron'), { recursive: true });
    fs.mkdirSync(path.join(repo, 'reel-engine', 'default-presets'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ name: 'llbs-cuts' }), 'utf8');

    const presetPath = path.join(repo, 'reel-engine', 'default-presets', 'ref-cardone-glow.json');
    const origContent = JSON.stringify({
      id: 'ref-cardone-glow',
      styleProfile: { transitionStyle: 'flash', sfxEnabled: true },
    });
    fs.writeFileSync(presetPath, origContent, 'utf8');

    const res = await runSwarmRebuild(
      {
        instruction: 'disable transitions on ref-cardone-glow',
        repoPath: repo,
        provider: 'local',
        runTests: false,
        rebuildApp: false,
        gitPush: false,
      },
      () => {},
      () => {}
    );

    expect(res.ok).toBe(true);
    expect(res.changedFiles).toEqual(['reel-engine/default-presets/ref-cardone-glow.json']);
    const edited = JSON.parse(fs.readFileSync(presetPath, 'utf8'));
    expect(edited.styleProfile.transitionStyle).toBe('cut');

    const rb = rollbackLastSwarmRun();
    expect(rb.restoredFiles).toEqual(['reel-engine/default-presets/ref-cardone-glow.json']);
    expect(fs.readFileSync(presetPath, 'utf8')).toBe(origContent);
  });

  it('defaults swarm settings and builds non-flat reference color filters', () => {
    const cfg = AppSettingsSchema.parse({ version: 1 });
    expect(cfg.swarm.provider).toBe('auto');
    expect(cfg.swarm.autoRunTests).toBe(true);
    expect(cfg.swarm.autoRebuildApp).toBe(true);

    const filter = buildFfmpegFilterFromGrade({
      contrast: 1.18,
      saturation: 1.14,
      brightness: 0,
      temperature: 0.03,
      tint: 0,
      highlights: 0,
      shadows: 0,
      blackPoint: 0,
      whitePoint: 1,
      strength: 100,
    });
    expect(filter).toContain('contrast=1.18');
    expect(filter).toContain('saturation=1.14');
  });
});

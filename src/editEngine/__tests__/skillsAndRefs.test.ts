import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  buildReelStyleFfmpegArgs,
  copyReelToDestination,
  loadInstalledSkills,
  loadReelEditorStyles,
  loadSkillsAndStyles,
  loadVendorRepos,
  parseSkillMarkdown,
} from '../../../electron/skillsAndRefs';

describe('skillsAndRefs', () => {
  let tmpRoot: string;

  beforeEach(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'llbs-skills-'));
  });

  afterEach(() => {
    delete process.env.LLBS_SKILLS_DIR;
    delete process.env.LLBS_REEL_EDITOR_DIR;
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('parses YAML frontmatter and body from SKILL.md', () => {
    const raw = `---
name: ref5-style
description: >-
  Ref5 vertical production rules with
  #FFF200 palette.
---

# Ref 5 Rules
1. 9:16 Vertical.`;
    const parsed = parseSkillMarkdown(raw, 'ref5-style');
    expect(parsed.name).toBe('ref5-style');
    expect(parsed.description).toBe('Ref5 vertical production rules with #FFF200 palette.');
    expect(parsed.body).toContain('# Ref 5 Rules');
  });

  it('loads installed skills sorted by video/reel priority', () => {
    const skillsDir = path.join(tmpRoot, 'skills');
    fs.mkdirSync(path.join(skillsDir, 'alpha-other'), { recursive: true });
    fs.mkdirSync(path.join(skillsDir, 'ref5-style'), { recursive: true });
    fs.writeFileSync(
      path.join(skillsDir, 'alpha-other', 'SKILL.md'),
      '---\nname: alpha-other\ndescription: Other\n---\nBody',
      'utf8'
    );
    fs.writeFileSync(
      path.join(skillsDir, 'ref5-style', 'SKILL.md'),
      '---\nname: ref5-style\ndescription: Ref 5\n---\nBody',
      'utf8'
    );

    process.env.LLBS_SKILLS_DIR = skillsDir;
    const loaded = loadInstalledSkills();
    expect(loaded.map((s) => s.id)).toEqual(['ref5-style', 'alpha-other']);
  });

  it('reads Reel Editor templates and builds deterministic FFmpeg filter args', () => {
    const reelDir = path.join(tmpRoot, 'reel-editor');
    fs.mkdirSync(path.join(reelDir, 'templates'), { recursive: true });
    fs.mkdirSync(path.join(reelDir, 'assets', 'fonts'), { recursive: true });
    fs.writeFileSync(
      path.join(reelDir, 'templates', 'template_ref3.json'),
      JSON.stringify({ color_grade: { ffmpeg_eq_filter: 'eq=contrast=1.15' } }),
      'utf8'
    );
    process.env.LLBS_REEL_EDITOR_DIR = reelDir;

    const styles = loadReelEditorStyles();
    expect(styles).toHaveLength(10);
    expect(styles.some((s) => s.id === 'ref-kinetic-script')).toBe(true);
    expect(styles.some((s) => s.id === 'ref-backseat-qa')).toBe(true);
    expect(styles.some((s) => s.id === 'ref-cardone-glow')).toBe(true);
    expect(styles.some((s) => s.id === 'ref-white-banner-2027')).toBe(true);
    const ref3 = styles.find((s) => s.id === 'ref-3-kinetic')!;
    expect(ref3.colorFilter).toBe('eq=contrast=1.15');

    const ref11 = styles.find((s) => s.id === 'ref-11-banner')!;
    const { args } = buildReelStyleFfmpegArgs({
      style: ref11,
      project: {
        sourcePath: '/tmp/raw.mov',
        duration: 20,
        width: 1920,
        height: 1080,
        fps: 30,
        hasAudio: true,
        clips: [{ id: 'clip-1', start: 1, end: 11 }],
        crop: null,
      },
      outputPath: '/tmp/out.mp4',
      title: 'Lessons from Ramayana',
      includeBgm: false,
      fontsDir: path.join(reelDir, 'assets', 'fonts'),
    });

    const filterArg = args[args.indexOf('-filter_complex') + 1];
    expect(filterArg).toContain('0xFF8400');
    expect(filterArg).toContain('loudnorm=I=-14');
    expect(filterArg).toContain('Lessons from Ramayana');
  });

  it('copies a generated reel to download destination and errors when missing', async () => {
    const srcFile = path.join(tmpRoot, 'reel_1.mp4');
    const dstFile = path.join(tmpRoot, 'downloads', 'my-reel.mp4');
    fs.writeFileSync(srcFile, 'fake-mp4-data', 'utf8');

    await copyReelToDestination(srcFile, dstFile);
    expect(fs.readFileSync(dstFile, 'utf8')).toBe('fake-mp4-data');

    await expect(
      copyReelToDestination(path.join(tmpRoot, 'nonexistent.mp4'), dstFile)
    ).rejects.toThrow(/not found/i);
  });

  it('loads all 13 bundled GitHub repos and color LUTs from app directory', () => {
    const repos = loadVendorRepos();
    const ids = repos.map((r) => r.id);
    expect(ids).toContain('reel-editor');
    expect(ids).toContain('demucs');
    expect(ids).toContain('whisper');
    expect(ids).toContain('FFmpeg');
    expect(ids).toContain('color-correct');
    expect(ids).toContain('video-Kit');
    expect(ids).toContain('video-editor-skill');
    expect(ids).toContain('openclaudia-skills');
    expect(ids).toContain('content-skills');
    expect(ids).toContain('IndicTrans2');
    expect(ids).toContain('INDIC-LANGUAGE-SUITE');
    expect(ids).toContain('tamil-nlp-catalog');
    expect(ids).toContain('pyannote-audio');
    expect(repos.length).toBeGreaterThanOrEqual(13);

    const payload = loadSkillsAndStyles();
    expect(payload.repos).toHaveLength(repos.length);
    expect(payload.luts.length).toBeGreaterThanOrEqual(9);
    expect(payload.skills.length).toBeGreaterThanOrEqual(17);
  });
});

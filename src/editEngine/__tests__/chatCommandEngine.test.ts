import { describe, expect, it } from 'vitest';
import { parseChatCommand } from '../../mcp/chatCommandEngine';
import type { Preset } from '../../presets/schema';

const sampleProject = {
  sourcePath: '/tmp/podcast.mov',
  duration: 60,
  width: 3840,
  height: 2160,
  fps: 30,
  clips: [{ id: 'clip-1', start: 0, end: 60 }],
  crop: null,
};

const samplePresets: Preset[] = [
  {
    version: 1,
    id: 'ref-5-viral',
    name: 'Ref 5 — Viral Dual-Font Retention',
    description: '9:16 viral vertical retention reel.',
    createdAt: '2026-01-01T00:00:00.000Z',
    builtIn: true,
    reference: {
      duration: 48,
      width: 1080,
      height: 1920,
    },
    crop: { aspect: '9:16', anchor: 'center' },
    length: { mode: 'max', seconds: 88 },
    rhythm: { mode: 'none', shotLengths: [] },
    tags: ['ref5', 'viral', 'reels'],
  },
];

const sampleStyles = [
  {
    id: 'ref-5-viral',
    name: 'Ref 5 — Viral Dual-Font Retention',
    shortLabel: 'Ref 5',
    sourcePath: '/tmp/ref5.md',
    palette: ['#FFF200', '#FFFFFF', '#0A0A0A'],
    framingRule: '9:16',
    subtitleRule: 'ASS',
    audioRule: '-14 LUFS',
    colorFilter: 'eq=contrast=1.08',
    bgmDb: -23,
    hasBgmAsset: true,
    fontsAvailable: ['Montserrat-Regular.ttf'],
  },
];

describe('chatCommandEngine (offline zero-token)', () => {
  it('parses multi-reel generation with count, no music, transitions, and speaker focus', () => {
    const res = parseChatCommand(
      'generate 3 reels in ref 5 no music with transitions right speaker',
      {
        presets: samplePresets,
        project: sampleProject,
        playhead: 0,
        reelStyles: sampleStyles,
      }
    );
    expect(res.kind).toBe('actions');
    if (res.kind !== 'actions') return;
    expect(res.actions).toHaveLength(1);
    const act = res.actions[0];
    expect(act.type).toBe('render_style');
    if (act.type !== 'render_style') return;
    expect(act.styleId).toBe('ref-5-viral');
    expect(act.count).toBe(3);
    expect(act.includeBgm).toBe(false);
    expect(act.includeTransitions).toBe(true);
    expect(act.personFocus).toBe('right');
  });

  it('parses standalone reel options like "no music" or "add transitions"', () => {
    const res = parseChatCommand('no music, add transitions, track left speaker', {
      presets: samplePresets,
      project: sampleProject,
      playhead: 0,
      reelStyles: sampleStyles,
    });
    expect(res.kind).toBe('actions');
    if (res.kind !== 'actions') return;
    expect(res.actions.map((a) => a.type)).toEqual([
      'set_reel_options',
      'set_reel_options',
      'set_reel_options',
    ]);
  });

  it('parses timeline edit commands like trim and crop', () => {
    const res = parseChatCommand('trim 5s to 12s, crop 9:16', {
      presets: samplePresets,
      project: sampleProject,
      playhead: 0,
      reelStyles: sampleStyles,
    });
    expect(res.kind).toBe('actions');
    if (res.kind !== 'actions') return;
    expect(res.actions).toHaveLength(2);
    expect(res.actions[0]).toMatchObject({ type: 'tool', tool: 'set_trim', args: { start: 5, end: 12 } });
    expect(res.actions[1]).toMatchObject({ type: 'tool', tool: 'set_crop_aspect', args: { ratio: '9:16' } });
  });
});

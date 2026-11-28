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

  it('re-renders live video when activeStyleId exists and user asks for changes like title, music, LUT, or speaker focus', () => {
    const res = parseChatCommand(
      'can you please change title to "Why Love Fails", remove music, and apply golden hour',
      {
        presets: samplePresets,
        project: sampleProject,
        playhead: 0,
        reelStyles: sampleStyles,
        activeStyleId: 'ref-5-viral',
        activeCount: 2,
      }
    );
    expect(res.kind).toBe('actions');
    if (res.kind !== 'actions') return;
    expect(res.actions).toHaveLength(1);
    expect(res.actions[0]).toMatchObject({
      type: 'render_style',
      styleId: 'ref-5-viral',
      count: 2,
      title: 'Why Love Fails',
      includeBgm: false,
      colorLut: 'golden-hour',
    });
  });

  it('supports Antigravity-style section removal, reel playback switching, downloads, and runnable skills', () => {
    const cutRes = parseChatCommand('cut out 5s to 9s in this video', {
      presets: samplePresets,
      project: sampleProject,
      playhead: 0,
      reelStyles: sampleStyles,
    });
    expect(cutRes.kind).toBe('actions');
    if (cutRes.kind === 'actions') {
      expect(cutRes.actions[0]).toMatchObject({ type: 'remove_range', start: 5, end: 9 });
    }

    const switchRes = parseChatCommand('play reel 2', {
      presets: samplePresets,
      project: sampleProject,
      playhead: 0,
      reelStyles: sampleStyles,
      generatedReelsCount: 3,
    });
    expect(switchRes.kind).toBe('actions');
    if (switchRes.kind === 'actions') {
      expect(switchRes.actions[0]).toMatchObject({ type: 'switch_reel', index: 2 });
    }

    const dlRes = parseChatCommand('download reel 2', {
      presets: samplePresets,
      project: sampleProject,
      playhead: 0,
      reelStyles: sampleStyles,
      generatedReelsCount: 3,
    });
    expect(dlRes.kind).toBe('actions');
    if (dlRes.kind === 'actions') {
      expect(dlRes.actions[0]).toMatchObject({ type: 'download_reel', index: 2 });
    }

    const skillRes = parseChatCommand('apply @demucs', {
      presets: samplePresets,
      project: sampleProject,
      playhead: 0,
      reelStyles: sampleStyles,
      skills: [
        {
          id: 'demucs',
          name: 'Demucs',
          description: 'Vocal isolation',
          path: '/tmp/demucs.md',
          category: 'audio-video',
          content: 'Vocal isolation',
        },
      ],
    });
    expect(skillRes.kind).toBe('actions');
    if (skillRes.kind === 'actions') {
      expect(skillRes.actions[0]).toMatchObject({
        type: 'render_style',
        cleanVocals: true,
      });
    }
  });

  it('understands natural "edit any one reel in this video" requests', () => {
    const res = parseChatCommand('edit any one reel in this video', {
      presets: samplePresets,
      project: sampleProject,
      playhead: 0,
      reelStyles: sampleStyles,
    });
    expect(res.kind).toBe('actions');
    if (res.kind !== 'actions') return;
    expect(res.actions[0]).toMatchObject({
      type: 'render_style',
      styleId: 'ref-5-viral',
    });
  });

  it('handles Antigravity conversational edits, filler phrases, size/position, broll, pacing, and stubborn reference', () => {
    const stubbornStyles = [
      ...sampleStyles,
      {
        id: 'ref-kinetic-script',
        name: 'Kinetic Script — Stubborn Heart',
        shortLabel: 'Stubborn Heart',
        sourcePath: '/tmp/stubborn.md',
        palette: ['#F3E218', '#FFFFFF', '#0A0A0A'],
        framingRule: '9:16',
        subtitleRule: 'ASS',
        audioRule: '-14 LUFS',
        colorFilter: 'eq=contrast=1.08',
        bgmDb: -23,
        hasBgmAsset: true,
        fontsAvailable: ['Poppins-Light.ttf'],
      },
    ];
    const stubbornPresets: Preset[] = [
      ...samplePresets,
      {
        version: 1,
        id: 'a2e2182b-dc30-476d-ae95-9ffb11d61f5c',
        name: 'Universe often falls in love with the stubborn heart ❤️',
        description: 'Locked Reference 2',
        createdAt: '2026-01-01T00:00:00.000Z',
        builtIn: false,
        locked: true,
        reference: { duration: 20, width: 1080, height: 1920 },
        crop: { aspect: '9:16', anchor: 'center' },
        length: { mode: 'max', seconds: 60 },
        rhythm: { mode: 'none', shotLengths: [] },
        tags: ['stubborn', 'kinetic'],
      },
    ];

    const moveAndGrow = parseChatCommand(
      'its not good, yes, move text down and increase all text size',
      {
        presets: stubbornPresets,
        project: sampleProject,
        playhead: 0,
        reelStyles: stubbornStyles,
        activeStyleId: 'ref-kinetic-script',
      }
    );
    expect(moveAndGrow.kind).toBe('actions');
    if (moveAndGrow.kind === 'actions') {
      const renderAct = moveAndGrow.actions.find((a) => a.type === 'render_style');
      expect(renderAct).toBeDefined();
      if (renderAct && renderAct.type === 'render_style') {
        expect(renderAct.subtitleYOffset).toBeGreaterThan(0);
        expect(renderAct.titleScale).toBeGreaterThan(1);
        expect(renderAct.subtitleScale).toBeGreaterThan(1);
      }
    }

    const stubbornRes = parseChatCommand('use stubborn reference', {
      presets: stubbornPresets,
      project: sampleProject,
      playhead: 0,
      reelStyles: stubbornStyles,
    });
    expect(stubbornRes.kind).toBe('actions');
    if (stubbornRes.kind === 'actions') {
      expect(stubbornRes.actions[0]).toMatchObject({
        type: 'render_style',
        styleId: 'ref-kinetic-script',
      });
    }

    const brollPacingRes = parseChatCommand('remove broll and faster cuts', {
      presets: stubbornPresets,
      project: sampleProject,
      playhead: 0,
      reelStyles: stubbornStyles,
      activeStyleId: 'ref-5-viral',
    });
    expect(brollPacingRes.kind).toBe('actions');
    if (brollPacingRes.kind === 'actions') {
      expect(brollPacingRes.actions[0]).toMatchObject({
        type: 'render_style',
        enableBroll: false,
        cutPacing: 'fast',
      });
    }
  });
});

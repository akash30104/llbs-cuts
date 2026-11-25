import { describe, expect, it } from 'vitest';
import { matchPresetInText, parseChatCommand, splitPromptClauses } from '../../mcp/chatCommandEngine';
import type { Preset } from '../../presets/schema';
import type { ProjectState } from '../../vite-env';

const SAMPLE_PRESETS: Preset[] = [
  {
    version: 1,
    id: 'builtin-instagram-reel',
    name: 'Instagram Reel 9:16',
    description: 'Vertical 9:16 framing',
    createdAt: '2026-01-01T00:00:00.000Z',
    builtIn: true,
    reference: {
      thumbnailPath: '',
      previewPath: '',
      duration: 90,
      width: 1080,
      height: 1920,
    },
    crop: { aspect: '9:16', anchor: 'center' },
    length: { mode: 'max', seconds: 90 },
    rhythm: { mode: 'none', shotLengths: [] },
    tags: ['instagram', 'reels'],
  },
  {
    version: 1,
    id: 'builtin-quick-15s-reel',
    name: 'Quick 15s Reel',
    description: 'Exact 15s vertical',
    createdAt: '2026-01-01T00:00:00.000Z',
    builtIn: true,
    reference: {
      thumbnailPath: '',
      previewPath: '',
      duration: 15,
      width: 1080,
      height: 1920,
    },
    crop: { aspect: '9:16', anchor: 'center' },
    length: { mode: 'exact', seconds: 15 },
    rhythm: { mode: 'none', shotLengths: [] },
    tags: ['reels', '15s'],
  },
  {
    version: 1,
    id: 'custom-ref-1',
    name: 'Fast Vlog Cut',
    description: 'Analyzed from vlog.mp4',
    createdAt: '2026-01-02T00:00:00.000Z',
    builtIn: false,
    reference: {
      videoPath: '/tmp/vlog.mp4',
      thumbnailPath: '',
      previewPath: '',
      duration: 20,
      width: 1080,
      height: 1920,
    },
    crop: { aspect: '9:16', anchor: 'center' },
    length: { mode: 'exact', seconds: 20 },
    rhythm: { mode: 'pattern', shotLengths: [1.5, 2.0] },
    tags: ['custom'],
  },
];

const SAMPLE_PROJECT: ProjectState = {
  sourcePath: '/tmp/sample.mp4',
  duration: 30,
  width: 1920,
  height: 1080,
  fps: 30,
  clips: [
    { id: 'clip-1', start: 0, end: 10 },
    { id: 'clip-2', start: 10, end: 30 },
  ],
  crop: null,
};

const CTX = {
  presets: SAMPLE_PRESETS,
  project: SAMPLE_PROJECT,
  playhead: 6.25,
};

describe('chatCommandEngine', () => {
  it('splits compound clauses without breaking quoted names', () => {
    const clauses = splitPromptClauses('trim 2s to 12s, crop 9:16 and apply @"Fast Vlog Cut"');
    expect(clauses).toEqual(['trim 2s to 12s', 'crop 9:16', 'apply @"Fast Vlog Cut"']);
  });

  it('matches pre-references by @mention, quoted name, or plain name', () => {
    expect(matchPresetInText('@"Fast Vlog Cut"', SAMPLE_PRESETS)?.id).toBe('custom-ref-1');
    expect(matchPresetInText('apply @Quick 15s Reel', SAMPLE_PRESETS)?.id).toBe('builtin-quick-15s-reel');
    expect(matchPresetInText('preview Instagram Reel 9:16', SAMPLE_PRESETS)?.id).toBe(
      'builtin-instagram-reel'
    );
  });

  it('parses trim, split, clip deletion, and crop commands', () => {
    expect(parseChatCommand('trim from 00:05 to 12.5s', CTX)).toEqual({
      kind: 'actions',
      actions: [{ type: 'tool', tool: 'set_trim', args: { start: 5, end: 12.5 }, label: 'Trim 5s to 12.5s' }],
    });

    expect(parseChatCommand('trim first 15s', CTX)).toEqual({
      kind: 'actions',
      actions: [{ type: 'tool', tool: 'set_trim', args: { start: 0, end: 15 }, label: 'Trim 0s to 15s' }],
    });

    expect(parseChatCommand('split', CTX)).toEqual({
      kind: 'actions',
      actions: [{ type: 'tool', tool: 'split_at', args: { time: 6.25 }, label: 'Split at 6.25s' }],
    });

    expect(parseChatCommand('delete second clip', CTX)).toEqual({
      kind: 'actions',
      actions: [{ type: 'tool', tool: 'delete_clip', args: { clip_id: 'clip-2' }, label: 'Delete clip-2' }],
    });

    expect(parseChatCommand('crop to 9:16', CTX)).toEqual({
      kind: 'actions',
      actions: [{ type: 'tool', tool: 'set_crop_aspect', args: { ratio: '9:16' }, label: 'Crop to 9:16' }],
    });

    expect(parseChatCommand('crop x=100 y=0 width=608 height=1080', CTX)).toEqual({
      kind: 'actions',
      actions: [
        {
          type: 'tool',
          tool: 'set_crop',
          args: { x: 100, y: 0, width: 608, height: 1080 },
          label: 'Crop 608x1080 at (100, 0)',
        },
      ],
    });
  });

  it('parses multi-step chat prompt with @reference, list references, and export', () => {
    const multi = parseChatCommand('trim 1s to 18s, then apply @"Fast Vlog Cut", then export', CTX);
    expect(multi.kind).toBe('actions');
    if (multi.kind === 'actions') {
      expect(multi.actions.map((a) => (a.type === 'tool' ? a.tool : a.type))).toEqual([
        'set_trim',
        'apply_preset',
        'pick_export',
      ]);
      expect(multi.actions[1]).toMatchObject({
        type: 'tool',
        tool: 'apply_preset',
        args: { preset_id: 'custom-ref-1' },
      });
    }

    expect(parseChatCommand('show my pre-references', CTX)).toEqual({
      kind: 'actions',
      actions: [{ type: 'tool', tool: 'list_presets', args: {}, label: 'List Reel style references' }],
    });

    expect(parseChatCommand('add reference', CTX)).toEqual({
      kind: 'actions',
      actions: [{ type: 'pick_reference', label: 'Pick a reference video' }],
    });
  });

  it('parses Reel style renders and installed skill lookups', () => {
    const skillCtx = {
      ...CTX,
      skills: [
        {
          id: 'ref5-style',
          name: 'ref5-style',
          description: 'Ref5 master spec',
          path: '/tmp/SKILL.md',
          category: 'style' as const,
          content: '# Ref 5 Rules\nUse #FFF200.',
        },
      ],
      reelStyles: [
        {
          id: 'ref-11-banner',
          name: 'Ref 11 — Orange Banner Word',
          shortLabel: 'Ref 11',
          sourcePath: '/tmp/rules.md',
          palette: ['#FF8400'],
          framingRule: '1080x940',
          subtitleRule: 'MyHandwriting',
          audioRule: '-14 LUFS',
          colorFilter: 'eq=contrast=1.08',
          bgmDb: -23,
          hasBgmAsset: false,
          fontsAvailable: [],
        },
      ],
    };

    const renderRes = parseChatCommand('render ref 11 with title "My Hook"', skillCtx);
    expect(renderRes).toEqual({
      kind: 'actions',
      actions: [
        {
          type: 'render_style',
          styleId: 'ref-11-banner',
          styleName: 'Ref 11 — Orange Banner Word',
          title: 'My Hook',
          label: 'Render Ref 11 — Orange Banner Word',
        },
      ],
    });

    const listSkillsRes = parseChatCommand('list skills', skillCtx);
    expect(listSkillsRes.kind).toBe('reply');
    if (listSkillsRes.kind === 'reply') {
      expect(listSkillsRes.text).toContain('ref5-style');
    }

    const inspectSkillRes = parseChatCommand('@ref5-style', skillCtx);
    expect(inspectSkillRes.kind).toBe('reply');
    if (inspectSkillRes.kind === 'reply') {
      expect(inspectSkillRes.text).toContain('# Ref 5 Rules');
    }

    const fullAutoFromReel = parseChatCommand('edit any one reel in this video', skillCtx);
    expect(fullAutoFromReel).toEqual({
      kind: 'actions',
      actions: [
        {
          type: 'render_style',
          styleId: 'ref-11-banner',
          styleName: 'Ref 11 — Orange Banner Word',
          title: undefined,
          label: 'Analyze & Full Edit (Ref 11 — Orange Banner Word)',
        },
      ],
    });
  });

  it('handles free-form reel edit requests, relative trims, and split counts offline', () => {
    const autoReel = parseChatCommand('edit any one reel in this video', CTX);
    expect(autoReel).toEqual({
      kind: 'actions',
      actions: [
        {
          type: 'tool',
          tool: 'apply_preset',
          args: { preset_id: 'custom-ref-1' },
          label: 'Apply "Fast Vlog Cut"',
        },
      ],
    });

    expect(parseChatCommand('remove first 5s', CTX)).toEqual({
      kind: 'actions',
      actions: [{ type: 'tool', tool: 'set_trim', args: { start: 5, end: 30 }, label: 'Trim 5s to 30s' }],
    });

    expect(parseChatCommand('remove last 5s', CTX)).toEqual({
      kind: 'actions',
      actions: [{ type: 'tool', tool: 'set_trim', args: { start: 0, end: 25 }, label: 'Trim 0s to 25s' }],
    });

    expect(parseChatCommand('split into 3 clips', CTX)).toEqual({
      kind: 'actions',
      actions: [
        { type: 'tool', tool: 'split_at', args: { time: 10 }, label: 'Split at 10s' },
        { type: 'tool', tool: 'split_at', args: { time: 20 }, label: 'Split at 20s' },
      ],
    });

    expect(parseChatCommand('make it vertical', CTX)).toEqual({
      kind: 'actions',
      actions: [{ type: 'tool', tool: 'set_crop_aspect', args: { ratio: '9:16' }, label: 'Crop to 9:16' }],
    });
  });

  it('returns help or unknown message gracefully', () => {
    expect(parseChatCommand('help', CTX).kind).toBe('reply');
    expect(parseChatCommand('make coffee', CTX).kind).toBe('unknown');
  });
});

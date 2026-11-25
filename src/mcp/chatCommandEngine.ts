import type { Preset } from '../presets/schema';
import type {
  AspectRatioOption,
  CursorSpeed,
  ReelGenerationOptions,
} from '../store/useEditorStore';
import { parseTime } from '../utils/time';
import type { MusicMode, PersonFocusMode, ProjectState, ReelStyleInfo, SkillInfo } from '../vite-env';

export type ChatAction =
  | { type: 'tool'; tool: string; args: Record<string, unknown>; label: string }
  | {
      type: 'render_style';
      styleId: string;
      styleName: string;
      count?: number;
      title?: string;
      includeBgm?: boolean;
      musicMode?: MusicMode;
      includeTransitions?: boolean;
      personFocus?: PersonFocusMode;
      colorLut?: string;
      cleanVocals?: boolean;
      label: string;
    }
  | { type: 'set_reel_options'; patch: Partial<ReelGenerationOptions>; label: string }
  | { type: 'pick_video'; label: string }
  | { type: 'pick_reference'; label: string }
  | { type: 'pick_export'; label: string };

export type ChatParseResult =
  | { kind: 'actions'; actions: ChatAction[] }
  | { kind: 'reply'; text: string }
  | { kind: 'unknown'; text: string };

export interface ChatParserContext {
  presets: Preset[];
  project: ProjectState;
  playhead: number;
  skills?: SkillInfo[];
  reelStyles?: ReelStyleInfo[];
}

const ASPECT_RATIOS: AspectRatioOption[] = ['9:16', '1:1', '4:5', '16:9', 'free'];
const CURSOR_SPEEDS: CursorSpeed[] = ['slow', 'normal', 'fast', 'instant'];

function parseChatTimeToken(raw: string): number | null {
  const cleaned = raw
    .trim()
    .replace(/\s*(?:seconds?|secs?|s)$/i, '')
    .trim();
  return parseTime(cleaned);
}

/**
 * Splits a compound chat prompt into sequential clauses on ";", newlines, ", then",
 * " then ", ", ", or " and " while keeping quoted strings intact.
 */
export function splitPromptClauses(input: string): string[] {
  const clauses: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    if (quote) {
      current += ch;
      if (ch === quote) quote = null;
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      i += 1;
      continue;
    }
    if (ch === ';' || ch === '\n') {
      if (current.trim()) clauses.push(current.trim());
      current = '';
      i += 1;
      continue;
    }

    const rest = input.slice(i);
    const sepMatch = rest.match(/^(?:,\s*then\b|,\s+|\s+then\b|\s+and\b)\s*/i);
    if (sepMatch) {
      if (current.trim()) clauses.push(current.trim());
      current = '';
      i += sepMatch[0].length;
      continue;
    }

    current += ch;
    i += 1;
  }

  if (current.trim()) clauses.push(current.trim());
  return clauses;
}

const STYLE_ALIASES: Array<{ regex: RegExp; id: string }> = [
  { regex: /\b(?:ref(?:erence)?\s*5|ref5(?:-style)?)\b/i, id: 'ref-5-viral' },
  { regex: /\b(?:ref(?:erence)?\s*3|ref3)\b/i, id: 'ref-3-kinetic' },
  { regex: /\b(?:ref(?:erence)?\s*4|ref4|split[-\s]*screen)\b/i, id: 'ref-4-split' },
  { regex: /\b(?:ref(?:erence)?\s*11|ref11|orange\s+banner)\b/i, id: 'ref-11-banner' },
  { regex: /\b(?:dual\s+banner|header\s+banner)\b/i, id: 'ref-header-banner' },
];

export function matchPresetInText(text: string, presets: Preset[]): Preset | null {
  if (presets.length === 0) return null;
  const sorted = [...presets].sort((a, b) => b.name.length - a.name.length);

  const quotedMatch = text.match(/@?"([^"]+)"|@?'([^']+)'/);
  if (quotedMatch) {
    const candidate = (quotedMatch[1] ?? quotedMatch[2] ?? '').trim().toLowerCase();
    const hit = sorted.find(
      (p) => p.name.toLowerCase() === candidate || p.id.toLowerCase() === candidate
    );
    if (hit) return hit;
  }

  const atIdx = text.indexOf('@');
  if (atIdx >= 0) {
    const afterAt = text.slice(atIdx + 1).trim().toLowerCase();
    const byAtName = sorted.find((p) => afterAt.startsWith(p.name.toLowerCase()));
    if (byAtName) return byAtName;
    const token = afterAt.split(/\s+/)[0] ?? '';
    if (token) {
      const byPartial = sorted.find(
        (p) => p.name.toLowerCase().includes(token) || p.id.toLowerCase() === token
      );
      if (byPartial) return byPartial;
    }
  }

  for (const alias of STYLE_ALIASES) {
    if (alias.regex.test(text)) {
      const aliasPreset = sorted.find((p) => p.id === alias.id);
      if (aliasPreset) return aliasPreset;
    }
  }

  const lower = text.toLowerCase();
  const byName = sorted.find((p) => lower.includes(p.name.toLowerCase()));
  if (byName) return byName;

  const byId = sorted.find((p) => lower.includes(p.id.toLowerCase()));
  return byId ?? null;
}

export function matchSkillInText(text: string, skills: SkillInfo[]): SkillInfo | null {
  if (skills.length === 0) return null;
  const sorted = [...skills].sort((a, b) => b.name.length - a.name.length);

  const quoted = text.match(/@?"([^"]+)"|@?'([^']+)'/);
  if (quoted) {
    const q = (quoted[1] ?? quoted[2] ?? '').trim().toLowerCase();
    const hit = sorted.find((s) => s.name.toLowerCase() === q || s.id.toLowerCase() === q);
    if (hit) return hit;
  }

  const atIdx = text.indexOf('@');
  if (atIdx >= 0) {
    const afterAt = text.slice(atIdx + 1).trim().toLowerCase();
    const hit = sorted.find(
      (s) => afterAt.startsWith(s.name.toLowerCase()) || afterAt.startsWith(s.id.toLowerCase())
    );
    if (hit) return hit;
  }

  const lower = text.toLowerCase();
  return sorted.find((s) => lower.includes(s.id.toLowerCase())) ?? null;
}

function resolveClipIdFromText(text: string, project: ProjectState): string | null {
  const clips = project.clips;
  if (clips.length === 0) return null;

  const idMatch = text.match(/\b(clip-\d+)\b/i);
  if (idMatch) {
    const found = clips.find((c) => c.id.toLowerCase() === idMatch[1].toLowerCase());
    if (found) return found.id;
  }

  if (/\blast\b/i.test(text)) return clips[clips.length - 1].id;
  if (/\bfirst\b/i.test(text)) return clips[0].id;
  if (/\bsecond\b/i.test(text) && clips[1]) return clips[1].id;
  if (/\bthird\b/i.test(text) && clips[2]) return clips[2].id;
  if (/\bfourth\b/i.test(text) && clips[3]) return clips[3].id;

  const numMatch = text.match(/\bclip\s*#?\s*(\d+)\b/i);
  if (numMatch) {
    const idx = Number(numMatch[1]) - 1;
    if (idx >= 0 && idx < clips.length) return clips[idx].id;
  }
  return null;
}

function extractPathArg(text: string): string | null {
  const quoted = text.match(/"([^"]+)"|'([^']+)'/);
  if (quoted) {
    const val = (quoted[1] ?? quoted[2] ?? '').trim();
    return val || null;
  }
  const pathMatch = text.match(/((?:\/|[A-Za-z]:\\)[^\s]+)$/);
  return pathMatch ? pathMatch[1].trim() : null;
}

function extractTitleOption(text: string): string | undefined {
  const titleMatch = text.match(/\bwith\s+title\s+"([^"]+)"|\btitle\s+"([^"]+)"/i);
  if (titleMatch) {
    return (titleMatch[1] ?? titleMatch[2] ?? '').trim() || undefined;
  }
  return undefined;
}

function extractCountOption(text: string): number | undefined {
  const m = text.match(/\b(\d{1,2})\s+(?:reels?|shorts?|videos?|clips?)\b/i);
  if (!m) return undefined;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n < 1) return undefined;
  return Math.min(20, Math.round(n));
}

const COLOR_LUT_ALIASES: Array<{ regex: RegExp; id: string }> = [
  { regex: /\bgolden\s*hour\b/i, id: 'golden-hour' },
  { regex: /\bo?\s*oat\s*milk\b/i, id: 'oat-milk' },
  { regex: /\bsuper\s*8\b/i, id: 'super-8' },
  { regex: /\bhoney\b/i, id: 'honey' },
  { regex: /\blinen\b/i, id: 'linen' },
  { regex: /\bespresso\b/i, id: 'espresso' },
  { regex: /\bvelvet\b/i, id: 'velvet' },
  { regex: /\bpopsicle\b/i, id: 'popsicle' },
  { regex: /\bterracotta\b/i, id: 'terracotta' },
  { regex: /\b(?:default\s+(?:color|look|grade)|no\s+lut|reset\s+(?:lut|color))\b/i, id: 'none' },
];

function extractInlineReelOptions(text: string): Partial<ReelGenerationOptions> {
  const lower = text.toLowerCase();
  const patch: Partial<ReelGenerationOptions> = {};
  if (/\b(?:no\s*music|without\s+music|mute\s+(?:bgm|music)|remove\s+(?:bgm|music)|off\s+music)\b/i.test(lower)) {
    patch.includeBgm = false;
  } else if (/\b(?:with\s+music|add\s+music|add\s+bgm|enable\s+music|music\s+on)\b/i.test(lower)) {
    patch.includeBgm = true;
  }

  if (/\bflute\b/i.test(lower)) {
    patch.includeBgm = true;
    patch.musicMode = 'flute';
  } else if (/\bepic\b/i.test(lower)) {
    patch.includeBgm = true;
    patch.musicMode = 'epic';
  } else if (/\bbed\b/i.test(lower)) {
    patch.includeBgm = true;
    patch.musicMode = 'bed';
  }

  if (/\b(?:no\s*transitions?|without\s+transitions?|remove\s+transitions?|transitions?\s+off)\b/i.test(lower)) {
    patch.includeTransitions = false;
  } else if (/\b(?:with\s+transitions?|add\s+transitions?|transitions?\s+on|enable\s+transitions?)\b/i.test(lower)) {
    patch.includeTransitions = true;
  }

  if (/\b(?:left\s+(?:speaker|person)|focus\s+left|track\s+left)\b/i.test(lower)) {
    patch.personFocus = 'left';
  } else if (/\b(?:right\s+(?:speaker|person)|focus\s+right|track\s+right)\b/i.test(lower)) {
    patch.personFocus = 'right';
  } else if (/\b(?:center\s+(?:crop|frame)|disable\s+(?:face|person)\s+track)\b/i.test(lower)) {
    patch.personFocus = 'center';
  } else if (/\b(?:track\s+(?:person|speaker|face)|person\s+in\s+frame|auto\s+frame|face\s+track)\b/i.test(lower)) {
    patch.personFocus = 'auto';
  }

  for (const lut of COLOR_LUT_ALIASES) {
    if (lut.regex.test(lower)) {
      patch.colorLut = lut.id;
      break;
    }
  }

  if (/\b(?:clean\s+vocals?|demucs|remove\s+noise|isolate\s+voice)\b/i.test(lower)) {
    patch.cleanVocals = true;
  } else if (/\b(?:no\s+demucs|original\s+mic)\b/i.test(lower)) {
    patch.cleanVocals = false;
  }
  return patch;
}

function getActiveRange(project: ProjectState): { start: number; end: number } {
  if (!project.clips || project.clips.length === 0) {
    return { start: 0, end: Math.max(0, project.duration) };
  }
  return {
    start: project.clips[0].start,
    end: project.clips[project.clips.length - 1].end,
  };
}

function parseSingleClause(clause: string, ctx: ChatParserContext): ChatAction[] | null {
  const trimmed = clause.trim();
  const lower = trimmed.toLowerCase();
  const single = (a: ChatAction): ChatAction[] => [a];

  if (/^(?:please\s+)?undo\b/.test(lower)) {
    return single({ type: 'tool', tool: 'undo', args: {}, label: 'Undo last edit' });
  }
  if (/^(?:please\s+)?redo\b/.test(lower)) {
    return single({ type: 'tool', tool: 'redo', args: {}, label: 'Redo edit' });
  }

  if (/^(?:what(?:'s| is)\s+(?:the\s+)?(?:state|status|loaded)|status|state|info)\??$/.test(lower)) {
    return single({ type: 'tool', tool: 'get_state', args: {}, label: 'Check project status' });
  }

  if (
    /^(?:list|show|what(?:'s| are)(?: my)?|get)\s+(?:all\s+)?(?:my\s+)?(?:presets?|pre-?references?|style\s*references?|references?|refs?|styles?)\??$/i.test(
      lower
    ) ||
    /^(?:presets?|pre-?references?|references?|styles?)$/i.test(lower)
  ) {
    return single({ type: 'tool', tool: 'list_presets', args: {}, label: 'List Reel style references' });
  }

  // Pure standalone reel option toggles (e.g. "no music", "add transitions", "track speaker", "focus right speaker")
  const inlineOpts = extractInlineReelOptions(trimmed);
  const hasStyleRenderTrigger =
    Boolean(matchPresetInText(trimmed, ctx.presets)) ||
    STYLE_ALIASES.some((a) => a.regex.test(trimmed)) ||
    /\b(?:render|generate|edit|make|create|cut|style)\b/i.test(lower);

  if (Object.keys(inlineOpts).length > 0 && !hasStyleRenderTrigger) {
    const parts: string[] = [];
    if (inlineOpts.includeBgm === false) parts.push('No music');
    else if (inlineOpts.includeBgm === true) parts.push(`Music ON${inlineOpts.musicMode ? ` (${inlineOpts.musicMode})` : ''}`);
    if (inlineOpts.includeTransitions === true) parts.push('Transitions & SFX ON');
    if (inlineOpts.includeTransitions === false) parts.push('Transitions OFF');
    if (inlineOpts.personFocus) parts.push(`Person framing: ${inlineOpts.personFocus}`);
    if (inlineOpts.colorLut) parts.push(`Color look: ${inlineOpts.colorLut}`);
    if (inlineOpts.cleanVocals !== undefined) parts.push(`Demucs vocals: ${inlineOpts.cleanVocals ? 'ON' : 'OFF'}`);
    return single({
      type: 'set_reel_options',
      patch: inlineOpts,
      label: `Set reel options: ${parts.join(', ')}`,
    });
  }

  const speedMatch = lower.match(/\b(?:cursor(?:\s+speed)?|speed)\s+(?:to\s+)?(slow|normal|fast|instant)\b/);
  if (speedMatch && CURSOR_SPEEDS.includes(speedMatch[1] as CursorSpeed)) {
    return single({
      type: 'tool',
      tool: 'set_cursor_speed',
      args: { speed: speedMatch[1] },
      label: `Set AI cursor speed to ${speedMatch[1]}`,
    });
  }

  if (/^(?:please\s+)?(?:add|create|new|import)\s+(?:a\s+)?(?:pre-?)?(?:reference|ref)\b/i.test(lower)) {
    const videoPath = extractPathArg(trimmed);
    if (videoPath) {
      return single({
        type: 'tool',
        tool: 'create_preset_from_reference',
        args: { video_path: videoPath },
        label: `Analyze reference ${videoPath.split(/[\\/]/).pop()}`,
      });
    }
    return single({ type: 'pick_reference', label: 'Pick a reference video' });
  }

  if (/^(?:please\s+)?(?:open|load)\b/i.test(lower)) {
    const filePath = extractPathArg(trimmed);
    if (filePath) {
      return single({
        type: 'tool',
        tool: 'open_video',
        args: { path: filePath },
        label: `Open ${filePath.split(/[\\/]/).pop()}`,
      });
    }
    return single({ type: 'pick_video', label: 'Choose a video file' });
  }

  // Generate / Render in a Reel Editor Style Reference (e.g. "generate 3 reels in ref 5", "render @Ref 11 no music")
  if (/^(?:please\s+)?(?:render|generate|make|create)\b/i.test(lower)) {
    const styles = ctx.reelStyles ?? [];
    const matchedPreset = matchPresetInText(trimmed, ctx.presets);
    const targetStyle =
      (matchedPreset && styles.find((s) => s.id === matchedPreset.id)) ||
      (() => {
        for (const alias of STYLE_ALIASES) {
          if (alias.regex.test(trimmed)) {
            return styles.find((s) => s.id === alias.id) ?? null;
          }
        }
        return null;
      })() ||
      (styles.find((s) => s.id === 'ref-5-viral') ?? styles[0] ?? null);

    const count = extractCountOption(trimmed);
    if (targetStyle && (matchedPreset || STYLE_ALIASES.some((a) => a.regex.test(trimmed)) || /\breels?|shorts?|style|this\s+video|video\b/i.test(lower))) {
      const title = extractTitleOption(trimmed);
      return single({
        type: 'render_style',
        styleId: targetStyle.id,
        styleName: targetStyle.name,
        count,
        title,
        ...inlineOpts,
        label: `Generate ${count ?? 1} reel${(count ?? 1) > 1 ? 's' : ''} (${targetStyle.name})`,
      });
    }
  }

  if (/^(?:please\s+)?(?:export|render|save(?:\s+video)?)\b/i.test(lower)) {
    const outPath = extractPathArg(trimmed);
    if (outPath) {
      return single({
        type: 'tool',
        tool: 'export_video',
        args: { output_path: outPath },
        label: `Export to ${outPath.split(/[\\/]/).pop()}`,
      });
    }
    return single({ type: 'pick_export', label: 'Choose export destination' });
  }

  if (/\breset\s+trim\b/.test(lower)) {
    return single({ type: 'tool', tool: 'reset_trim', args: {}, label: 'Reset trim' });
  }
  if (/\b(?:reset\s+crop|uncrop|full\s*frame)\b/.test(lower)) {
    return single({ type: 'tool', tool: 'reset_crop', args: {}, label: 'Reset crop' });
  }

  const wantsPreview = /\b(?:preview|plan|inspect|describe|show)\b/i.test(lower);
  const wantsDeletePreset = /\b(?:delete|remove)\b/i.test(lower) && !/\bclip\b/i.test(lower);
  const wantsCutsOnly = /\b(?:cuts?\s*only|crop\s*only|trim\s*only|framing\s*only)\b/i.test(lower);
  const matchedPreset = matchPresetInText(trimmed, ctx.presets);
  if (matchedPreset) {
    if (wantsDeletePreset) {
      return single({
        type: 'tool',
        tool: 'delete_preset',
        args: { preset_id: matchedPreset.id },
        label: `Delete preset "${matchedPreset.name}"`,
      });
    }
    if (wantsPreview) {
      return single({
        type: 'tool',
        tool: 'preview_preset',
        args: { preset_id: matchedPreset.id },
        label: `Preview "${matchedPreset.name}"`,
      });
    }
    const matchedStyle = (ctx.reelStyles ?? []).find((s) => s.id === matchedPreset.id);
    if (matchedStyle && !wantsCutsOnly) {
      const count = extractCountOption(trimmed);
      return single({
        type: 'render_style',
        styleId: matchedStyle.id,
        styleName: matchedStyle.name,
        count,
        title: extractTitleOption(trimmed),
        ...inlineOpts,
        label: `Analyze & Generate (${matchedStyle.name})`,
      });
    }
    return single({
      type: 'tool',
      tool: 'apply_preset',
      args: { preset_id: matchedPreset.id },
      label: `Apply "${matchedPreset.name}"`,
    });
  }

  const removeFirstMatch = lower.match(/\b(?:remove|cut|skip|trim\s+off)\s+(?:the\s+)?first\s+([0-9:.]+(?:\s*(?:seconds?|secs?|s))?)\b/i);
  if (removeFirstMatch) {
    const offset = parseChatTimeToken(removeFirstMatch[1]);
    const range = getActiveRange(ctx.project);
    if (offset !== null && offset > 0 && range.end > range.start + offset) {
      const nextStart = Math.round((range.start + offset) * 1000) / 1000;
      return single({
        type: 'tool',
        tool: 'set_trim',
        args: { start: nextStart, end: range.end },
        label: `Trim ${nextStart}s to ${range.end}s`,
      });
    }
  }

  const removeLastMatch = lower.match(/\b(?:remove|cut|trim\s+off|shorten\s+by)\s+(?:the\s+)?last\s+([0-9:.]+(?:\s*(?:seconds?|secs?|s))?)\b/i);
  if (removeLastMatch) {
    const offset = parseChatTimeToken(removeLastMatch[1]);
    const range = getActiveRange(ctx.project);
    if (offset !== null && offset > 0 && range.end - offset > range.start) {
      const nextEnd = Math.round((range.end - offset) * 1000) / 1000;
      return single({
        type: 'tool',
        tool: 'set_trim',
        args: { start: range.start, end: nextEnd },
        label: `Trim ${range.start}s to ${nextEnd}s`,
      });
    }
  }

  const makeDurationMatch = lower.match(
    /\b(?:make\s+it|keep|trim\s+(?:the\s+)?first|cut\s+(?:the\s+)?first|shorten\s+to)\s+([0-9:.]+(?:\s*(?:seconds?|secs?|s))?)\b/i
  );
  if (makeDurationMatch) {
    const dur = parseChatTimeToken(makeDurationMatch[1]);
    if (dur !== null && dur > 0) {
      const end = ctx.project.duration > 0 ? Math.min(dur, ctx.project.duration) : dur;
      return single({
        type: 'tool',
        tool: 'set_trim',
        args: { start: 0, end },
        label: `Trim 0s to ${end}s`,
      });
    }
  }

  const trimRangeMatch = trimmed.match(
    /\b(?:trim|set\s+trim|cut)\b(?:\s+range)?(?:\s+from)?\s+([0-9:.]+(?:\s*(?:seconds?|secs?|s))?)\s*(?:to|-|–|->)\s*([0-9:.]+(?:\s*(?:seconds?|secs?|s))?)\b/i
  );
  if (trimRangeMatch) {
    const start = parseChatTimeToken(trimRangeMatch[1]);
    const end = parseChatTimeToken(trimRangeMatch[2]);
    if (start !== null && end !== null) {
      return single({
        type: 'tool',
        tool: 'set_trim',
        args: { start, end },
        label: `Trim ${start}s to ${end}s`,
      });
    }
  }

  const splitEveryMatch = lower.match(/\b(?:split|cut)\s+every\s+([0-9:.]+(?:\s*(?:seconds?|secs?|s))?)\b/i);
  if (splitEveryMatch) {
    const step = parseChatTimeToken(splitEveryMatch[1]);
    const range = getActiveRange(ctx.project);
    if (step !== null && step >= 0.5 && range.end - range.start > step) {
      const actions: ChatAction[] = [];
      for (let t = range.start + step; t < range.end - 0.3; t += step) {
        const rounded = Math.round(t * 1000) / 1000;
        actions.push({ type: 'tool', tool: 'split_at', args: { time: rounded }, label: `Split at ${rounded}s` });
      }
      if (actions.length > 0) return actions;
    }
  }

  const splitIntoMatch = lower.match(/\b(?:split|cut|divide)\s+(?:into\s+)?(\d+)\s+(?:clips|parts|cuts)\b/i);
  if (splitIntoMatch) {
    const count = Math.min(12, Math.max(2, Number(splitIntoMatch[1])));
    const range = getActiveRange(ctx.project);
    const span = range.end - range.start;
    if (span >= count * 0.4) {
      const step = span / count;
      const actions: ChatAction[] = [];
      for (let i = 1; i < count; i += 1) {
        const t = Math.round((range.start + step * i) * 1000) / 1000;
        actions.push({ type: 'tool', tool: 'split_at', args: { time: t }, label: `Split at ${t}s` });
      }
      if (actions.length > 0) return actions;
    }
  }

  if (/\b(?:split|cut)\s+(?:it\s+)?in\s+half\b/i.test(lower)) {
    const range = getActiveRange(ctx.project);
    const mid = Math.round(((range.start + range.end) / 2) * 1000) / 1000;
    if (mid > range.start) {
      return single({ type: 'tool', tool: 'split_at', args: { time: mid }, label: `Split at ${mid}s` });
    }
  }

  const splitMatch = trimmed.match(
    /\bsplit(?:\s+clip)?(?:\s+at)?\s+([0-9:.]+(?:\s*(?:seconds?|secs?|s))?)\b/i
  );
  if (splitMatch) {
    const t = parseChatTimeToken(splitMatch[1]);
    if (t !== null) {
      return single({ type: 'tool', tool: 'split_at', args: { time: t }, label: `Split at ${t}s` });
    }
  }
  if (/^(?:please\s+)?split(?:\s+(?:here|now|clip|at\s+playhead))?$/i.test(lower)) {
    const t = Math.round(ctx.playhead * 1000) / 1000;
    return single({ type: 'tool', tool: 'split_at', args: { time: t }, label: `Split at ${t}s` });
  }

  if (/\b(?:delete|remove)\b/i.test(lower) && /\bclip\b/i.test(lower)) {
    const clipId = resolveClipIdFromText(trimmed, ctx.project);
    if (clipId) {
      return single({
        type: 'tool',
        tool: 'delete_clip',
        args: { clip_id: clipId },
        label: `Delete ${clipId}`,
      });
    }
  }

  const rectMatch = trimmed.match(
    /\bcrop\b.*?\bx\s*[:=]?\s*(\d+)\D+\by\s*[:=]?\s*(\d+)\D+\b(?:w|width)\s*[:=]?\s*(\d+)\D+\b(?:h|height)\s*[:=]?\s*(\d+)\b/i
  );
  if (rectMatch) {
    const x = Number(rectMatch[1]);
    const y = Number(rectMatch[2]);
    const width = Number(rectMatch[3]);
    const height = Number(rectMatch[4]);
    return single({
      type: 'tool',
      tool: 'set_crop',
      args: { x, y, width, height },
      label: `Crop ${width}x${height} at (${x}, ${y})`,
    });
  }
  const fourNumsCrop = trimmed.match(/\bcrop\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\b/i);
  if (fourNumsCrop) {
    const x = Number(fourNumsCrop[1]);
    const y = Number(fourNumsCrop[2]);
    const width = Number(fourNumsCrop[3]);
    const height = Number(fourNumsCrop[4]);
    return single({
      type: 'tool',
      tool: 'set_crop',
      args: { x, y, width, height },
      label: `Crop ${width}x${height} at (${x}, ${y})`,
    });
  }

  const aspectMatch = lower.match(/\b(9:16|1:1|4:5|16:9)\b/);
  if (aspectMatch && ASPECT_RATIOS.includes(aspectMatch[1] as AspectRatioOption)) {
    return single({
      type: 'tool',
      tool: 'set_crop_aspect',
      args: { ratio: aspectMatch[1] },
      label: `Crop to ${aspectMatch[1]}`,
    });
  }
  if (/\b(?:free\s+crop|crop\s+(?:to\s+)?free|aspect\s+free)\b/i.test(lower)) {
    return single({
      type: 'tool',
      tool: 'set_crop_aspect',
      args: { ratio: 'free' },
      label: 'Set crop to Free',
    });
  }
  if (/\bvertical\b/i.test(lower)) {
    return single({ type: 'tool', tool: 'set_crop_aspect', args: { ratio: '9:16' }, label: 'Crop to 9:16' });
  }
  if (/\bsquare\b/i.test(lower)) {
    return single({ type: 'tool', tool: 'set_crop_aspect', args: { ratio: '1:1' }, label: 'Crop to 1:1' });
  }
  if (/\bportrait\b/i.test(lower)) {
    return single({ type: 'tool', tool: 'set_crop_aspect', args: { ratio: '4:5' }, label: 'Crop to 4:5' });
  }
  if (/\b(?:landscape|widescreen)\b/i.test(lower)) {
    return single({ type: 'tool', tool: 'set_crop_aspect', args: { ratio: '16:9' }, label: 'Crop to 16:9' });
  }

  if (
    /\b(?:edit|make|create|cut|style|generate)\b.*\b(?:reels?|shorts?|video)\b/i.test(lower) ||
    /\bauto\s*edit\b/i.test(lower)
  ) {
    const preferred =
      ctx.presets.find((p) => !p.builtIn) ??
      ctx.presets.find((p) => p.id === 'ref-5-viral') ??
      ctx.presets[0];
    const styles = ctx.reelStyles ?? [];
    const targetStyle =
      (preferred && styles.find((s) => s.id === preferred.id)) ??
      styles.find((s) => s.id === 'ref-5-viral') ??
      styles[0];
    if (targetStyle) {
      const count = extractCountOption(trimmed);
      return single({
        type: 'render_style',
        styleId: targetStyle.id,
        styleName: targetStyle.name,
        count,
        title: extractTitleOption(trimmed),
        ...inlineOpts,
        label: `Analyze & Generate ${count ?? 1} Reel${(count ?? 1) > 1 ? 's' : ''} (${targetStyle.name})`,
      });
    }
    if (preferred) {
      return single({
        type: 'tool',
        tool: 'apply_preset',
        args: { preset_id: preferred.id },
        label: `Apply "${preferred.name}"`,
      });
    }
  }

  return null;
}

export function buildHelpReply(presets: Preset[], skills: SkillInfo[] = []): string {
  const refNames = presets.slice(0, 5).map((p) => `@${p.name}`).join(', ');
  const skillNames = skills.slice(0, 6).map((s) => s.name).join(', ');
  return [
    'Try commands like:',
    '• "generate 3 reels in ref 5" or "edit 2 reels in ref 11 no music"',
    '• "no music", "add music", "add transitions", "no transitions"',
    '• "track speaker", "left speaker", "right speaker", "center frame"',
    '• "trim 5s to 12s", "split at 8.5s", "crop to 9:16", "export"',
    refNames ? `Style References: ${refNames}` : '',
    skillNames ? `Installed Skills: ${skillNames}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function parseChatCommand(input: string, ctx: ChatParserContext): ChatParseResult {
  const trimmed = input.trim();
  const skills = ctx.skills ?? [];

  if (!trimmed || /^(?:help|\?|commands)$/i.test(trimmed)) {
    return { kind: 'reply', text: buildHelpReply(ctx.presets, skills) };
  }

  if (/^(?:list|show|what(?:'s| are)(?: my)?|my)\s+(?:installed\s+)?skills?\??$/i.test(trimmed) || /^skills?$/i.test(trimmed)) {
    if (skills.length === 0) {
      return { kind: 'reply', text: 'No skills found in ~/.gemini/config/skills/.' };
    }
    const list = skills.map((s) => `• ${s.name}${s.description ? ` — ${s.description.slice(0, 90)}${s.description.length > 90 ? '…' : ''}` : ''}`).join('\n');
    return { kind: 'reply', text: `Installed Skills (${skills.length}):\n${list}` };
  }

  const matchedSkill = matchSkillInText(trimmed, skills);
  if (matchedSkill && !/^(?:render|generate|apply|preview)\s+ref\b/i.test(trimmed)) {
    const header = `Skill: ${matchedSkill.name}\n${matchedSkill.description || ''}`.trim();
    const preview = matchedSkill.content.slice(0, 700) + (matchedSkill.content.length > 700 ? '\n…' : '');
    return { kind: 'reply', text: `${header}\n\n${preview}` };
  }

  const directWhole = parseSingleClause(trimmed, ctx);
  if (directWhole && trimmed.startsWith('@') && !trimmed.includes(',') && !trimmed.includes(';')) {
    return { kind: 'actions', actions: directWhole };
  }

  const clauses = splitPromptClauses(trimmed);
  const actions: ChatAction[] = [];

  for (const clause of clauses) {
    const parsed = parseSingleClause(clause, ctx);
    if (!parsed) {
      return {
        kind: 'unknown',
        text: `I didn't recognize "${clause}".\n\n${buildHelpReply(ctx.presets, skills)}`,
      };
    }
    actions.push(...parsed);
  }

  if (actions.length === 0) {
    return { kind: 'unknown', text: buildHelpReply(ctx.presets, skills) };
  }

  return { kind: 'actions', actions };
}

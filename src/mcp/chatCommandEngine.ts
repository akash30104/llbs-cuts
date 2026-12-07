import type { Preset } from '../presets/schema';
import type {
  AspectRatioOption,
  CursorSpeed,
  ReelGenerationOptions,
} from '../store/useEditorStore';
import { parseTime } from '../utils/time';
import type {
  ColorLutInfo,
  MusicMode,
  PersonFocusMode,
  ProjectState,
  ReelStyleInfo,
  SkillInfo,
} from '../vite-env';

export type ChatAction =
  | { type: 'tool'; tool: string; args: Record<string, unknown>; label: string }
  | { type: 'remove_range'; start: number; end: number; label: string }
  | {
      type: 'player_control';
      action: 'play' | 'pause' | 'toggle' | 'seek' | 'start' | 'end';
      time?: number;
      label: string;
    }
  | { type: 'switch_reel'; index: number; label: string }
  | { type: 'download_reel'; index?: number; label: string }
  | {
      type: 'inspect_project';
      topic: 'clips' | 'reels' | 'luts' | 'options' | 'repos';
      label: string;
    }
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
      titleScale?: number;
      subtitleScale?: number;
      titleYOffset?: number;
      subtitleYOffset?: number;
      enableBroll?: boolean;
      cutPacing?: 'fast' | 'medium' | 'slow';
      accentColor?: string;
      titleTextColor?: string;
      titleBgColor?: string;
      colorGradeFilter?: string;
      subtitleFont?: string;
      allowTamilScript?: boolean;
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
  colorLuts?: ColorLutInfo[];
  activeStyleId?: string | null;
  activeTitle?: string;
  activeCount?: number;
  generatedReelsCount?: number;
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
  { regex: /\b(?:ref(?:erence)?\s*5|ref5(?:-style)?|viral\s+kinetic)\b/i, id: 'ref-5-viral' },
  { regex: /\b(?:ref(?:erence)?\s*3|ref3|letterbox)\b/i, id: 'ref-3-kinetic' },
  { regex: /\b(?:ref(?:erence)?\s*4|ref4|split[-\s]*screen)\b/i, id: 'ref-4-split' },
  { regex: /\b(?:ref(?:erence)?\s*11|ref11|orange\s+banner|business\s+vs\s+entrepreneur)\b/i, id: 'ref-11-banner' },
  { regex: /\b(?:dual\s+banner|header\s+banner)\b/i, id: 'ref-header-banner' },
  { regex: /\b(?:rounded\s+window|career\s+basement|basement)\b/i, id: 'ref-rounded-career' },
  {
    regex: /\b(?:kinetic\s*script|stubborn|stubun|universe|heart|cursive|serif|ref(?:er(?:ence)?)?\s*2)\b/i,
    id: 'ref-kinetic-script',
  },
  {
    regex: /\b(?:backseat|gary\s*vee|bold\s+white|q&a)\b/i,
    id: 'ref-backseat-qa',
  },
  {
    regex: /\b(?:cardone|real\s+asset|oleary|neon\s+glow|green\s+glow|investor\s+boss)\b/i,
    id: 'ref-cardone-glow',
  },
  {
    regex: /\b(?:2027|white\s+box|white\s+banner|content\s+opportunity|entrepreneur[-\s]*creator)\b/i,
    id: 'ref-white-banner-2027',
  },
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
      if (alias.id === 'ref-kinetic-script') {
        const stubbornPreset = sorted.find((p) => {
          const n = p.name.toLowerCase();
          return n.includes('stubborn') || n.includes('universe') || n.includes('heart');
        });
        if (stubbornPreset) return stubbornPreset;
      }
      if (alias.id === 'ref-11-banner') {
        const bannerPreset = sorted.find((p) => {
          const n = p.name.toLowerCase();
          return n.includes('orange') || n.includes('business') || n.includes('entrepreneur');
        });
        if (bannerPreset) return bannerPreset;
      }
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
  if (/\bmiddle\b/i.test(text) && clips.length >= 3) {
    return clips[Math.floor(clips.length / 2)].id;
  }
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
  const quotedMatch = text.match(
    /\b(?:with\s+)?(?:banner\s+|hook\s+)?(?:title|heading|headline)\s*(?:to|as|=|:)?\s*"([^"]+)"|\b(?:with\s+)?(?:banner\s+|hook\s+)?(?:title|heading|headline)\s*(?:to|as|=|:)?\s*'([^']+)'/i
  );
  if (quotedMatch) {
    return (quotedMatch[1] ?? quotedMatch[2] ?? '').trim() || undefined;
  }
  const bareMatch = text.match(
    /^(?:change|set|update|make|put|use|rename)\s+(?:the\s+)?(?:banner\s+|hook\s+|video\s+)?(?:title|heading|headline)\s*(?:to|as|=|:)\s+(.+)$/i
  );
  if (bareMatch) {
    const cleaned = bareMatch[1]
      .trim()
      .replace(/\s+(?:in|on)\s+(?:this|the)\s+(?:video|reel)\s*$/i, '')
      .replace(/^["']|["']$/g, '')
      .trim();
    return cleaned || undefined;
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
  { regex: /\b(?:default\s+(?:color|look|grade)|no\s+lut|remove\s+lut|reset\s+(?:lut|color))\b/i, id: 'none' },
  { regex: /\b(?:warm\s+(?:tone|look|color|grade)|warm\s+it\s+up)\b/i, id: 'golden-hour' },
  { regex: /\b(?:vintage|retro|film\s+look)\b/i, id: 'super-8' },
  { regex: /\b(?:moody|dark\s+look|contrast\s+dark)\b/i, id: 'espresso' },
  { regex: /\b(?:cinematic\s+(?:look|grade|color))\b/i, id: 'velvet' },
  { regex: /\b(?:soft\s+bright|clean\s+look)\b/i, id: 'oat-milk' },
];

function extractInlineReelOptions(text: string): Partial<ReelGenerationOptions> {
  const lower = text.toLowerCase();
  const patch: Partial<ReelGenerationOptions> = {};
  if (
    /\b(?:no\s*music|without\s+music|mute\s+(?:the\s+)?(?:bgm|music)|remove\s+(?:the\s+)?(?:bgm|music)|turn\s+off\s+(?:the\s+)?(?:bgm|music)|disable\s+(?:the\s+)?(?:bgm|music)|off\s+music)\b/i.test(
      lower
    )
  ) {
    patch.includeBgm = false;
  } else if (
    /\b(?:with\s+music|add\s+(?:the\s+)?(?:bgm|music)|enable\s+(?:the\s+)?(?:bgm|music)|turn\s+on\s+(?:the\s+)?(?:bgm|music)|music\s+on)\b/i.test(
      lower
    )
  ) {
    patch.includeBgm = true;
  }

  if (/\bflute\b/i.test(lower)) {
    patch.includeBgm = true;
    patch.musicMode = 'flute';
  } else if (/\bepic\b/i.test(lower)) {
    patch.includeBgm = true;
    patch.musicMode = 'epic';
  } else if (/\bambient\s+bed\b|\bbed\s+music\b|\buse\s+bed\b/i.test(lower)) {
    patch.includeBgm = true;
    patch.musicMode = 'bed';
  }

  if (
    /\b(?:no\s*transitions?|without\s+transitions?|remove\s+(?:the\s+)?transitions?|turn\s+off\s+(?:the\s+)?transitions?|disable\s+transitions?|transitions?\s+off)\b/i.test(
      lower
    )
  ) {
    patch.includeTransitions = false;
  } else if (
    /\b(?:with\s+transitions?|add\s+(?:the\s+)?transitions?|transitions?\s+on|enable\s+transitions?|turn\s+on\s+transitions?)\b/i.test(
      lower
    )
  ) {
    patch.includeTransitions = true;
  }

  if (
    /\b(?:left\s+(?:speaker|person)|focus\s+(?:on\s+)?left|track\s+left)\b/i.test(lower)
  ) {
    patch.personFocus = 'left';
  } else if (
    /\b(?:right\s+(?:speaker|person)|focus\s+(?:on\s+)?right|track\s+right)\b/i.test(lower)
  ) {
    patch.personFocus = 'right';
  } else if (
    /\b(?:fixed\s+center|center\s+crop|disable\s+(?:face|person)\s+track)\b/i.test(lower)
  ) {
    patch.personFocus = 'center';
  } else if (
    /\b(?:track\s+(?:the\s+)?(?:person|speaker|face)|(?:person|speaker|face)\s+(?:in\s+frame|not\s+in\s+frame|out\s+of\s+frame)|fix\s+(?:person|speaker|face|framing)|keep\s+(?:the\s+)?(?:person|speaker)\s+in\s+frame|auto\s+(?:frame|track)|center\s+(?:the\s+)?speaker)\b/i.test(
      lower
    )
  ) {
    patch.personFocus = 'auto';
  }

  for (const lut of COLOR_LUT_ALIASES) {
    if (lut.regex.test(lower)) {
      patch.colorLut = lut.id;
      break;
    }
  }

  if (
    /\b(?:clean\s+(?:the\s+)?(?:vocals?|audio|voice)|demucs|remove\s+(?:background\s+)?noise|denoise|isolate\s+(?:the\s+)?voice|enhance\s+(?:the\s+)?(?:voice|audio))\b/i.test(
      lower
    )
  ) {
    patch.cleanVocals = true;
  } else if (/\b(?:no\s+demucs|original\s+mic|disable\s+demucs)\b/i.test(lower)) {
    patch.cleanVocals = false;
  }

  if (/\b(?:only\s+(?:the\s+)?voice|just\s+(?:the\s+)?voice|keep\s+only\s+voice|voice\s+only)\b/i.test(lower)) {
    patch.includeBgm = false;
    patch.cleanVocals = true;
  }

  // Dynamic text size overrides (supports natural phrasing & typos like increse/subtile/size)
  const wantsAllText = /\b(?:all\s+(?:the\s+)?(?:text|next|font)|everything|both)\b/i.test(lower);
  const wantsSubOnly = /\b(?:subtitles?|subtiles?|captions?)\b/i.test(lower) && !wantsAllText;
  const wantsTitleOnly = /\b(?:title|headline|heading|hook)\b/i.test(lower) && !wantsAllText;
  if (/\b(?:increase|increse|bigger|larger|enlarge|big|large|boost|scale\s*up)\b/i.test(lower) && /\b(?:text|next|font|fonts|subtitles?|subtiles?|captions?|title|size)\b/i.test(lower)) {
    if (wantsSubOnly) patch.subtitleScale = 1.25;
    else if (wantsTitleOnly) patch.titleScale = 1.25;
    else {
      patch.titleScale = 1.25;
      patch.subtitleScale = 1.25;
    }
  } else if (/\b(?:decrease|smaller|small|reduce|shrink|tiny|mini)\b/i.test(lower) && /\b(?:text|next|font|fonts|subtitles?|subtiles?|captions?|title|size)\b/i.test(lower)) {
    if (wantsSubOnly) patch.subtitleScale = 0.84;
    else if (wantsTitleOnly) patch.titleScale = 0.84;
    else {
      patch.titleScale = 0.84;
      patch.subtitleScale = 0.84;
    }
  }

  // Dynamic vertical positioning ("text in face move down", "down side", "lower subtitle", "move text up")
  if (
    /\b(?:text\s+(?:is\s+)?(?:in|on)\s+(?:the\s+)?face|off\s+(?:the\s+)?face|move\s+.*down|put\s+.*down|down\s+side|downside|lower\s+(?:the\s+)?(?:text|title|subtitles?|captions?))\b/i.test(
      lower
    )
  ) {
    if (wantsSubOnly) patch.subtitleYOffset = 65;
    else if (wantsTitleOnly) patch.titleYOffset = 80;
    else {
      patch.titleYOffset = 75;
      patch.subtitleYOffset = 65;
    }
  } else if (
    /\b(?:move\s+.*up|put\s+.*up|raise\s+(?:the\s+)?(?:text|title|subtitles?|captions?)|higher)\b/i.test(lower)
  ) {
    if (wantsSubOnly) patch.subtitleYOffset = -75;
    else if (wantsTitleOnly) patch.titleYOffset = -75;
    else {
      patch.titleYOffset = -70;
      patch.subtitleYOffset = -70;
    }
  }

  // Dynamic B-roll & pacing toggles
  if (/\b(?:no\s*b-?rolls?|without\s+b-?rolls?|remove\s+(?:the\s+)?b-?rolls?|disable\s+b-?rolls?|hide\s+b-?rolls?|stop\s+b-?rolls?)\b/i.test(lower)) {
    patch.enableBroll = false;
  } else if (/\b(?:add\s+b-?rolls?|with\s+b-?rolls?|enable\s+b-?rolls?|more\s+b-?rolls?|keep\s+b-?rolls?)\b/i.test(lower)) {
    patch.enableBroll = true;
  }

  if (/\b(?:fast(?:er)?\s+cuts?|quick(?:er)?\s+cuts?|fast\s+pac(?:e|ing))\b/i.test(lower)) {
    patch.cutPacing = 'fast';
  } else if (/\b(?:slow(?:er)?\s+cuts?|long(?:er)?\s+clips?|slow\s+pac(?:e|ing)|fewer\s+cuts?)\b/i.test(lower)) {
    patch.cutPacing = 'slow';
  }

  // Accent color overrides
  if (/\b(?:yellow|gold)\s+(?:text|title|subtitles?|captions?|accent|color|font)\b|\b(?:make|set|change)\s+(?:it\s+|text\s+)?yellow\b/i.test(lower)) {
    patch.accentColor = '#FFF200';
  } else if (/\borange\s+(?:text|title|subtitles?|captions?|accent|color|font)\b|\b(?:make|set|change)\s+(?:it\s+|text\s+)?orange\b/i.test(lower)) {
    patch.accentColor = '#FF8400';
  } else if (/\bwhite\s+(?:text|title|subtitles?|captions?|accent|color|font)\b|\b(?:make|set|change)\s+(?:it\s+|text\s+)?white\b/i.test(lower)) {
    patch.accentColor = '#FFFFFF';
  } else if (/\b(?:cyan|blue)\s+(?:text|title|subtitles?|captions?|accent|color|font)\b/i.test(lower)) {
    patch.accentColor = '#00E5FF';
  } else if (/\bred\s+(?:text|title|subtitles?|captions?|accent|color|font)\b/i.test(lower)) {
    patch.accentColor = '#FF3B30';
  }

  if (/\breset\s+(?:text|layout|style|all)\s*(?:settings?|options?|overrides?)?\b/i.test(lower)) {
    patch.titleScale = 1.0;
    patch.subtitleScale = 1.0;
    patch.titleYOffset = 0;
    patch.subtitleYOffset = 0;
    patch.enableBroll = true;
    patch.cutPacing = 'medium';
    patch.accentColor = '';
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

function stripConversationalWrapper(clause: string): string {
  let out = clause.trim();
  for (let pass = 0; pass < 3; pass += 1) {
    const next = out
      .replace(
        /^(?:hey(?:\s+ai|\s+llbs)?[,!\s]+|can\s+you\s+|could\s+you\s+|would\s+you\s+|please\s+|just\s+|help\s+me\s+|i\s+(?:want|need)\s+(?:you\s+)?to\s+|let(?:'s|\s+us)\s+)/i,
        ''
      )
      .trim();
    if (next === out) break;
    out = next;
  }
  return out.replace(
    /\s+(?:for\s+me|right\s+now|please)\s*[.!?]*$/i,
    ''
  ).trim();
}

function stripVideoLocationSuffix(clause: string): string {
  return clause
    .replace(
      /\s+(?:from|in|on|to|of|for)\s+(?:this|the|current|my)\s+(?:video|reel|clip)\s*[.!?]*$/i,
      ''
    )
    .replace(/[.!?]+$/, '')
    .trim();
}

function resolveStyleForPreset(
  preset: Preset,
  styles: ReelStyleInfo[]
): ReelStyleInfo | null {
  const exact = styles.find((s) => s.id === preset.id);
  if (exact) return exact;
  const low = preset.name.toLowerCase();
  if (low.includes('rounded') || low.includes('career') || low.includes('basement')) {
    return styles.find((s) => s.id === 'ref-rounded-career') ?? null;
  }
  if (low.includes('orange') || low.includes('business') || low.includes('entrepreneur') || low.includes('whatsapp')) {
    return styles.find((s) => s.id === 'ref-11-banner') ?? null;
  }
  return styles.find((s) => s.id === 'ref-kinetic-script') ?? styles[0] ?? null;
}

function resolveTargetStyle(
  text: string,
  ctx: ChatParserContext
): ReelStyleInfo | null {
  const styles = ctx.reelStyles ?? [];
  if (styles.length === 0) return null;

  const matchedPreset = matchPresetInText(text, ctx.presets);
  if (matchedPreset) {
    const found = resolveStyleForPreset(matchedPreset, styles);
    if (found) return found;
  }
  for (const alias of STYLE_ALIASES) {
    if (alias.regex.test(text)) {
      const found = styles.find((s) => s.id === alias.id);
      if (found) return found;
    }
  }
  if (ctx.activeStyleId) {
    const found = styles.find((s) => s.id === ctx.activeStyleId);
    if (found) return found;
  }
  return styles.find((s) => s.id === 'ref-kinetic-script') ?? styles.find((s) => s.id === 'ref-5-viral') ?? styles[0] ?? null;
}

function skillToRenderOptionPatch(skillId: string, clause: string): Partial<ReelGenerationOptions> {
  const lower = clause.toLowerCase();
  const patch: Partial<ReelGenerationOptions> = extractInlineReelOptions(clause);
  switch (skillId) {
    case 'color-correct':
      if (!patch.colorLut || patch.colorLut === 'none') {
        patch.colorLut = /\bcinematic|moody\b/i.test(lower) ? 'velvet' : 'golden-hour';
      }
      break;
    case 'demucs':
      patch.cleanVocals = true;
      break;
    case 'ffmpeg-transitions':
      patch.includeTransitions = true;
      break;
    case 'podcast-edit':
      patch.cleanVocals = true;
      patch.includeTransitions = true;
      break;
    case 'ref5-style':
    case 'indic-viral-hooks':
    case 'video-editor':
    case 'video-kit':
      patch.includeTransitions = true;
      break;
    default:
      break;
  }
  return patch;
}

function wantsLiveVideoApply(rawClause: string, ctx: ChatParserContext): boolean {
  if (ctx.activeStyleId) return true;
  if (!ctx.project.sourcePath) return false;
  return /\b(?:in|on|to|from)\s+(?:this|the|my|current)\s+(?:video|reel)\b|\b(?:move|put|lower|raise|increase|increse|decrease|bigger|larger|smaller|shrink|font|text|next|title|subtitle|subtile|caption|b-?roll|pacing|fast(?:er)?\s+cuts|slow(?:er)?\s+cuts|yellow|orange|white|cyan|red|only\s+(?:the\s+)?voice|clean\s+(?:the\s+)?vocals|demucs|re-?render|regenerate|redo|reset)\b/i.test(
    rawClause
  );
}

function parseSingleClause(rawClause: string, ctx: ChatParserContext): ChatAction[] | null {
  const stripped = stripConversationalWrapper(rawClause);
  const trimmed = stripVideoLocationSuffix(stripped);
  const lower = trimmed.toLowerCase();
  const rawLower = rawClause.toLowerCase();
  const single = (a: ChatAction): ChatAction[] => [a];

  if (/^(?:undo|undo\s+last(?:\s+edit)?|revert|go\s+back)$/.test(lower)) {
    return single({ type: 'tool', tool: 'undo', args: {}, label: 'Undo last edit' });
  }
  if (/^(?:redo|redo\s+last(?:\s+edit)?)$/.test(lower)) {
    return single({ type: 'tool', tool: 'redo', args: {}, label: 'Redo edit' });
  }

  // Player / timeline transport & reel switching
  if (/^(?:play|resume|start\s+playback)$/.test(lower)) {
    return single({ type: 'player_control', action: 'play', label: 'Play video' });
  }
  if (/^(?:pause|stop(?:\s+playback)?)$/.test(lower)) {
    return single({ type: 'player_control', action: 'pause', label: 'Pause video' });
  }
  if (/^(?:jump|go|seek)\s+to\s+(?:the\s+)?(?:start|beginning)$/.test(lower)) {
    return single({ type: 'player_control', action: 'start', time: 0, label: 'Jump to start' });
  }
  if (/^(?:jump|go|seek)\s+to\s+(?:the\s+)?end$/.test(lower)) {
    return single({ type: 'player_control', action: 'end', label: 'Jump to end' });
  }
  const seekMatch = trimmed.match(
    /^(?:seek|jump|go|skip)(?:\s+to)?\s+([0-9:.]+(?:\s*(?:seconds?|secs?|s))?)$/i
  );
  if (seekMatch) {
    const t = parseChatTimeToken(seekMatch[1]);
    if (t !== null && t >= 0) {
      return single({
        type: 'player_control',
        action: 'seek',
        time: t,
        label: `Seek playhead to ${t}s`,
      });
    }
  }

  const switchReelMatch = lower.match(
    /^(?:play|open|switch\s+to|load|show|preview|select)\s+(?:generated\s+)?reel\s*#?\s*(\d+)\b/i
  );
  if (switchReelMatch) {
    const index = Math.max(1, Number(switchReelMatch[1]));
    return single({
      type: 'switch_reel',
      index,
      label: `Open Reel #${index}`,
    });
  }

  const downloadMatch = lower.match(
    /^(?:download|save)(?:\s+(?:generated\s+)?reel(?:\s*#?\s*(\d+))?)?$/i
  );
  if (downloadMatch) {
    const idx = downloadMatch[1] ? Number(downloadMatch[1]) : undefined;
    if ((ctx.generatedReelsCount ?? 0) > 0 || idx !== undefined) {
      return single({
        type: 'download_reel',
        index: idx,
        label: idx ? `Download Reel #${idx}` : 'Download generated reel',
      });
    }
  }

  // Project inspection commands
  if (/^(?:what(?:'s| is)\s+(?:the\s+)?(?:state|status|loaded)|status|state|info|project\s+info)\??$/.test(lower)) {
    return single({ type: 'tool', tool: 'get_state', args: {}, label: 'Check project status' });
  }
  if (/\b(?:list|show|what(?:'s| are))\s+(?:the\s+)?clips?\b/.test(lower)) {
    return single({ type: 'inspect_project', topic: 'clips', label: 'Inspect timeline clips' });
  }
  if (/\b(?:list|show|what(?:'s| are))\s+(?:the\s+)?(?:generated\s+)?reels?\b/.test(lower)) {
    return single({ type: 'inspect_project', topic: 'reels', label: 'List generated reels' });
  }
  if (/\b(?:list|show|what(?:'s| are))\s+(?:the\s+)?(?:color\s+)?(?:luts?|looks?|grades?)\b/.test(lower)) {
    return single({ type: 'inspect_project', topic: 'luts', label: 'List color LUTs' });
  }
  if (/\b(?:show|what(?:'s| are))\s+(?:the\s+)?(?:current\s+|active\s+)?(?:settings?|options?)\b/.test(lower)) {
    return single({ type: 'inspect_project', topic: 'options', label: 'Inspect active reel settings' });
  }
  if (
    /^(?:list|show|what(?:'s| are)(?: my)?|get)\s+(?:all\s+)?(?:the\s+)?(?:bundled\s+|saved\s+|git(?:hub)?\s+)?repos?(?:itories)?\??$/i.test(
      lower
    ) ||
    /^(?:repos?|repositories)$/i.test(lower)
  ) {
    return single({ type: 'inspect_project', topic: 'repos', label: 'List saved GitHub repositories' });
  }

  if (
    /^(?:list|show|what(?:'s| are)(?: my)?|get)\s+(?:all\s+)?(?:my\s+)?(?:presets?|pre-?references?|style\s*references?|references?|refs?|styles?)\??$/i.test(
      lower
    ) ||
    /^(?:presets?|pre-?references?|references?|styles?)$/i.test(lower)
  ) {
    return single({ type: 'tool', tool: 'list_presets', args: {}, label: 'List Reel style references' });
  }

  // Title change command -> live video render update
  const newTitle = extractTitleOption(trimmed);
  if (
    newTitle &&
    !matchPresetInText(trimmed, ctx.presets) &&
    !STYLE_ALIASES.some((a) => a.regex.test(trimmed)) &&
    !/\b(?:render|generate|make|create|edit)\s+\d*\s*(?:reels?|shorts?)\b/i.test(lower)
  ) {
    const targetStyle = resolveTargetStyle(trimmed, ctx);
    if (targetStyle) {
      const opts = extractInlineReelOptions(rawClause);
      return single({
        type: 'render_style',
        styleId: targetStyle.id,
        styleName: targetStyle.name,
        count: ctx.activeCount,
        title: newTitle,
        ...opts,
        label: `Update title to "${newTitle}" (${targetStyle.shortLabel})`,
      });
    }
  }

  // Regenerate / Redo / Try again / Re-edit current reel
  if (
    /^(?:regenerate|re-?render|re-?edit|redo(?:\s+this)?(?:\s+reel)?|render\s+again|try\s+again|apply\s+changes?)$/i.test(
      lower
    )
  ) {
    const targetStyle = resolveTargetStyle(trimmed, ctx);
    if (targetStyle) {
      const count = extractCountOption(rawClause) ?? ctx.activeCount;
      return single({
        type: 'render_style',
        styleId: targetStyle.id,
        styleName: targetStyle.name,
        count,
        title: ctx.activeTitle || undefined,
        label: `Re-render ${count ?? 1} reel${(count ?? 1) > 1 ? 's' : ''} (${targetStyle.name})`,
      });
    }
  }

  // Switch active style ("switch to ref 11", "change style to ref 3", "use stubborn reference")
  const matchedSwitchPreset = matchPresetInText(trimmed, ctx.presets);
  const matchedSwitchAlias = STYLE_ALIASES.some((a) => a.regex.test(trimmed));
  if (
    /\b(?:switch|change|convert)\s+(?:style\s+)?to\b/i.test(lower) ||
    (/^(?:use|apply|select|choose|try)\b/i.test(lower) &&
      (Boolean(matchedSwitchPreset) || matchedSwitchAlias || /^(?:use|apply)\s+(?:@|ref(?:er(?:ence)?)?\b)/i.test(lower)))
  ) {
    const targetStyle = resolveTargetStyle(trimmed, ctx);
    if (targetStyle) {
      const opts = extractInlineReelOptions(rawClause);
      const count = extractCountOption(rawClause) ?? ctx.activeCount;
      return single({
        type: 'render_style',
        styleId: targetStyle.id,
        styleName: targetStyle.name,
        count,
        title: extractTitleOption(trimmed) ?? (ctx.activeTitle || undefined),
        ...opts,
        label: `Switch to ${targetStyle.name}`,
      });
    }
  }

  // Inline reel options (music / transitions / speaker tracking / LUT / Demucs clean vocals)
  const inlineOpts = extractInlineReelOptions(trimmed);
  const hasStyleRenderTrigger =
    Boolean(matchPresetInText(trimmed, ctx.presets)) ||
    STYLE_ALIASES.some((a) => a.regex.test(trimmed)) ||
    /\b(?:render|generate|re-?edit|re-?render|regenerate|make|create|cut\s+\d*\s*reels?|style)\b/i.test(
      lower
    );

  if (Object.keys(inlineOpts).length > 0 && !hasStyleRenderTrigger) {
    const describeChanges = (): string[] => {
      const changes: string[] = [];
      if (inlineOpts.includeBgm === false) changes.push('No Music');
      else if (inlineOpts.includeBgm === true)
        changes.push(`Music${inlineOpts.musicMode ? ` (${inlineOpts.musicMode})` : ' ON'}`);
      if (inlineOpts.includeTransitions === true) changes.push('Transitions ON');
      if (inlineOpts.includeTransitions === false) changes.push('Transitions OFF');
      if (inlineOpts.personFocus) changes.push(`Frame: ${inlineOpts.personFocus}`);
      if (inlineOpts.colorLut) changes.push(`LUT: ${inlineOpts.colorLut}`);
      if (inlineOpts.cleanVocals !== undefined)
        changes.push(`Demucs: ${inlineOpts.cleanVocals ? 'ON' : 'OFF'}`);
      if (inlineOpts.titleScale !== undefined)
        changes.push(`Title size ${Math.round(inlineOpts.titleScale * 100)}%`);
      if (inlineOpts.subtitleScale !== undefined)
        changes.push(`Sub size ${Math.round(inlineOpts.subtitleScale * 100)}%`);
      if (inlineOpts.titleYOffset)
        changes.push(`Title ${inlineOpts.titleYOffset > 0 ? 'down' : 'up'}`);
      if (inlineOpts.subtitleYOffset)
        changes.push(`Subs ${inlineOpts.subtitleYOffset > 0 ? 'down' : 'up'}`);
      if (inlineOpts.enableBroll === false) changes.push('No B-roll');
      else if (inlineOpts.enableBroll === true) changes.push('B-roll ON');
      if (inlineOpts.cutPacing) changes.push(`Pacing: ${inlineOpts.cutPacing}`);
      if (inlineOpts.accentColor !== undefined)
        changes.push(inlineOpts.accentColor ? `Text ${inlineOpts.accentColor}` : 'Default text color');
      return changes;
    };

    if (wantsLiveVideoApply(rawClause, ctx)) {
      const targetStyle = resolveTargetStyle(trimmed, ctx);
      if (targetStyle) {
        const changes = describeChanges();
        return single({
          type: 'render_style',
          styleId: targetStyle.id,
          styleName: targetStyle.name,
          count: ctx.activeCount,
          title: ctx.activeTitle || undefined,
          ...inlineOpts,
          label: `Apply to video: ${changes.join(', ')}`,
        });
      }
    }

    const parts = describeChanges();
    return single({
      type: 'set_reel_options',
      patch: inlineOpts,
      label: `Set reel options: ${parts.join(', ')}`,
    });
  }

  const speedMatch = lower.match(
    /\b(?:cursor(?:\s+speed)?|speed)\s+(?:to\s+)?(slow|normal|fast|instant)\b/
  );
  if (speedMatch && CURSOR_SPEEDS.includes(speedMatch[1] as CursorSpeed)) {
    return single({
      type: 'tool',
      tool: 'set_cursor_speed',
      args: { speed: speedMatch[1] },
      label: `Set AI cursor speed to ${speedMatch[1]}`,
    });
  }

  if (/^(?:add|create|new|import)\s+(?:a\s+)?(?:pre-?)?(?:reference|ref)\b/i.test(lower)) {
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

  if (/^(?:open|load)\b/i.test(lower) && !/\breel\b/i.test(lower)) {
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

  // Generate / Render / Edit in a Reel Editor Style Reference
  if (/^(?:render|generate|make|create|edit)\b/i.test(lower)) {
    const styles = ctx.reelStyles ?? [];
    const matchedPreset = matchPresetInText(trimmed, ctx.presets);
    const targetStyle =
      (matchedPreset && resolveStyleForPreset(matchedPreset, styles)) ||
      (() => {
        for (const alias of STYLE_ALIASES) {
          if (alias.regex.test(trimmed)) {
            return styles.find((s) => s.id === alias.id) ?? null;
          }
        }
        return null;
      })() ||
      (ctx.activeStyleId ? styles.find((s) => s.id === ctx.activeStyleId) ?? null : null) ||
      (styles.find((s) => s.id === 'ref-5-viral') ?? styles[0] ?? null);

    const count = extractCountOption(rawClause);
    if (
      targetStyle &&
      (matchedPreset ||
        STYLE_ALIASES.some((a) => a.regex.test(trimmed)) ||
        /\breels?|shorts?|style|this\s+video|video\b/i.test(rawLower))
    ) {
      const title = extractTitleOption(trimmed);
      const presetLut = matchedPreset?.styleProfile?.colorGrade?.cubeLutPath;
      const presetGrade = matchedPreset?.styleProfile?.colorGrade?.ffmpegFilter;
      const presetAccent = matchedPreset?.styleProfile?.accentColor;
      const presetTitleText = matchedPreset?.styleProfile?.titleTextColor;
      const presetTitleBg = matchedPreset?.styleProfile?.titleBgColor;
      const presetPacing = matchedPreset?.styleProfile?.cutPacing;
      return single({
        type: 'render_style',
        styleId: targetStyle.id,
        styleName: targetStyle.name,
        count,
        title,
        ...(presetLut ? { colorLut: presetLut } : {}),
        ...(presetGrade ? { colorGradeFilter: presetGrade } : {}),
        ...(presetAccent ? { accentColor: presetAccent } : {}),
        ...(presetTitleText ? { titleTextColor: presetTitleText } : {}),
        ...(presetTitleBg ? { titleBgColor: presetTitleBg } : {}),
        ...(presetPacing ? { cutPacing: presetPacing } : {}),
        ...inlineOpts,
        label: `Generate ${count ?? 1} reel${(count ?? 1) > 1 ? 's' : ''} (${targetStyle.name})`,
      });
    }
  }

  if (/^(?:export|render|save(?:\s+video)?)\b/i.test(lower)) {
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

  // Runnable skill invoked inside a change/apply command (e.g. "apply @color-correct golden hour", "run @demucs")
  const skillInClause = matchSkillInText(trimmed, ctx.skills ?? []);
  if (skillInClause && !/^(?:what|explain|describe|show|info)\b/i.test(lower)) {
    const optPatch = skillToRenderOptionPatch(skillInClause.id, rawClause);
    const targetStyle = resolveTargetStyle(trimmed, ctx);
    if (targetStyle) {
      return single({
        type: 'render_style',
        styleId: targetStyle.id,
        styleName: targetStyle.name,
        count: ctx.activeCount,
        title: ctx.activeTitle || undefined,
        ...optPatch,
        label: `Run skill @${skillInClause.id} (${targetStyle.shortLabel})`,
      });
    }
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
    const matchedStyle = resolveStyleForPreset(matchedPreset, ctx.reelStyles ?? []);
    if (matchedStyle && !wantsCutsOnly) {
      const count = extractCountOption(rawClause);
      const presetLut = matchedPreset.styleProfile?.colorGrade?.cubeLutPath;
      const presetGrade = matchedPreset.styleProfile?.colorGrade?.ffmpegFilter;
      const presetAccent = matchedPreset.styleProfile?.accentColor;
      const presetTitleText = matchedPreset.styleProfile?.titleTextColor;
      const presetTitleBg = matchedPreset.styleProfile?.titleBgColor;
      const presetPacing = matchedPreset.styleProfile?.cutPacing;
      return single({
        type: 'render_style',
        styleId: matchedStyle.id,
        styleName: matchedStyle.name,
        count,
        title: extractTitleOption(trimmed),
        ...(presetLut ? { colorLut: presetLut } : {}),
        ...(presetGrade ? { colorGradeFilter: presetGrade } : {}),
        ...(presetAccent ? { accentColor: presetAccent } : {}),
        ...(presetTitleText ? { titleTextColor: presetTitleText } : {}),
        ...(presetTitleBg ? { titleBgColor: presetTitleBg } : {}),
        ...(presetPacing ? { cutPacing: presetPacing } : {}),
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

  // Cut out / remove time range e.g. "remove 5s to 9s", "cut out 10s to 15s", "delete from 4s to 8s"
  const removeRangeMatch = lower.match(
    /\b(?:remove|cut\s+out|delete(?:\s+section)?|skip)\s+(?:from\s+)?([0-9:.]+(?:\s*(?:seconds?|secs?|s))?)\s*(?:to|-|–|->)\s*([0-9:.]+(?:\s*(?:seconds?|secs?|s))?)\b/i
  );
  if (removeRangeMatch) {
    const start = parseChatTimeToken(removeRangeMatch[1]);
    const end = parseChatTimeToken(removeRangeMatch[2]);
    if (start !== null && end !== null && end > start + 0.25) {
      return single({
        type: 'remove_range',
        start,
        end,
        label: `Cut out ${start}s to ${end}s`,
      });
    }
  }

  const removeFirstMatch = lower.match(
    /\b(?:remove|cut(?:\s+off)?|skip|trim\s+off)\s+(?:the\s+)?first\s+([0-9:.]+(?:\s*(?:seconds?|secs?|s))?)\b/i
  );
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

  const removeLastMatch = lower.match(
    /\b(?:remove|cut(?:\s+off)?|trim\s+off|shorten\s+by)\s+(?:the\s+)?last\s+([0-9:.]+(?:\s*(?:seconds?|secs?|s))?)\b/i
  );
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
    /\b(?:make\s+it|keep(?:\s+only)?(?:\s+the\s+first)?|trim\s+(?:the\s+)?first|cut\s+(?:the\s+)?first|shorten(?:\s+it)?\s+to)\s+([0-9:.]+(?:\s*(?:seconds?|secs?|s))?)\b/i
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
    /\b(?:trim|set\s+trim|keep(?:\s+only)?|cut)\b(?:\s+range)?(?:\s+from)?\s+([0-9:.]+(?:\s*(?:seconds?|secs?|s))?)\s*(?:to|-|–|->)\s*([0-9:.]+(?:\s*(?:seconds?|secs?|s))?)\b/i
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

  const splitEveryMatch = lower.match(
    /\b(?:split|cut)\s+every\s+([0-9:.]+(?:\s*(?:seconds?|secs?|s))?)\b/i
  );
  if (splitEveryMatch) {
    const step = parseChatTimeToken(splitEveryMatch[1]);
    const range = getActiveRange(ctx.project);
    if (step !== null && step >= 0.5 && range.end - range.start > step) {
      const actions: ChatAction[] = [];
      for (let t = range.start + step; t < range.end - 0.3; t += step) {
        const rounded = Math.round(t * 1000) / 1000;
        actions.push({
          type: 'tool',
          tool: 'split_at',
          args: { time: rounded },
          label: `Split at ${rounded}s`,
        });
      }
      if (actions.length > 0) return actions;
    }
  }

  const splitIntoMatch = lower.match(
    /\b(?:split|cut|divide)\s+(?:into\s+)?(\d+)\s+(?:clips|parts|cuts)\b/i
  );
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
  if (/^(?:split(?:\s+(?:here|now|clip|at\s+playhead))?)$/i.test(lower)) {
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
      (ctx.activeStyleId ? ctx.presets.find((p) => p.id === ctx.activeStyleId) : undefined) ??
      ctx.presets.find((p) => !p.builtIn) ??
      ctx.presets.find((p) => p.id === 'ref-5-viral') ??
      ctx.presets[0];
    const styles = ctx.reelStyles ?? [];
    const targetStyle =
      (preferred && styles.find((s) => s.id === preferred.id)) ??
      styles.find((s) => s.id === 'ref-5-viral') ??
      styles[0];
    if (targetStyle) {
      const count = extractCountOption(rawClause);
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

/**
 * Merges consecutive render_style actions from compound prompts such as
 * "change title to Why Love Fails, no music, golden hour" into a single render call
 * so the video only renders once with all combined edits applied.
 */
function mergeCompoundRenderActions(actions: ChatAction[]): ChatAction[] {
  const renderActions = actions.filter(
    (a): a is Extract<ChatAction, { type: 'render_style' }> => a.type === 'render_style'
  );
  if (renderActions.length <= 1) return actions;

  const nonRender = actions.filter((a) => a.type !== 'render_style');
  const merged = renderActions.reduce<Extract<ChatAction, { type: 'render_style' }>>(
    (acc, cur) => ({
      ...acc,
      ...cur,
      title: cur.title ?? acc.title,
      count: cur.count ?? acc.count,
      includeBgm: cur.includeBgm !== undefined ? cur.includeBgm : acc.includeBgm,
      musicMode: cur.musicMode ?? acc.musicMode,
      includeTransitions:
        cur.includeTransitions !== undefined ? cur.includeTransitions : acc.includeTransitions,
      personFocus: cur.personFocus ?? acc.personFocus,
      colorLut: cur.colorLut ?? acc.colorLut,
      cleanVocals: cur.cleanVocals !== undefined ? cur.cleanVocals : acc.cleanVocals,
      titleScale: cur.titleScale ?? acc.titleScale,
      subtitleScale: cur.subtitleScale ?? acc.subtitleScale,
      titleYOffset: cur.titleYOffset ?? acc.titleYOffset,
      subtitleYOffset: cur.subtitleYOffset ?? acc.subtitleYOffset,
      enableBroll: cur.enableBroll !== undefined ? cur.enableBroll : acc.enableBroll,
      cutPacing: cur.cutPacing ?? acc.cutPacing,
      accentColor: cur.accentColor !== undefined ? cur.accentColor : acc.accentColor,
      label:
        cur.styleId !== acc.styleId
          ? `${cur.styleName} (combined changes)`
          : `${acc.label} + ${cur.label}`,
    }),
    renderActions[0]
  );

  return [...nonRender, merged];
}

export function buildHelpReply(presets: Preset[], skills: SkillInfo[] = []): string {
  const refNames = presets.slice(0, 5).map((p) => `@${p.name}`).join(', ');
  const skillNames = skills.slice(0, 6).map((s) => `@${s.id}`).join(', ');
  return [
    'LLBS Cuts AI Editor — tell me any edit change and I will apply it right away:',
    '• Text & Position: "move text down", "increase text size", "bigger subtitle", "yellow text", "change title to \'...\'"',
    '• Style & Visuals: "use stubborn reference", "switch to ref 11", "remove broll", "apply golden hour", "faster cuts"',
    '• Audio & Timeline: "remove music", "only keep voice", "clean vocals", "focus left speaker", "cut out 5s to 9s", "play reel 2", "download", "undo"',
    refNames ? `Style References: ${refNames}` : '',
    skillNames ? `Runnable Skills: ${skillNames}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function parseChatCommand(input: string, ctx: ChatParserContext): ChatParseResult {
  const trimmed = input.trim();
  const skills = ctx.skills ?? [];

  if (!trimmed || /^(?:help|\?|commands|what\s+can\s+you\s+do\??)$/i.test(trimmed)) {
    return { kind: 'reply', text: buildHelpReply(ctx.presets, skills) };
  }

  if (
    /^(?:list|show|what(?:'s| are)(?: my)?|my)\s+(?:installed\s+)?skills?\??$/i.test(trimmed) ||
    /^skills?$/i.test(trimmed)
  ) {
    if (skills.length === 0) {
      return { kind: 'reply', text: 'No skills found in bundled skills/ or ~/.gemini/config/skills/.' };
    }
    const list = skills
      .map(
        (s) =>
          `• @${s.id} (${s.name})${s.description ? ` — ${s.description.slice(0, 85)}${s.description.length > 85 ? '…' : ''}` : ''}`
      )
      .join('\n');
    return { kind: 'reply', text: `Installed Skills (${skills.length}):\n${list}` };
  }

  // Show Skill guide ONLY when explicitly asking what the skill is, or bare "@skill-id" with no action
  const matchedSkill = matchSkillInText(trimmed, skills);
  const hasActionVerbOnSkill =
    /\b(?:run|apply|use|enable|clean|grade|render|generate|edit|fix|do|with)\b/i.test(trimmed);
  if (
    matchedSkill &&
    (!hasActionVerbOnSkill || /^(?:what\s+is|explain|describe|show|info)\b/i.test(trimmed)) &&
    !/^(?:render|generate|apply|preview)\s+ref\b/i.test(trimmed)
  ) {
    const header = `Skill: ${matchedSkill.name} (@${matchedSkill.id})\n${matchedSkill.description || ''}`.trim();
    const preview =
      matchedSkill.content.slice(0, 700) + (matchedSkill.content.length > 700 ? '\n…' : '');
    return { kind: 'reply', text: `${header}\n\n${preview}` };
  }

  const directWhole = parseSingleClause(trimmed, ctx);
  if (directWhole && trimmed.startsWith('@') && !trimmed.includes(',') && !trimmed.includes(';')) {
    return { kind: 'actions', actions: directWhole };
  }

const CONVERSATIONAL_FILLER_RE =
  /^(?:yes|yeah|yep|no|nope|nah|ok|okay|sure|fine|good|great|nice|please|pls|plz|thanks|thank you|hey|hi|hello|fix it|fix this|do it|do that|do this|change it|change this|make it better|apply it|update it|re-?edit(?: it)?|(?:it(?:'s|\s+is)?|its|this(?:\s+is)?)\s+not\s+good|not\s+good)$/i;

  const clauses = splitPromptClauses(trimmed);
  const actions: ChatAction[] = [];
  const unmatchedClauses: string[] = [];

  for (const clause of clauses) {
    const parsed = parseSingleClause(clause, ctx);
    if (parsed && parsed.length > 0) {
      actions.push(...parsed);
    } else if (!CONVERSATIONAL_FILLER_RE.test(clause.trim())) {
      unmatchedClauses.push(clause);
    }
  }

  if (actions.length === 0 && directWhole && directWhole.length > 0) {
    actions.push(...directWhole);
  }

  if (actions.length === 0) {
    const targetClause = unmatchedClauses[0] ?? trimmed;
    return {
      kind: 'unknown',
      text: `I didn't recognize "${targetClause}".\n\n${buildHelpReply(ctx.presets, skills)}`,
    };
  }

  return { kind: 'actions', actions: mergeCompoundRenderActions(actions) };
}

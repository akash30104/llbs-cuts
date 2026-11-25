import type { Preset } from '../presets/schema';
import type { AspectRatioOption, CursorSpeed } from '../store/useEditorStore';
import { parseTime } from '../utils/time';
import type { ProjectState, ReelStyleInfo, SkillInfo } from '../vite-env';

export type ChatAction =
  | { type: 'tool'; tool: string; args: Record<string, unknown>; label: string }
  | { type: 'render_style'; styleId: string; styleName: string; title?: string; label: string }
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

  // 1. Explicit @"Name" or "Name"
  const quotedMatch = text.match(/@?"([^"]+)"|@?'([^']+)'/);
  if (quotedMatch) {
    const candidate = (quotedMatch[1] ?? quotedMatch[2] ?? '').trim().toLowerCase();
    const hit = sorted.find(
      (p) => p.name.toLowerCase() === candidate || p.id.toLowerCase() === candidate
    );
    if (hit) return hit;
  }

  // 2. Explicit @Name (match longest preset name starting after @)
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

  // 3. Unquoted full preset name or id anywhere in the clause
  const lower = text.toLowerCase();
  const exactInText = sorted.find(
    (p) => lower.includes(p.name.toLowerCase()) || lower.includes(p.id.toLowerCase())
  );
  if (exactInText) return exactInText;

  // 4. Reel Editor style shorthand aliases ("ref 5", "ref 3", "ref 4", "ref 11")
  for (const alias of STYLE_ALIASES) {
    if (alias.regex.test(text)) {
      const byAlias = sorted.find((p) => p.id === alias.id);
      if (byAlias) return byAlias;
    }
  }

  // 5. Stripped action verb + partial match (only if query is specific enough >= 3 chars)
  const stripped = lower
    .replace(
      /^(?:please\s+)?(?:apply|use|run|render|preview|check|delete|remove)\s+(?:style|preset|ref|reference|pre-reference)?\s*/i,
      ''
    )
    .replace(/\b(?:style|preset|reference|pre-reference)\b/gi, '')
    .trim();
  if (stripped.length >= 3) {
    const partial = sorted.find((p) => p.name.toLowerCase().includes(stripped));
    if (partial) return partial;
  }

  return null;
}

export function matchSkillInText(text: string, skills: SkillInfo[]): SkillInfo | null {
  if (skills.length === 0) return null;
  const sorted = [...skills].sort((a, b) => b.name.length - a.name.length);
  const quoted = text.match(/@?"([^"]+)"|@?'([^']+)'/);
  if (quoted) {
    const cand = (quoted[1] ?? quoted[2] ?? '').trim().toLowerCase();
    const exact = sorted.find((s) => s.name.toLowerCase() === cand || s.id.toLowerCase() === cand);
    if (exact) return exact;
  }
  const atIdx = text.indexOf('@');
  if (atIdx >= 0) {
    const token = text.slice(atIdx + 1).trim().toLowerCase().split(/\s+/)[0] ?? '';
    if (token) {
      const byToken = sorted.find((s) => s.id.toLowerCase() === token || s.name.toLowerCase() === token);
      if (byToken) return byToken;
    }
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

  // Undo / Redo
  if (/^(?:please\s+)?undo\b/.test(lower)) {
    return single({ type: 'tool', tool: 'undo', args: {}, label: 'Undo last edit' });
  }
  if (/^(?:please\s+)?redo\b/.test(lower)) {
    return single({ type: 'tool', tool: 'redo', args: {}, label: 'Redo edit' });
  }

  // State / Status
  if (/^(?:what(?:'s| is)\s+(?:the\s+)?(?:state|status|loaded)|status|state|info)\??$/.test(lower)) {
    return single({ type: 'tool', tool: 'get_state', args: {}, label: 'Check project status' });
  }

  // List presets / pre-references
  if (
    /^(?:list|show|what(?:'s| are)(?: my)?|get)\s+(?:all\s+)?(?:my\s+)?(?:presets?|pre-?references?|style\s*references?|references?|refs?|styles?)\??$/i.test(
      lower
    ) ||
    /^(?:presets?|pre-?references?|references?|styles?)$/i.test(lower)
  ) {
    return single({ type: 'tool', tool: 'list_presets', args: {}, label: 'List Reel style references' });
  }

  // Cursor speed
  const speedMatch = lower.match(/\b(?:cursor(?:\s+speed)?|speed)\s+(?:to\s+)?(slow|normal|fast|instant)\b/);
  if (speedMatch && CURSOR_SPEEDS.includes(speedMatch[1] as CursorSpeed)) {
    return single({
      type: 'tool',
      tool: 'set_cursor_speed',
      args: { speed: speedMatch[1] },
      label: `Set AI cursor speed to ${speedMatch[1]}`,
    });
  }

  // Add reference / create preset from reference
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

  // Open video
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

  // Render in a Reel Editor Style Reference (e.g. "render ref 5", "render @Ref 11 with title \"...\"")
  if (/^(?:please\s+)?render\b/i.test(lower)) {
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

    if (targetStyle && (matchedPreset || STYLE_ALIASES.some((a) => a.regex.test(trimmed)) || /\breel|style|this\s+video|video\b/i.test(lower))) {
      const title = extractTitleOption(trimmed);
      return single({
        type: 'render_style',
        styleId: targetStyle.id,
        styleName: targetStyle.name,
        title,
        label: `Render ${targetStyle.name}`,
      });
    }
  }

  // Export video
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

  // Reset trim / crop
  if (/\breset\s+trim\b/.test(lower)) {
    return single({ type: 'tool', tool: 'reset_trim', args: {}, label: 'Reset trim' });
  }
  if (/\b(?:reset\s+crop|uncrop|full\s*frame)\b/.test(lower)) {
    return single({ type: 'tool', tool: 'reset_crop', args: {}, label: 'Reset crop' });
  }

  // Preview or apply or delete preset / pre-reference by name or @mention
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
      return single({
        type: 'render_style',
        styleId: matchedStyle.id,
        styleName: matchedStyle.name,
        title: extractTitleOption(trimmed),
        label: `Analyze & Full Edit (${matchedStyle.name})`,
      });
    }
    return single({
      type: 'tool',
      tool: 'apply_preset',
      args: { preset_id: matchedPreset.id },
      label: `Apply "${matchedPreset.name}"`,
    });
  }

  // Natural relative trims: "remove first 5s", "remove last 5s", "make it 30s"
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

  // Split every N seconds / split into N clips / split in half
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

  // Split at time or current playhead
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

  // Delete clip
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

  // Explicit crop rectangle: "crop 100 0 608 1080" or "crop x=100 y=0 width=608 height=1080"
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

  // Crop aspect ratio: "crop 9:16", "crop to 1:1", "aspect 4:5", "free crop", "vertical", "square"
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

  // Broad reel-edit intent ("edit any one reel in this video", "make a reel", "auto edit", "edit this video")
  if (
    /\b(?:edit|make|create|cut|style)\b.*\b(?:reel|short|video)\b/i.test(lower) ||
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
      return single({
        type: 'render_style',
        styleId: targetStyle.id,
        styleName: targetStyle.name,
        title: extractTitleOption(trimmed),
        label: `Analyze & Full Edit (${targetStyle.name})`,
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
    '• "apply ref 5" or "render ref 11 with title \\"My Hook\\""',
    '• "trim 5s to 12s", "split at 8.5s", "crop to 9:16"',
    '• "list styles", "list skills", "show @ref5-style"',
    '• "undo", "redo", "open", "export", "add reference"',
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

  // List installed skills
  if (/^(?:list|show|what(?:'s| are)(?: my)?|my)\s+(?:installed\s+)?skills?\??$/i.test(trimmed) || /^skills?$/i.test(trimmed)) {
    if (skills.length === 0) {
      return { kind: 'reply', text: 'No skills found in ~/.gemini/config/skills/.' };
    }
    const list = skills.map((s) => `• ${s.name}${s.description ? ` — ${s.description.slice(0, 90)}${s.description.length > 90 ? '…' : ''}` : ''}`).join('\n');
    return { kind: 'reply', text: `Installed Skills (${skills.length}):\n${list}` };
  }

  // Inspect a specific skill ("@ref5-style", "show skill indic-viral-hooks", "use @color-correct")
  const matchedSkill = matchSkillInText(trimmed, skills);
  if (matchedSkill && !/^(?:render|apply|preview)\s+ref\b/i.test(trimmed)) {
    const header = `Skill: ${matchedSkill.name}\n${matchedSkill.description || ''}`.trim();
    const preview = matchedSkill.content.slice(0, 700) + (matchedSkill.content.length > 700 ? '\n…' : '');
    return { kind: 'reply', text: `${header}\n\n${preview}` };
  }

  // Direct @PresetName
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

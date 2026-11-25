import type { Preset } from '../presets/schema';
import type { AspectRatioOption, CursorSpeed } from '../store/useEditorStore';
import { parseTime } from '../utils/time';
import type { ProjectState } from '../vite-env';

export type ChatAction =
  | { type: 'tool'; tool: string; args: Record<string, unknown>; label: string }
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

  // 4. Stripped action verb + partial match (only if query is specific enough >= 3 chars)
  const stripped = lower
    .replace(/^(?:please\s+)?(?:apply|use|run|preview|check|delete|remove)\s+(?:preset|ref|reference|pre-reference)?\s*/i, '')
    .replace(/\b(?:preset|reference|pre-reference)\b/gi, '')
    .trim();
  if (stripped.length >= 3) {
    const partial = sorted.find((p) => p.name.toLowerCase().includes(stripped));
    if (partial) return partial;
  }

  return null;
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

function parseSingleClause(clause: string, ctx: ChatParserContext): ChatAction | null {
  const trimmed = clause.trim();
  const lower = trimmed.toLowerCase();

  // Undo / Redo
  if (/^(?:please\s+)?undo\b/.test(lower)) {
    return { type: 'tool', tool: 'undo', args: {}, label: 'Undo last edit' };
  }
  if (/^(?:please\s+)?redo\b/.test(lower)) {
    return { type: 'tool', tool: 'redo', args: {}, label: 'Redo edit' };
  }

  // State / Status
  if (/^(?:what(?:'s| is)\s+(?:the\s+)?(?:state|status|loaded)|status|state|info)\??$/.test(lower)) {
    return { type: 'tool', tool: 'get_state', args: {}, label: 'Check project status' };
  }

  // List presets / pre-references
  if (
    /^(?:list|show|what(?:'s| are)(?: my)?|get)\s+(?:all\s+)?(?:my\s+)?(?:presets?|pre-?references?|references?|refs?)\??$/i.test(
      lower
    ) ||
    /^(?:presets?|pre-?references?|references?)$/i.test(lower)
  ) {
    return { type: 'tool', tool: 'list_presets', args: {}, label: 'List pre-references & presets' };
  }

  // Cursor speed
  const speedMatch = lower.match(/\b(?:cursor(?:\s+speed)?|speed)\s+(?:to\s+)?(slow|normal|fast|instant)\b/);
  if (speedMatch && CURSOR_SPEEDS.includes(speedMatch[1] as CursorSpeed)) {
    return {
      type: 'tool',
      tool: 'set_cursor_speed',
      args: { speed: speedMatch[1] },
      label: `Set AI cursor speed to ${speedMatch[1]}`,
    };
  }

  // Add reference / create preset from reference
  if (/^(?:please\s+)?(?:add|create|new|import)\s+(?:a\s+)?(?:pre-?)?(?:reference|ref)\b/i.test(lower)) {
    const videoPath = extractPathArg(trimmed);
    if (videoPath) {
      return {
        type: 'tool',
        tool: 'create_preset_from_reference',
        args: { video_path: videoPath },
        label: `Analyze reference ${videoPath.split(/[\\/]/).pop()}`,
      };
    }
    return { type: 'pick_reference', label: 'Pick a reference video' };
  }

  // Open video
  if (/^(?:please\s+)?(?:open|load)\b/i.test(lower)) {
    const filePath = extractPathArg(trimmed);
    if (filePath) {
      return {
        type: 'tool',
        tool: 'open_video',
        args: { path: filePath },
        label: `Open ${filePath.split(/[\\/]/).pop()}`,
      };
    }
    return { type: 'pick_video', label: 'Choose a video file' };
  }

  // Export video
  if (/^(?:please\s+)?(?:export|render|save(?:\s+video)?)\b/i.test(lower)) {
    const outPath = extractPathArg(trimmed);
    if (outPath) {
      return {
        type: 'tool',
        tool: 'export_video',
        args: { output_path: outPath },
        label: `Export to ${outPath.split(/[\\/]/).pop()}`,
      };
    }
    return { type: 'pick_export', label: 'Choose export destination' };
  }

  // Reset trim / crop
  if (/\breset\s+trim\b/.test(lower)) {
    return { type: 'tool', tool: 'reset_trim', args: {}, label: 'Reset trim' };
  }
  if (/\breset\s+crop\b/.test(lower)) {
    return { type: 'tool', tool: 'reset_crop', args: {}, label: 'Reset crop' };
  }

  // Preview or apply or delete preset / pre-reference by name or @mention
  const wantsPreview = /\b(?:preview|plan|inspect|describe|show)\b/i.test(lower);
  const wantsDeletePreset = /\b(?:delete|remove)\b/i.test(lower) && !/\bclip\b/i.test(lower);
  const matchedPreset = matchPresetInText(trimmed, ctx.presets);
  if (matchedPreset) {
    if (wantsDeletePreset) {
      return {
        type: 'tool',
        tool: 'delete_preset',
        args: { preset_id: matchedPreset.id },
        label: `Delete preset "${matchedPreset.name}"`,
      };
    }
    if (wantsPreview) {
      return {
        type: 'tool',
        tool: 'preview_preset',
        args: { preset_id: matchedPreset.id },
        label: `Preview "${matchedPreset.name}"`,
      };
    }
    return {
      type: 'tool',
      tool: 'apply_preset',
      args: { preset_id: matchedPreset.id },
      label: `Apply "${matchedPreset.name}"`,
    };
  }

  // Trim: "trim 5s to 12s", "trim from 00:05 to 00:12", "cut first 15s"
  const firstNMatch = lower.match(/\b(?:trim|keep|cut)\s+(?:the\s+)?first\s+([0-9:.]+(?:\s*(?:seconds?|secs?|s))?)\b/i);
  if (firstNMatch) {
    const end = parseChatTimeToken(firstNMatch[1]);
    if (end !== null && end > 0) {
      return {
        type: 'tool',
        tool: 'set_trim',
        args: { start: 0, end },
        label: `Trim 0s to ${end}s`,
      };
    }
  }

  const trimRangeMatch = trimmed.match(
    /\b(?:trim|set\s+trim|cut)\b(?:\s+range)?(?:\s+from)?\s+([0-9:.]+(?:\s*(?:seconds?|secs?|s))?)\s*(?:to|-|–|->)\s*([0-9:.]+(?:\s*(?:seconds?|secs?|s))?)\b/i
  );
  if (trimRangeMatch) {
    const start = parseChatTimeToken(trimRangeMatch[1]);
    const end = parseChatTimeToken(trimRangeMatch[2]);
    if (start !== null && end !== null) {
      return {
        type: 'tool',
        tool: 'set_trim',
        args: { start, end },
        label: `Trim ${start}s to ${end}s`,
      };
    }
  }

  // Split at time or current playhead
  const splitMatch = trimmed.match(
    /\bsplit(?:\s+clip)?(?:\s+at)?\s+([0-9:.]+(?:\s*(?:seconds?|secs?|s))?)\b/i
  );
  if (splitMatch) {
    const t = parseChatTimeToken(splitMatch[1]);
    if (t !== null) {
      return { type: 'tool', tool: 'split_at', args: { time: t }, label: `Split at ${t}s` };
    }
  }
  if (/^(?:please\s+)?split(?:\s+(?:here|now|clip|at\s+playhead))?$/i.test(lower)) {
    const t = Math.round(ctx.playhead * 1000) / 1000;
    return { type: 'tool', tool: 'split_at', args: { time: t }, label: `Split at ${t}s` };
  }

  // Delete clip
  if (/\b(?:delete|remove)\b/i.test(lower) && /\bclip\b/i.test(lower)) {
    const clipId = resolveClipIdFromText(trimmed, ctx.project);
    if (clipId) {
      return {
        type: 'tool',
        tool: 'delete_clip',
        args: { clip_id: clipId },
        label: `Delete ${clipId}`,
      };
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
    return {
      type: 'tool',
      tool: 'set_crop',
      args: { x, y, width, height },
      label: `Crop ${width}x${height} at (${x}, ${y})`,
    };
  }
  const fourNumsCrop = trimmed.match(/\bcrop\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\b/i);
  if (fourNumsCrop) {
    const x = Number(fourNumsCrop[1]);
    const y = Number(fourNumsCrop[2]);
    const width = Number(fourNumsCrop[3]);
    const height = Number(fourNumsCrop[4]);
    return {
      type: 'tool',
      tool: 'set_crop',
      args: { x, y, width, height },
      label: `Crop ${width}x${height} at (${x}, ${y})`,
    };
  }

  // Crop aspect ratio: "crop 9:16", "crop to 1:1", "aspect 4:5", "free crop", "9:16"
  const aspectMatch = lower.match(/\b(9:16|1:1|4:5|16:9)\b/);
  if (aspectMatch && ASPECT_RATIOS.includes(aspectMatch[1] as AspectRatioOption)) {
    return {
      type: 'tool',
      tool: 'set_crop_aspect',
      args: { ratio: aspectMatch[1] },
      label: `Crop to ${aspectMatch[1]}`,
    };
  }
  if (/\b(?:free\s+crop|crop\s+(?:to\s+)?free|aspect\s+free)\b/i.test(lower)) {
    return {
      type: 'tool',
      tool: 'set_crop_aspect',
      args: { ratio: 'free' },
      label: 'Set crop to Free',
    };
  }

  return null;
}

export function buildHelpReply(presets: Preset[]): string {
  const refNames = presets.slice(0, 6).map((p) => `@${p.name}`).join(', ');
  return [
    'Try commands like:',
    '• "trim 5s to 12s" or "trim first 15s"',
    '• "crop to 9:16" or "reset crop"',
    '• "split at 8.5s" or "delete clip 2"',
    '• "apply @Quick 15s Reel" or "preview @Instagram Reel 9:16"',
    '• "undo", "redo", "open", "export", "add reference"',
    refNames ? `Available pre-references: ${refNames}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function parseChatCommand(input: string, ctx: ChatParserContext): ChatParseResult {
  const trimmed = input.trim();
  if (!trimmed) {
    return { kind: 'reply', text: buildHelpReply(ctx.presets) };
  }

  if (/^(?:help|\?|commands)$/i.test(trimmed)) {
    return { kind: 'reply', text: buildHelpReply(ctx.presets) };
  }

  // Try whole input first if it matches a preset name directly (e.g. preset name containing "and")
  const directWhole = parseSingleClause(trimmed, ctx);
  if (directWhole && trimmed.startsWith('@') && !trimmed.includes(',') && !trimmed.includes(';')) {
    return { kind: 'actions', actions: [directWhole] };
  }

  const clauses = splitPromptClauses(trimmed);
  const actions: ChatAction[] = [];

  for (const clause of clauses) {
    const parsed = parseSingleClause(clause, ctx);
    if (!parsed) {
      return {
        kind: 'unknown',
        text: `I didn't recognize "${clause}".\n\n${buildHelpReply(ctx.presets)}`,
      };
    }
    actions.push(parsed);
  }

  if (actions.length === 0) {
    return { kind: 'unknown', text: buildHelpReply(ctx.presets) };
  }

  return { kind: 'actions', actions };
}

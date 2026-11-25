import type { ProjectState } from './ffmpeg';
import type { Preset } from './presetSchema';
import { loadSettings } from './settings';
import { loadSkillsAndStyles } from './skillsAndRefs';

export interface AiChatRequest {
  prompt: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  project: ProjectState;
  presets: Preset[];
}

export interface AiPlannedToolCall {
  tool: string;
  args: Record<string, unknown>;
  label: string;
}

export interface AiChatResponse {
  usedProvider: 'gemini' | 'openai' | 'ollama' | 'fallback';
  reply: string;
  toolCalls: AiPlannedToolCall[];
}

const TOOL_SPECS = [
  {
    name: 'set_trim',
    description: 'Set trim start and end range in seconds on the loaded video.',
    parameters: {
      type: 'object',
      properties: {
        start: { type: 'number', description: 'Start time in seconds (>= 0)' },
        end: { type: 'number', description: 'End time in seconds (<= video duration)' },
      },
      required: ['start', 'end'],
    },
  },
  {
    name: 'split_at',
    description: 'Split the timeline clip at a timestamp in seconds.',
    parameters: {
      type: 'object',
      properties: {
        time: { type: 'number', description: 'Timestamp in seconds' },
      },
      required: ['time'],
    },
  },
  {
    name: 'delete_clip',
    description: 'Delete a timeline clip by clip ID (e.g. "clip-1", "clip-2").',
    parameters: {
      type: 'object',
      properties: {
        clip_id: { type: 'string', description: 'Clip ID from project.clips' },
      },
      required: ['clip_id'],
    },
  },
  {
    name: 'set_crop_aspect',
    description: 'Set centered crop aspect ratio: "9:16", "1:1", "4:5", "16:9", or "free".',
    parameters: {
      type: 'object',
      properties: {
        ratio: { type: 'string', enum: ['9:16', '1:1', '4:5', '16:9', 'free'] },
      },
      required: ['ratio'],
    },
  },
  {
    name: 'set_crop',
    description: 'Set exact crop rectangle in source pixels (even width/height).',
    parameters: {
      type: 'object',
      properties: {
        x: { type: 'number' },
        y: { type: 'number' },
        width: { type: 'number' },
        height: { type: 'number' },
      },
      required: ['x', 'y', 'width', 'height'],
    },
  },
  {
    name: 'reset_trim',
    description: 'Reset trim back to full original video.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'reset_crop',
    description: 'Remove crop and restore full frame.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'apply_preset',
    description: 'Apply a Reel Editor style reference or saved preset by ID or exact name.',
    parameters: {
      type: 'object',
      properties: {
        preset_id: { type: 'string', description: 'Preset ID (e.g. "ref-5-viral") or exact name' },
      },
      required: ['preset_id'],
    },
  },
  {
    name: 'render_style',
    description:
      'Render/export an MP4 using one of the Reel Editor styles ("ref-5-viral", "ref-3-kinetic", "ref-4-split", "ref-11-banner", "ref-header-banner").',
    parameters: {
      type: 'object',
      properties: {
        style_id: {
          type: 'string',
          enum: ['ref-5-viral', 'ref-3-kinetic', 'ref-4-split', 'ref-11-banner', 'ref-header-banner'],
        },
        title: { type: 'string', description: 'Optional banner or hook title text' },
      },
      required: ['style_id'],
    },
  },
  {
    name: 'undo',
    description: 'Undo the last edit.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'redo',
    description: 'Redo the last undone edit.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'export_video',
    description: 'Trigger video export.',
    parameters: { type: 'object', properties: {} },
  },
];

function buildSystemInstruction(req: AiChatRequest): string {
  const { skills, styles } = loadSkillsAndStyles();
  const projectSummary = req.project.sourcePath
    ? {
        file: req.project.sourcePath.split(/[\\/]/).pop(),
        duration: req.project.duration,
        width: req.project.width,
        height: req.project.height,
        fps: req.project.fps,
        clips: req.project.clips,
        crop: req.project.crop,
      }
    : 'No video loaded yet';

  const styleLines = styles
    .map((s) => `- ${s.id} ("${s.name}"): ${s.framingRule} | ${s.subtitleRule} | ${s.audioRule}`)
    .join('\n');
  const presetLines = req.presets
    .map((p) => `- ${p.id} ("${p.name}"): aspect=${p.crop.aspect}, length=${p.length.mode} ${p.length.seconds}s`)
    .join('\n');
  const skillLines = skills
    .slice(0, 12)
    .map((sk) => `- ${sk.name}: ${sk.description}`)
    .join('\n');

  return [
    'You are the built-in AI Video Editor inside LLBS Cuts.',
    'Whenever the user asks to edit, cut, trim, crop, apply a reel style, or render a reel, immediately call the matching tool(s) so the live video updates right away.',
    'Current Video State: ' + JSON.stringify(projectSummary),
    'Available Reel Editor Styles:\n' + styleLines,
    'Available Presets:\n' + presetLines,
    'Installed User Skills:\n' + skillLines,
  ].join('\n\n');
}

function summarizeToolLabel(tool: string, args: Record<string, unknown>): string {
  switch (tool) {
    case 'set_trim':
      return `Trim ${args.start}s to ${args.end}s`;
    case 'split_at':
      return `Split at ${args.time}s`;
    case 'delete_clip':
      return `Delete ${args.clip_id}`;
    case 'set_crop_aspect':
      return `Crop to ${args.ratio}`;
    case 'set_crop':
      return `Crop ${args.width}x${args.height}`;
    case 'apply_preset':
      return `Apply "${args.preset_id}"`;
    case 'render_style':
      return `Render ${args.style_id}`;
    default:
      return tool.replace(/_/g, ' ');
  }
}

async function callGemini(
  apiKey: string,
  model: string,
  system: string,
  req: AiChatRequest
): Promise<AiChatResponse> {
  const targetModel = model.trim() || 'gemini-2.5-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    targetModel
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const contents = [
    ...req.history.slice(-8).map((m) => ({
      role: m.role === 'user' ? 'user' : 'model',
      parts: [{ text: m.text }],
    })),
    { role: 'user', parts: [{ text: req.prompt }] },
  ];

  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents,
      tools: [{ functionDeclarations: TOOL_SPECS }],
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Gemini API error (${resp.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await resp.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          text?: string;
          functionCall?: { name: string; args?: Record<string, unknown> };
        }>;
      };
    }>;
  };

  const parts = data.candidates?.[0]?.content?.parts ?? [];
  const toolCalls: AiPlannedToolCall[] = [];
  const texts: string[] = [];

  for (const part of parts) {
    if (part.functionCall?.name) {
      const args = part.functionCall.args ?? {};
      toolCalls.push({
        tool: part.functionCall.name,
        args,
        label: summarizeToolLabel(part.functionCall.name, args),
      });
    }
    if (part.text) {
      texts.push(part.text);
    }
  }

  return {
    usedProvider: 'gemini',
    reply: texts.join('\n').trim(),
    toolCalls,
  };
}

async function callOpenAiCompatible(
  endpoint: string,
  headers: Record<string, string>,
  provider: 'openai' | 'ollama',
  model: string,
  system: string,
  req: AiChatRequest
): Promise<AiChatResponse> {
  const messages = [
    { role: 'system', content: system },
    ...req.history.slice(-8).map((m) => ({ role: m.role, content: m.text })),
    { role: 'user', content: req.prompt },
  ];

  const tools = TOOL_SPECS.map((t) => ({
    type: 'function',
    function: t,
  }));

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({
      model,
      messages,
      tools,
      stream: false,
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`${provider} error (${resp.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await resp.json()) as {
    choices?: Array<{
      message?: {
        content?: string | null;
        tool_calls?: Array<{
          function?: { name?: string; arguments?: string };
        }>;
      };
    }>;
    message?: {
      content?: string | null;
      tool_calls?: Array<{
        function?: { name?: string; arguments?: Record<string, unknown> | string };
      }>;
    };
  };

  const msg = data.choices?.[0]?.message ?? data.message;
  const rawCalls = msg?.tool_calls ?? [];
  const toolCalls: AiPlannedToolCall[] = [];

  for (const call of rawCalls) {
    const name = call.function?.name;
    if (!name) continue;
    let args: Record<string, unknown> = {};
    const rawArgs = call.function?.arguments;
    if (typeof rawArgs === 'string') {
      try {
        args = JSON.parse(rawArgs) as Record<string, unknown>;
      } catch {
        args = {};
      }
    } else if (rawArgs && typeof rawArgs === 'object') {
      args = rawArgs;
    }
    toolCalls.push({
      tool: name,
      args,
      label: summarizeToolLabel(name, args),
    });
  }

  return {
    usedProvider: provider,
    reply: (msg?.content ?? '').trim(),
    toolCalls,
  };
}

export async function runAiChatTurn(req: AiChatRequest): Promise<AiChatResponse> {
  const { settings } = loadSettings();
  const provider = settings.aiProvider;
  const apiKey =
    settings.aiApiKey.trim() ||
    (provider === 'gemini' ? process.env.GEMINI_API_KEY ?? '' : '') ||
    (provider === 'openai' ? process.env.OPENAI_API_KEY ?? '' : '');

  if (provider === 'builtin') {
    return { usedProvider: 'fallback', reply: '', toolCalls: [] };
  }

  const system = buildSystemInstruction(req);

  if (provider === 'gemini') {
    if (!apiKey) {
      throw new Error('Gemini API key is empty. Add it in Settings > In-App AI Chat Engine.');
    }
    return callGemini(apiKey, settings.aiModel, system, req);
  }

  if (provider === 'openai') {
    if (!apiKey) {
      throw new Error('OpenAI API key is empty. Add it in Settings > In-App AI Chat Engine.');
    }
    return callOpenAiCompatible(
      'https://api.openai.com/v1/chat/completions',
      { Authorization: `Bearer ${apiKey}` },
      'openai',
      settings.aiModel.trim() || 'gpt-4o-mini',
      system,
      req
    );
  }

  // Local Ollama
  const base = (settings.ollamaBaseUrl.trim() || 'http://127.0.0.1:11434').replace(/\/+$/, '');
  return callOpenAiCompatible(
    `${base}/api/chat`,
    {},
    'ollama',
    settings.aiModel.trim() || 'qwen2.5',
    system,
    req
  );
}

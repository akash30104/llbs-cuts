import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import WebSocket from 'ws';
import { z } from 'zod';
import pkg from '../package.json';

interface BridgeInfo {
  port: number;
  token: string;
  version?: string;
}

const BRIDGE_VERSION = pkg.version;

interface ToolResponse {
  id: string;
  ok: boolean;
  result?: unknown;
  error?: string;
}

const APP_NOT_OPEN_ERROR = 'Open LLBS Cuts first.';
const EDIT_TIMEOUT_MS = 30_000;
const ANALYZE_TIMEOUT_MS = 120_000;
const EXPORT_TIMEOUT_MS = 10 * 60 * 1000;

function getBridgeFilePath(): string {
  if (process.env.LLBS_CUTS_BRIDGE_FILE) {
    return process.env.LLBS_CUTS_BRIDGE_FILE;
  }
  if (process.env.CUTCRAFT_BRIDGE_FILE) {
    return process.env.CUTCRAFT_BRIDGE_FILE;
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'LLBS Cuts', 'mcp-bridge.json');
  }
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(appData, 'LLBS Cuts', 'mcp-bridge.json');
  }
  const configHome = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(configHome, 'LLBS Cuts', 'mcp-bridge.json');
}

function readBridgeInfo(): BridgeInfo | null {
  try {
    const filePath = getBridgeFilePath();
    if (!fs.existsSync(filePath)) return null;
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<BridgeInfo>;
    if (typeof parsed.port === 'number' && typeof parsed.token === 'string' && parsed.token) {
      return { port: parsed.port, token: parsed.token, version: parsed.version };
    }
    return null;
  } catch {
    return null;
  }
}

class EditorBridgeClient {
  private ws: WebSocket | null = null;
  private activeToken: string | null = null;
  private activePort: number | null = null;
  private pending = new Map<
    string,
    { resolve: (res: ToolResponse) => void; reject: (err: Error) => void; timer: NodeJS.Timeout }
  >();

  async ensureConnected(): Promise<WebSocket> {
    const info = readBridgeInfo();
    if (!info) {
      this.disconnect();
      throw new Error(APP_NOT_OPEN_ERROR);
    }
    if (info.version && info.version !== BRIDGE_VERSION) {
      this.disconnect();
      throw new Error(
        `Version mismatch: LLBS Cuts app is v${info.version}, but MCP bridge is v${BRIDGE_VERSION}. Please update or rebuild the bridge.`
      );
    }

    if (
      this.ws &&
      this.ws.readyState === WebSocket.OPEN &&
      this.activePort === info.port &&
      this.activeToken === info.token
    ) {
      return this.ws;
    }

    this.disconnect();

    return new Promise<WebSocket>((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${info.port}`, {
        headers: { Authorization: `Bearer ${info.token}` },
      });

      const connectTimer = setTimeout(() => {
        ws.terminate();
        reject(new Error(APP_NOT_OPEN_ERROR));
      }, 3000);

      ws.once('open', () => {
        clearTimeout(connectTimer);
        this.ws = ws;
        this.activePort = info.port;
        this.activeToken = info.token;

        ws.on('message', (raw) => {
          let msg: ToolResponse | null = null;
          try {
            msg = JSON.parse(raw.toString()) as ToolResponse;
          } catch {
            return;
          }
          if (!msg || typeof msg.id !== 'string') return;
          const entry = this.pending.get(msg.id);
          if (entry) {
            clearTimeout(entry.timer);
            this.pending.delete(msg.id);
            entry.resolve(msg);
          }
        });

        ws.on('close', () => {
          if (this.ws === ws) {
            this.ws = null;
            this.activePort = null;
            this.activeToken = null;
          }
          for (const [id, entry] of this.pending.entries()) {
            clearTimeout(entry.timer);
            this.pending.delete(id);
            entry.reject(new Error(APP_NOT_OPEN_ERROR));
          }
        });

        resolve(ws);
      });

      ws.once('error', () => {
        clearTimeout(connectTimer);
        reject(new Error(APP_NOT_OPEN_ERROR));
      });
    });
  }

  async callTool(
    tool: string,
    args: Record<string, unknown>,
    timeoutMs: number
  ): Promise<ToolResponse> {
    const ws = await this.ensureConnected();
    const id = crypto.randomUUID();

    return new Promise<ToolResponse>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Tool "${tool}" timed out after ${Math.round(timeoutMs / 1000)}s.`));
      }, timeoutMs);

      this.pending.set(id, { resolve, reject, timer });
      ws.send(JSON.stringify({ id, tool, args }), (err) => {
        if (err) {
          clearTimeout(timer);
          this.pending.delete(id);
          reject(new Error(APP_NOT_OPEN_ERROR));
        }
      });
    });
  }

  disconnect(): void {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.activePort = null;
    this.activeToken = null;
  }
}

const bridgeClient = new EditorBridgeClient();

setInterval(() => {
  bridgeClient.ensureConnected().catch(() => {
    // App may not be open yet
  });
}, 3000).unref();

async function forwardTool(
  tool: string,
  args: Record<string, unknown>,
  timeoutMs = EDIT_TIMEOUT_MS
) {
  try {
    const res = await bridgeClient.callTool(tool, args, timeoutMs);
    if (!res.ok) {
      return {
        isError: true,
        content: [{ type: 'text' as const, text: res.error || `Tool "${tool}" failed.` }],
      };
    }
    return {
      content: [{ type: 'text' as const, text: JSON.stringify(res.result, null, 2) }],
    };
  } catch (err) {
    return {
      isError: true,
      content: [
        { type: 'text' as const, text: err instanceof Error ? err.message : APP_NOT_OPEN_ERROR },
      ],
    };
  }
}

const server = new McpServer({
  name: 'llbs-cuts',
  version: BRIDGE_VERSION,
});

server.tool(
  'get_state',
  'Get the current LLBS Cuts project state (sourcePath, duration, width, height, fps, clips, crop) and whether an AI action is running.',
  {},
  async () => forwardTool('get_state', {})
);

server.tool(
  'open_video',
  'Open a local video file (.mp4, .mov, .mkv, .webm) in the editor and load its metadata.',
  {
    path: z.string().min(1).describe('Absolute path to the local video file to open.'),
  },
  async ({ path: videoPath }) => forwardTool('open_video', { path: videoPath })
);

server.tool(
  'set_trim',
  'Set the kept time range of the video in seconds. Requires 0 <= start < end <= duration with at least a 0.1s gap.',
  {
    start: z.number().min(0).describe('Start time in seconds (must be >= 0).'),
    end: z.number().positive().describe('End time in seconds (must be <= video duration and >= start + 0.1).'),
  },
  async ({ start, end }) => forwardTool('set_trim', { start, end })
);

server.tool(
  'split_at',
  'Split the clip at the given timestamp (in seconds), creating two clips that can be edited or deleted independently.',
  {
    time: z.number().min(0).describe('Timestamp in seconds where the split should happen (at least 0.1s inside a clip).'),
  },
  async ({ time }) => forwardTool('split_at', { time })
);

server.tool(
  'delete_clip',
  'Delete a clip segment by its clip ID (at least one clip must remain).',
  {
    clip_id: z.string().min(1).describe('ID of the clip to delete (e.g. "clip-2").'),
  },
  async ({ clip_id }) => forwardTool('delete_clip', { clip_id })
);

server.tool(
  'set_crop',
  'Set the crop rectangle in source video pixels. Width and height must be even integers and the rectangle must fit within the video dimensions.',
  {
    x: z.number().int().min(0).describe('Left X coordinate in source video pixels (>= 0).'),
    y: z.number().int().min(0).describe('Top Y coordinate in source video pixels (>= 0).'),
    width: z.number().int().min(2).describe('Crop width in source video pixels (must be an even integer >= 2).'),
    height: z.number().int().min(2).describe('Crop height in source video pixels (must be an even integer >= 2).'),
  },
  async ({ x, y, width, height }) => forwardTool('set_crop', { x, y, width, height })
);

server.tool(
  'set_crop_aspect',
  'Lock the crop rectangle to a preset aspect ratio centered inside the video, or unlock with "free".',
  {
    ratio: z
      .enum(['9:16', '1:1', '4:5', '16:9', 'free'])
      .describe('Target aspect ratio preset: "9:16", "1:1", "4:5", "16:9", or "free".'),
  },
  async ({ ratio }) => forwardTool('set_crop_aspect', { ratio })
);

server.tool(
  'reset_trim',
  'Reset trim and clips back to the full original video duration.',
  {},
  async () => forwardTool('reset_trim', {})
);

server.tool(
  'reset_crop',
  'Clear the crop rectangle and reset the aspect ratio to free.',
  {},
  async () => forwardTool('reset_crop', {})
);

server.tool(
  'undo',
  'Undo the most recent edit in one step.',
  {},
  async () => forwardTool('undo', {})
);

server.tool(
  'redo',
  'Redo the most recently undone edit in one step.',
  {},
  async () => forwardTool('redo', {})
);

server.tool(
  'export_video',
  'Render and export the edited video (trimmed, concatenated clips, and cropped) to the specified output MP4 file path.',
  {
    output_path: z.string().min(1).describe('Absolute output file path (typically ending in .mp4).'),
  },
  async ({ output_path }) => forwardTool('export_video', { output_path }, EXPORT_TIMEOUT_MS)
);

server.tool(
  'set_cursor_speed',
  'Set the AI cursor animation speed: "slow", "normal", "fast", or "instant" (skips animation).',
  {
    speed: z
      .enum(['slow', 'normal', 'fast', 'instant'])
      .describe('Cursor animation speed: "slow", "normal", "fast", or "instant".'),
  },
  async ({ speed }) => forwardTool('set_cursor_speed', { speed })
);

server.tool(
  'list_presets',
  'List available presets (optionally filtered by tag), returning id, name, description, aspect, length, rhythm summary, and tags.',
  {
    tag: z.string().optional().describe('Optional tag name to filter presets (e.g. "reels").'),
  },
  async ({ tag }) => forwardTool('list_presets', tag ? { tag } : {})
);

server.tool(
  'get_preset',
  'Get the full JSON details of a preset by its ID.',
  {
    preset_id: z.string().min(1).describe('ID of the preset to inspect.'),
  },
  async ({ preset_id }) => forwardTool('get_preset', { preset_id })
);

server.tool(
  'preview_preset',
  'Preview the planned edit operations (trim, splits, crop) and warnings for applying a preset to the currently open video without modifying state.',
  {
    preset_id: z.string().min(1).describe('ID of the preset to preview.'),
  },
  async ({ preset_id }) => forwardTool('preview_preset', { preset_id })
);

server.tool(
  'apply_preset',
  'Apply a preset to the currently open video (trim, rhythm splits, and crop) as a single undo step. Returns the updated project state and any warnings.',
  {
    preset_id: z.string().min(1).describe('ID of the preset to apply (or exact preset name).'),
  },
  async ({ preset_id }) => forwardTool('apply_preset', { preset_id })
);

server.tool(
  'create_preset_from_reference',
  'Analyze a local reference video (dimensions, aspect ratio, duration, cut rhythm, thumbnail, 3s preview) and save it as a new preset.',
  {
    video_path: z.string().min(1).describe('Absolute path to the reference video file.'),
    name: z.string().optional().describe('Optional custom name for the new preset.'),
  },
  async ({ video_path, name }) =>
    forwardTool('create_preset_from_reference', { video_path, ...(name ? { name } : {}) }, ANALYZE_TIMEOUT_MS)
);

server.tool(
  'delete_preset',
  'Delete a custom (non-built-in) preset by ID.',
  {
    preset_id: z.string().min(1).describe('ID of the non-built-in preset to delete.'),
  },
  async ({ preset_id }) => forwardTool('delete_preset', { preset_id })
);

server.tool(
  'list_skills',
  'List all installed Reel Editor & LLBS Cuts skills (id, name, category, description, path) and available color LUTs.',
  {},
  async () => forwardTool('list_skills', {})
);

server.tool(
  'list_reel_styles',
  'List all available Reel Editor template styles (e.g. ref3, ref4, ref5, ref11, dual-banner) with palette, framing, subtitle, and audio rules.',
  {},
  async () => forwardTool('list_reel_styles', {})
);

server.tool(
  'render_reel_style',
  'Analyze the currently open video and render one or more stylized viral reels using the Reel Editor skills, Whisper transcription, indic-viral-hooks, B-roll matching, animated subtitles, BGM, and optional color LUT.',
  {
    style_id: z.string().min(1).describe('Reel style ID (from list_reel_styles, e.g. "ref5", "ref3", "ref4", "ref11", "dual-banner").'),
    count: z.number().int().min(1).max(20).optional().describe('Number of reels to generate (1-20, default 1).'),
    output_path: z.string().optional().describe('Optional absolute output MP4 path. Defaults to the EXPORT folder.'),
    title: z.string().optional().describe('Optional custom header/hook title.'),
    music_mode: z.enum(['auto', 'none', 'ref5', 'flute', 'epic', 'bed']).optional().describe('Background music mode (default "auto").'),
    include_transitions: z.boolean().optional().describe('Enable scene transitions (default true).'),
    person_focus: z.enum(['auto', 'left', 'right', 'center']).optional().describe('Person framing focus (default "auto").'),
    color_lut: z.string().optional().describe('Optional color LUT ID from list_skills (or "none").'),
    clean_vocals: z.boolean().optional().describe('Enable Demucs vocal cleanup (default false).'),
    whisper_model: z.string().optional().describe('Whisper model size (e.g. "base", "small", "medium"; default "base").'),
  },
  async (args) => forwardTool('render_reel_style', args, EXPORT_TIMEOUT_MS)
);

async function main(): Promise<void> {
  bridgeClient.ensureConnected().catch(() => {
    // App may be started later
  });
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  process.stderr.write(`Fatal MCP server error: ${err instanceof Error ? err.stack : String(err)}\n`);
  process.exit(1);
});

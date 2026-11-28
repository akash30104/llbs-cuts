import crypto from 'node:crypto';
import fs from 'node:fs';
import type { IncomingMessage } from 'node:http';
import path from 'node:path';
import { app, type BrowserWindow, ipcMain } from 'electron';
import { WebSocket, WebSocketServer } from 'ws';

export interface BridgeConnectionInfo {
  port: number;
  token: string;
  pid: number;
  version: string;
}

export interface ToolExecutionRequest {
  id: string;
  tool: string;
  args: Record<string, unknown>;
}

export interface ToolExecutionResponse {
  id: string;
  ok: boolean;
  result?: unknown;
  error?: string;
}

const EDIT_TIMEOUT_MS = 30_000;
const ANALYZE_TIMEOUT_MS = 120_000;
const EXPORT_TIMEOUT_MS = 10 * 60 * 1000;

export function getBridgeInfoFilePath(): string {
  return path.join(app.getPath('userData'), 'mcp-bridge.json');
}

function isLocalAddress(addr: string | undefined): boolean {
  if (!addr) return false;
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

function constantTimeTokenMatch(provided: string | null, expected: string): boolean {
  if (!provided) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function extractToken(req: IncomingMessage): string | null {
  const authHeader = req.headers['authorization'];
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  try {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    return url.searchParams.get('token');
  } catch {
    return null;
  }
}

export class McpWebSocketBridge {
  private wss: WebSocketServer | null = null;
  private token: string = '';
  private port: number = 0;
  private clients = new Set<WebSocket>();
  private pendingRequests = new Map<
    string,
    {
      resolve: (res: ToolExecutionResponse) => void;
      timer: NodeJS.Timeout;
    }
  >();
  private getWindow: () => BrowserWindow | null;

  constructor(getWindow: () => BrowserWindow | null) {
    this.getWindow = getWindow;
  }

  async start(): Promise<BridgeConnectionInfo> {
    this.token = crypto.randomBytes(32).toString('hex');

    this.wss = new WebSocketServer({
      host: '127.0.0.1',
      port: 0,
      verifyClient: ({ req }, done) => {
        const remoteAddr = req.socket.remoteAddress;
        const providedToken = extractToken(req);
        if (!isLocalAddress(remoteAddr) || !constantTimeTokenMatch(providedToken, this.token)) {
          done(false, 401, 'Unauthorized');
          return;
        }
        done(true);
      },
    });

    await new Promise<void>((resolve, reject) => {
      if (!this.wss) {
        reject(new Error('WebSocket server failed to initialize'));
        return;
      }
      this.wss.once('listening', () => resolve());
      this.wss.once('error', (err) => reject(err));
    });

    const address = this.wss.address();
    if (!address || typeof address === 'string') {
      throw new Error('Failed to bind WebSocket server port.');
    }
    this.port = address.port;

    const infoFile = getBridgeInfoFilePath();
    fs.mkdirSync(path.dirname(infoFile), { recursive: true });
    const info: BridgeConnectionInfo = {
      port: this.port,
      token: this.token,
      pid: process.pid,
      version: app.getVersion(),
    };
    fs.writeFileSync(infoFile, JSON.stringify(info, null, 2), { mode: 0o600 });

    this.wss.on('connection', (ws, req) => {
      const remoteAddr = req.socket.remoteAddress;
      const providedToken = extractToken(req);

      if (!isLocalAddress(remoteAddr) || !constantTimeTokenMatch(providedToken, this.token)) {
        ws.close(1008, 'Unauthorized');
        return;
      }

      this.clients.add(ws);
      this.broadcastConnectionStatus();

      ws.on('message', async (raw) => {
        let reqMsg: ToolExecutionRequest | null = null;
        try {
          reqMsg = JSON.parse(raw.toString()) as ToolExecutionRequest;
        } catch {
          return;
        }
        if (!reqMsg || typeof reqMsg.id !== 'string' || typeof reqMsg.tool !== 'string') {
          return;
        }

        const response = await this.dispatchToRenderer(reqMsg);
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify(response));
        }
      });

      ws.on('close', () => {
        this.clients.delete(ws);
        this.broadcastConnectionStatus();
      });

      ws.on('error', () => {
        this.clients.delete(ws);
        this.broadcastConnectionStatus();
      });
    });

    ipcMain.on('mcp:tool-result', (_event, response: ToolExecutionResponse) => {
      if (!response || typeof response.id !== 'string') return;
      const pending = this.pendingRequests.get(response.id);
      if (pending) {
        clearTimeout(pending.timer);
        this.pendingRequests.delete(response.id);
        pending.resolve(response);
      }
    });

    return info;
  }

  private broadcastConnectionStatus(): void {
    const win = this.getWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send('mcp:connection-status', {
        connected: this.clients.size > 0,
      });
    }
  }

  isConnected(): boolean {
    return this.clients.size > 0;
  }

  getInfo(): { port: number; connected: boolean } {
    return { port: this.port, connected: this.isConnected() };
  }

  async testConnection(): Promise<{ ok: boolean; message: string }> {
    if (!this.isConnected()) {
      return {
        ok: false,
        message: 'No AI MCP client is connected yet. Paste the config into Antigravity first.',
      };
    }
    const res = await this.dispatchToRenderer({
      id: `ping-${crypto.randomUUID()}`,
      tool: 'get_state',
      args: {},
    });
    if (!res.ok) {
      return { ok: false, message: res.error || 'Editor tools did not respond.' };
    }
    return { ok: true, message: 'Connected! AI client is linked and editor tools are responding.' };
  }

  private dispatchToRenderer(req: ToolExecutionRequest): Promise<ToolExecutionResponse> {
    const win = this.getWindow();
    if (!win || win.isDestroyed()) {
      return Promise.resolve({
        id: req.id,
        ok: false,
        error: 'Editor window is not available.',
      });
    }

    const timeoutMs =
      req.tool === 'export_video' || req.tool === 'render_reel_style'
        ? EXPORT_TIMEOUT_MS
        : req.tool === 'create_preset_from_reference'
          ? ANALYZE_TIMEOUT_MS
          : EDIT_TIMEOUT_MS;

    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pendingRequests.delete(req.id);
        resolve({
          id: req.id,
          ok: false,
          error: `Timed out waiting for "${req.tool}" after ${Math.round(timeoutMs / 1000)}s.`,
        });
      }, timeoutMs);

      this.pendingRequests.set(req.id, { resolve, timer });
      win.webContents.send('mcp:execute-tool', req);
    });
  }

  stop(): void {
    for (const [id, pending] of this.pendingRequests.entries()) {
      clearTimeout(pending.timer);
      pending.resolve({ id, ok: false, error: 'LLBS Cuts is closing.' });
    }
    this.pendingRequests.clear();

    for (const client of this.clients) {
      try {
        client.terminate();
      } catch {
        // ignore
      }
    }
    this.clients.clear();

    if (this.wss) {
      try {
        this.wss.close();
      } catch {
        // ignore
      }
      this.wss = null;
    }

    try {
      const infoFile = getBridgeInfoFilePath();
      if (fs.existsSync(infoFile)) {
        const data = JSON.parse(fs.readFileSync(infoFile, 'utf8')) as Partial<BridgeConnectionInfo>;
        if (data.token === this.token) {
          fs.unlinkSync(infoFile);
        }
      }
    } catch {
      // ignore cleanup failure
    }
  }
}

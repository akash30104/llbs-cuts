"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.McpWebSocketBridge = void 0;
exports.getBridgeInfoFilePath = getBridgeInfoFilePath;
const node_crypto_1 = __importDefault(require("node:crypto"));
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const electron_1 = require("electron");
const ws_1 = require("ws");
const EDIT_TIMEOUT_MS = 30_000;
const ANALYZE_TIMEOUT_MS = 120_000;
const EXPORT_TIMEOUT_MS = 10 * 60 * 1000;
function getBridgeInfoFilePath() {
    return node_path_1.default.join(electron_1.app.getPath('userData'), 'mcp-bridge.json');
}
function isLocalAddress(addr) {
    if (!addr)
        return false;
    return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}
function constantTimeTokenMatch(provided, expected) {
    if (!provided)
        return false;
    const a = Buffer.from(provided, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length)
        return false;
    return node_crypto_1.default.timingSafeEqual(a, b);
}
function extractToken(req) {
    const authHeader = req.headers['authorization'];
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
        return authHeader.slice(7).trim();
    }
    try {
        const url = new URL(req.url ?? '/', 'http://127.0.0.1');
        return url.searchParams.get('token');
    }
    catch {
        return null;
    }
}
class McpWebSocketBridge {
    wss = null;
    token = '';
    port = 0;
    clients = new Set();
    pendingRequests = new Map();
    getWindow;
    constructor(getWindow) {
        this.getWindow = getWindow;
    }
    async start() {
        this.token = node_crypto_1.default.randomBytes(32).toString('hex');
        this.wss = new ws_1.WebSocketServer({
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
        await new Promise((resolve, reject) => {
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
        node_fs_1.default.mkdirSync(node_path_1.default.dirname(infoFile), { recursive: true });
        const info = {
            port: this.port,
            token: this.token,
            pid: process.pid,
            version: electron_1.app.getVersion(),
        };
        node_fs_1.default.writeFileSync(infoFile, JSON.stringify(info, null, 2), { mode: 0o600 });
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
                let reqMsg = null;
                try {
                    reqMsg = JSON.parse(raw.toString());
                }
                catch {
                    return;
                }
                if (!reqMsg || typeof reqMsg.id !== 'string' || typeof reqMsg.tool !== 'string') {
                    return;
                }
                const response = await this.dispatchToRenderer(reqMsg);
                if (ws.readyState === ws_1.WebSocket.OPEN) {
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
        electron_1.ipcMain.on('mcp:tool-result', (_event, response) => {
            if (!response || typeof response.id !== 'string')
                return;
            const pending = this.pendingRequests.get(response.id);
            if (pending) {
                clearTimeout(pending.timer);
                this.pendingRequests.delete(response.id);
                pending.resolve(response);
            }
        });
        return info;
    }
    broadcastConnectionStatus() {
        const win = this.getWindow();
        if (win && !win.isDestroyed()) {
            win.webContents.send('mcp:connection-status', {
                connected: this.clients.size > 0,
            });
        }
    }
    isConnected() {
        return this.clients.size > 0;
    }
    getInfo() {
        return { port: this.port, connected: this.isConnected() };
    }
    async testConnection() {
        if (!this.isConnected()) {
            return {
                ok: false,
                message: 'No AI MCP client is connected yet. Paste the config into Antigravity first.',
            };
        }
        const res = await this.dispatchToRenderer({
            id: `ping-${node_crypto_1.default.randomUUID()}`,
            tool: 'get_state',
            args: {},
        });
        if (!res.ok) {
            return { ok: false, message: res.error || 'Editor tools did not respond.' };
        }
        return { ok: true, message: 'Connected! AI client is linked and editor tools are responding.' };
    }
    dispatchToRenderer(req) {
        const win = this.getWindow();
        if (!win || win.isDestroyed()) {
            return Promise.resolve({
                id: req.id,
                ok: false,
                error: 'Editor window is not available.',
            });
        }
        const timeoutMs = req.tool === 'export_video' || req.tool === 'render_reel_style'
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
    stop() {
        for (const [id, pending] of this.pendingRequests.entries()) {
            clearTimeout(pending.timer);
            pending.resolve({ id, ok: false, error: 'LLBS Cuts is closing.' });
        }
        this.pendingRequests.clear();
        for (const client of this.clients) {
            try {
                client.terminate();
            }
            catch {
                // ignore
            }
        }
        this.clients.clear();
        if (this.wss) {
            try {
                this.wss.close();
            }
            catch {
                // ignore
            }
            this.wss = null;
        }
        try {
            const infoFile = getBridgeInfoFilePath();
            if (node_fs_1.default.existsSync(infoFile)) {
                const data = JSON.parse(node_fs_1.default.readFileSync(infoFile, 'utf8'));
                if (data.token === this.token) {
                    node_fs_1.default.unlinkSync(infoFile);
                }
            }
        }
        catch {
            // ignore cleanup failure
        }
    }
}
exports.McpWebSocketBridge = McpWebSocketBridge;
//# sourceMappingURL=wsBridge.js.map
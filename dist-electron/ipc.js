"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.isExportActive = isExportActive;
exports.cancelActiveExport = cancelActiveExport;
exports.shutdownAllBackgroundWork = shutdownAllBackgroundWork;
exports.allowMediaPath = allowMediaPath;
exports.registerMediaProtocol = registerMediaProtocol;
exports.registerIpcHandlers = registerIpcHandlers;
const electron_1 = require("electron");
const node_crypto_1 = __importDefault(require("node:crypto"));
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const node_stream_1 = require("node:stream");
const node_worker_threads_1 = require("node:worker_threads");
const audioExtract_1 = require("./audioExtract");
const audioTranscription_1 = require("./audioTranscription");
const autosave_1 = require("./autosave");
const ffmpeg_1 = require("./ffmpeg");
const logger_1 = require("./logger");
const processCleanup_1 = require("./processCleanup");
const presets_1 = require("./presets");
const referenceAnalyzer_1 = require("./referenceAnalyzer");
const settings_1 = require("./settings");
const settingsSchema_1 = require("./settingsSchema");
const swarmRebuild_1 = require("./swarmRebuild");
const skillsAndRefs_1 = require("./skillsAndRefs");
const VIDEO_EXTENSIONS = ['mp4', 'mov', 'mkv', 'webm'];
const AUDIO_EXTRACT_VIDEO_EXTENSIONS = audioExtract_1.SUPPORTED_AUDIO_SOURCE_EXTENSIONS.map((e) => e.slice(1));
const allowedMediaPaths = new Set();
let activeExport = null;
let activeThumbs = null;
let activeReelRender = null;
let activeAudioWorker = null;
function getThumbCacheRoot() {
    return node_path_1.default.join(electron_1.app.getPath('userData'), 'thumb-cache');
}
function isExportActive() {
    return activeExport !== null;
}
function cancelActiveExport() {
    activeExport?.cancel();
}
function shutdownAllBackgroundWork() {
    try {
        activeExport?.cancel();
        activeExport = null;
    }
    catch {
        // ignore
    }
    try {
        activeThumbs?.cancel();
        activeThumbs = null;
    }
    catch {
        // ignore
    }
    try {
        activeReelRender?.cancel();
        activeReelRender = null;
    }
    catch {
        // ignore
    }
    try {
        if (activeAudioWorker) {
            activeAudioWorker.postMessage({ type: 'cancel-all' });
            void activeAudioWorker.terminate();
            activeAudioWorker = null;
        }
    }
    catch {
        // ignore
    }
    (0, processCleanup_1.killAllChildProcesses)();
}
const MIME_BY_EXT = {
    '.mp4': 'video/mp4',
    '.mov': 'video/quicktime',
    '.mkv': 'video/x-matroska',
    '.avi': 'video/x-msvideo',
    '.webm': 'video/webm',
    '.m4v': 'video/mp4',
    '.wav': 'audio/wav',
    '.flac': 'audio/flac',
    '.mp3': 'audio/mpeg',
    '.m4a': 'audio/mp4',
    '.aac': 'audio/aac',
    '.opus': 'audio/ogg',
    '.ogg': 'audio/ogg',
    '.mka': 'audio/x-matroska',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
};
function allowMediaPath(filePath) {
    const resolved = node_path_1.default.resolve(filePath);
    allowedMediaPaths.add(resolved);
    return resolved;
}
function isInsidePresetAssets(resolvedPath) {
    const assetsRoot = node_path_1.default.resolve((0, presets_1.getPresetAssetsDir)());
    return resolvedPath.startsWith(assetsRoot + node_path_1.default.sep);
}
function isInsideAllowedCache(resolvedPath) {
    const thumbRoot = node_path_1.default.resolve(getThumbCacheRoot());
    return isInsidePresetAssets(resolvedPath) || resolvedPath.startsWith(thumbRoot + node_path_1.default.sep);
}
function registerMediaProtocol() {
    electron_1.protocol.handle('media', async (request) => {
        try {
            const url = new URL(request.url);
            const requestedPath = url.searchParams.get('path');
            if (!requestedPath) {
                return new Response('Missing path parameter', { status: 400 });
            }
            const resolved = node_path_1.default.resolve(requestedPath);
            const allowed = allowedMediaPaths.has(resolved) || isInsideAllowedCache(resolved);
            if (!allowed || !node_fs_1.default.existsSync(resolved)) {
                return new Response('Forbidden or missing file', { status: 403 });
            }
            const stat = node_fs_1.default.statSync(resolved);
            const totalSize = stat.size;
            const ext = node_path_1.default.extname(resolved).toLowerCase();
            const contentType = MIME_BY_EXT[ext] ?? 'application/octet-stream';
            const rangeHeader = request.headers.get('range');
            if (rangeHeader) {
                const match = /bytes=(\d+)-(\d*)/.exec(rangeHeader);
                if (!match) {
                    return new Response('Invalid Range header', { status: 416 });
                }
                const start = Number(match[1]);
                const end = match[2] ? Math.min(Number(match[2]), totalSize - 1) : totalSize - 1;
                if (start >= totalSize || start > end) {
                    return new Response('Range Not Satisfiable', {
                        status: 416,
                        headers: { 'Content-Range': `bytes */${totalSize}` },
                    });
                }
                const chunkSize = end - start + 1;
                const nodeStream = node_fs_1.default.createReadStream(resolved, { start, end });
                const webStream = node_stream_1.Readable.toWeb(nodeStream);
                return new Response(webStream, {
                    status: 206,
                    headers: {
                        'Content-Range': `bytes ${start}-${end}/${totalSize}`,
                        'Accept-Ranges': 'bytes',
                        'Content-Length': String(chunkSize),
                        'Content-Type': contentType,
                    },
                });
            }
            const nodeStream = node_fs_1.default.createReadStream(resolved);
            const webStream = node_stream_1.Readable.toWeb(nodeStream);
            return new Response(webStream, {
                status: 200,
                headers: {
                    'Accept-Ranges': 'bytes',
                    'Content-Length': String(totalSize),
                    'Content-Type': contentType,
                },
            });
        }
        catch {
            return new Response('Failed to load media', { status: 500 });
        }
    });
}
function registerIpcHandlers(getWindow, bridge) {
    electron_1.ipcMain.handle('app:ping', async () => 'pong');
    electron_1.ipcMain.handle('app:get-info', async () => ({
        name: electron_1.app.getName(),
        version: electron_1.app.getVersion(),
        platform: process.platform,
        arch: process.arch,
    }));
    electron_1.ipcMain.handle('app:open-external', async (_event, targetUrl) => {
        if (typeof targetUrl !== 'string')
            throw new Error('Invalid URL');
        const parsed = new URL(targetUrl);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'mailto:') {
            throw new Error('Blocked unsafe external protocol.');
        }
        await electron_1.shell.openExternal(targetUrl);
    });
    electron_1.ipcMain.handle('mcp:get-config-info', async () => {
        const serverPath = electron_1.app.isPackaged
            ? node_path_1.default.join(process.resourcesPath, 'dist-mcp', 'server.js')
            : node_path_1.default.resolve(electron_1.app.getAppPath(), 'dist-mcp', 'server.js');
        const info = bridge?.getInfo() ?? { port: 0, connected: false };
        return {
            serverPath,
            port: info.port,
            connected: info.connected,
        };
    });
    electron_1.ipcMain.handle('mcp:test-connection', async () => {
        if (!bridge) {
            return { ok: false, message: 'MCP bridge is not running.' };
        }
        return bridge.testConnection();
    });
    electron_1.ipcMain.handle('dialog:open-video', async () => {
        const win = getWindow();
        const options = {
            title: 'Open Video',
            properties: ['openFile'],
            filters: [
                { name: 'Videos', extensions: VIDEO_EXTENSIONS },
                { name: 'All Files', extensions: ['*'] },
            ],
        };
        const result = win
            ? await electron_1.dialog.showOpenDialog(win, options)
            : await electron_1.dialog.showOpenDialog(options);
        if (result.canceled || result.filePaths.length === 0) {
            return null;
        }
        return allowMediaPath(result.filePaths[0]);
    });
    electron_1.ipcMain.handle('dialog:save-video', async (_event, defaultName) => {
        const win = getWindow();
        const { settings } = (0, settings_1.loadSettings)();
        const fileName = defaultName || 'edited.mp4';
        const initialPath = settings.defaultExportFolder && !node_path_1.default.isAbsolute(fileName)
            ? node_path_1.default.join(settings.defaultExportFolder, fileName)
            : fileName;
        const options = {
            title: 'Export Video',
            defaultPath: initialPath,
            filters: [{ name: 'MP4 Video', extensions: ['mp4'] }],
        };
        const result = win
            ? await electron_1.dialog.showSaveDialog(win, options)
            : await electron_1.dialog.showSaveDialog(options);
        if (result.canceled || !result.filePath) {
            return null;
        }
        return node_path_1.default.resolve(result.filePath);
    });
    electron_1.ipcMain.handle('video:probe', async (_event, filePath) => {
        if (typeof filePath !== 'string' || !filePath.trim()) {
            throw new Error('Invalid file path.');
        }
        const resolved = allowMediaPath(filePath);
        const meta = await (0, ffmpeg_1.probeVideo)(resolved);
        logger_1.logger.info(`Opened video: ${node_path_1.default.basename(resolved)} (${meta.width}x${meta.height}, ${meta.duration}s)`);
        return meta;
    });
    electron_1.ipcMain.handle('video:thumbnails-start', async (_event, filePath, duration) => {
        activeThumbs?.cancel();
        const hash = node_crypto_1.default.createHash('sha1').update(`${filePath}:${duration}`).digest('hex').slice(0, 12);
        const outDir = node_path_1.default.join(getThumbCacheRoot(), hash);
        const ctrl = (0, ffmpeg_1.startThumbnailStripGeneration)(filePath, duration, outDir, 8);
        activeThumbs = ctrl;
        const files = await ctrl.promise;
        if (activeThumbs === ctrl)
            activeThumbs = null;
        return files;
    });
    electron_1.ipcMain.handle('video:thumbnails-cancel', async () => {
        activeThumbs?.cancel();
        activeThumbs = null;
    });
    electron_1.ipcMain.handle('video:export', async (_event, state, outputPath, extraAudioTracks) => {
        if (activeExport) {
            throw new Error('An export is already in progress.');
        }
        const { settings } = (0, settings_1.loadSettings)();
        const controller = (0, ffmpeg_1.startFfmpegExport)(state, outputPath, (progress) => {
            const win = getWindow();
            if (win && !win.isDestroyed()) {
                win.webContents.send('video:export-progress', progress);
            }
        }, {
            crf: (0, settingsSchema_1.qualityToCrf)(settings.exportQuality),
            hardwareAcceleration: settings.hardwareAcceleration,
            ...(extraAudioTracks && extraAudioTracks.length > 0 ? { extraAudioTracks } : {}),
        });
        activeExport = controller;
        try {
            await controller.promise;
        }
        finally {
            activeExport = null;
        }
    });
    electron_1.ipcMain.handle('video:export-cancel', async () => {
        if (activeExport) {
            logger_1.logger.info('Export cancelled by user.');
            activeExport.cancel();
        }
    });
    // Settings & Logs IPC
    electron_1.ipcMain.handle('settings:get', async () => (0, settings_1.loadSettings)());
    electron_1.ipcMain.handle('settings:update', async (_event, patch) => (0, settings_1.saveSettings)(patch));
    electron_1.ipcMain.handle('settings:reset', async () => (0, settings_1.resetSettings)());
    electron_1.ipcMain.handle('settings:choose-export-folder', async () => {
        const win = getWindow();
        const options = {
            title: 'Choose Default Export Folder',
            properties: ['openDirectory', 'createDirectory'],
        };
        const result = win
            ? await electron_1.dialog.showOpenDialog(win, options)
            : await electron_1.dialog.showOpenDialog(options);
        if (result.canceled || result.filePaths.length === 0)
            return null;
        return node_path_1.default.resolve(result.filePaths[0]);
    });
    electron_1.ipcMain.handle('logs:open-folder', async () => {
        const dir = logger_1.logger.getLogsDir();
        node_fs_1.default.mkdirSync(dir, { recursive: true });
        await electron_1.shell.openPath(dir);
    });
    electron_1.ipcMain.handle('logs:write', async (_event, level, msg) => {
        if (level === 'ERROR')
            logger_1.logger.error(msg);
        else if (level === 'WARN')
            logger_1.logger.warn(msg);
        else
            logger_1.logger.info(msg);
    });
    electron_1.ipcMain.handle('logs:recent', async () => logger_1.logger.readRecentLogLines(100));
    electron_1.ipcMain.handle('video:check-exists', async (_event, filePath) => {
        if (typeof filePath !== 'string' || !filePath)
            return false;
        return node_fs_1.default.existsSync(node_path_1.default.resolve(filePath));
    });
    electron_1.ipcMain.handle('autosave:write', async (_event, project, cropAspect) => {
        (0, autosave_1.writeAutosave)(project, cropAspect, false);
    });
    electron_1.ipcMain.handle('autosave:clear', async () => {
        (0, autosave_1.clearAutosave)();
    });
    electron_1.ipcMain.handle('autosave:read-restorable', async () => {
        const data = (0, autosave_1.readRestorableAutosave)();
        if (data?.project.sourcePath) {
            allowMediaPath(data.project.sourcePath);
        }
        return data;
    });
    // Preset library IPC handlers
    electron_1.ipcMain.handle('presets:load-all', async () => (0, presets_1.loadAllPresets)());
    electron_1.ipcMain.handle('presets:save', async (_event, preset, keepReferenceCopy) => {
        let toSave = preset;
        if (keepReferenceCopy &&
            preset.reference.videoPath &&
            node_fs_1.default.existsSync(preset.reference.videoPath) &&
            !isInsidePresetAssets(node_path_1.default.resolve(preset.reference.videoPath))) {
            const copied = (0, referenceAnalyzer_1.copyReferenceIntoPresetAssets)(preset.id, preset.reference.videoPath);
            toSave = {
                ...preset,
                reference: {
                    ...preset.reference,
                    videoPath: copied,
                },
            };
        }
        return (0, presets_1.savePreset)(toSave);
    });
    electron_1.ipcMain.handle('presets:touch-used', async (_event, presetId) => (0, presets_1.touchPresetLastUsed)(presetId));
    electron_1.ipcMain.handle('presets:duplicate', async (_event, presetId) => (0, presets_1.duplicatePreset)(presetId));
    electron_1.ipcMain.handle('presets:delete', async (_event, presetId) => {
        (0, presets_1.deletePreset)(presetId);
    });
    electron_1.ipcMain.handle('presets:export-dialog', async (_event, preset) => {
        const win = getWindow();
        const safeName = preset.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'preset';
        const options = {
            title: 'Export Preset',
            defaultPath: `${safeName}.json`,
            filters: [{ name: 'Preset JSON', extensions: ['json'] }],
        };
        const result = win
            ? await electron_1.dialog.showSaveDialog(win, options)
            : await electron_1.dialog.showSaveDialog(options);
        if (result.canceled || !result.filePath)
            return null;
        (0, presets_1.exportPresetToFile)(preset.id, result.filePath);
        return node_path_1.default.resolve(result.filePath);
    });
    electron_1.ipcMain.handle('presets:import-dialog', async () => {
        const win = getWindow();
        const options = {
            title: 'Import Preset or Preset Pack',
            properties: ['openFile', 'multiSelections'],
            filters: [{ name: 'Preset JSON', extensions: ['json'] }],
        };
        const result = win
            ? await electron_1.dialog.showOpenDialog(win, options)
            : await electron_1.dialog.showOpenDialog(options);
        if (result.canceled || result.filePaths.length === 0) {
            return { imported: [], warnings: [] };
        }
        const allImported = [];
        const allWarnings = [];
        for (const filePath of result.filePaths) {
            const res = (0, presets_1.importPresetsFromFile)(filePath);
            allImported.push(...res.imported);
            allWarnings.push(...res.warnings);
        }
        return { imported: allImported, warnings: allWarnings };
    });
    electron_1.ipcMain.handle('presets:analyze-reference', async (_event, videoPath) => {
        if (typeof videoPath !== 'string' || !videoPath.trim()) {
            throw new Error('Reference video path is required.');
        }
        return (0, referenceAnalyzer_1.analyzeReferenceVideo)(videoPath, (progress) => {
            const win = getWindow();
            if (win && !win.isDestroyed()) {
                win.webContents.send('presets:analyze-progress', progress);
            }
        });
    });
    // Installed Skills & Reel Editor Style References
    electron_1.ipcMain.handle('skills:load-all', async () => (0, skillsAndRefs_1.loadSkillsAndStyles)());
    electron_1.ipcMain.handle('skills:render-style', async (_event, req) => {
        if (activeReelRender) {
            throw new Error('A reel style render is already in progress.');
        }
        const ctrl = (0, skillsAndRefs_1.startReelStyleRender)(req, (progress) => {
            const win = getWindow();
            if (win && !win.isDestroyed()) {
                win.webContents.send('skills:render-progress', progress);
            }
        }, (reel) => {
            allowMediaPath(reel.outputPath);
            const win = getWindow();
            if (win && !win.isDestroyed()) {
                win.webContents.send('skills:reel-generated', reel);
            }
        });
        activeReelRender = ctrl;
        try {
            const res = await ctrl.promise;
            allowMediaPath(res.outputPath);
            if (res.reels) {
                for (const r of res.reels) {
                    allowMediaPath(r.outputPath);
                }
            }
            return res;
        }
        finally {
            activeReelRender = null;
        }
    });
    electron_1.ipcMain.handle('skills:render-cancel', async () => {
        activeReelRender?.cancel();
    });
    electron_1.ipcMain.handle('skills:download-reel', async (_event, sourcePath, suggestedName) => {
        const win = getWindow();
        const defaultPath = suggestedName || node_path_1.default.basename(sourcePath) || 'reel.mp4';
        const options = {
            title: 'Save Generated Reel',
            defaultPath,
            filters: [{ name: 'MP4 Video', extensions: ['mp4'] }],
        };
        const result = win
            ? await electron_1.dialog.showSaveDialog(win, options)
            : await electron_1.dialog.showSaveDialog(options);
        if (result.canceled || !result.filePath) {
            return null;
        }
        await (0, skillsAndRefs_1.copyReelToDestination)(sourcePath, result.filePath);
        return result.filePath;
    });
    // Video to Audio Extract IPC handlers
    electron_1.ipcMain.handle('audio-extract:check-tools', async () => {
        return (0, audioExtract_1.resolveAudioTools)({
            ffmpegPath: (0, ffmpeg_1.getFfmpegPath)(),
            ffprobePath: (0, ffmpeg_1.getFfprobePath)(),
            resourcesPath: process.resourcesPath,
        });
    });
    electron_1.ipcMain.handle('audio-extract:pick-files', async () => {
        const win = getWindow();
        const options = {
            title: 'Select Video File(s) for Audio Extraction',
            properties: ['openFile', 'multiSelections'],
            filters: [
                { name: 'Videos', extensions: AUDIO_EXTRACT_VIDEO_EXTENSIONS },
                { name: 'All Files', extensions: ['*'] },
            ],
        };
        const result = win
            ? await electron_1.dialog.showOpenDialog(win, options)
            : await electron_1.dialog.showOpenDialog(options);
        if (result.canceled || result.filePaths.length === 0)
            return [];
        return result.filePaths.map((p) => node_path_1.default.resolve(p));
    });
    electron_1.ipcMain.handle('audio-extract:pick-folder', async () => {
        const win = getWindow();
        const options = {
            title: 'Select Folder of Videos (Batch)',
            properties: ['openDirectory'],
        };
        const result = win
            ? await electron_1.dialog.showOpenDialog(win, options)
            : await electron_1.dialog.showOpenDialog(options);
        if (result.canceled || result.filePaths.length === 0) {
            return { folderPath: null, files: [] };
        }
        const folderPath = node_path_1.default.resolve(result.filePaths[0]);
        return {
            folderPath,
            files: (0, audioExtract_1.scanVideoFolder)(folderPath, true),
        };
    });
    electron_1.ipcMain.handle('audio-extract:scan-paths', async (_event, rawPaths) => {
        return (0, audioExtract_1.expandDroppedPaths)(Array.isArray(rawPaths) ? rawPaths : []);
    });
    electron_1.ipcMain.handle('audio-extract:choose-output-folder', async () => {
        const win = getWindow();
        const options = {
            title: 'Choose Audio Output Folder',
            properties: ['openDirectory', 'createDirectory'],
        };
        const result = win
            ? await electron_1.dialog.showOpenDialog(win, options)
            : await electron_1.dialog.showOpenDialog(options);
        if (result.canceled || result.filePaths.length === 0)
            return null;
        return node_path_1.default.resolve(result.filePaths[0]);
    });
    electron_1.ipcMain.handle('audio-extract:start', async (_event, items, options) => {
        if (activeAudioWorker) {
            throw new Error('An audio extraction queue is already running.');
        }
        if (!Array.isArray(items) || items.length === 0) {
            throw new Error('Add at least one video or link before converting.');
        }
        const tools = (0, audioExtract_1.resolveAudioTools)({
            ffmpegPath: (0, ffmpeg_1.getFfmpegPath)(),
            ffprobePath: (0, ffmpeg_1.getFfprobePath)(),
            resourcesPath: process.resourcesPath,
        });
        const rawWorker = node_path_1.default.join(__dirname, 'audioExtractorWorker.js');
        const unpackedWorker = rawWorker.replace(/app\.asar([\\/])/i, 'app.asar.unpacked$1');
        const workerScript = node_fs_1.default.existsSync(unpackedWorker) ? unpackedWorker : rawWorker;
        if (!node_fs_1.default.existsSync(workerScript)) {
            throw new Error(`Audio worker bundle not found: ${workerScript}`);
        }
        const sendToRenderer = (channel, payload) => {
            const win = getWindow();
            if (win && !win.isDestroyed()) {
                win.webContents.send(channel, payload);
            }
        };
        const worker = new node_worker_threads_1.Worker(workerScript, {
            workerData: {
                items,
                options,
                ffmpegPath: tools.ffmpegPath ?? undefined,
                ffprobePath: tools.ffprobePath ?? undefined,
                resourcesPath: process.resourcesPath,
            },
        });
        activeAudioWorker = worker;
        return await new Promise((resolve, reject) => {
            worker.on('message', (msg) => {
                if (msg.type === 'progress') {
                    sendToRenderer('audio-extract:progress', msg);
                }
                else if (msg.type === 'item-done') {
                    allowMediaPath(msg.result.outputPath);
                    logger_1.logger.info(`Extracted audio: ${msg.result.fileName} (${msg.result.format})`);
                    sendToRenderer('audio-extract:item-done', msg.result);
                }
                else if (msg.type === 'item-error') {
                    sendToRenderer('audio-extract:item-error', msg);
                }
                else if (msg.type === 'conflict') {
                    sendToRenderer('audio-extract:conflict', msg);
                }
                else if (msg.type === 'queue-done') {
                    sendToRenderer('audio-extract:queue-done', msg);
                    if (activeAudioWorker === worker)
                        activeAudioWorker = null;
                    resolve({ cancelled: msg.cancelled });
                }
            });
            worker.on('error', (err) => {
                logger_1.logger.error(`Audio extractor worker error: ${err.message}`);
                if (activeAudioWorker === worker)
                    activeAudioWorker = null;
                reject(err);
            });
            worker.on('exit', (code) => {
                if (activeAudioWorker === worker) {
                    activeAudioWorker = null;
                    if (code !== 0) {
                        reject(new Error(`Audio worker exited unexpectedly with code ${code}.`));
                    }
                    else {
                        resolve({ cancelled: false });
                    }
                }
            });
        });
    });
    electron_1.ipcMain.handle('audio-extract:cancel', async (_event, itemId) => {
        if (!activeAudioWorker)
            return;
        if (itemId) {
            activeAudioWorker.postMessage({ type: 'cancel-item', itemId });
        }
        else {
            activeAudioWorker.postMessage({ type: 'cancel-all' });
        }
    });
    electron_1.ipcMain.handle('audio-extract:resolve-conflict', async (_event, payload) => {
        if (activeAudioWorker) {
            activeAudioWorker.postMessage({
                type: 'conflict-decision',
                conflictId: payload.conflictId,
                decision: payload.decision,
                applyToAll: payload.applyToAll,
            });
        }
    });
    electron_1.ipcMain.handle('audio-extract:show-in-folder', async (_event, filePath) => {
        const resolved = node_path_1.default.resolve(filePath);
        if (!node_fs_1.default.existsSync(resolved)) {
            throw new Error(`File no longer exists: ${node_path_1.default.basename(resolved)}`);
        }
        electron_1.shell.showItemInFolder(resolved);
    });
    electron_1.ipcMain.handle('audio-extract:transcribe', async (_event, payload) => {
        return (0, audioTranscription_1.transcribeExtractedAudio)(payload);
    });
    electron_1.ipcMain.handle('audio-extract:save-srt', async (_event, payload) => {
        const win = getWindow();
        const base = payload.defaultName.replace(/\.[^.]+$/, '') || 'captions';
        const options = {
            title: 'Save SRT Captions',
            defaultPath: `${base}.srt`,
            filters: [{ name: 'SubRip Subtitles', extensions: ['srt'] }],
        };
        const result = win
            ? await electron_1.dialog.showSaveDialog(win, options)
            : await electron_1.dialog.showSaveDialog(options);
        if (result.canceled || !result.filePath)
            return null;
        const resolved = node_path_1.default.resolve(result.filePath);
        node_fs_1.default.writeFileSync(resolved, payload.srtContent, 'utf8');
        return resolved;
    });
    electron_1.ipcMain.handle('audio-extract:clean-audio', async (_event, payload) => {
        const cleaned = await (0, audioTranscription_1.cleanExtractedAudioFile)(payload);
        allowMediaPath(cleaned.outputPath);
        return cleaned;
    });
    // Swarm Rebuild (Cursor Agent Mode inside LLBS Cuts)
    electron_1.ipcMain.handle('swarm:get-status', async (_event, repoOverride) => {
        const savedRepo = (0, settings_1.loadSettings)().settings.swarm?.repoPath;
        return (0, swarmRebuild_1.getSwarmStatus)(repoOverride?.trim() || savedRepo);
    });
    electron_1.ipcMain.handle('swarm:choose-repo', async () => {
        const win = getWindow();
        const options = {
            title: 'Select LLBS Cuts Source Repository Folder',
            properties: ['openDirectory'],
        };
        const result = win
            ? await electron_1.dialog.showOpenDialog(win, options)
            : await electron_1.dialog.showOpenDialog(options);
        if (result.canceled || result.filePaths.length === 0)
            return null;
        const chosen = node_path_1.default.resolve(result.filePaths[0]);
        const st = (0, swarmRebuild_1.getSwarmStatus)(chosen);
        if (!st.validRepo) {
            throw new Error('Selected folder does not appear to be the llbs-cuts source repository (missing package.json / src / electron).');
        }
        const curSettings = (0, settings_1.loadSettings)().settings;
        (0, settings_1.saveSettings)({
            swarm: {
                ...curSettings.swarm,
                repoPath: chosen,
            },
        });
        return chosen;
    });
    electron_1.ipcMain.handle('swarm:run', async (_event, req) => {
        const win = getWindow();
        const swarmCfg = (0, settings_1.loadSettings)().settings.swarm;
        const merged = {
            ...req,
            repoPath: req.repoPath?.trim() || swarmCfg?.repoPath,
            provider: req.provider ?? swarmCfg?.provider ?? 'auto',
            apiKey: req.apiKey?.trim() || swarmCfg?.apiKey || '',
            model: req.model?.trim() || swarmCfg?.model || '',
            runTests: req.runTests ?? swarmCfg?.autoRunTests ?? true,
            rebuildApp: req.rebuildApp ?? swarmCfg?.autoRebuildApp ?? true,
            gitPush: req.gitPush ?? swarmCfg?.autoGitPush ?? false,
        };
        return (0, swarmRebuild_1.runSwarmRebuild)(merged, (ev) => {
            if (win && !win.isDestroyed())
                win.webContents.send('swarm:progress', ev);
        }, (ev) => {
            if (win && !win.isDestroyed())
                win.webContents.send('swarm:log', ev);
        });
    });
    electron_1.ipcMain.handle('swarm:cancel', async () => {
        (0, swarmRebuild_1.cancelActiveSwarmRun)();
    });
    electron_1.ipcMain.handle('swarm:rollback', async () => {
        return (0, swarmRebuild_1.rollbackLastSwarmRun)();
    });
    electron_1.ipcMain.handle('swarm:commit-push', async (_event, commitMessage) => {
        const win = getWindow();
        const savedRepo = (0, settings_1.loadSettings)().settings.swarm?.repoPath;
        const repoRoot = (0, swarmRebuild_1.resolveSwarmRepoRoot)(savedRepo);
        if (!repoRoot) {
            throw new Error('Could not locate LLBS Cuts source repository folder.');
        }
        return (0, swarmRebuild_1.commitAndPushSwarmRepo)(repoRoot, commitMessage || 'swarm: app update', (line, level) => {
            if (win && !win.isDestroyed()) {
                win.webContents.send('swarm:log', {
                    runId: 'git',
                    agent: 'Git',
                    level,
                    line,
                    timestamp: new Date().toLocaleTimeString(),
                });
            }
        });
    });
    electron_1.ipcMain.handle('swarm:relaunch', async () => {
        electron_1.app.relaunch();
        electron_1.app.exit(0);
    });
}
//# sourceMappingURL=ipc.js.map
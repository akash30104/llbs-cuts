import { app, BrowserWindow, dialog, ipcMain, protocol, shell } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { Worker } from 'node:worker_threads';
import {
  type AudioExtractItemInput,
  type AudioExtractOptions,
  expandDroppedPaths,
  resolveAudioTools,
  scanVideoFolder,
  SUPPORTED_AUDIO_SOURCE_EXTENSIONS,
} from './audioExtract';
import type { WorkerOutboundMessage } from './audioExtractorWorker';
import { cleanExtractedAudioFile, transcribeExtractedAudio } from './audioTranscription';
import { clearAutosave, readRestorableAutosave, writeAutosave } from './autosave';
import {
  type ExportController,
  type ExportOptions,
  type ProjectState,
  type ThumbnailController,
  getFfmpegPath,
  getFfprobePath,
  probeVideo,
  startFfmpegExport,
  startThumbnailStripGeneration,
} from './ffmpeg';
import { logger } from './logger';
import { killAllChildProcesses } from './processCleanup';
import type { Preset } from './presetSchema';
import {
  deletePreset,
  duplicatePreset,
  exportPresetToFile,
  getPresetAssetsDir,
  importPresetsFromFile,
  loadAllPresets,
  savePreset,
  touchPresetLastUsed,
} from './presets';
import { analyzeReferenceVideo, copyReferenceIntoPresetAssets } from './referenceAnalyzer';
import { loadSettings, resetSettings, saveSettings } from './settings';
import { type AppSettings, qualityToCrf } from './settingsSchema';
import {
  cancelActiveSwarmRun,
  commitAndPushSwarmRepo,
  getSwarmStatus,
  resolveSwarmRepoRoot,
  rollbackLastSwarmRun,
  runSwarmRebuild,
  type SwarmRebuildRequest,
} from './swarmRebuild';
import {
  copyReelToDestination,
  loadSkillsAndStyles,
  type RenderReelStyleRequest,
  startReelStyleRender,
} from './skillsAndRefs';
import type { McpWebSocketBridge } from './wsBridge';

const VIDEO_EXTENSIONS = ['mp4', 'mov', 'mkv', 'webm'];
const AUDIO_EXTRACT_VIDEO_EXTENSIONS = SUPPORTED_AUDIO_SOURCE_EXTENSIONS.map((e) => e.slice(1));
const allowedMediaPaths = new Set<string>();
let activeExport: ExportController | null = null;
let activeThumbs: ThumbnailController | null = null;
let activeReelRender: { cancel: () => void } | null = null;
let activeAudioWorker: Worker | null = null;

function getThumbCacheRoot(): string {
  return path.join(app.getPath('userData'), 'thumb-cache');
}

export function isExportActive(): boolean {
  return activeExport !== null;
}

export function cancelActiveExport(): void {
  activeExport?.cancel();
}

export function shutdownAllBackgroundWork(): void {
  try {
    activeExport?.cancel();
    activeExport = null;
  } catch {
    // ignore
  }
  try {
    activeThumbs?.cancel();
    activeThumbs = null;
  } catch {
    // ignore
  }
  try {
    activeReelRender?.cancel();
    activeReelRender = null;
  } catch {
    // ignore
  }
  try {
    if (activeAudioWorker) {
      activeAudioWorker.postMessage({ type: 'cancel-all' });
      void activeAudioWorker.terminate();
      activeAudioWorker = null;
    }
  } catch {
    // ignore
  }
  killAllChildProcesses();
}

const MIME_BY_EXT: Record<string, string> = {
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

export function allowMediaPath(filePath: string): string {
  const resolved = path.resolve(filePath);
  allowedMediaPaths.add(resolved);
  return resolved;
}

function isInsidePresetAssets(resolvedPath: string): boolean {
  const assetsRoot = path.resolve(getPresetAssetsDir());
  return resolvedPath.startsWith(assetsRoot + path.sep);
}

function isInsideAllowedCache(resolvedPath: string): boolean {
  const thumbRoot = path.resolve(getThumbCacheRoot());
  return isInsidePresetAssets(resolvedPath) || resolvedPath.startsWith(thumbRoot + path.sep);
}

export function registerMediaProtocol(): void {
  protocol.handle('media', async (request) => {
    try {
      const url = new URL(request.url);
      const requestedPath = url.searchParams.get('path');
      if (!requestedPath) {
        return new Response('Missing path parameter', { status: 400 });
      }

      const resolved = path.resolve(requestedPath);
      const allowed = allowedMediaPaths.has(resolved) || isInsideAllowedCache(resolved);
      if (!allowed || !fs.existsSync(resolved)) {
        return new Response('Forbidden or missing file', { status: 403 });
      }

      const stat = fs.statSync(resolved);
      const totalSize = stat.size;
      const ext = path.extname(resolved).toLowerCase();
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
        const nodeStream = fs.createReadStream(resolved, { start, end });
        const webStream = Readable.toWeb(nodeStream) as unknown as ReadableStream;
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

      const nodeStream = fs.createReadStream(resolved);
      const webStream = Readable.toWeb(nodeStream) as unknown as ReadableStream;
      return new Response(webStream, {
        status: 200,
        headers: {
          'Accept-Ranges': 'bytes',
          'Content-Length': String(totalSize),
          'Content-Type': contentType,
        },
      });
    } catch {
      return new Response('Failed to load media', { status: 500 });
    }
  });
}

export function registerIpcHandlers(
  getWindow: () => BrowserWindow | null,
  bridge?: McpWebSocketBridge
): void {
  ipcMain.handle('app:ping', async () => 'pong');
  ipcMain.handle('app:get-info', async () => ({
    name: app.getName(),
    version: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
  }));

  ipcMain.handle('app:open-external', async (_event, targetUrl: string) => {
    if (typeof targetUrl !== 'string') throw new Error('Invalid URL');
    const parsed = new URL(targetUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'mailto:') {
      throw new Error('Blocked unsafe external protocol.');
    }
    await shell.openExternal(targetUrl);
  });

  ipcMain.handle('mcp:get-config-info', async () => {
    const serverPath = app.isPackaged
      ? path.join(process.resourcesPath, 'dist-mcp', 'server.js')
      : path.resolve(app.getAppPath(), 'dist-mcp', 'server.js');
    const info = bridge?.getInfo() ?? { port: 0, connected: false };
    return {
      serverPath,
      port: info.port,
      connected: info.connected,
    };
  });

  ipcMain.handle('mcp:test-connection', async () => {
    if (!bridge) {
      return { ok: false, message: 'MCP bridge is not running.' };
    }
    return bridge.testConnection();
  });

  ipcMain.handle('dialog:open-video', async () => {
    const win = getWindow();
    const options: Electron.OpenDialogOptions = {
      title: 'Open Video',
      properties: ['openFile'],
      filters: [
        { name: 'Videos', extensions: VIDEO_EXTENSIONS },
        { name: 'All Files', extensions: ['*'] },
      ],
    };
    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options);

    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }
    return allowMediaPath(result.filePaths[0]);
  });

  ipcMain.handle('dialog:save-video', async (_event, defaultName?: string) => {
    const win = getWindow();
    const { settings } = loadSettings();
    const fileName = defaultName || 'edited.mp4';
    const initialPath =
      settings.defaultExportFolder && !path.isAbsolute(fileName)
        ? path.join(settings.defaultExportFolder, fileName)
        : fileName;
    const options: Electron.SaveDialogOptions = {
      title: 'Export Video',
      defaultPath: initialPath,
      filters: [{ name: 'MP4 Video', extensions: ['mp4'] }],
    };
    const result = win
      ? await dialog.showSaveDialog(win, options)
      : await dialog.showSaveDialog(options);

    if (result.canceled || !result.filePath) {
      return null;
    }
    return path.resolve(result.filePath);
  });

  ipcMain.handle('video:probe', async (_event, filePath: string) => {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      throw new Error('Invalid file path.');
    }
    const resolved = allowMediaPath(filePath);
    const meta = await probeVideo(resolved);
    logger.info(`Opened video: ${path.basename(resolved)} (${meta.width}x${meta.height}, ${meta.duration}s)`);
    return meta;
  });

  ipcMain.handle('video:thumbnails-start', async (_event, filePath: string, duration: number) => {
    activeThumbs?.cancel();
    const hash = crypto.createHash('sha1').update(`${filePath}:${duration}`).digest('hex').slice(0, 12);
    const outDir = path.join(getThumbCacheRoot(), hash);
    const ctrl = startThumbnailStripGeneration(filePath, duration, outDir, 8);
    activeThumbs = ctrl;
    const files = await ctrl.promise;
    if (activeThumbs === ctrl) activeThumbs = null;
    return files;
  });

  ipcMain.handle('video:thumbnails-cancel', async () => {
    activeThumbs?.cancel();
    activeThumbs = null;
  });

  ipcMain.handle(
    'video:export',
    async (
      _event,
      state: ProjectState,
      outputPath: string,
      extraAudioTracks?: ExportOptions['extraAudioTracks']
    ) => {
      if (activeExport) {
        throw new Error('An export is already in progress.');
      }
      const { settings } = loadSettings();
      const controller = startFfmpegExport(
        state,
        outputPath,
        (progress) => {
          const win = getWindow();
          if (win && !win.isDestroyed()) {
            win.webContents.send('video:export-progress', progress);
          }
        },
        {
          crf: qualityToCrf(settings.exportQuality),
          hardwareAcceleration: settings.hardwareAcceleration,
          ...(extraAudioTracks && extraAudioTracks.length > 0 ? { extraAudioTracks } : {}),
        }
      );
      activeExport = controller;
      try {
        await controller.promise;
      } finally {
        activeExport = null;
      }
    }
  );

  ipcMain.handle('video:export-cancel', async () => {
    if (activeExport) {
      logger.info('Export cancelled by user.');
      activeExport.cancel();
    }
  });

  // Settings & Logs IPC
  ipcMain.handle('settings:get', async () => loadSettings());

  ipcMain.handle('settings:update', async (_event, patch: Partial<AppSettings>) =>
    saveSettings(patch)
  );

  ipcMain.handle('settings:reset', async () => resetSettings());

  ipcMain.handle('settings:choose-export-folder', async () => {
    const win = getWindow();
    const options: Electron.OpenDialogOptions = {
      title: 'Choose Default Export Folder',
      properties: ['openDirectory', 'createDirectory'],
    };
    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return null;
    return path.resolve(result.filePaths[0]);
  });

  ipcMain.handle('logs:open-folder', async () => {
    const dir = logger.getLogsDir();
    fs.mkdirSync(dir, { recursive: true });
    await shell.openPath(dir);
  });

  ipcMain.handle('logs:write', async (_event, level: 'INFO' | 'WARN' | 'ERROR', msg: string) => {
    if (level === 'ERROR') logger.error(msg);
    else if (level === 'WARN') logger.warn(msg);
    else logger.info(msg);
  });

  ipcMain.handle('logs:recent', async () => logger.readRecentLogLines(100));

  ipcMain.handle('video:check-exists', async (_event, filePath: string) => {
    if (typeof filePath !== 'string' || !filePath) return false;
    return fs.existsSync(path.resolve(filePath));
  });

  ipcMain.handle(
    'autosave:write',
    async (
      _event,
      project: ProjectState,
      cropAspect: 'free' | '9:16' | '1:1' | '4:5' | '16:9'
    ) => {
      writeAutosave(project, cropAspect, false);
    }
  );

  ipcMain.handle('autosave:clear', async () => {
    clearAutosave();
  });

  ipcMain.handle('autosave:read-restorable', async () => {
    const data = readRestorableAutosave();
    if (data?.project.sourcePath) {
      allowMediaPath(data.project.sourcePath);
    }
    return data;
  });

  // Preset library IPC handlers
  ipcMain.handle('presets:load-all', async () => loadAllPresets());

  ipcMain.handle(
    'presets:save',
    async (_event, preset: Preset, keepReferenceCopy?: boolean) => {
      let toSave = preset;
      if (
        keepReferenceCopy &&
        preset.reference.videoPath &&
        fs.existsSync(preset.reference.videoPath) &&
        !isInsidePresetAssets(path.resolve(preset.reference.videoPath))
      ) {
        const copied = copyReferenceIntoPresetAssets(preset.id, preset.reference.videoPath);
        toSave = {
          ...preset,
          reference: {
            ...preset.reference,
            videoPath: copied,
          },
        };
      }
      return savePreset(toSave);
    }
  );

  ipcMain.handle('presets:touch-used', async (_event, presetId: string) =>
    touchPresetLastUsed(presetId)
  );

  ipcMain.handle('presets:duplicate', async (_event, presetId: string) =>
    duplicatePreset(presetId)
  );

  ipcMain.handle('presets:delete', async (_event, presetId: string) => {
    deletePreset(presetId);
  });

  ipcMain.handle('presets:export-dialog', async (_event, preset: Preset) => {
    const win = getWindow();
    const safeName = preset.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'preset';
    const options: Electron.SaveDialogOptions = {
      title: 'Export Preset',
      defaultPath: `${safeName}.json`,
      filters: [{ name: 'Preset JSON', extensions: ['json'] }],
    };
    const result = win
      ? await dialog.showSaveDialog(win, options)
      : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return null;
    exportPresetToFile(preset.id, result.filePath);
    return path.resolve(result.filePath);
  });

  ipcMain.handle('presets:import-dialog', async () => {
    const win = getWindow();
    const options: Electron.OpenDialogOptions = {
      title: 'Import Preset or Preset Pack',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Preset JSON', extensions: ['json'] }],
    };
    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) {
      return { imported: [], warnings: [] };
    }
    const allImported: Preset[] = [];
    const allWarnings: string[] = [];
    for (const filePath of result.filePaths) {
      const res = importPresetsFromFile(filePath);
      allImported.push(...res.imported);
      allWarnings.push(...res.warnings);
    }
    return { imported: allImported, warnings: allWarnings };
  });

  ipcMain.handle('presets:analyze-reference', async (_event, videoPath: string) => {
    if (typeof videoPath !== 'string' || !videoPath.trim()) {
      throw new Error('Reference video path is required.');
    }
    return analyzeReferenceVideo(videoPath, (progress) => {
      const win = getWindow();
      if (win && !win.isDestroyed()) {
        win.webContents.send('presets:analyze-progress', progress);
      }
    });
  });

  // Installed Skills & Reel Editor Style References
  ipcMain.handle('skills:load-all', async () => loadSkillsAndStyles());

  ipcMain.handle('skills:render-style', async (_event, req: RenderReelStyleRequest) => {
    if (activeReelRender) {
      throw new Error('A reel style render is already in progress.');
    }
    const ctrl = startReelStyleRender(
      req,
      (progress) => {
        const win = getWindow();
        if (win && !win.isDestroyed()) {
          win.webContents.send('skills:render-progress', progress);
        }
      },
      (reel) => {
        allowMediaPath(reel.outputPath);
        const win = getWindow();
        if (win && !win.isDestroyed()) {
          win.webContents.send('skills:reel-generated', reel);
        }
      }
    );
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
    } finally {
      activeReelRender = null;
    }
  });

  ipcMain.handle('skills:render-cancel', async () => {
    activeReelRender?.cancel();
  });

  ipcMain.handle(
    'skills:download-reel',
    async (_event, sourcePath: string, suggestedName?: string): Promise<string | null> => {
      const win = getWindow();
      const defaultPath = suggestedName || path.basename(sourcePath) || 'reel.mp4';
      const options: Electron.SaveDialogOptions = {
        title: 'Save Generated Reel',
        defaultPath,
        filters: [{ name: 'MP4 Video', extensions: ['mp4'] }],
      };
      const result = win
        ? await dialog.showSaveDialog(win, options)
        : await dialog.showSaveDialog(options);
      if (result.canceled || !result.filePath) {
        return null;
      }
      await copyReelToDestination(sourcePath, result.filePath);
      return result.filePath;
    }
  );

  // Video to Audio Extract IPC handlers
  ipcMain.handle('audio-extract:check-tools', async () => {
    return resolveAudioTools({
      ffmpegPath: getFfmpegPath(),
      ffprobePath: getFfprobePath(),
      resourcesPath: process.resourcesPath,
    });
  });

  ipcMain.handle('audio-extract:pick-files', async () => {
    const win = getWindow();
    const options: Electron.OpenDialogOptions = {
      title: 'Select Video File(s) for Audio Extraction',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Videos', extensions: AUDIO_EXTRACT_VIDEO_EXTENSIONS },
        { name: 'All Files', extensions: ['*'] },
      ],
    };
    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return [];
    return result.filePaths.map((p) => path.resolve(p));
  });

  ipcMain.handle('audio-extract:pick-folder', async () => {
    const win = getWindow();
    const options: Electron.OpenDialogOptions = {
      title: 'Select Folder of Videos (Batch)',
      properties: ['openDirectory'],
    };
    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) {
      return { folderPath: null, files: [] as string[] };
    }
    const folderPath = path.resolve(result.filePaths[0]);
    return {
      folderPath,
      files: scanVideoFolder(folderPath, true),
    };
  });

  ipcMain.handle('audio-extract:scan-paths', async (_event, rawPaths: string[]) => {
    return expandDroppedPaths(Array.isArray(rawPaths) ? rawPaths : []);
  });

  ipcMain.handle('audio-extract:choose-output-folder', async () => {
    const win = getWindow();
    const options: Electron.OpenDialogOptions = {
      title: 'Choose Audio Output Folder',
      properties: ['openDirectory', 'createDirectory'],
    };
    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return null;
    return path.resolve(result.filePaths[0]);
  });

  ipcMain.handle(
    'audio-extract:start',
    async (_event, items: AudioExtractItemInput[], options: AudioExtractOptions) => {
      if (activeAudioWorker) {
        throw new Error('An audio extraction queue is already running.');
      }
      if (!Array.isArray(items) || items.length === 0) {
        throw new Error('Add at least one video or link before converting.');
      }

      const tools = resolveAudioTools({
        ffmpegPath: getFfmpegPath(),
        ffprobePath: getFfprobePath(),
        resourcesPath: process.resourcesPath,
      });

      const rawWorker = path.join(__dirname, 'audioExtractorWorker.js');
      const unpackedWorker = rawWorker.replace(/app\.asar([\\/])/i, 'app.asar.unpacked$1');
      const workerScript = fs.existsSync(unpackedWorker) ? unpackedWorker : rawWorker;
      if (!fs.existsSync(workerScript)) {
        throw new Error(`Audio worker bundle not found: ${workerScript}`);
      }

      const sendToRenderer = (channel: string, payload: unknown) => {
        const win = getWindow();
        if (win && !win.isDestroyed()) {
          win.webContents.send(channel, payload);
        }
      };

      const worker = new Worker(workerScript, {
        workerData: {
          items,
          options,
          ffmpegPath: tools.ffmpegPath ?? undefined,
          ffprobePath: tools.ffprobePath ?? undefined,
          resourcesPath: process.resourcesPath,
        },
      });
      activeAudioWorker = worker;

      return await new Promise<{ cancelled: boolean }>((resolve, reject) => {
        worker.on('message', (msg: WorkerOutboundMessage) => {
          if (msg.type === 'progress') {
            sendToRenderer('audio-extract:progress', msg);
          } else if (msg.type === 'item-done') {
            allowMediaPath(msg.result.outputPath);
            logger.info(`Extracted audio: ${msg.result.fileName} (${msg.result.format})`);
            sendToRenderer('audio-extract:item-done', msg.result);
          } else if (msg.type === 'item-error') {
            sendToRenderer('audio-extract:item-error', msg);
          } else if (msg.type === 'conflict') {
            sendToRenderer('audio-extract:conflict', msg);
          } else if (msg.type === 'queue-done') {
            sendToRenderer('audio-extract:queue-done', msg);
            if (activeAudioWorker === worker) activeAudioWorker = null;
            resolve({ cancelled: msg.cancelled });
          }
        });

        worker.on('error', (err) => {
          logger.error(`Audio extractor worker error: ${err.message}`);
          if (activeAudioWorker === worker) activeAudioWorker = null;
          reject(err);
        });

        worker.on('exit', (code) => {
          if (activeAudioWorker === worker) {
            activeAudioWorker = null;
            if (code !== 0) {
              reject(new Error(`Audio worker exited unexpectedly with code ${code}.`));
            } else {
              resolve({ cancelled: false });
            }
          }
        });
      });
    }
  );

  ipcMain.handle('audio-extract:cancel', async (_event, itemId?: string) => {
    if (!activeAudioWorker) return;
    if (itemId) {
      activeAudioWorker.postMessage({ type: 'cancel-item', itemId });
    } else {
      activeAudioWorker.postMessage({ type: 'cancel-all' });
    }
  });

  ipcMain.handle(
    'audio-extract:resolve-conflict',
    async (
      _event,
      payload: { conflictId: string; decision: 'overwrite' | 'rename' | 'skip'; applyToAll?: boolean }
    ) => {
      if (activeAudioWorker) {
        activeAudioWorker.postMessage({
          type: 'conflict-decision',
          conflictId: payload.conflictId,
          decision: payload.decision,
          applyToAll: payload.applyToAll,
        });
      }
    }
  );

  ipcMain.handle('audio-extract:show-in-folder', async (_event, filePath: string) => {
    const resolved = path.resolve(filePath);
    if (!fs.existsSync(resolved)) {
      throw new Error(`File no longer exists: ${path.basename(resolved)}`);
    }
    shell.showItemInFolder(resolved);
  });

  ipcMain.handle(
    'audio-extract:transcribe',
    async (
      _event,
      payload: { audioPath: string; whisperModel?: string; sourceVideoPath?: string | null }
    ) => {
      return transcribeExtractedAudio(payload);
    }
  );

  ipcMain.handle(
    'audio-extract:save-srt',
    async (_event, payload: { defaultName: string; srtContent: string }) => {
      const win = getWindow();
      const base = payload.defaultName.replace(/\.[^.]+$/, '') || 'captions';
      const options: Electron.SaveDialogOptions = {
        title: 'Save SRT Captions',
        defaultPath: `${base}.srt`,
        filters: [{ name: 'SubRip Subtitles', extensions: ['srt'] }],
      };
      const result = win
        ? await dialog.showSaveDialog(win, options)
        : await dialog.showSaveDialog(options);
      if (result.canceled || !result.filePath) return null;
      const resolved = path.resolve(result.filePath);
      fs.writeFileSync(resolved, payload.srtContent, 'utf8');
      return resolved;
    }
  );

  ipcMain.handle(
    'audio-extract:clean-audio',
    async (_event, payload: { audioPath: string; outputDir?: string; useDemucs?: boolean }) => {
      const cleaned = await cleanExtractedAudioFile(payload);
      allowMediaPath(cleaned.outputPath);
      return cleaned;
    }
  );

  // Swarm Rebuild (Cursor Agent Mode inside LLBS Cuts)
  ipcMain.handle('swarm:get-status', async (_event, repoOverride?: string) => {
    const savedRepo = loadSettings().settings.swarm?.repoPath;
    return getSwarmStatus(repoOverride?.trim() || savedRepo);
  });

  ipcMain.handle('swarm:choose-repo', async () => {
    const win = getWindow();
    const options: Electron.OpenDialogOptions = {
      title: 'Select LLBS Cuts Source Repository Folder',
      properties: ['openDirectory'],
    };
    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return null;
    const chosen = path.resolve(result.filePaths[0]);
    const st = getSwarmStatus(chosen);
    if (!st.validRepo) {
      throw new Error('Selected folder does not appear to be the llbs-cuts source repository (missing package.json / src / electron).');
    }
    const curSettings = loadSettings().settings;
    saveSettings({
      swarm: {
        ...curSettings.swarm,
        repoPath: chosen,
      },
    });
    return chosen;
  });

  ipcMain.handle('swarm:run', async (_event, req: SwarmRebuildRequest) => {
    const win = getWindow();
    const swarmCfg = loadSettings().settings.swarm;
    const merged: SwarmRebuildRequest = {
      ...req,
      repoPath: req.repoPath?.trim() || swarmCfg?.repoPath,
      provider: req.provider ?? swarmCfg?.provider ?? 'auto',
      apiKey: req.apiKey?.trim() || swarmCfg?.apiKey || '',
      model: req.model?.trim() || swarmCfg?.model || '',
      runTests: req.runTests ?? swarmCfg?.autoRunTests ?? true,
      rebuildApp: req.rebuildApp ?? swarmCfg?.autoRebuildApp ?? true,
      gitPush: req.gitPush ?? swarmCfg?.autoGitPush ?? false,
    };
    return runSwarmRebuild(
      merged,
      (ev) => {
        if (win && !win.isDestroyed()) win.webContents.send('swarm:progress', ev);
      },
      (ev) => {
        if (win && !win.isDestroyed()) win.webContents.send('swarm:log', ev);
      }
    );
  });

  ipcMain.handle('swarm:cancel', async () => {
    cancelActiveSwarmRun();
  });

  ipcMain.handle('swarm:rollback', async () => {
    return rollbackLastSwarmRun();
  });

  ipcMain.handle('swarm:commit-push', async (_event, commitMessage?: string) => {
    const win = getWindow();
    const savedRepo = loadSettings().settings.swarm?.repoPath;
    const repoRoot = resolveSwarmRepoRoot(savedRepo);
    if (!repoRoot) {
      throw new Error('Could not locate LLBS Cuts source repository folder.');
    }
    return commitAndPushSwarmRepo(repoRoot, commitMessage || 'swarm: app update', (line, level) => {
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

  ipcMain.handle('swarm:relaunch', async () => {
    app.relaunch();
    app.exit(0);
  });
}

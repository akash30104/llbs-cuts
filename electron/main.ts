import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { app, BrowserWindow, dialog, protocol } from 'electron';
import { markAutosaveCleanExit } from './autosave';
import { getFfmpegPath, getFfprobePath } from './ffmpeg';
import {
  cancelActiveExport,
  isExportActive,
  registerIpcHandlers,
  registerMediaProtocol,
  shutdownAllBackgroundWork,
} from './ipc';
import { getPrimaryLogFile, logger } from './logger';
import { buildAppMenu } from './menu';
import { migrateLegacyUserData } from './migration';
import { loadSettings } from './settings';
import { getBridgeInfoFilePath, McpWebSocketBridge } from './wsBridge';

app.setName('LLBS Cuts');
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=512');
app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
    },
  },
]);

let mainWindow: BrowserWindow | null = null;
let bridge: McpWebSocketBridge | null = null;
let isQuitting = false;

function showOrFocusMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  if (!mainWindow.isVisible()) {
    mainWindow.show();
  }
  mainWindow.focus();
}

function isExistingInstanceResponsive(): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const bridgeFile = getBridgeInfoFilePath();
      if (!fs.existsSync(bridgeFile)) {
        resolve(false);
        return;
      }
      const parsed = JSON.parse(fs.readFileSync(bridgeFile, 'utf8')) as { port?: number; pid?: number };
      if (typeof parsed.port !== 'number' || parsed.port <= 0) {
        resolve(false);
        return;
      }
      const socket = net.createConnection({ host: '127.0.0.1', port: parsed.port });
      const timer = setTimeout(() => {
        socket.destroy();
        resolve(false);
      }, 1200);
      socket.once('connect', () => {
        clearTimeout(timer);
        socket.destroy();
        resolve(true);
      });
      socket.once('error', () => {
        clearTimeout(timer);
        resolve(false);
      });
    } catch {
      resolve(false);
    }
  });
}

function forceKillStuckInstances(): void {
  if (process.platform === 'win32') {
    const exeName = path.basename(process.execPath);
    for (const cmdArgs of [
      ['/F', '/IM', 'ffmpeg.exe', '/T'],
      ['/F', '/IM', 'ffprobe.exe', '/T'],
      ['/F', '/FI', `PID ne ${process.pid}`, '/IM', exeName, '/T'],
    ]) {
      try {
        execFileSync('taskkill', cmdArgs, { stdio: 'ignore', timeout: 4000 });
      } catch {
        // ignore if none running
      }
    }
  } else {
    try {
      const bridgeFile = getBridgeInfoFilePath();
      if (fs.existsSync(bridgeFile)) {
        const parsed = JSON.parse(fs.readFileSync(bridgeFile, 'utf8')) as { pid?: number };
        if (typeof parsed.pid === 'number' && parsed.pid !== process.pid) {
          process.kill(parsed.pid, 'SIGKILL');
        }
      }
    } catch {
      // ignore
    }
  }
}

function runStartupHealthCheck(): string | null {
  const preloadPath = path.join(__dirname, 'preload.js');
  if (!fs.existsSync(preloadPath)) {
    return `Required preload script is missing:\n${preloadPath}`;
  }

  if (!process.env.VITE_DEV_SERVER_URL) {
    const indexPath = path.join(__dirname, '../dist/index.html');
    if (!fs.existsSync(indexPath)) {
      return `Application UI bundle is missing:\n${indexPath}\n\nPlease reinstall or run "npm run compile".`;
    }
  }

  const ffmpegBin = getFfmpegPath();
  if (!fs.existsSync(ffmpegBin)) {
    return `FFmpeg binary is missing:\n${ffmpegBin}`;
  }
  try {
    execFileSync(ffmpegBin, ['-version'], { stdio: 'ignore', timeout: 5000 });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    return `FFmpeg could not be executed (it may be blocked by antivirus or permissions):\n${ffmpegBin}\n\n${detail}`;
  }

  const ffprobeBin = getFfprobePath();
  if (!fs.existsSync(ffprobeBin)) {
    return `FFprobe binary is missing:\n${ffprobeBin}`;
  }

  return null;
}

function performCleanShutdown(): void {
  if (isQuitting) return;
  isQuitting = true;
  logger.info('Performing clean shutdown (closing bridge, background tasks, and child processes)...');
  markAutosaveCleanExit();
  shutdownAllBackgroundWork();
  bridge?.stop();
  bridge = null;
}

function resolveAppIconPath(): string | undefined {
  const candidates = [
    path.join(process.resourcesPath || '', 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    path.resolve(__dirname, '..', 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    path.resolve(process.cwd(), 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    path.resolve(__dirname, '..', 'build', 'icon.png'),
  ];
  return candidates.find((p) => p && fs.existsSync(p));
}

function createWindow(): void {
  const appIcon = resolveAppIconPath();
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1000,
    minHeight: 680,
    backgroundColor: '#09090b',
    title: 'LLBS Cuts',
    ...(appIcon ? { icon: appIcon } : {}),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  if (appIcon && process.platform === 'win32') {
    try {
      mainWindow.setIcon(appIcon);
    } catch {
      // ignore
    }
  }

  mainWindow.once('ready-to-show', () => {
    logger.info('Main window ready to show.');
    mainWindow?.show();
    mainWindow?.focus();
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    const msg = `Renderer failed to load (${errorCode}: ${errorDescription}) at ${validatedURL}`;
    logger.error(msg);
    dialog.showErrorBox(
      'LLBS Cuts Failed to Load',
      `${msg}\n\nLog file: ${getPrimaryLogFile()}`
    );
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    const msg = `Renderer process exited unexpectedly (${details.reason}, exitCode=${details.exitCode}).`;
    logger.error(msg);
    if (!isQuitting) {
      const choice = dialog.showMessageBoxSync({
        type: 'error',
        buttons: ['Reload Window', 'Close'],
        defaultId: 0,
        cancelId: 1,
        title: 'LLBS Cuts Window Crashed',
        message: details.reason === 'oom' ? 'LLBS Cuts ran out of memory (OOM).' : 'LLBS Cuts window crashed.',
        detail: `${msg}\n\nTip: Free up disk space on C: or close other apps before rendering 4K/2K videos.\nLog file: ${getPrimaryLogFile()}`,
      });
      if (choice === 0) {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.reload();
        } else {
          createWindow();
        }
      } else {
        performCleanShutdown();
        app.quit();
      }
    }
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    mainWindow.loadURL(devServerUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('close', (e) => {
    if (!isExportActive() || !mainWindow || isQuitting) return;
    e.preventDefault();
    const choice = dialog.showMessageBoxSync(mainWindow, {
      type: 'warning',
      buttons: ['Keep Exporting', 'Cancel Export & Quit'],
      defaultId: 0,
      cancelId: 0,
      title: 'Export in Progress',
      message: 'An export is currently running.',
      detail: 'Closing the app now will cancel the export and remove the partial file.',
    });
    if (choice === 1) {
      cancelActiveExport();
      mainWindow.destroy();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

process.on('uncaughtException', (err) => {
  logger.error(`Uncaught exception: ${err.stack || err.message}`);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('app:error', {
      title: 'Unexpected Application Error',
      message: err.message || 'An unexpected error occurred in the main process.',
      details: err.stack,
    });
  } else {
    dialog.showErrorBox(
      'LLBS Cuts Error',
      `${err.message || String(err)}\n\nLog file: ${getPrimaryLogFile()}`
    );
  }
});

process.on('unhandledRejection', (reason) => {
  const msg = reason instanceof Error ? reason.message : String(reason);
  const stack = reason instanceof Error ? reason.stack : undefined;
  logger.error(`Unhandled rejection: ${stack || msg}`);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('app:error', {
      title: 'Unhandled Background Error',
      message: msg,
      details: stack,
    });
  }
});

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  logger.warn('Second instance detected while another instance holds the single-instance lock.');
  app.whenReady().then(async () => {
    const alive = await isExistingInstanceResponsive();
    if (alive) {
      logger.info('Existing instance is responsive; handed off focus and exiting second instance.');
      app.exit(0);
      return;
    }

    logger.warn('Existing LLBS Cuts instance appears stuck or hidden without responding.');
    const choice = dialog.showMessageBoxSync({
      type: 'warning',
      buttons: ['Force Restart', 'Cancel'],
      defaultId: 0,
      cancelId: 1,
      title: 'LLBS Cuts Already Running',
      message: 'An older LLBS Cuts process is still running in the background and not responding.',
      detail: 'Click "Force Restart" to close the stuck background process and open a fresh LLBS Cuts window.',
    });

    if (choice === 0) {
      forceKillStuckInstances();
      app.relaunch();
    }
    app.exit(0);
  });
} else {
  app.on('second-instance', () => {
    logger.info('second-instance event received; showing/focusing main window.');
    showOrFocusMainWindow();
  });

  app.whenReady().then(async () => {
    try {
      const legacyDir = path.join(app.getPath('appData'), 'CutCraft');
      const migrated = migrateLegacyUserData(legacyDir, app.getPath('userData'));
      logger.info(`LLBS Cuts v${app.getVersion()} starting on ${process.platform}/${process.arch} (pid=${process.pid})`);
      if (migrated) {
        logger.info('Migrated user settings, presets, and autosave from legacy CutCraft folder.');
      }

      const healthError = runStartupHealthCheck();
      if (healthError) {
        logger.error(`Startup health check failed: ${healthError}`);
        dialog.showErrorBox(
          'LLBS Cuts Startup Error',
          `${healthError}\n\nLog file: ${getPrimaryLogFile()}`
        );
        app.exit(1);
        return;
      }

      loadSettings();
      registerMediaProtocol();
      bridge = new McpWebSocketBridge(() => mainWindow);
      await bridge.start();
      logger.info(`MCP WebSocket bridge listening on port ${bridge.getInfo().port}`);
      registerIpcHandlers(() => mainWindow, bridge);
      buildAppMenu(() => mainWindow);
      createWindow();

      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
          createWindow();
        } else {
          showOrFocusMainWindow();
        }
      });
    } catch (err) {
      const msg = err instanceof Error ? err.stack || err.message : String(err);
      logger.error(`Fatal startup error: ${msg}`);
      dialog.showErrorBox(
        'LLBS Cuts Startup Error',
        `LLBS Cuts failed to start:\n\n${err instanceof Error ? err.message : String(err)}\n\nLog file: ${getPrimaryLogFile()}`
      );
      performCleanShutdown();
      app.exit(1);
    }
  });
}

app.on('before-quit', () => {
  performCleanShutdown();
});

app.on('will-quit', () => {
  performCleanShutdown();
  logger.info('LLBS Cuts exited cleanly.');
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    performCleanShutdown();
    app.quit();
  }
});

import { app, BrowserWindow, dialog, protocol } from 'electron';
import path from 'node:path';
import { markAutosaveCleanExit } from './autosave';
import { cancelActiveExport, isExportActive, registerIpcHandlers, registerMediaProtocol } from './ipc';
import { logger } from './logger';
import { buildAppMenu } from './menu';
import { migrateLegacyUserData } from './migration';
import { loadSettings } from './settings';
import { McpWebSocketBridge } from './wsBridge';

app.setName('LLBS Cuts');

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

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1000,
    minHeight: 680,
    backgroundColor: '#09090b',
    title: 'LLBS Cuts',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    mainWindow.loadURL(devServerUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('close', (e) => {
    if (!isExportActive() || !mainWindow) return;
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
    dialog.showErrorBox('LLBS Cuts Error', err.message || String(err));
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

app.whenReady().then(async () => {
  const legacyDir = path.join(app.getPath('appData'), 'CutCraft');
  const migrated = migrateLegacyUserData(legacyDir, app.getPath('userData'));
  logger.info(`LLBS Cuts v${app.getVersion()} starting on ${process.platform}/${process.arch}`);
  if (migrated) {
    logger.info('Migrated user settings, presets, and autosave from legacy CutCraft folder.');
  }
  loadSettings();
  registerMediaProtocol();
  bridge = new McpWebSocketBridge(() => mainWindow);
  await bridge.start();
  registerIpcHandlers(() => mainWindow, bridge);
  buildAppMenu(() => mainWindow);
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('before-quit', () => {
  markAutosaveCleanExit();
});

app.on('will-quit', () => {
  bridge?.stop();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

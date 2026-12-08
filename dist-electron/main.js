"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_child_process_1 = require("node:child_process");
const node_fs_1 = __importDefault(require("node:fs"));
const node_net_1 = __importDefault(require("node:net"));
const node_path_1 = __importDefault(require("node:path"));
const electron_1 = require("electron");
const autosave_1 = require("./autosave");
const ffmpeg_1 = require("./ffmpeg");
const ipc_1 = require("./ipc");
const logger_1 = require("./logger");
const menu_1 = require("./menu");
const migration_1 = require("./migration");
const settings_1 = require("./settings");
const wsBridge_1 = require("./wsBridge");
electron_1.app.setName('LLBS Cuts');
electron_1.app.commandLine.appendSwitch('js-flags', '--max-old-space-size=512');
electron_1.app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
electron_1.protocol.registerSchemesAsPrivileged([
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
let mainWindow = null;
let bridge = null;
let isQuitting = false;
function showOrFocusMainWindow() {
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
function isExistingInstanceResponsive() {
    return new Promise((resolve) => {
        try {
            const bridgeFile = (0, wsBridge_1.getBridgeInfoFilePath)();
            if (!node_fs_1.default.existsSync(bridgeFile)) {
                resolve(false);
                return;
            }
            const parsed = JSON.parse(node_fs_1.default.readFileSync(bridgeFile, 'utf8'));
            if (typeof parsed.port !== 'number' || parsed.port <= 0) {
                resolve(false);
                return;
            }
            const socket = node_net_1.default.createConnection({ host: '127.0.0.1', port: parsed.port });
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
        }
        catch {
            resolve(false);
        }
    });
}
function forceKillStuckInstances() {
    if (process.platform === 'win32') {
        const exeName = node_path_1.default.basename(process.execPath);
        for (const cmdArgs of [
            ['/F', '/IM', 'ffmpeg.exe', '/T'],
            ['/F', '/IM', 'ffprobe.exe', '/T'],
            ['/F', '/FI', `PID ne ${process.pid}`, '/IM', exeName, '/T'],
        ]) {
            try {
                (0, node_child_process_1.execFileSync)('taskkill', cmdArgs, { stdio: 'ignore', timeout: 4000 });
            }
            catch {
                // ignore if none running
            }
        }
    }
    else {
        try {
            const bridgeFile = (0, wsBridge_1.getBridgeInfoFilePath)();
            if (node_fs_1.default.existsSync(bridgeFile)) {
                const parsed = JSON.parse(node_fs_1.default.readFileSync(bridgeFile, 'utf8'));
                if (typeof parsed.pid === 'number' && parsed.pid !== process.pid) {
                    process.kill(parsed.pid, 'SIGKILL');
                }
            }
        }
        catch {
            // ignore
        }
    }
}
function runStartupHealthCheck() {
    const preloadPath = node_path_1.default.join(__dirname, 'preload.js');
    if (!node_fs_1.default.existsSync(preloadPath)) {
        return `Required preload script is missing:\n${preloadPath}`;
    }
    if (!process.env.VITE_DEV_SERVER_URL) {
        const indexPath = node_path_1.default.join(__dirname, '../dist/index.html');
        if (!node_fs_1.default.existsSync(indexPath)) {
            return `Application UI bundle is missing:\n${indexPath}\n\nPlease reinstall or run "npm run compile".`;
        }
    }
    const ffmpegBin = (0, ffmpeg_1.getFfmpegPath)();
    if (!node_fs_1.default.existsSync(ffmpegBin)) {
        return `FFmpeg binary is missing:\n${ffmpegBin}`;
    }
    try {
        (0, node_child_process_1.execFileSync)(ffmpegBin, ['-version'], { stdio: 'ignore', timeout: 5000 });
    }
    catch (err) {
        const detail = err instanceof Error ? err.message : String(err);
        return `FFmpeg could not be executed (it may be blocked by antivirus or permissions):\n${ffmpegBin}\n\n${detail}`;
    }
    const ffprobeBin = (0, ffmpeg_1.getFfprobePath)();
    if (!node_fs_1.default.existsSync(ffprobeBin)) {
        return `FFprobe binary is missing:\n${ffprobeBin}`;
    }
    return null;
}
function performCleanShutdown() {
    if (isQuitting)
        return;
    isQuitting = true;
    logger_1.logger.info('Performing clean shutdown (closing bridge, background tasks, and child processes)...');
    (0, autosave_1.markAutosaveCleanExit)();
    (0, ipc_1.shutdownAllBackgroundWork)();
    bridge?.stop();
    bridge = null;
}
function resolveAppIconPath() {
    const candidates = [
        node_path_1.default.join(process.resourcesPath || '', 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
        node_path_1.default.resolve(__dirname, '..', 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
        node_path_1.default.resolve(process.cwd(), 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
        node_path_1.default.resolve(__dirname, '..', 'build', 'icon.png'),
    ];
    return candidates.find((p) => p && node_fs_1.default.existsSync(p));
}
function createWindow() {
    const appIcon = resolveAppIconPath();
    mainWindow = new electron_1.BrowserWindow({
        width: 1360,
        height: 860,
        minWidth: 1000,
        minHeight: 680,
        backgroundColor: '#09090b',
        title: 'LLBS Cuts',
        ...(appIcon ? { icon: appIcon } : {}),
        show: false,
        webPreferences: {
            preload: node_path_1.default.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            backgroundThrottling: false,
        },
    });
    if (appIcon && process.platform === 'win32') {
        try {
            mainWindow.setIcon(appIcon);
        }
        catch {
            // ignore
        }
    }
    mainWindow.once('ready-to-show', () => {
        logger_1.logger.info('Main window ready to show.');
        mainWindow?.show();
        mainWindow?.focus();
    });
    mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
        const msg = `Renderer failed to load (${errorCode}: ${errorDescription}) at ${validatedURL}`;
        logger_1.logger.error(msg);
        electron_1.dialog.showErrorBox('LLBS Cuts Failed to Load', `${msg}\n\nLog file: ${(0, logger_1.getPrimaryLogFile)()}`);
    });
    mainWindow.webContents.on('render-process-gone', (_event, details) => {
        const msg = `Renderer process exited unexpectedly (${details.reason}, exitCode=${details.exitCode}).`;
        logger_1.logger.error(msg);
        if (!isQuitting) {
            const choice = electron_1.dialog.showMessageBoxSync({
                type: 'error',
                buttons: ['Reload Window', 'Close'],
                defaultId: 0,
                cancelId: 1,
                title: 'LLBS Cuts Window Crashed',
                message: details.reason === 'oom' ? 'LLBS Cuts ran out of memory (OOM).' : 'LLBS Cuts window crashed.',
                detail: `${msg}\n\nTip: Free up disk space on C: or close other apps before rendering 4K/2K videos.\nLog file: ${(0, logger_1.getPrimaryLogFile)()}`,
            });
            if (choice === 0) {
                if (mainWindow && !mainWindow.isDestroyed()) {
                    mainWindow.reload();
                }
                else {
                    createWindow();
                }
            }
            else {
                performCleanShutdown();
                electron_1.app.quit();
            }
        }
    });
    const devServerUrl = process.env.VITE_DEV_SERVER_URL;
    if (devServerUrl) {
        mainWindow.loadURL(devServerUrl);
    }
    else {
        mainWindow.loadFile(node_path_1.default.join(__dirname, '../dist/index.html'));
    }
    mainWindow.on('close', (e) => {
        if (!(0, ipc_1.isExportActive)() || !mainWindow || isQuitting)
            return;
        e.preventDefault();
        const choice = electron_1.dialog.showMessageBoxSync(mainWindow, {
            type: 'warning',
            buttons: ['Keep Exporting', 'Cancel Export & Quit'],
            defaultId: 0,
            cancelId: 0,
            title: 'Export in Progress',
            message: 'An export is currently running.',
            detail: 'Closing the app now will cancel the export and remove the partial file.',
        });
        if (choice === 1) {
            (0, ipc_1.cancelActiveExport)();
            mainWindow.destroy();
        }
    });
    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}
process.on('uncaughtException', (err) => {
    logger_1.logger.error(`Uncaught exception: ${err.stack || err.message}`);
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('app:error', {
            title: 'Unexpected Application Error',
            message: err.message || 'An unexpected error occurred in the main process.',
            details: err.stack,
        });
    }
    else {
        electron_1.dialog.showErrorBox('LLBS Cuts Error', `${err.message || String(err)}\n\nLog file: ${(0, logger_1.getPrimaryLogFile)()}`);
    }
});
process.on('unhandledRejection', (reason) => {
    const msg = reason instanceof Error ? reason.message : String(reason);
    const stack = reason instanceof Error ? reason.stack : undefined;
    logger_1.logger.error(`Unhandled rejection: ${stack || msg}`);
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('app:error', {
            title: 'Unhandled Background Error',
            message: msg,
            details: stack,
        });
    }
});
const gotSingleInstanceLock = electron_1.app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
    logger_1.logger.warn('Second instance detected while another instance holds the single-instance lock.');
    electron_1.app.whenReady().then(async () => {
        const alive = await isExistingInstanceResponsive();
        if (alive) {
            logger_1.logger.info('Existing instance is responsive; handed off focus and exiting second instance.');
            electron_1.app.exit(0);
            return;
        }
        logger_1.logger.warn('Existing LLBS Cuts instance appears stuck or hidden without responding.');
        const choice = electron_1.dialog.showMessageBoxSync({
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
            electron_1.app.relaunch();
        }
        electron_1.app.exit(0);
    });
}
else {
    electron_1.app.on('second-instance', () => {
        logger_1.logger.info('second-instance event received; showing/focusing main window.');
        showOrFocusMainWindow();
    });
    electron_1.app.whenReady().then(async () => {
        try {
            const legacyDir = node_path_1.default.join(electron_1.app.getPath('appData'), 'CutCraft');
            const migrated = (0, migration_1.migrateLegacyUserData)(legacyDir, electron_1.app.getPath('userData'));
            logger_1.logger.info(`LLBS Cuts v${electron_1.app.getVersion()} starting on ${process.platform}/${process.arch} (pid=${process.pid})`);
            if (migrated) {
                logger_1.logger.info('Migrated user settings, presets, and autosave from legacy CutCraft folder.');
            }
            const healthError = runStartupHealthCheck();
            if (healthError) {
                logger_1.logger.error(`Startup health check failed: ${healthError}`);
                electron_1.dialog.showErrorBox('LLBS Cuts Startup Error', `${healthError}\n\nLog file: ${(0, logger_1.getPrimaryLogFile)()}`);
                electron_1.app.exit(1);
                return;
            }
            (0, settings_1.loadSettings)();
            (0, ipc_1.registerMediaProtocol)();
            bridge = new wsBridge_1.McpWebSocketBridge(() => mainWindow);
            await bridge.start();
            logger_1.logger.info(`MCP WebSocket bridge listening on port ${bridge.getInfo().port}`);
            (0, ipc_1.registerIpcHandlers)(() => mainWindow, bridge);
            (0, menu_1.buildAppMenu)(() => mainWindow);
            createWindow();
            electron_1.app.on('activate', () => {
                if (electron_1.BrowserWindow.getAllWindows().length === 0) {
                    createWindow();
                }
                else {
                    showOrFocusMainWindow();
                }
            });
        }
        catch (err) {
            const msg = err instanceof Error ? err.stack || err.message : String(err);
            logger_1.logger.error(`Fatal startup error: ${msg}`);
            electron_1.dialog.showErrorBox('LLBS Cuts Startup Error', `LLBS Cuts failed to start:\n\n${err instanceof Error ? err.message : String(err)}\n\nLog file: ${(0, logger_1.getPrimaryLogFile)()}`);
            performCleanShutdown();
            electron_1.app.exit(1);
        }
    });
}
electron_1.app.on('before-quit', () => {
    performCleanShutdown();
});
electron_1.app.on('will-quit', () => {
    performCleanShutdown();
    logger_1.logger.info('LLBS Cuts exited cleanly.');
});
electron_1.app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        performCleanShutdown();
        electron_1.app.quit();
    }
});
//# sourceMappingURL=main.js.map
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.logger = void 0;
exports.setLogsDirOverride = setLogsDirOverride;
exports.getLogsDir = getLogsDir;
exports.getPrimaryLogFile = getPrimaryLogFile;
exports.sanitizeLogText = sanitizeLogText;
exports.writeLog = writeLog;
exports.readRecentLogLines = readRecentLogLines;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const electron_1 = require("electron");
const MAX_LOG_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_LOG_FILES = 5;
let logsDirOverride = null;
function setLogsDirOverride(dir) {
    logsDirOverride = dir;
}
function getLogsDir() {
    if (logsDirOverride)
        return logsDirOverride;
    return node_path_1.default.join(electron_1.app.getPath('userData'), 'logs');
}
function getPrimaryLogFile() {
    return node_path_1.default.join(getLogsDir(), 'llbs-cuts.log');
}
/**
 * Redacts full directory paths for video/media files down to basenames
 * so private folder structures are not stored in plain text logs.
 */
function sanitizeLogText(text) {
    return text
        .replace(/([A-Za-z]:\\[^\s"']+|\/[^\s"']+)\.(mp4|mov|mkv|webm|m4v|avi)/gi, (full) => {
        const base = node_path_1.default.basename(full);
        return `<file:${base}>`;
    })
        .replace(/(?:\/Users\/[^\s/"']+|C:\\Users\\[^\s\\"']+)/gi, '<user-home>');
}
function rotateLogsIfNeeded(primaryFile) {
    try {
        if (!node_fs_1.default.existsSync(primaryFile))
            return;
        const stat = node_fs_1.default.statSync(primaryFile);
        if (stat.size < MAX_LOG_SIZE_BYTES)
            return;
        // Shift .4 -> delete, .3 -> .4, ..., primary -> .1
        for (let i = MAX_LOG_FILES - 1; i >= 1; i--) {
            const src = i === 1 ? primaryFile : `${primaryFile}.${i - 1}`;
            const dst = `${primaryFile}.${i}`;
            if (node_fs_1.default.existsSync(src)) {
                if (i === MAX_LOG_FILES - 1 && node_fs_1.default.existsSync(dst)) {
                    node_fs_1.default.unlinkSync(dst);
                }
                node_fs_1.default.renameSync(src, dst);
            }
        }
    }
    catch {
        // Never crash on log rotation failure
    }
}
function writeLog(level, message) {
    try {
        const dir = getLogsDir();
        node_fs_1.default.mkdirSync(dir, { recursive: true });
        const primaryFile = getPrimaryLogFile();
        rotateLogsIfNeeded(primaryFile);
        const line = `[${new Date().toISOString()}] [${level}] ${sanitizeLogText(message)}\n`;
        node_fs_1.default.appendFileSync(primaryFile, line, 'utf8');
    }
    catch {
        // Logging must never crash the app
    }
}
function readRecentLogLines(maxLines = 100) {
    try {
        const primaryFile = getPrimaryLogFile();
        if (!node_fs_1.default.existsSync(primaryFile))
            return [];
        const lines = node_fs_1.default.readFileSync(primaryFile, 'utf8').trimEnd().split('\n');
        return lines.slice(-maxLines);
    }
    catch {
        return [];
    }
}
exports.logger = {
    info: (msg) => writeLog('INFO', msg),
    warn: (msg) => writeLog('WARN', msg),
    error: (msg) => writeLog('ERROR', msg),
    getLogsDir,
    readRecentLogLines,
};
//# sourceMappingURL=logger.js.map
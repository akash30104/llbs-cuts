import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';

const MAX_LOG_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_LOG_FILES = 5;

let logsDirOverride: string | null = null;

export function setLogsDirOverride(dir: string | null): void {
  logsDirOverride = dir;
}

export function getLogsDir(): string {
  if (logsDirOverride) return logsDirOverride;
  return path.join(app.getPath('userData'), 'logs');
}

export function getPrimaryLogFile(): string {
  return path.join(getLogsDir(), 'llbs-cuts.log');
}

/**
 * Redacts full directory paths for video/media files down to basenames
 * so private folder structures are not stored in plain text logs.
 */
export function sanitizeLogText(text: string): string {
  return text
    .replace(/([A-Za-z]:\\[^\s"']+|\/[^\s"']+)\.(mp4|mov|mkv|webm|m4v|avi)/gi, (full) => {
      const base = path.basename(full);
      return `<file:${base}>`;
    })
    .replace(/(?:\/Users\/[^\s/"']+|C:\\Users\\[^\s\\"']+)/gi, '<user-home>');
}

function rotateLogsIfNeeded(primaryFile: string): void {
  try {
    if (!fs.existsSync(primaryFile)) return;
    const stat = fs.statSync(primaryFile);
    if (stat.size < MAX_LOG_SIZE_BYTES) return;

    // Shift .4 -> delete, .3 -> .4, ..., primary -> .1
    for (let i = MAX_LOG_FILES - 1; i >= 1; i--) {
      const src = i === 1 ? primaryFile : `${primaryFile}.${i - 1}`;
      const dst = `${primaryFile}.${i}`;
      if (fs.existsSync(src)) {
        if (i === MAX_LOG_FILES - 1 && fs.existsSync(dst)) {
          fs.unlinkSync(dst);
        }
        fs.renameSync(src, dst);
      }
    }
  } catch {
    // Never crash on log rotation failure
  }
}

export function writeLog(level: 'INFO' | 'WARN' | 'ERROR', message: string): void {
  try {
    const dir = getLogsDir();
    fs.mkdirSync(dir, { recursive: true });
    const primaryFile = getPrimaryLogFile();
    rotateLogsIfNeeded(primaryFile);

    const line = `[${new Date().toISOString()}] [${level}] ${sanitizeLogText(message)}\n`;
    fs.appendFileSync(primaryFile, line, 'utf8');
  } catch {
    // Logging must never crash the app
  }
}

export function readRecentLogLines(maxLines = 100): string[] {
  try {
    const primaryFile = getPrimaryLogFile();
    if (!fs.existsSync(primaryFile)) return [];
    const lines = fs.readFileSync(primaryFile, 'utf8').trimEnd().split('\n');
    return lines.slice(-maxLines);
  } catch {
    return [];
  }
}

export const logger = {
  info: (msg: string) => writeLog('INFO', msg),
  warn: (msg: string) => writeLog('WARN', msg),
  error: (msg: string) => writeLog('ERROR', msg),
  getLogsDir,
  readRecentLogLines,
};

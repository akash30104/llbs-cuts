import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app } from 'electron';
import { logger } from './logger';
import {
  type AppSettings,
  AppSettingsSchema,
  createDefaultSettings,
} from './settingsSchema';

let settingsPathOverride: string | null = null;

export function setSettingsPathOverride(filePath: string | null): void {
  settingsPathOverride = filePath;
}

export function getSettingsFilePath(): string {
  if (settingsPathOverride) return settingsPathOverride;
  return path.join(app.getPath('userData'), 'settings.json');
}

function resolveDefaultExportDir(): string {
  try {
    return app.getPath('videos') || os.homedir();
  } catch {
    return os.homedir();
  }
}

export function loadSettings(): { settings: AppSettings; wasReset: boolean } {
  const filePath = getSettingsFilePath();
  const defaults = createDefaultSettings(resolveDefaultExportDir());

  if (!fs.existsSync(filePath)) {
    saveSettings(defaults);
    return { settings: defaults, wasReset: false };
  }

  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const parsed = AppSettingsSchema.safeParse(raw);
    if (!parsed.success) {
      logger.warn('Corrupted or invalid settings.json schema; resetting to defaults.');
      saveSettings(defaults);
      return { settings: defaults, wasReset: true };
    }
    const merged: AppSettings = {
      ...defaults,
      ...parsed.data,
      defaultExportFolder: parsed.data.defaultExportFolder || defaults.defaultExportFolder,
      audioExtract: {
        ...defaults.audioExtract,
        ...(parsed.data.audioExtract ?? {}),
        outputFolder: parsed.data.audioExtract?.outputFolder || defaults.audioExtract.outputFolder,
      },
    };
    return { settings: merged, wasReset: false };
  } catch {
    logger.warn('Failed to parse settings.json; resetting to defaults.');
    saveSettings(defaults);
    return { settings: defaults, wasReset: true };
  }
}

export function saveSettings(next: Partial<AppSettings>): AppSettings {
  const filePath = getSettingsFilePath();
  const defaults = createDefaultSettings(resolveDefaultExportDir());

  let existing = defaults;
  if (fs.existsSync(filePath)) {
    try {
      const parsed = AppSettingsSchema.safeParse(JSON.parse(fs.readFileSync(filePath, 'utf8')));
      if (parsed.success) existing = parsed.data;
    } catch {
      existing = defaults;
    }
  }

  const nextAudioExtract = next.audioExtract
    ? {
        ...defaults.audioExtract,
        ...(existing.audioExtract ?? {}),
        ...next.audioExtract,
        outputFolder:
          next.audioExtract.outputFolder !== undefined
            ? next.audioExtract.outputFolder
            : existing.audioExtract?.outputFolder || defaults.audioExtract.outputFolder,
      }
    : {
        ...defaults.audioExtract,
        ...(existing.audioExtract ?? {}),
        outputFolder: existing.audioExtract?.outputFolder || defaults.audioExtract.outputFolder,
      };

  const candidate = AppSettingsSchema.parse({
    ...existing,
    ...next,
    version: 1,
    defaultExportFolder: next.defaultExportFolder ?? (existing.defaultExportFolder || defaults.defaultExportFolder),
    audioExtract: nextAudioExtract,
  });

  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(candidate, null, 2), 'utf8');
  return candidate;
}

export function resetSettings(): AppSettings {
  const defaults = createDefaultSettings(resolveDefaultExportDir());
  const filePath = getSettingsFilePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(defaults, null, 2), 'utf8');
  logger.info('Settings reset to defaults.');
  return defaults;
}

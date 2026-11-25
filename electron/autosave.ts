import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import { z } from 'zod';
import { logger } from './logger';

const AutosaveSchema = z.object({
  cleanExit: z.boolean(),
  savedAt: z.string(),
  cropAspect: z.enum(['free', '9:16', '1:1', '4:5', '16:9']).default('free'),
  project: z.object({
    sourcePath: z.string().nullable(),
    duration: z.number(),
    width: z.number(),
    height: z.number(),
    fps: z.number(),
    clips: z.array(
      z.object({
        id: z.string(),
        start: z.number(),
        end: z.number(),
      })
    ),
    crop: z
      .object({
        x: z.number(),
        y: z.number(),
        width: z.number(),
        height: z.number(),
      })
      .nullable(),
  }),
});

export type AutosaveData = z.infer<typeof AutosaveSchema>;

let autosavePathOverride: string | null = null;

export function setAutosavePathOverride(filePath: string | null): void {
  autosavePathOverride = filePath;
}

export function getAutosaveFilePath(): string {
  if (autosavePathOverride) return autosavePathOverride;
  return path.join(app.getPath('userData'), 'autosave.json');
}

export function writeAutosave(
  project: AutosaveData['project'],
  cropAspect: AutosaveData['cropAspect'],
  cleanExit = false
): void {
  try {
    const filePath = getAutosaveFilePath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const payload: AutosaveData = {
      cleanExit,
      savedAt: new Date().toISOString(),
      cropAspect,
      project,
    };
    fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf8');
  } catch (err) {
    logger.warn(`Failed to write autosave: ${err instanceof Error ? err.message : String(err)}`);
  }
}

export function markAutosaveCleanExit(): void {
  try {
    const filePath = getAutosaveFilePath();
    if (!fs.existsSync(filePath)) return;
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const parsed = AutosaveSchema.safeParse(raw);
    if (!parsed.success) return;
    fs.writeFileSync(
      filePath,
      JSON.stringify({ ...parsed.data, cleanExit: true }, null, 2),
      'utf8'
    );
  } catch {
    // ignore
  }
}

export function clearAutosave(): void {
  try {
    const filePath = getAutosaveFilePath();
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // ignore
  }
}

export function readRestorableAutosave(): AutosaveData | null {
  try {
    const filePath = getAutosaveFilePath();
    if (!fs.existsSync(filePath)) return null;
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const parsed = AutosaveSchema.safeParse(raw);
    if (!parsed.success) {
      clearAutosave();
      return null;
    }
    if (parsed.data.cleanExit || !parsed.data.project.sourcePath) {
      return null;
    }
    if (!fs.existsSync(parsed.data.project.sourcePath)) {
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

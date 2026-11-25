import type { CropRect, ProjectState } from '../vite-env';
import type { Preset, PresetAnchor } from './schema';

export type PresetOperation =
  | { type: 'resetTrim' }
  | { type: 'setTrim'; start: number; end: number }
  | { type: 'splitAt'; time: number }
  | { type: 'setCrop'; rect: CropRect }
  | { type: 'resetCrop' };

export interface PresetPlan {
  operations: PresetOperation[];
  warnings: string[];
  summary: string;
  targetRange: { start: number; end: number };
  splitTimes: number[];
  targetCrop: CropRect | null;
}

const MIN_SHOT_SECONDS = 0.3;
const ASPECT_MATCH_TOLERANCE = 0.015;

function roundTime(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function makeEvenFloor(n: number, minVal = 2): number {
  const floored = Math.floor(n);
  const even = floored % 2 === 0 ? floored : floored - 1;
  return Math.max(minVal, even);
}

export function parseAspectString(aspect: string): number | null {
  const trimmed = aspect.trim().toLowerCase();
  if (!trimmed || trimmed === 'free') return null;
  const parts = trimmed.split(':');
  if (parts.length === 2) {
    const w = Number(parts[0]);
    const h = Number(parts[1]);
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      return w / h;
    }
  }
  const num = Number(trimmed);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export function computeAnchoredCrop(
  videoWidth: number,
  videoHeight: number,
  targetRatio: number,
  anchor: PresetAnchor
): CropRect {
  const maxW = makeEvenFloor(videoWidth);
  const maxH = makeEvenFloor(videoHeight);

  let cropW: number;
  let cropH: number;
  if (videoWidth / videoHeight > targetRatio) {
    cropH = maxH;
    cropW = makeEvenFloor(Math.min(cropH * targetRatio, maxW));
  } else {
    cropW = maxW;
    cropH = makeEvenFloor(Math.min(cropW / targetRatio, maxH));
  }

  let x = Math.round((videoWidth - cropW) / 2);
  let y = Math.round((videoHeight - cropH) / 2);

  if (anchor === 'top') y = 0;
  else if (anchor === 'bottom') y = Math.max(0, videoHeight - cropH);
  else if (anchor === 'left') x = 0;
  else if (anchor === 'right') x = Math.max(0, videoWidth - cropW);

  x = Math.min(Math.max(0, x), Math.max(0, videoWidth - cropW));
  y = Math.min(Math.max(0, y), Math.max(0, videoHeight - cropH));

  return { x, y, width: cropW, height: cropH };
}

/**
 * Pure planner: computes editEngine operations for applying `preset` to `projectState`.
 */
export function planPresetApplication(preset: Preset, projectState: ProjectState): PresetPlan {
  if (
    !projectState.sourcePath ||
    projectState.duration <= 0 ||
    projectState.width < 2 ||
    projectState.height < 2
  ) {
    return {
      operations: [],
      warnings: [],
      summary: 'Open a video to preview this preset.',
      targetRange: { start: 0, end: 0 },
      splitTimes: [],
      targetCrop: null,
    };
  }

  const operations: PresetOperation[] = [];
  const warnings: string[] = [];
  const summaryParts: string[] = [];

  // 1. Length / Trim planning
  const curStart = projectState.clips[0]?.start ?? 0;
  const curEnd = projectState.clips[projectState.clips.length - 1]?.end ?? projectState.duration;
  const available = roundTime(projectState.duration - curStart);
  let targetEnd = curEnd > curStart ? curEnd : projectState.duration;

  if (preset.length.mode === 'exact') {
    const reqSec = roundTime(preset.length.seconds);
    if (reqSec >= 0.1) {
      if (available >= reqSec) {
        targetEnd = roundTime(curStart + reqSec);
      } else {
        targetEnd = roundTime(projectState.duration);
        warnings.push(
          `Video is shorter than preset length (${reqSec}s); keeping ${available.toFixed(1)}s.`
        );
      }
    }
  } else if (preset.length.mode === 'max') {
    const maxSec = roundTime(preset.length.seconds);
    if (maxSec >= 0.1 && available > maxSec) {
      targetEnd = roundTime(curStart + maxSec);
    }
  }

  const targetLen = roundTime(targetEnd - curStart);

  // If previous edits left multiple clips, normalize back to full before trimming/splitting
  if (projectState.clips.length > 1) {
    operations.push({ type: 'resetTrim' });
  }
  if (
    projectState.clips.length > 1 ||
    curStart !== (projectState.clips[0]?.start ?? 0) ||
    targetEnd !== curEnd
  ) {
    operations.push({ type: 'setTrim', start: curStart, end: targetEnd });
  }

  if (targetEnd !== curEnd) {
    summaryParts.push(`trim to ${targetLen.toFixed(1)}s`);
  }

  // 2. Rhythm / Split planning
  const splitTimes: number[] = [];
  if (preset.rhythm.mode === 'even') {
    const avg =
      preset.rhythm.shotLengths.length > 0
        ? preset.rhythm.shotLengths.reduce((a, b) => a + b, 0) / preset.rhythm.shotLengths.length
        : 2.0;
    const step = Math.max(MIN_SHOT_SECONDS, roundTime(avg));
    let prev = curStart;
    let next = roundTime(prev + step);
    let safety = 0;
    while (next < targetEnd && roundTime(targetEnd - next) >= MIN_SHOT_SECONDS && safety < 500) {
      if (roundTime(next - prev) >= MIN_SHOT_SECONDS) {
        splitTimes.push(next);
        prev = next;
      }
      next = roundTime(prev + step);
      safety += 1;
    }
  } else if (preset.rhythm.mode === 'pattern') {
    const shots = preset.rhythm.shotLengths;
    if (shots.length === 0) {
      warnings.push('Preset has pattern rhythm mode but no shot lengths; skipping splits.');
    } else {
      let prev = curStart;
      let idx = 0;
      while (idx < 500) {
        const shot = Math.max(MIN_SHOT_SECONDS, roundTime(shots[idx % shots.length]));
        const next = roundTime(prev + shot);
        if (next >= targetEnd) break;
        if (roundTime(targetEnd - next) < MIN_SHOT_SECONDS) {
          // Tail would be shorter than 0.3s: merge into previous shot
          break;
        }
        splitTimes.push(next);
        prev = next;
        idx += 1;
      }
    }
  }

  for (const t of splitTimes) {
    operations.push({ type: 'splitAt', time: t });
  }

  if (splitTimes.length > 0) {
    summaryParts.push(`split into ${splitTimes.length + 1} clips`);
  }

  // 3. Crop planning
  let targetCrop: CropRect | null = projectState.crop;
  const aspectVal = parseAspectString(preset.crop.aspect);

  if (aspectVal !== null) {
    const srcRatio = projectState.width / projectState.height;
    if (Math.abs(srcRatio - aspectVal) / aspectVal <= ASPECT_MATCH_TOLERANCE) {
      targetCrop = null;
      if (projectState.crop !== null) {
        operations.push({ type: 'resetCrop' });
      }
      summaryParts.unshift(`keep ${preset.crop.aspect} aspect`);
    } else {
      targetCrop = computeAnchoredCrop(
        projectState.width,
        projectState.height,
        aspectVal,
        preset.crop.anchor
      );
      operations.push({ type: 'setCrop', rect: targetCrop });
      summaryParts.unshift(`Crop ${preset.crop.aspect} (${preset.crop.anchor})`);
    }
  }

  const summary =
    summaryParts.length > 0
      ? summaryParts.join(', ').replace(/^./, (c) => c.toUpperCase())
      : 'No changes needed for this video';

  return {
    operations,
    warnings,
    summary,
    targetRange: { start: curStart, end: targetEnd },
    splitTimes,
    targetCrop,
  };
}

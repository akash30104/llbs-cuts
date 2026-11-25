import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getFfmpegPath, probeVideo } from './ffmpeg';
import { getPresetAssetsDir } from './presets';

export interface AnalyzedReference {
  id: string;
  videoPath: string;
  thumbnailPath: string;
  previewPath: string;
  duration: number;
  width: number;
  height: number;
  fps: number;
  aspect: string;
  rhythmMode: 'none' | 'pattern';
  shotLengths: number[];
}

const STANDARD_ASPECTS: Array<{ label: string; value: number }> = [
  { label: '9:16', value: 9 / 16 },
  { label: '1:1', value: 1 },
  { label: '4:5', value: 4 / 5 },
  { label: '16:9', value: 16 / 9 },
];

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function snapAspectRatio(width: number, height: number): string {
  if (width <= 0 || height <= 0) return '16:9';
  const ratio = width / height;
  for (const std of STANDARD_ASPECTS) {
    if (Math.abs(ratio - std.value) / std.value <= 0.03) {
      return std.label;
    }
  }
  const d = gcd(width, height);
  return `${Math.round(width / d)}:${Math.round(height / d)}`;
}

export function convertCutsToShotLengths(
  cutTimes: number[],
  duration: number,
  minShot = 0.3
): number[] {
  const validCuts = cutTimes
    .filter((t) => Number.isFinite(t) && t > 0 && t < duration)
    .sort((a, b) => a - b);

  if (validCuts.length === 0) {
    return [];
  }

  const rawShots: number[] = [];
  let prev = 0;
  for (const cut of validCuts) {
    rawShots.push(cut - prev);
    prev = cut;
  }
  if (duration - prev > 0) {
    rawShots.push(duration - prev);
  }

  // Merge shots shorter than minShot into the previous (or next if index 0)
  const merged: number[] = [];
  for (const s of rawShots) {
    if (s < minShot) {
      if (merged.length > 0) {
        merged[merged.length - 1] += s;
      } else {
        merged.push(s);
      }
    } else if (merged.length === 1 && merged[0] < minShot) {
      merged[0] += s;
    } else {
      merged.push(s);
    }
  }

  if (merged.length <= 1) {
    return [];
  }

  return merged.map((s) => Math.round(s * 100) / 100);
}

function runFfmpegStep(args: string[]): Promise<string> {
  const ffmpegBin = getFfmpegPath();
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegBin, args);
    let stderr = '';
    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    proc.on('error', (err) => reject(new Error(`FFmpeg error: ${err.message}`)));
    proc.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`FFmpeg exited with code ${code}: ${stderr.slice(-400)}`));
        return;
      }
      resolve(stderr);
    });
  });
}

export async function analyzeReferenceVideo(
  videoPath: string,
  onProgress?: (progress: { percent: number; stage: string }) => void
): Promise<AnalyzedReference> {
  const resolved = path.resolve(videoPath);
  onProgress?.({ percent: 10, stage: 'Reading video metadata…' });
  const meta = await probeVideo(resolved);

  const id = crypto.randomUUID();
  const assetsDir = getPresetAssetsDir(id);
  fs.mkdirSync(assetsDir, { recursive: true });

  const thumbnailPath = path.join(assetsDir, 'thumbnail.jpg');
  const previewPath = path.join(assetsDir, 'preview.mp4');

  const thumbSeek = Math.max(0, Math.min(meta.duration * 0.1, Math.max(0, meta.duration - 0.1)));
  onProgress?.({ percent: 30, stage: 'Extracting thumbnail…' });
  await runFfmpegStep([
    '-y',
    '-ss',
    thumbSeek.toFixed(3),
    '-i',
    resolved,
    '-frames:v',
    '1',
    '-vf',
    'scale=480:-2',
    '-q:v',
    '3',
    thumbnailPath,
  ]);

  const previewDuration = Math.min(3, meta.duration);
  const previewStart = meta.duration > 4 ? Math.min(meta.duration * 0.1, meta.duration - 3) : 0;
  onProgress?.({ percent: 55, stage: 'Generating 3s looping preview…' });
  await runFfmpegStep([
    '-y',
    '-ss',
    previewStart.toFixed(3),
    '-t',
    previewDuration.toFixed(3),
    '-i',
    resolved,
    '-an',
    '-vf',
    'scale=360:-2',
    '-c:v',
    'libx264',
    '-crf',
    '26',
    '-preset',
    'veryfast',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    previewPath,
  ]);

  onProgress?.({ percent: 75, stage: 'Detecting scene cuts & rhythm…' });
  const sceneStderr = await runFfmpegStep([
    '-hide_banner',
    '-i',
    resolved,
    '-vf',
    "select='gt(scene,0.3)',showinfo",
    '-f',
    'null',
    '-',
  ]);

  const cutTimes: number[] = [];
  const regex = /pts_time:(\d+(?:\.\d+)?)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(sceneStderr)) !== null) {
    cutTimes.push(Number(match[1]));
  }

  const shotLengths = convertCutsToShotLengths(cutTimes, meta.duration, 0.3);
  onProgress?.({ percent: 100, stage: 'Analysis complete' });

  return {
    id,
    videoPath: resolved,
    thumbnailPath,
    previewPath,
    duration: Math.round(meta.duration * 100) / 100,
    width: meta.width,
    height: meta.height,
    fps: meta.fps,
    aspect: snapAspectRatio(meta.width, meta.height),
    rhythmMode: shotLengths.length > 0 ? 'pattern' : 'none',
    shotLengths,
  };
}

export function copyReferenceIntoPresetAssets(presetId: string, sourceVideoPath: string): string {
  const resolved = path.resolve(sourceVideoPath);
  const dir = getPresetAssetsDir(presetId);
  fs.mkdirSync(dir, { recursive: true });
  const ext = path.extname(resolved) || '.mp4';
  const dest = path.join(dir, `reference${ext}`);
  fs.copyFileSync(resolved, dest);
  return dest;
}

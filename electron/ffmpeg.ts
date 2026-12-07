import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ffmpegStatic from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';
import { logger } from './logger';
import { killProcessTree, registerChildProcess } from './processCleanup';

export interface ClipState {
  id: string;
  start: number;
  end: number;
}

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ProjectState {
  sourcePath: string | null;
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasAudio?: boolean;
  clips: ClipState[];
  crop: CropRect | null;
}

export interface VideoMetadata {
  sourcePath: string;
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  fileSizeBytes?: number;
  isVfr?: boolean;
}

export type VideoEncoderOption =
  | 'libx264'
  | 'h264_videotoolbox'
  | 'h264_nvenc'
  | 'h264_qsv'
  | 'h264_amf';

export interface BuildFfmpegOptions {
  crf?: number;
  videoEncoder?: VideoEncoderOption;
}

export interface ExtraAudioTrackExport {
  filePath: string;
  startTime: number;
  volume: number;
  role: 'track' | 'cleaned-dialogue' | 'sfx';
}

export interface ExportOptions {
  crf?: number;
  hardwareAcceleration?: boolean;
  extraAudioTracks?: ExtraAudioTrackExport[];
}

function resolveUnpackedBinary(binaryPath: string | null | undefined): string {
  if (!binaryPath) {
    throw new Error('FFmpeg/FFprobe binary path could not be resolved.');
  }
  const unpacked = binaryPath.replace(/app\.asar([\\/])/i, 'app.asar.unpacked$1');
  if (fs.existsSync(unpacked)) {
    return unpacked;
  }
  return binaryPath;
}

let cachedSystemFfmpeg: string | null | undefined;
let cachedSystemFfprobe: string | null | undefined;

function findSystemBinary(name: string): string | null {
  try {
    const cmd = process.platform === 'win32' ? 'where' : 'which';
    const out = execFileSync(cmd, [name], { encoding: 'utf8', timeout: 2000 }).trim();
    const first = out.split(/\r?\n/).find((line) => line.trim() && fs.existsSync(line.trim()));
    if (first) return first.trim();
  } catch {
    // try fallback paths
  }
  if (process.platform !== 'win32') {
    for (const dir of ['/opt/homebrew/bin', '/usr/local/bin', path.join(os.homedir(), '.local', 'bin')]) {
      const candidate = path.join(dir, name);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return null;
}

export function getFfmpegPath(): string {
  if (cachedSystemFfmpeg === undefined) {
    cachedSystemFfmpeg = findSystemBinary('ffmpeg');
  }
  return cachedSystemFfmpeg || resolveUnpackedBinary(ffmpegStatic);
}

export function getFfprobePath(): string {
  if (cachedSystemFfprobe === undefined) {
    cachedSystemFfprobe = findSystemBinary('ffprobe');
  }
  return cachedSystemFfprobe || resolveUnpackedBinary(ffprobeStatic?.path);
}

function parseFps(rateStr: string | undefined): number {
  if (!rateStr || rateStr === '0/0') return 30;
  const parts = rateStr.split('/');
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) {
      const val = Math.round((num / den) * 100) / 100;
      return val > 0 && val <= 240 ? val : 30;
    }
  }
  const parsed = Number(rateStr);
  return Number.isFinite(parsed) && parsed > 0 && parsed <= 240
    ? Math.round(parsed * 100) / 100
    : 30;
}

interface FfprobeStream {
  codec_type?: string;
  width?: number;
  height?: number;
  duration?: string;
  r_frame_rate?: string;
  avg_frame_rate?: string;
  tags?: { rotate?: string };
  side_data_list?: Array<{ rotation?: number }>;
}

interface FfprobeOutput {
  streams?: FfprobeStream[];
  format?: { duration?: string; size?: string };
}

async function runFfprobeJson(ffprobeBin: string, resolvedPath: string): Promise<FfprobeOutput> {
  const rawJson = await new Promise<string>((resolve, reject) => {
    const proc = registerChildProcess(spawn(ffprobeBin, [
      '-v',
      'quiet',
      '-print_format',
      'json',
      '-show_format',
      '-show_streams',
      resolvedPath,
    ]));

    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    proc.on('error', (err) => {
      reject(err);
    });
    proc.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`ffprobe exited with code ${code}: ${stderr.trim() || 'Unknown error'}`));
        return;
      }
      resolve(stdout);
    });
  });

  return JSON.parse(rawJson) as FfprobeOutput;
}

function parseDurationClock(str: string): number {
  const parts = str.split(':').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return 0;
  return parts[0] * 3600 + parts[1] * 60 + parts[2];
}

export async function probeWithFfmpeg(ffmpegBin: string, resolvedPath: string): Promise<VideoMetadata> {
  const stderr = await new Promise<string>((resolve, reject) => {
    const proc = registerChildProcess(spawn(ffmpegBin, ['-hide_banner', '-i', resolvedPath]));
    let errText = '';
    proc.stderr.on('data', (chunk: Buffer) => {
      errText += chunk.toString();
    });
    proc.on('error', (err) => reject(new Error(`Failed to run ffmpeg for probe: ${err.message}`)));
    proc.on('close', () => {
      resolve(errText);
    });
  });

  if (/Invalid data found when processing input|moov atom not found/i.test(stderr)) {
    throw new Error('This video file appears corrupted or uses an unsupported container.');
  }

  const durationMatch = /Duration:\s*(\d+:\d+:\d+(?:\.\d+)?)/.exec(stderr);
  const duration = durationMatch ? parseDurationClock(durationMatch[1]) : 0;

  const videoLineMatch = /Stream\s+#\d+:\d+[^\n]*Video:\s*([^\n]+)/.exec(stderr);
  if (!videoLineMatch) {
    throw new Error('Unsupported or corrupted file: no video stream found.');
  }

  const videoLine = videoLineMatch[1];
  const dimMatch = /\b(\d{2,5})x(\d{2,5})\b/.exec(videoLine);
  let width = dimMatch ? Number(dimMatch[1]) : 0;
  let height = dimMatch ? Number(dimMatch[2]) : 0;

  const rotMatch = /rotation of\s+(-?\d+(?:\.\d+)?)\s+degrees/i.exec(stderr);
  if (rotMatch) {
    const rot = Math.abs(Math.round(Number(rotMatch[1]))) % 360;
    if (rot === 90 || rot === 270) {
      [width, height] = [height, width];
    }
  }

  const fpsMatch = /(\d+(?:\.\d+)?)\s*(?:fps|tbr)\b/.exec(videoLine);
  const fps = fpsMatch ? Math.round(Number(fpsMatch[1]) * 100) / 100 : 30;
  const hasAudio = /Stream\s+#\d+:\d+[^\n]*Audio:/.test(stderr);

  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error('Could not determine a valid video duration. The file may be corrupted.');
  }
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
    throw new Error('Could not determine valid video dimensions.');
  }

  const stat = fs.statSync(resolvedPath);

  return {
    sourcePath: resolvedPath,
    duration,
    width,
    height,
    fps,
    hasAudio,
    fileSizeBytes: stat.size,
  };
}

function getFallbackFfprobeCandidates(): string[] {
  const exe = process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe';
  const candidates = [exe];
  if (process.platform !== 'win32') {
    candidates.push(
      path.join(os.homedir(), '.local', 'bin', 'ffprobe'),
      '/opt/homebrew/bin/ffprobe',
      '/usr/local/bin/ffprobe'
    );
  }
  return candidates;
}

export async function probeVideo(filePath: string): Promise<VideoMetadata> {
  const resolvedPath = path.resolve(filePath);
  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`Video file not found: ${path.basename(resolvedPath)}`);
  }

  const stat = fs.statSync(resolvedPath);
  let parsed: FfprobeOutput | null = null;
  const candidates = [getFfprobePath(), ...getFallbackFfprobeCandidates()];

  for (const candidate of candidates) {
    try {
      parsed = await runFfprobeJson(candidate, resolvedPath);
      break;
    } catch {
      // Try next candidate
    }
  }

  if (!parsed) {
    return probeWithFfmpeg(getFfmpegPath(), resolvedPath);
  }

  const streams = parsed.streams ?? [];
  const videoStream = streams.find((s) => s.codec_type === 'video');
  if (!videoStream) {
    throw new Error('Unsupported or corrupted file: no video stream found.');
  }

  const hasAudio = streams.some((s) => s.codec_type === 'audio');
  let width = Number(videoStream.width ?? 0);
  let height = Number(videoStream.height ?? 0);

  const tagRotate = Number(videoStream.tags?.rotate ?? 0);
  const sideRotate = Number(
    videoStream.side_data_list?.find((d) => typeof d.rotation === 'number')?.rotation ?? 0
  );
  const rotation = Math.abs(tagRotate || sideRotate) % 360;
  if (rotation === 90 || rotation === 270) {
    [width, height] = [height, width];
  }

  const duration = Number(parsed.format?.duration ?? videoStream.duration ?? 0);
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error('Could not determine a valid video duration. The file may be corrupted.');
  }
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
    throw new Error('Could not determine valid video dimensions.');
  }

  const avgFps = parseFps(videoStream.avg_frame_rate);
  const rFps = parseFps(videoStream.r_frame_rate);
  const isVfr =
    Boolean(videoStream.avg_frame_rate && videoStream.r_frame_rate) &&
    Math.abs(avgFps - rFps) > 1.5;

  return {
    sourcePath: resolvedPath,
    duration,
    width,
    height,
    fps: avgFps || rFps || 30,
    hasAudio,
    fileSizeBytes: Number(parsed.format?.size ?? stat.size),
    isVfr,
  };
}

export function computeExportDuration(state: ProjectState): number {
  if (state.clips.length === 0) return state.duration;
  return state.clips.reduce((sum, clip) => sum + Math.max(0, clip.end - clip.start), 0);
}

function getVideoEncoderArgs(encoder: VideoEncoderOption, crf: number): string[] {
  switch (encoder) {
    case 'h264_videotoolbox':
      // Map CRF 18/23/28 to VideoToolbox quality 75/60/45
      return ['-c:v', 'h264_videotoolbox', '-q:v', String(crf <= 18 ? 75 : crf <= 23 ? 60 : 45), '-pix_fmt', 'yuv420p'];
    case 'h264_nvenc':
      return ['-c:v', 'h264_nvenc', '-cq', String(crf), '-preset', 'p4', '-pix_fmt', 'yuv420p'];
    case 'h264_qsv':
      return ['-c:v', 'h264_qsv', '-global_quality', String(crf), '-pix_fmt', 'yuv420p'];
    case 'h264_amf':
      return ['-c:v', 'h264_amf', '-qp_i', String(crf), '-qp_p', String(crf), '-pix_fmt', 'yuv420p'];
    case 'libx264':
    default:
      return ['-c:v', 'libx264', '-crf', String(crf), '-preset', 'medium', '-pix_fmt', 'yuv420p'];
  }
}

/**
 * Pure FFmpeg argument builder (state in, argument array out) for easy unit testing.
 */
export function buildFfmpegArgs(
  state: ProjectState,
  outputPath: string,
  options: BuildFfmpegOptions = {}
): string[] {
  if (!state.sourcePath) {
    throw new Error('Cannot build FFmpeg arguments without a sourcePath.');
  }
  if (!outputPath || !outputPath.trim()) {
    throw new Error('Output path is required.');
  }

  const crf = options.crf ?? 18;
  const videoEncoder: VideoEncoderOption = options.videoEncoder ?? 'libx264';
  const clips =
    state.clips.length > 0
      ? state.clips
      : [{ id: 'clip-1', start: 0, end: state.duration }];

  const hasAudio = state.hasAudio !== false;
  const hasOddSource = state.width % 2 !== 0 || state.height % 2 !== 0;

  let videoFilter: string | null = null;
  if (state.crop) {
    videoFilter = `crop=${state.crop.width}:${state.crop.height}:${state.crop.x}:${state.crop.y}`;
  } else if (hasOddSource) {
    videoFilter = 'pad=ceil(iw/2)*2:ceil(ih/2)*2';
  }

  const args: string[] = ['-y'];
  const encoderArgs = getVideoEncoderArgs(videoEncoder, crf);

  if (clips.length === 1) {
    const clip = clips[0];
    args.push('-ss', clip.start.toFixed(3), '-to', clip.end.toFixed(3), '-i', state.sourcePath);
    if (videoFilter) {
      args.push('-vf', videoFilter);
    }
    args.push(...encoderArgs);
    if (hasAudio) {
      args.push('-c:a', 'aac');
    } else {
      args.push('-an');
    }
    args.push('-movflags', '+faststart', outputPath);
    return args;
  }

  const streamInputs: string[] = [];
  clips.forEach((clip, idx) => {
    args.push('-ss', clip.start.toFixed(3), '-to', clip.end.toFixed(3), '-i', state.sourcePath!);
    streamInputs.push(hasAudio ? `[${idx}:v][${idx}:a]` : `[${idx}:v]`);
  });

  const filterParts: string[] = [];
  if (hasAudio) {
    if (videoFilter) {
      filterParts.push(`${streamInputs.join('')}concat=n=${clips.length}:v=1:a=1[vcat][aout]`);
      filterParts.push(`[vcat]${videoFilter}[vout]`);
    } else {
      filterParts.push(`${streamInputs.join('')}concat=n=${clips.length}:v=1:a=1[vout][aout]`);
    }
  } else {
    if (videoFilter) {
      filterParts.push(`${streamInputs.join('')}concat=n=${clips.length}:v=1:a=0[vcat]`);
      filterParts.push(`[vcat]${videoFilter}[vout]`);
    } else {
      filterParts.push(`${streamInputs.join('')}concat=n=${clips.length}:v=1:a=0[vout]`);
    }
  }

  args.push('-filter_complex', filterParts.join(';'), '-map', '[vout]');
  if (hasAudio) {
    args.push('-map', '[aout]', '-c:a', 'aac');
  } else {
    args.push('-an');
  }

  args.push(...encoderArgs, '-movflags', '+faststart', outputPath);

  return args;
}

export function parseFfmpegProgressTime(stderrLine: string): number | null {
  const match = /time=(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderrLine);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || !Number.isFinite(seconds)) {
    return null;
  }
  return hours * 3600 + minutes * 60 + seconds;
}

function classifyFfmpegError(stderrTail: string, exitCode: number | null): string {
  if (/No space left on device|ENOSPC/i.test(stderrTail)) {
    return 'Export failed: disk is full. Free up storage space and try again.';
  }
  if (/Permission denied|Read-only file system|Operation not permitted/i.test(stderrTail)) {
    return 'Export failed: output location is not writable. Choose a different folder.';
  }
  if (/No such file or directory/i.test(stderrTail)) {
    return 'Export failed: source file or output folder could not be found.';
  }
  const tail = stderrTail.trim().split('\n').slice(-3).join(' ');
  return `FFmpeg export failed (exit ${exitCode}): ${tail || 'Unknown error'}`;
}

export interface ExportController {
  cancel: () => void;
  promise: Promise<void>;
}

function getHardwareCandidates(): VideoEncoderOption[] {
  if (process.platform === 'darwin') return ['h264_videotoolbox'];
  if (process.platform === 'win32') return ['h264_nvenc', 'h264_qsv', 'h264_amf'];
  return [];
}

export function buildFfmpegArgsWithExtraAudio(
  state: ProjectState,
  outputPath: string,
  options: BuildFfmpegOptions & { extraAudioTracks: ExtraAudioTrackExport[] }
): string[] {
  const tracks = options.extraAudioTracks.filter((t) => t.filePath && fs.existsSync(t.filePath));
  if (tracks.length === 0) {
    return buildFfmpegArgs(state, outputPath, options);
  }
  if (!state.sourcePath) {
    throw new Error('Cannot build FFmpeg arguments without a sourcePath.');
  }

  const crf = options.crf ?? 18;
  const videoEncoder: VideoEncoderOption = options.videoEncoder ?? 'libx264';
  const clips =
    state.clips.length > 0
      ? state.clips
      : [{ id: 'clip-1', start: 0, end: state.duration }];
  const hasOddSource = state.width % 2 !== 0 || state.height % 2 !== 0;
  const hasCleanedDialogue = tracks.some((t) => t.role === 'cleaned-dialogue');
  const keepBaseAudio = state.hasAudio !== false && !hasCleanedDialogue;

  let videoFilter: string | null = null;
  if (state.crop) {
    videoFilter = `crop=${state.crop.width}:${state.crop.height}:${state.crop.x}:${state.crop.y}`;
  } else if (hasOddSource) {
    videoFilter = 'pad=ceil(iw/2)*2:ceil(ih/2)*2';
  }

  const args: string[] = ['-y'];
  const encoderArgs = getVideoEncoderArgs(videoEncoder, crf);
  const filterParts: string[] = [];
  const baseStreamInputs: string[] = [];

  clips.forEach((clip, idx) => {
    args.push('-ss', clip.start.toFixed(3), '-to', clip.end.toFixed(3), '-i', state.sourcePath!);
    baseStreamInputs.push(keepBaseAudio ? `[${idx}:v][${idx}:a]` : `[${idx}:v]`);
  });

  if (clips.length === 1) {
    if (videoFilter) {
      filterParts.push(`[0:v]${videoFilter}[vout]`);
    } else {
      filterParts.push(`[0:v]null[vout]`);
    }
    if (keepBaseAudio) {
      filterParts.push(`[0:a]anull[abase]`);
    }
  } else if (keepBaseAudio) {
    if (videoFilter) {
      filterParts.push(`${baseStreamInputs.join('')}concat=n=${clips.length}:v=1:a=1[vcat][abase]`);
      filterParts.push(`[vcat]${videoFilter}[vout]`);
    } else {
      filterParts.push(`${baseStreamInputs.join('')}concat=n=${clips.length}:v=1:a=1[vout][abase]`);
    }
  } else if (videoFilter) {
    filterParts.push(`${baseStreamInputs.join('')}concat=n=${clips.length}:v=1:a=0[vcat]`);
    filterParts.push(`[vcat]${videoFilter}[vout]`);
  } else {
    filterParts.push(`${baseStreamInputs.join('')}concat=n=${clips.length}:v=1:a=0[vout]`);
  }

  const mixLabels: string[] = [];
  if (keepBaseAudio) {
    mixLabels.push('[abase]');
  }

  const trimOffset = clips[0]?.start ?? 0;
  tracks.forEach((tr, i) => {
    const inIdx = clips.length + i;
    args.push('-i', tr.filePath);
    const relativeStart = Math.max(0, (tr.startTime ?? 0) - (tr.role === 'cleaned-dialogue' ? 0 : trimOffset));
    const delayMs = Math.max(0, Math.round(relativeStart * 1000));
    const vol = Number.isFinite(tr.volume) ? Math.max(0, Math.min(2, tr.volume)) : 1;
    filterParts.push(
      `[${inIdx}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${vol.toFixed(2)},adelay=${delayMs}:all=1[atr${i}]`
    );
    mixLabels.push(`[atr${i}]`);
  });

  if (mixLabels.length === 1) {
    filterParts.push(`${mixLabels[0]}anull[aout]`);
  } else {
    filterParts.push(
      `${mixLabels.join('')}amix=inputs=${mixLabels.length}:duration=first:dropout_transition=2:normalize=0,alimiter=limit=0.95[aout]`
    );
  }

  args.push(
    '-filter_complex',
    filterParts.join(';'),
    '-map',
    '[vout]',
    '-map',
    '[aout]',
    ...encoderArgs,
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-movflags',
    '+faststart',
    outputPath
  );
  return args;
}

export function startFfmpegExport(
  state: ProjectState,
  outputPath: string,
  onProgress: (progress: { percent: number; timeSeconds: number }) => void,
  options: ExportOptions = {}
): ExportController {
  const resolvedOut = path.resolve(outputPath);

  // Verify source still exists before starting
  if (!state.sourcePath || !fs.existsSync(state.sourcePath)) {
    return {
      cancel: () => {},
      promise: Promise.reject(
        new Error('Source video file was moved or deleted. Please reopen the file.')
      ),
    };
  }

  // Verify output folder is writable
  try {
    const outDir = path.dirname(resolvedOut);
    fs.mkdirSync(outDir, { recursive: true });
    fs.accessSync(outDir, fs.constants.W_OK);
  } catch {
    return {
      cancel: () => {},
      promise: Promise.reject(
        new Error(`Export folder is not writable: ${path.dirname(resolvedOut)}`)
      ),
    };
  }

  const ffmpegBin = getFfmpegPath();
  const totalDuration = Math.max(computeExportDuration(state), 0.1);
  const crf = options.crf ?? 18;
  const encoders: VideoEncoderOption[] = options.hardwareAcceleration
    ? [...getHardwareCandidates(), 'libx264']
    : ['libx264'];

  let currentProc: ChildProcess | null = null;
  let cancelled = false;

  const runAttempt = (encoder: VideoEncoderOption) => {
    const args =
      options.extraAudioTracks && options.extraAudioTracks.length > 0
        ? buildFfmpegArgsWithExtraAudio(state, resolvedOut, {
            crf,
            videoEncoder: encoder,
            extraAudioTracks: options.extraAudioTracks,
          })
        : buildFfmpegArgs(state, resolvedOut, { crf, videoEncoder: encoder });
    logger.info(`Starting FFmpeg export (${encoder}, crf=${crf}): ${args.join(' ')}`);

    return new Promise<void>((resolve, reject) => {
      const proc = registerChildProcess(spawn(ffmpegBin, args));
      currentProc = proc;
      let stderrTail = '';

      proc.stderr?.on('data', (chunk: Buffer) => {
        const text = chunk.toString();
        stderrTail = (stderrTail + text).slice(-4000);
        const timeSec = parseFfmpegProgressTime(text);
        if (timeSec !== null) {
          const percent = Math.min(99, Math.max(0, Math.round((timeSec / totalDuration) * 100)));
          onProgress({ percent, timeSeconds: timeSec });
        }
      });

      proc.on('error', (err) => {
        reject(new Error(`Failed to start FFmpeg: ${err.message}`));
      });

      proc.on('close', (code) => {
        if (cancelled) {
          try {
            if (fs.existsSync(resolvedOut)) fs.unlinkSync(resolvedOut);
          } catch {
            // ignore cleanup failure
          }
          reject(new Error('Export cancelled.'));
          return;
        }

        if (code !== 0) {
          try {
            if (fs.existsSync(resolvedOut)) fs.unlinkSync(resolvedOut);
          } catch {
            // ignore cleanup failure
          }
          const friendly = classifyFfmpegError(stderrTail, code);
          logger.error(`FFmpeg (${encoder}) error: ${friendly}`);
          reject(new Error(friendly));
          return;
        }

        onProgress({ percent: 100, timeSeconds: totalDuration });
        logger.info(`Export finished successfully (${encoder})`);
        resolve();
      });
    });
  };

  const promise = (async () => {
    let lastError: unknown = null;
    for (let i = 0; i < encoders.length; i++) {
      if (cancelled) throw new Error('Export cancelled.');
      const encoder = encoders[i];
      try {
        await runAttempt(encoder);
        return;
      } catch (err) {
        lastError = err;
        if (cancelled) throw err;
        if (i < encoders.length - 1) {
          logger.warn(
            `Hardware encoder "${encoder}" failed; falling back to next encoder (${encoders[i + 1]}).`
          );
        }
      }
    }
    throw lastError instanceof Error ? lastError : new Error('Export failed.');
  })();

  const cancel = () => {
    cancelled = true;
    if (currentProc && !currentProc.killed) {
      killProcessTree(currentProc);
    }
  };

  return { cancel, promise };
}

export interface ThumbnailController {
  cancel: () => void;
  promise: Promise<string[]>;
}

/**
 * Generates a lightweight timeline thumbnail strip in the background and supports cancellation.
 */
export function startThumbnailStripGeneration(
  videoPath: string,
  duration: number,
  outDir: string,
  count = 8
): ThumbnailController {
  const resolved = path.resolve(videoPath);
  fs.mkdirSync(outDir, { recursive: true });
  const ffmpegBin = getFfmpegPath();

  let proc: ChildProcess | null = null;
  let cancelled = false;

  const promise = new Promise<string[]>((resolve) => {
    if (!fs.existsSync(resolved) || duration <= 0) {
      resolve([]);
      return;
    }

    const fps = Math.max(count / duration, 0.0005);
    const pattern = path.join(outDir, 'thumb_%02d.jpg');
    const inputArgs =
      duration >= 15
        ? ['-skip_frame', 'nokey', '-i', resolved]
        : ['-i', resolved];

    proc = registerChildProcess(spawn(ffmpegBin, [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      ...inputArgs,
      '-vf',
      `fps=${fps.toFixed(6)},scale=96:-2`,
      '-frames:v',
      String(count),
      '-q:v',
      '6',
      pattern,
    ]));

    proc.on('error', () => resolve([]));
    proc.on('close', () => {
      if (cancelled) {
        try {
          fs.rmSync(outDir, { recursive: true, force: true });
        } catch {
          // ignore
        }
        resolve([]);
        return;
      }
      try {
        const files = fs
          .readdirSync(outDir)
          .filter((f) => f.endsWith('.jpg'))
          .sort()
          .map((f) => path.join(outDir, f));
        resolve(files);
      } catch {
        resolve([]);
      }
    });
  });

  const cancel = () => {
    cancelled = true;
    if (proc && !proc.killed) {
      killProcessTree(proc);
    }
  };

  return { cancel, promise };
}

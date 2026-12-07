import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ffmpegStatic from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';

export type AudioOutputFormat = 'wav' | 'flac' | 'mp3' | 'm4a' | 'copy';
export type AudioSampleRateOption = 'original' | '44100' | '48000' | '16000';
export type ConflictPolicy = 'ask' | 'rename' | 'overwrite';

export interface AudioExtractOptions {
  format: AudioOutputFormat;
  normalizeLoudness: boolean;
  monoMixdown: boolean;
  sampleRate: AudioSampleRateOption;
  removeNoise: boolean;
  outputDir: string;
  conflictPolicy: ConflictPolicy;
}

export interface AudioClipRange {
  start: number;
  end: number;
}

export interface AudioExtractItemInput {
  id: string;
  kind: 'file' | 'url' | 'timeline';
  source: string;
  label: string;
  clips?: AudioClipRange[];
}

export interface AudioProbeInfo {
  hasAudio: boolean;
  codecName: string;
  sampleRate: number;
  channels: number;
  duration: number;
  bitRate: number;
}

export interface AudioToolsStatus {
  ffmpegPath: string | null;
  ffprobePath: string | null;
  ytdlpCommand: string | null;
  ytdlpArgsPrefix: string[];
  ffmpegAvailable: boolean;
  ffprobeAvailable: boolean;
  ytdlpAvailable: boolean;
  missingErrors: string[];
}

export interface AudioExtractResultItem {
  itemId: string;
  sourceLabel: string;
  outputPath: string;
  fileName: string;
  format: AudioOutputFormat;
  codecName: string;
  fileSizeBytes: number;
  duration: number;
  sampleRate: number;
  channels: number;
  createdAt: string;
}

export const SUPPORTED_AUDIO_SOURCE_EXTENSIONS = [
  '.mp4',
  '.mov',
  '.mkv',
  '.avi',
  '.webm',
  '.m4v',
] as const;

export const SUPPORTED_AUDIO_SOURCE_EXT_SET = new Set<string>(SUPPORTED_AUDIO_SOURCE_EXTENSIONS);

export function resolveUnpackedBinary(binaryPath: string | null | undefined): string | null {
  if (!binaryPath) return null;
  const unpacked = binaryPath.replace(/app\.asar([\\/])/i, 'app.asar.unpacked$1');
  if (fs.existsSync(unpacked)) return unpacked;
  if (fs.existsSync(binaryPath)) return binaryPath;
  return null;
}

function getCommonSearchDirs(platform = process.platform): string[] {
  const dirs: string[] = [];
  if (platform === 'darwin') {
    dirs.push(
      '/opt/homebrew/bin',
      '/usr/local/bin',
      path.join(os.homedir(), '.local', 'bin'),
      '/opt/local/bin'
    );
  } else if (platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    dirs.push(path.join(localAppData, 'Microsoft', 'WinGet', 'Links'));
    for (const base of [
      path.join(localAppData, 'Programs', 'Python'),
      path.join(appData, 'Python'),
    ]) {
      if (fs.existsSync(base)) {
        try {
          for (const entry of fs.readdirSync(base, { withFileTypes: true })) {
            if (entry.isDirectory()) {
              dirs.push(path.join(base, entry.name, 'Scripts'));
            }
          }
        } catch {
          // ignore
        }
      }
    }
  } else {
    dirs.push(
      '/usr/local/bin',
      '/usr/bin',
      path.join(os.homedir(), '.local', 'bin')
    );
  }
  return dirs;
}

export function findExecutableBinary(
  name: string,
  extraEnvVar?: string,
  resourcesPath?: string
): string | null {
  if (extraEnvVar) {
    const override = process.env[extraEnvVar]?.trim();
    if (override && fs.existsSync(override)) {
      return path.resolve(override);
    }
  }

  const exeNames = process.platform === 'win32'
    ? [name.endsWith('.exe') ? name : `${name}.exe`, name]
    : [name];

  if (resourcesPath) {
    for (const exe of exeNames) {
      const bundled = path.join(resourcesPath, 'bin', exe);
      if (fs.existsSync(bundled)) return path.resolve(bundled);
    }
  }

  try {
    const cmd = process.platform === 'win32' ? 'where' : 'which';
    const out = execFileSync(cmd, [name], { encoding: 'utf8', timeout: 2500 }).trim();
    const first = out
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l && fs.existsSync(l));
    if (first) return path.resolve(first);
  } catch {
    // not directly on PATH
  }

  for (const dir of getCommonSearchDirs()) {
    for (const exe of exeNames) {
      const candidate = path.join(dir, exe);
      if (fs.existsSync(candidate)) {
        return path.resolve(candidate);
      }
    }
  }

  return null;
}

export function resolveAudioTools(paths?: {
  ffmpegPath?: string;
  ffprobePath?: string;
  resourcesPath?: string;
}): AudioToolsStatus {
  const resourcesPath = paths?.resourcesPath ?? (process as { resourcesPath?: string }).resourcesPath;

  const detectedFfmpeg =
    (paths?.ffmpegPath && fs.existsSync(paths.ffmpegPath) ? paths.ffmpegPath : null) ||
    findExecutableBinary('ffmpeg', 'LLBS_FFMPEG_BIN', resourcesPath) ||
    resolveUnpackedBinary(ffmpegStatic);

  const detectedFfprobe =
    (paths?.ffprobePath && fs.existsSync(paths.ffprobePath) ? paths.ffprobePath : null) ||
    findExecutableBinary('ffprobe', 'LLBS_FFPROBE_BIN', resourcesPath) ||
    resolveUnpackedBinary(ffprobeStatic?.path);

  let ytdlpCommand = findExecutableBinary('yt-dlp', 'LLBS_YTDLP_BIN', resourcesPath);
  let ytdlpArgsPrefix: string[] = [];

  if (!ytdlpCommand) {
    const pyBins = process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python'];
    for (const pyBin of pyBins) {
      try {
        execFileSync(pyBin, ['-m', 'yt_dlp', '--version'], { stdio: 'ignore', timeout: 3000 });
        ytdlpCommand = pyBin;
        ytdlpArgsPrefix = ['-m', 'yt_dlp'];
        break;
      } catch {
        // try next Python
      }
    }
  }

  const ffmpegAvailable = Boolean(detectedFfmpeg && fs.existsSync(detectedFfmpeg));
  const ffprobeAvailable = Boolean(detectedFfprobe && fs.existsSync(detectedFfprobe));
  const ytdlpAvailable = Boolean(ytdlpCommand);

  const missingErrors: string[] = [];
  if (!ffmpegAvailable) {
    missingErrors.push(
      'FFmpeg binary was not found. Reinstall LLBS Cuts or install FFmpeg on PATH.'
    );
  }
  if (!ffprobeAvailable) {
    missingErrors.push(
      'FFprobe binary was not found. Reinstall LLBS Cuts or install FFprobe on PATH.'
    );
  }

  return {
    ffmpegPath: ffmpegAvailable ? detectedFfmpeg : null,
    ffprobePath: ffprobeAvailable ? detectedFfprobe : null,
    ytdlpCommand,
    ytdlpArgsPrefix,
    ffmpegAvailable,
    ffprobeAvailable,
    ytdlpAvailable,
    missingErrors,
  };
}

export function getYtDlpMissingMessage(): string {
  const hint =
    process.platform === 'win32'
      ? 'Install with: winget install yt-dlp.yt-dlp  (or: pip install yt-dlp)'
      : 'Install with: brew install yt-dlp  (or: pip3 install yt-dlp)';
  return `yt-dlp is required to extract audio from video links (YouTube, Instagram, etc.), but it was not found on this system. ${hint}`;
}

export function isSupportedVideoFile(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase();
  return SUPPORTED_AUDIO_SOURCE_EXT_SET.has(ext);
}

export function scanVideoFolder(folderPath: string, recursive = true): string[] {
  const resolved = path.resolve(folderPath);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    return [];
  }
  const results: string[] = [];
  const visit = (dir: string) => {
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isFile() && isSupportedVideoFile(fullPath)) {
        results.push(path.resolve(fullPath));
      } else if (recursive && entry.isDirectory()) {
        visit(fullPath);
      }
    }
  };
  visit(resolved);
  return results.sort((a, b) => a.localeCompare(b));
}

export function expandDroppedPaths(paths: string[]): {
  files: string[];
  skipped: string[];
} {
  const files: string[] = [];
  const skipped: string[] = [];
  const seen = new Set<string>();

  for (const raw of paths) {
    if (!raw || !raw.trim()) continue;
    const resolved = path.resolve(raw);
    if (!fs.existsSync(resolved)) {
      skipped.push(raw);
      continue;
    }
    const stat = fs.statSync(resolved);
    if (stat.isDirectory()) {
      const folderFiles = scanVideoFolder(resolved, true);
      if (folderFiles.length === 0) {
        skipped.push(path.basename(resolved));
      } else {
        for (const f of folderFiles) {
          if (!seen.has(f)) {
            seen.add(f);
            files.push(f);
          }
        }
      }
    } else if (stat.isFile()) {
      if (isSupportedVideoFile(resolved)) {
        if (!seen.has(resolved)) {
          seen.add(resolved);
          files.push(resolved);
        }
      } else {
        skipped.push(path.basename(resolved));
      }
    }
  }

  return { files, skipped };
}

export function isValidVideoUrl(value: string): boolean {
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function sanitizeOutputStem(rawName: string): string {
  const cleaned = rawName
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\.+$/g, '')
    .trim();
  return (cleaned || 'extracted-audio').slice(0, 140);
}

export function getCopyExtension(codecName: string): string {
  const normalized = codecName.trim().toLowerCase();
  if (normalized === 'aac') return '.m4a';
  if (normalized === 'mp3' || normalized === 'mp3float') return '.mp3';
  if (normalized === 'opus') return '.opus';
  return '.mka';
}

export function getOutputExtension(format: AudioOutputFormat, detectedCodec = ''): string {
  switch (format) {
    case 'wav':
      return '.wav';
    case 'flac':
      return '.flac';
    case 'mp3':
      return '.mp3';
    case 'm4a':
      return '.m4a';
    case 'copy':
      return getCopyExtension(detectedCodec);
  }
}

export function resolveUniqueOutputPath(desiredPath: string): string {
  const resolved = path.resolve(desiredPath);
  if (!fs.existsSync(resolved)) return resolved;

  const dir = path.dirname(resolved);
  const ext = path.extname(resolved);
  const stem = path.basename(resolved, ext);

  let counter = 1;
  while (counter < 10_000) {
    const candidate = path.join(dir, `${stem} (${counter})${ext}`);
    if (!fs.existsSync(candidate)) {
      return candidate;
    }
    counter += 1;
  }
  return path.join(dir, `${stem}-${Date.now()}${ext}`);
}

interface RawFfprobeStream {
  codec_type?: string;
  codec_name?: string;
  sample_rate?: string | number;
  channels?: number;
  duration?: string | number;
  bit_rate?: string | number;
}

interface RawFfprobeJson {
  streams?: RawFfprobeStream[];
  format?: { duration?: string | number; bit_rate?: string | number };
}

export async function probeAudioStream(
  ffprobePath: string | null,
  ffmpegPath: string | null,
  inputPath: string
): Promise<AudioProbeInfo> {
  const resolved = path.resolve(inputPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Input file not found: ${path.basename(resolved)}`);
  }

  if (ffprobePath && fs.existsSync(ffprobePath)) {
    const raw = await new Promise<string>((resolve, reject) => {
      const proc = spawn(ffprobePath, [
        '-v',
        'quiet',
        '-print_format',
        'json',
        '-show_format',
        '-show_streams',
        resolved,
      ]);
      let stdout = '';
      let stderr = '';
      proc.stdout.on('data', (c: Buffer) => {
        stdout += c.toString();
      });
      proc.stderr.on('data', (c: Buffer) => {
        stderr += c.toString();
      });
      proc.on('error', reject);
      proc.on('close', (code) => {
        if (code !== 0) {
          reject(new Error(stderr.trim() || `ffprobe exited with code ${code}`));
          return;
        }
        resolve(stdout);
      });
    });

    const parsed = JSON.parse(raw) as RawFfprobeJson;
    const streams = parsed.streams ?? [];
    const audioStream = streams.find((s) => s.codec_type === 'audio');
    const fallbackDuration = Number(parsed.format?.duration ?? 0);

    if (!audioStream) {
      return {
        hasAudio: false,
        codecName: '',
        sampleRate: 0,
        channels: 0,
        duration: Number.isFinite(fallbackDuration) ? fallbackDuration : 0,
        bitRate: 0,
      };
    }

    const duration = Number(audioStream.duration ?? parsed.format?.duration ?? 0);
    const sampleRate = Number(audioStream.sample_rate ?? 0);
    const channels = Number(audioStream.channels ?? 0);
    const bitRate = Number(audioStream.bit_rate ?? parsed.format?.bit_rate ?? 0);

    return {
      hasAudio: true,
      codecName: String(audioStream.codec_name ?? '').toLowerCase(),
      sampleRate: Number.isFinite(sampleRate) ? sampleRate : 0,
      channels: Number.isFinite(channels) ? channels : 0,
      duration: Number.isFinite(duration) ? duration : 0,
      bitRate: Number.isFinite(bitRate) ? bitRate : 0,
    };
  }

  if (!ffmpegPath || !fs.existsSync(ffmpegPath)) {
    throw new Error('FFprobe and FFmpeg binaries are missing.');
  }

  const stderrText = await new Promise<string>((resolve, reject) => {
    const proc = spawn(ffmpegPath, ['-hide_banner', '-i', resolved]);
    let buf = '';
    proc.stderr.on('data', (c: Buffer) => {
      buf += c.toString();
    });
    proc.on('error', reject);
    proc.on('close', () => resolve(buf));
  });

  const durMatch = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderrText);
  const duration = durMatch
    ? Number(durMatch[1]) * 3600 + Number(durMatch[2]) * 60 + Number(durMatch[3])
    : 0;
  const audioLine = /Stream\s+#\d+:\d+[^\n]*Audio:\s*([^\n]+)/.exec(stderrText);
  if (!audioLine) {
    return {
      hasAudio: false,
      codecName: '',
      sampleRate: 0,
      channels: 0,
      duration,
      bitRate: 0,
    };
  }
  const codecToken = audioLine[1].trim().split(/[\s,]+/)[0]?.toLowerCase() ?? '';
  const hzMatch = /(\d+)\s*Hz/i.exec(audioLine[1]);
  const channels = /\bmono\b/i.test(audioLine[1]) ? 1 : /\bstereo\b/i.test(audioLine[1]) ? 2 : 0;

  return {
    hasAudio: true,
    codecName: codecToken,
    sampleRate: hzMatch ? Number(hzMatch[1]) : 0,
    channels,
    duration,
    bitRate: 0,
  };
}

export function getCodecArgs(format: AudioOutputFormat, outputExt = ''): string[] {
  switch (format) {
    case 'wav':
      return ['-c:a', 'pcm_s24le'];
    case 'flac':
      return ['-c:a', 'flac'];
    case 'mp3':
      return ['-c:a', 'libmp3lame', '-b:a', '320k'];
    case 'm4a':
      return ['-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart'];
    case 'copy':
      return outputExt.toLowerCase() === '.m4a'
        ? ['-c:a', 'copy', '-movflags', '+faststart']
        : ['-c:a', 'copy'];
  }
}

export function computeTargetDuration(totalDuration: number, clips?: AudioClipRange[]): number {
  if (!clips || clips.length === 0) return Math.max(totalDuration, 0);
  return clips.reduce((sum, c) => sum + Math.max(0, c.end - c.start), 0);
}

/**
 * Pure FFmpeg argument builder for Video -> Audio conversion.
 * Core command: ffmpeg -y -i INPUT -vn -map 0:a:0 [codec args] OUTPUT
 */
export function buildAudioExtractFfmpegArgs(params: {
  inputPath: string;
  outputPath: string;
  options: AudioExtractOptions;
  clips?: AudioClipRange[];
}): string[] {
  const { inputPath, outputPath, options, clips } = params;
  const ext = path.extname(outputPath).toLowerCase();
  const codecArgs = getCodecArgs(options.format, ext);

  const afParts: string[] = [];
  if (options.format !== 'copy') {
    if (options.removeNoise) {
      afParts.push('afftdn=nf=-25');
    }
    if (options.normalizeLoudness) {
      afParts.push('loudnorm=I=-16:TP=-1.5:LRA=11');
    }
  }

  const reencodeRateAndChannels: string[] = [];
  if (options.format !== 'copy') {
    if (options.monoMixdown) {
      reencodeRateAndChannels.push('-ac', '1');
    }
    if (options.sampleRate !== 'original') {
      reencodeRateAndChannels.push('-ar', options.sampleRate);
    }
  }

  const validClips = (clips ?? []).filter((c) => Number.isFinite(c.start) && Number.isFinite(c.end) && c.end > c.start);

  // Multiple non-contiguous timeline clips with re-encoding use filter_complex concat
  if (validClips.length > 1 && options.format !== 'copy') {
    const filterParts: string[] = [];
    const concatInputs: string[] = [];
    validClips.forEach((c, idx) => {
      filterParts.push(
        `[0:a:0]atrim=start=${c.start.toFixed(3)}:end=${c.end.toFixed(3)},asetpts=PTS-STARTPTS[a${idx}]`
      );
      concatInputs.push(`[a${idx}]`);
    });
    if (afParts.length > 0) {
      filterParts.push(`${concatInputs.join('')}concat=n=${validClips.length}:v=0:a=1[acat]`);
      filterParts.push(`[acat]${afParts.join(',')}[aout]`);
    } else {
      filterParts.push(`${concatInputs.join('')}concat=n=${validClips.length}:v=0:a=1[aout]`);
    }

    return [
      '-y',
      '-hide_banner',
      '-progress',
      'pipe:1',
      '-nostats',
      '-i',
      inputPath,
      '-vn',
      '-filter_complex',
      filterParts.join(';'),
      '-map',
      '[aout]',
      ...reencodeRateAndChannels,
      ...codecArgs,
      outputPath,
    ];
  }

  const rangeBeforeInput: string[] = [];
  if (validClips.length === 1) {
    rangeBeforeInput.push(
      '-ss',
      validClips[0].start.toFixed(3),
      '-to',
      validClips[0].end.toFixed(3)
    );
  }

  const filterArgs: string[] = afParts.length > 0 ? ['-af', afParts.join(',')] : [];

  return [
    '-y',
    '-hide_banner',
    '-progress',
    'pipe:1',
    '-nostats',
    ...rangeBeforeInput,
    '-i',
    inputPath,
    '-vn',
    '-map',
    '0:a:0',
    ...filterArgs,
    ...reencodeRateAndChannels,
    ...codecArgs,
    outputPath,
  ];
}

export function parseFfmpegAudioProgressSeconds(chunkText: string): number | null {
  const usMatch = /out_time_us=(\d+)/.exec(chunkText);
  if (usMatch) {
    const sec = Number(usMatch[1]) / 1_000_000;
    return Number.isFinite(sec) ? sec : null;
  }
  const timeMatch = /(?:out_)?time=(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(chunkText);
  if (timeMatch) {
    const sec = Number(timeMatch[1]) * 3600 + Number(timeMatch[2]) * 60 + Number(timeMatch[3]);
    return Number.isFinite(sec) ? sec : null;
  }
  return null;
}

export function parseYtdlpProgressPercent(line: string): number | null {
  const match = /\[download\]\s+(\d+(?:\.\d+)?)%/.exec(line);
  if (!match) return null;
  const pct = Number(match[1]);
  return Number.isFinite(pct) ? Math.min(100, Math.max(0, pct)) : null;
}

export function classifyAudioExtractError(stderrTail: string, exitCode: number | null): string {
  if (/does not contain any stream|Stream map ['"]?0:a:0['"]? matches no streams/i.test(stderrTail)) {
    return 'This video has no audio stream to extract.';
  }
  if (/No space left on device|ENOSPC/i.test(stderrTail)) {
    return 'Extraction failed: disk is full. Free up storage space and try again.';
  }
  if (/Permission denied|Read-only file system|Operation not permitted/i.test(stderrTail)) {
    return 'Extraction failed: output folder is not writable.';
  }
  const lines = stderrTail
    .trim()
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const summary = lines.slice(-3).join(' ');
  return `FFmpeg failed (exit ${exitCode}): ${summary || 'Unknown error'}`;
}

export function killChildProcessTree(proc: ChildProcess | null | undefined): void {
  if (!proc) return;
  const pid = proc.pid;
  if (!pid || proc.killed) return;
  if (process.platform === 'win32') {
    try {
      execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
        stdio: 'ignore',
        timeout: 3000,
      });
      return;
    } catch {
      // fallback
    }
  } else {
    try {
      process.kill(-pid, 'SIGTERM');
      return;
    } catch {
      // fallback
    }
  }
  try {
    proc.kill('SIGKILL');
  } catch {
    // ignore
  }
}

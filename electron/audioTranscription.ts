import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  type AudioExtractResultItem,
  findExecutableBinary,
  probeAudioStream,
  resolveAudioTools,
  resolveUniqueOutputPath,
  sanitizeOutputStem,
} from './audioExtract';
import { getFfmpegPath, getFfprobePath } from './ffmpeg';
import { logger } from './logger';
import { killProcessTree, registerChildProcess } from './processCleanup';
import {
  getReelEditorDir,
  getVendorReposDir,
  resolvePipelineScriptPath,
  resolvePythonExecutable,
} from './skillsAndRefs';

export interface TranscriptWord {
  word: string;
  start: number;
  end: number;
}

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
  en_text?: string;
  words?: TranscriptWord[];
}

export interface AudioTranscriptionResult {
  audioPath: string;
  language: string;
  segments: TranscriptSegment[];
  tamilText: string;
  tanglishText: string;
  srtTamil: string;
  srtTanglish: string;
  cachedWhisperWavPath?: string;
}

function formatSrtTimestamp(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const totalMs = Math.round(safe * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const pad3 = (n: number) => String(n).padStart(3, '0');
  return `${pad2(h)}:${pad2(m)}:${pad2(s)},${pad3(ms)}`;
}

export function buildSrtFromSegments(
  segments: TranscriptSegment[],
  variant: 'tamil' | 'tanglish' = 'tamil'
): string {
  const lines: string[] = [];
  segments.forEach((seg, idx) => {
    const content =
      variant === 'tanglish' ? (seg.en_text || seg.text || '').trim() : (seg.text || '').trim();
    if (!content) return;
    lines.push(
      String(idx + 1),
      `${formatSrtTimestamp(seg.start)} --> ${formatSrtTimestamp(Math.max(seg.end, seg.start + 0.1))}`,
      content,
      ''
    );
  });
  return lines.join('\n');
}

function spawnAsync(
  bin: string,
  args: string[],
  env?: NodeJS.ProcessEnv
): Promise<{ stdout: string; stderr: string; code: number | null }> {
  return new Promise((resolve, reject) => {
    const proc = registerChildProcess(
      spawn(bin, args, {
        detached: process.platform !== 'win32',
        env: env ?? process.env,
      })
    );
    let stdout = '';
    let stderr = '';
    proc.stdout?.on('data', (c: Buffer) => {
      stdout += c.toString();
    });
    proc.stderr?.on('data', (c: Buffer) => {
      stderr = (stderr + c.toString()).slice(-8192);
    });
    proc.on('error', reject);
    proc.on('close', (code) => {
      resolve({ stdout, stderr, code });
    });
  });
}

function buildPythonEnv(ffmpegBin: string, vendorReposDir: string): NodeJS.ProcessEnv {
  return {
    ...process.env,
    LLBS_VENDOR_REPOS_DIR: vendorReposDir,
    ...(process.platform === 'win32' && fs.existsSync('D:\\llbs-pylibs')
      ? {
          PYTHONPATH: `D:\\llbs-pylibs${process.env.PYTHONPATH ? `${path.delimiter}${process.env.PYTHONPATH}` : ''}`,
          HF_HOME: 'D:\\hf-cache',
        }
      : {}),
    PATH: `${path.dirname(ffmpegBin)}${path.delimiter}${process.env.PATH ?? ''}`,
  };
}

/**
 * Ensures audio is 16kHz mono 16-bit PCM WAV for Whisper & Python wave.open compatibility,
 * transcribes it via LLBS Cuts's Whisper flow (with Tamil + Tanglish output), and optionally
 * caches `<sourceVideoStem>_audio_16k.wav` so auto reel captions reuse it automatically.
 */
export async function transcribeExtractedAudio(params: {
  audioPath: string;
  whisperModel?: string;
  sourceVideoPath?: string | null;
}): Promise<AudioTranscriptionResult> {
  const resolvedAudio = path.resolve(params.audioPath);
  if (!fs.existsSync(resolvedAudio)) {
    throw new Error(`Audio file not found: ${path.basename(resolvedAudio)}`);
  }

  const ffmpegBin = getFfmpegPath();
  const ffprobeBin = getFfprobePath();
  const probe = await probeAudioStream(ffprobeBin, ffmpegBin, resolvedAudio);
  if (!probe.hasAudio) {
    throw new Error('The selected file has no audio stream to transcribe.');
  }

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'llbs-whisper-'));
  const wav16kPath = path.join(tempDir, 'whisper_16k_mono.wav');
  const outJsonPath = path.join(tempDir, 'transcript.json');

  try {
    // Normalize to 16 kHz mono 16-bit PCM WAV so faster-whisper & Python RMS refinement work identically
    const wavRes = await spawnAsync(ffmpegBin, [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      resolvedAudio,
      '-vn',
      '-ac',
      '1',
      '-ar',
      '16000',
      '-c:a',
      'pcm_s16le',
      wav16kPath,
    ]);
    if (wavRes.code !== 0 || !fs.existsSync(wav16kPath)) {
      throw new Error(`Could not prepare 16 kHz mono WAV for Whisper: ${wavRes.stderr.trim()}`);
    }

    const reelDir = getReelEditorDir();
    const vendorDir = getVendorReposDir();
    const pyBin = resolvePythonExecutable(reelDir);
    const pipelineScript = resolvePipelineScriptPath();
    const env = buildPythonEnv(ffmpegBin, vendorDir);
    const modelName = params.whisperModel || 'base';

    let segments: TranscriptSegment[] = [];
    let language = 'unknown';

    if (pyBin && pipelineScript) {
      logger.info(`Running Whisper Tamil transcription via pipeline subtask on ${path.basename(resolvedAudio)}`);
      const res = await spawnAsync(
        pyBin,
        [pipelineScript, '--_whisper-subtask', 'transcribe', wav16kPath, modelName, outJsonPath],
        env
      );
      if (res.code === 0 && fs.existsSync(outJsonPath)) {
        const parsed = JSON.parse(fs.readFileSync(outJsonPath, 'utf8')) as {
          language?: string;
          segments?: TranscriptSegment[];
        };
        language = String(parsed.language || 'unknown');
        segments = Array.isArray(parsed.segments) ? parsed.segments : [];
      } else {
        throw new Error(
          `Whisper transcription failed: ${res.stderr.trim() || 'Ensure faster-whisper or openai-whisper is installed.'}`
        );
      }
    } else {
      const whisperCli = findExecutableBinary('whisper', 'LLBS_WHISPER_BIN');
      if (!whisperCli) {
        throw new Error(
          'Whisper runtime was not found. Install faster-whisper (Python) or openai-whisper CLI to transcribe extracted audio.'
        );
      }
      const res = await spawnAsync(
        whisperCli,
        [wav16kPath, '--model', modelName, '--output_format', 'json', '--output_dir', tempDir],
        env
      );
      const cliJson = path.join(tempDir, `${path.basename(wav16kPath, '.wav')}.json`);
      if (res.code !== 0 || !fs.existsSync(cliJson)) {
        throw new Error(`Whisper CLI failed: ${res.stderr.trim() || 'Unknown error'}`);
      }
      const parsed = JSON.parse(fs.readFileSync(cliJson, 'utf8')) as {
        language?: string;
        segments?: TranscriptSegment[];
      };
      language = String(parsed.language || 'unknown');
      segments = Array.isArray(parsed.segments) ? parsed.segments : [];
    }

    // Cache 16kHz WAV for auto_reel_pipeline.py if associated with a raw video in the editor
    let cachedWhisperWavPath: string | undefined;
    if (params.sourceVideoPath && fs.existsSync(reelDir)) {
      try {
        const stem = path.basename(params.sourceVideoPath, path.extname(params.sourceVideoPath));
        const cacheTarget = path.join(reelDir, `${stem}_audio_16k.wav`);
        fs.copyFileSync(wav16kPath, cacheTarget);
        cachedWhisperWavPath = cacheTarget;
      } catch {
        // non-fatal if reel-engine dir is read-only
      }
    }

    const tamilText = segments.map((s) => (s.text || '').trim()).filter(Boolean).join(' ');
    const tanglishText = segments
      .map((s) => (s.en_text || s.text || '').trim())
      .filter(Boolean)
      .join(' ');

    return {
      audioPath: resolvedAudio,
      language,
      segments,
      tamilText,
      tanglishText,
      srtTamil: buildSrtFromSegments(segments, 'tamil'),
      srtTanglish: buildSrtFromSegments(segments, 'tanglish'),
      cachedWhisperWavPath,
    };
  } finally {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup error
    }
  }
}

/**
 * Cleans background noise from an extracted audio file using FFmpeg's afftdn + highpass + loudnorm
 * (or Demucs vocal isolation when requested and available) and saves `<name>_cleaned.wav`.
 */
export async function cleanExtractedAudioFile(params: {
  audioPath: string;
  outputDir?: string;
  useDemucs?: boolean;
}): Promise<AudioExtractResultItem> {
  const resolved = path.resolve(params.audioPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Audio file not found: ${path.basename(resolved)}`);
  }

  const tools = resolveAudioTools({
    ffmpegPath: getFfmpegPath(),
    ffprobePath: getFfprobePath(),
    resourcesPath: process.resourcesPath,
  });
  if (!tools.ffmpegPath) {
    throw new Error('FFmpeg binary is missing.');
  }

  const outDir = path.resolve(params.outputDir?.trim() || path.dirname(resolved));
  fs.mkdirSync(outDir, { recursive: true });
  const rawStem = path.basename(resolved, path.extname(resolved)).replace(/_cleaned$/i, '');
  const desiredOut = path.join(outDir, `${sanitizeOutputStem(rawStem)}_cleaned.wav`);
  const finalOut = resolveUniqueOutputPath(desiredOut);

  let sourceForMaster = resolved;
  const demucsTemp = params.useDemucs
    ? fs.mkdtempSync(path.join(os.tmpdir(), 'llbs-demucs-'))
    : null;

  try {
    if (params.useDemucs && demucsTemp) {
      const reelDir = getReelEditorDir();
      const vendorDir = getVendorReposDir();
      const pyBin = resolvePythonExecutable(reelDir);
      if (pyBin) {
        const demucsOut = path.join(demucsTemp, 'out');
        fs.mkdirSync(demucsOut, { recursive: true });
        const demRes = await spawnAsync(
          pyBin,
          ['-m', 'demucs', '--two-stems=vocals', '-o', demucsOut, resolved],
          buildPythonEnv(tools.ffmpegPath, vendorDir)
        );
        if (demRes.code === 0) {
          const stack: string[] = [demucsOut];
          while (stack.length > 0) {
            const cur = stack.pop()!;
            for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
              const full = path.join(cur, entry.name);
              if (entry.isDirectory()) stack.push(full);
              else if (entry.name.toLowerCase() === 'vocals.wav') {
                sourceForMaster = full;
                stack.length = 0;
                break;
              }
            }
          }
        }
      }
    }

    const filterChain =
      sourceForMaster !== resolved
        ? 'loudnorm=I=-16:TP=-1.5:LRA=11'
        : 'highpass=f=85,afftdn=nf=-25,loudnorm=I=-16:TP=-1.5:LRA=11';

    const ffRes = await spawnAsync(tools.ffmpegPath, [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      sourceForMaster,
      '-vn',
      '-map',
      '0:a:0',
      '-af',
      filterChain,
      '-c:a',
      'pcm_s24le',
      finalOut,
    ]);
    if (ffRes.code !== 0 || !fs.existsSync(finalOut)) {
      throw new Error(`Audio cleanup failed: ${ffRes.stderr.trim() || 'FFmpeg error'}`);
    }

    const stat = fs.statSync(finalOut);
    const probe = await probeAudioStream(tools.ffprobePath, tools.ffmpegPath, finalOut).catch(
      () => null
    );

    return {
      itemId: `cleaned-${Date.now()}`,
      sourceLabel: path.basename(finalOut, '.wav'),
      outputPath: finalOut,
      fileName: path.basename(finalOut),
      format: 'wav',
      codecName: probe?.codecName || 'pcm_s24le',
      fileSizeBytes: stat.size,
      duration: probe?.duration || 0,
      sampleRate: probe?.sampleRate || 48000,
      channels: probe?.channels || 2,
      createdAt: new Date().toISOString(),
    };
  } finally {
    if (demucsTemp) {
      try {
        fs.rmSync(demucsTemp, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  }
}

export { killProcessTree };

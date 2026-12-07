import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';
import {
  type AudioClipRange,
  type AudioExtractItemInput,
  type AudioExtractOptions,
  type AudioExtractResultItem,
  type ConflictPolicy,
  buildAudioExtractFfmpegArgs,
  classifyAudioExtractError,
  computeTargetDuration,
  getOutputExtension,
  getYtDlpMissingMessage,
  isValidVideoUrl,
  killChildProcessTree,
  parseFfmpegAudioProgressSeconds,
  parseYtdlpProgressPercent,
  probeAudioStream,
  resolveAudioTools,
  resolveUniqueOutputPath,
  sanitizeOutputStem,
} from './audioExtract';

export type WorkerOutboundMessage =
  | {
      type: 'progress';
      itemId: string;
      status: 'downloading' | 'probing' | 'converting';
      percent: number;
      stage: string;
    }
  | {
      type: 'item-done';
      result: AudioExtractResultItem;
    }
  | {
      type: 'item-error';
      itemId: string;
      error: string;
      cancelled?: boolean;
    }
  | {
      type: 'conflict';
      conflictId: string;
      itemId: string;
      sourceLabel: string;
      existingPath: string;
      renamedPath: string;
    }
  | {
      type: 'queue-done';
      cancelled: boolean;
    };

export type WorkerInboundMessage =
  | {
      type: 'cancel-item';
      itemId: string;
    }
  | {
      type: 'cancel-all';
    }
  | {
      type: 'conflict-decision';
      conflictId: string;
      decision: 'overwrite' | 'rename' | 'skip';
      applyToAll?: boolean;
    };

interface WorkerInitData {
  items: AudioExtractItemInput[];
  options: AudioExtractOptions;
  ffmpegPath?: string;
  ffprobePath?: string;
  resourcesPath?: string;
}

class CancelledItemError extends Error {
  constructor(msg = 'Cancelled by user.') {
    super(msg);
    this.name = 'CancelledItemError';
  }
}

const init = workerData as WorkerInitData;
let cancelAllFlag = false;
const cancelledItemIds = new Set<string>();
let activeItemId: string | null = null;
let activeChild: ChildProcess | null = null;
let conflictAllPolicy: 'overwrite' | 'rename' | 'skip' | null = null;

const pendingConflicts = new Map<
  string,
  (res: { decision: 'overwrite' | 'rename' | 'skip'; applyToAll?: boolean }) => void
>();

function emit(msg: WorkerOutboundMessage): void {
  parentPort?.postMessage(msg);
}

parentPort?.on('message', (msg: WorkerInboundMessage) => {
  if (msg.type === 'cancel-all') {
    cancelAllFlag = true;
    if (activeChild) {
      killChildProcessTree(activeChild);
    }
    for (const [cid, resolve] of pendingConflicts.entries()) {
      pendingConflicts.delete(cid);
      resolve({ decision: 'skip' });
    }
  } else if (msg.type === 'cancel-item') {
    cancelledItemIds.add(msg.itemId);
    if (activeItemId === msg.itemId && activeChild) {
      killChildProcessTree(activeChild);
    }
    for (const [cid, resolve] of pendingConflicts.entries()) {
      if (cid.startsWith(`${msg.itemId}:`)) {
        pendingConflicts.delete(cid);
        resolve({ decision: 'skip' });
      }
    }
  } else if (msg.type === 'conflict-decision') {
    const resolver = pendingConflicts.get(msg.conflictId);
    if (resolver) {
      pendingConflicts.delete(msg.conflictId);
      resolver({ decision: msg.decision, applyToAll: msg.applyToAll });
    }
  }
});

function isCancelled(itemId: string): boolean {
  return cancelAllFlag || cancelledItemIds.has(itemId);
}

async function resolveConflictDecision(
  itemId: string,
  sourceLabel: string,
  desiredPath: string,
  policy: ConflictPolicy
): Promise<string | null> {
  if (!fs.existsSync(desiredPath)) {
    return desiredPath;
  }
  if (policy === 'overwrite' || conflictAllPolicy === 'overwrite') {
    return desiredPath;
  }
  if (policy === 'rename' || conflictAllPolicy === 'rename') {
    return resolveUniqueOutputPath(desiredPath);
  }
  if (conflictAllPolicy === 'skip') {
    return null;
  }

  const renamedPath = resolveUniqueOutputPath(desiredPath);
  const conflictId = `${itemId}:${Date.now()}`;
  const res = await new Promise<{ decision: 'overwrite' | 'rename' | 'skip'; applyToAll?: boolean }>(
    (resolve) => {
      pendingConflicts.set(conflictId, resolve);
      emit({
        type: 'conflict',
        conflictId,
        itemId,
        sourceLabel,
        existingPath: desiredPath,
        renamedPath,
      });
    }
  );

  if (res.applyToAll) {
    conflictAllPolicy = res.decision;
  }
  if (res.decision === 'skip') return null;
  if (res.decision === 'overwrite') return desiredPath;
  return renamedPath;
}

async function downloadUrlWithYtDlp(params: {
  itemId: string;
  url: string;
  tempDir: string;
  ytdlpCommand: string;
  ytdlpArgsPrefix: string[];
  ffmpegPath: string;
}): Promise<{ downloadedPath: string; title: string }> {
  const { itemId, url, tempDir, ytdlpCommand, ytdlpArgsPrefix, ffmpegPath } = params;
  fs.mkdirSync(tempDir, { recursive: true });

  const outTemplate = path.join(tempDir, '%(id)s.%(ext)s');
  const args = [
    ...ytdlpArgsPrefix,
    '--no-playlist',
    '--newline',
    '--progress',
    '-f',
    'bestaudio/best',
    '--ffmpeg-location',
    path.dirname(ffmpegPath),
    '--print',
    'after_move:%(title)s|||%(filepath)s',
    '-o',
    outTemplate,
    url,
  ];

  let printedLine = '';
  let stderrTail = '';

  await new Promise<void>((resolve, reject) => {
    const proc = spawn(ytdlpCommand, args);
    activeChild = proc;
    let stdoutBuf = '';

    proc.stdout.on('data', (chunk: Buffer) => {
      stdoutBuf += chunk.toString();
      const lines = stdoutBuf.split(/\r?\n/);
      stdoutBuf = lines.pop() ?? '';
      for (const line of lines) {
        if (line.includes('|||')) {
          printedLine = line.trim();
        } else {
          const pct = parseYtdlpProgressPercent(line);
          if (pct !== null) {
            emit({
              type: 'progress',
              itemId,
              status: 'downloading',
              percent: Math.min(45, Math.round(pct * 0.45)),
              stage: `Downloading audio (${Math.round(pct)}%)...`,
            });
          }
        }
      }
    });

    proc.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString();
      stderrTail = (stderrTail + text).slice(-8000);
      for (const line of text.split(/\r?\n/)) {
        const pct = parseYtdlpProgressPercent(line);
        if (pct !== null) {
          emit({
            type: 'progress',
            itemId,
            status: 'downloading',
            percent: Math.min(45, Math.round(pct * 0.45)),
            stage: `Downloading audio (${Math.round(pct)}%)...`,
          });
        }
      }
    });

    proc.on('error', (err) => {
      activeChild = null;
      reject(new Error(`Failed to start yt-dlp: ${err.message}`));
    });

    proc.on('close', (code) => {
      activeChild = null;
      if (stdoutBuf.includes('|||')) {
        printedLine = stdoutBuf.trim();
      }
      if (isCancelled(itemId)) {
        reject(new CancelledItemError());
        return;
      }
      if (code !== 0) {
        const lastErr = stderrTail.trim().split(/\r?\n/).slice(-3).join(' ');
        reject(new Error(`Link download failed (exit ${code}): ${lastErr || 'Check URL or network.'}`));
        return;
      }
      resolve();
    });
  });

  if (printedLine.includes('|||')) {
    const splitIdx = printedLine.lastIndexOf('|||');
    const title = printedLine.slice(0, splitIdx).trim();
    const filepath = printedLine.slice(splitIdx + 3).trim();
    if (filepath && fs.existsSync(filepath)) {
      return { downloadedPath: filepath, title: title || path.basename(filepath, path.extname(filepath)) };
    }
  }

  const files = fs
    .readdirSync(tempDir)
    .map((f) => path.join(tempDir, f))
    .filter((p) => fs.statSync(p).isFile());
  if (files.length === 0) {
    throw new Error('yt-dlp finished without saving any audio file.');
  }
  const fallback = files[0];
  return {
    downloadedPath: fallback,
    title: path.basename(fallback, path.extname(fallback)),
  };
}

async function runFfmpegCommand(params: {
  itemId: string;
  ffmpegPath: string;
  args: string[];
  outputPath: string;
  totalDuration: number;
  basePct: number;
  pctSpan: number;
  stageLabel: string;
}): Promise<void> {
  const { itemId, ffmpegPath, args, outputPath, totalDuration, basePct, pctSpan, stageLabel } = params;
  const denom = Math.max(totalDuration, 0.1);

  await new Promise<void>((resolve, reject) => {
    const proc = spawn(ffmpegPath, args);
    activeChild = proc;
    let stderrTail = '';

    const handleProgressText = (text: string) => {
      const sec = parseFfmpegAudioProgressSeconds(text);
      if (sec !== null) {
        const ratio = Math.min(1, Math.max(0, sec / denom));
        const pct = Math.min(99, Math.round(basePct + ratio * pctSpan));
        emit({
          type: 'progress',
          itemId,
          status: 'converting',
          percent: pct,
          stage: stageLabel,
        });
      }
    };

    proc.stdout.on('data', (chunk: Buffer) => {
      handleProgressText(chunk.toString());
    });
    proc.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString();
      stderrTail = (stderrTail + text).slice(-8192);
      handleProgressText(text);
    });
    proc.on('error', (err) => {
      activeChild = null;
      reject(new Error(`Failed to start FFmpeg: ${err.message}`));
    });
    proc.on('close', (code) => {
      activeChild = null;
      if (isCancelled(itemId)) {
        try {
          if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
        } catch {
          // ignore
        }
        reject(new CancelledItemError());
        return;
      }
      if (code !== 0) {
        try {
          if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
        } catch {
          // ignore
        }
        reject(new Error(classifyAudioExtractError(stderrTail, code)));
        return;
      }
      resolve();
    });
  });
}

async function copyConcatMultiClips(params: {
  itemId: string;
  ffmpegPath: string;
  inputPath: string;
  outputPath: string;
  clips: AudioClipRange[];
  tempDir: string;
  options: AudioExtractOptions;
  totalDuration: number;
  basePct: number;
  pctSpan: number;
}): Promise<void> {
  const { itemId, ffmpegPath, inputPath, outputPath, clips, tempDir, options, totalDuration, basePct, pctSpan } = params;
  fs.mkdirSync(tempDir, { recursive: true });
  const ext = path.extname(outputPath);
  const segPaths: string[] = [];

  for (let i = 0; i < clips.length; i++) {
    if (isCancelled(itemId)) throw new CancelledItemError();
    const segPath = path.join(tempDir, `seg_${i}${ext}`);
    const segArgs = buildAudioExtractFfmpegArgs({
      inputPath,
      outputPath: segPath,
      options,
      clips: [clips[i]],
    });
    const segDur = Math.max(0.1, clips[i].end - clips[i].start);
    const segWeight = (segDur / Math.max(totalDuration, 0.1)) * pctSpan * 0.85;
    const segBase = basePct + Math.round((i / clips.length) * pctSpan * 0.85);
    await runFfmpegCommand({
      itemId,
      ffmpegPath,
      args: segArgs,
      outputPath: segPath,
      totalDuration: segDur,
      basePct: segBase,
      pctSpan: Math.max(1, segWeight),
      stageLabel: `Copying audio segment ${i + 1}/${clips.length}...`,
    });
    segPaths.push(segPath);
  }

  const listPath = path.join(tempDir, 'concat.txt');
  const concatLines = segPaths
    .map((p) => `file '${p.replace(/'/g, "'\\''")}'`)
    .join('\n');
  fs.writeFileSync(listPath, concatLines, 'utf8');

  const concatArgs = [
    '-y',
    '-hide_banner',
    '-progress',
    'pipe:1',
    '-nostats',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    listPath,
    '-c',
    'copy',
    ...(ext.toLowerCase() === '.m4a' ? ['-movflags', '+faststart'] : []),
    outputPath,
  ];
  await runFfmpegCommand({
    itemId,
    ffmpegPath,
    args: concatArgs,
    outputPath,
    totalDuration,
    basePct: Math.min(95, basePct + Math.round(pctSpan * 0.85)),
    pctSpan: Math.max(1, pctSpan * 0.14),
    stageLabel: 'Joining copied audio segments...',
  });
}

async function processQueue(): Promise<void> {
  const { items, options, ffmpegPath, ffprobePath, resourcesPath } = init;
  const tools = resolveAudioTools({ ffmpegPath, ffprobePath, resourcesPath });

  if (!tools.ffmpegAvailable || !tools.ffmpegPath) {
    for (const item of items) {
      emit({
        type: 'item-error',
        itemId: item.id,
        error: 'FFmpeg could not be found. Reinstall LLBS Cuts or add FFmpeg to PATH.',
      });
    }
    emit({ type: 'queue-done', cancelled: false });
    return;
  }

  if (!options.outputDir || !options.outputDir.trim()) {
    for (const item of items) {
      emit({
        type: 'item-error',
        itemId: item.id,
        error: 'Please choose a valid output folder first.',
      });
    }
    emit({ type: 'queue-done', cancelled: false });
    return;
  }

  const resolvedOutDir = path.resolve(options.outputDir);
  try {
    fs.mkdirSync(resolvedOutDir, { recursive: true });
    fs.accessSync(resolvedOutDir, fs.constants.W_OK);
  } catch {
    for (const item of items) {
      emit({
        type: 'item-error',
        itemId: item.id,
        error: `Output folder is not writable: ${resolvedOutDir}`,
      });
    }
    emit({ type: 'queue-done', cancelled: false });
    return;
  }

  for (const item of items) {
    if (isCancelled(item.id)) {
      emit({ type: 'item-error', itemId: item.id, error: 'Cancelled', cancelled: true });
      continue;
    }

    activeItemId = item.id;
    const jobTempDir = path.join(os.tmpdir(), 'llbs-cuts-audio-extract', `${item.id}-${Date.now()}`);

    try {
      let actualInputPath = item.source;
      let stemName = sanitizeOutputStem(
        item.label || path.basename(item.source, path.extname(item.source))
      );
      let basePct = 0;

      if (item.kind === 'url') {
        if (!isValidVideoUrl(item.source)) {
          throw new Error('Invalid video URL. Paste a link starting with http:// or https://');
        }
        if (!tools.ytdlpAvailable || !tools.ytdlpCommand) {
          throw new Error(getYtDlpMissingMessage());
        }
        emit({
          type: 'progress',
          itemId: item.id,
          status: 'downloading',
          percent: 2,
          stage: 'Starting yt-dlp download...',
        });
        const dl = await downloadUrlWithYtDlp({
          itemId: item.id,
          url: item.source.trim(),
          tempDir: jobTempDir,
          ytdlpCommand: tools.ytdlpCommand,
          ytdlpArgsPrefix: tools.ytdlpArgsPrefix,
          ffmpegPath: tools.ffmpegPath,
        });
        actualInputPath = dl.downloadedPath;
        stemName = sanitizeOutputStem(dl.title);
        basePct = 46;
      } else {
        actualInputPath = path.resolve(item.source);
        if (!fs.existsSync(actualInputPath)) {
          throw new Error(`Video file not found: ${path.basename(actualInputPath)}`);
        }
        const rawStem = path.basename(actualInputPath, path.extname(actualInputPath));
        const hasCutRange = Boolean(item.clips && item.clips.length > 0);
        stemName = sanitizeOutputStem(hasCutRange ? `${rawStem}_cut` : rawStem);
      }

      if (isCancelled(item.id)) throw new CancelledItemError();

      emit({
        type: 'progress',
        itemId: item.id,
        status: 'probing',
        percent: Math.max(basePct + 4, 8),
        stage: 'Inspecting audio stream...',
      });

      const probe = await probeAudioStream(tools.ffprobePath, tools.ffmpegPath, actualInputPath);
      if (!probe.hasAudio) {
        throw new Error(`No audio stream found in "${path.basename(actualInputPath)}".`);
      }

      if (isCancelled(item.id)) throw new CancelledItemError();

      const ext = getOutputExtension(options.format, probe.codecName);
      const desiredOutput = path.join(resolvedOutDir, `${stemName}${ext}`);
      const finalOutputPath = await resolveConflictDecision(
        item.id,
        stemName,
        desiredOutput,
        options.conflictPolicy
      );

      if (!finalOutputPath) {
        emit({
          type: 'item-error',
          itemId: item.id,
          error: 'Skipped (file already exists).',
          cancelled: true,
        });
        continue;
      }

      const targetDuration = computeTargetDuration(probe.duration, item.clips);
      const convertBase = item.kind === 'url' ? 50 : 12;
      const pctSpan = 99 - convertBase;
      const stageLabel =
        options.format === 'copy'
          ? 'Copying original audio stream...'
          : `Extracting ${options.format.toUpperCase()} audio...`;

      emit({
        type: 'progress',
        itemId: item.id,
        status: 'converting',
        percent: convertBase,
        stage: stageLabel,
      });

      const validClips = (item.clips ?? []).filter(
        (c) => Number.isFinite(c.start) && Number.isFinite(c.end) && c.end > c.start
      );

      if (validClips.length > 1 && options.format === 'copy') {
        await copyConcatMultiClips({
          itemId: item.id,
          ffmpegPath: tools.ffmpegPath,
          inputPath: actualInputPath,
          outputPath: finalOutputPath,
          clips: validClips,
          tempDir: path.join(jobTempDir, 'concat'),
          options,
          totalDuration: targetDuration,
          basePct: convertBase,
          pctSpan,
        });
      } else {
        const ffArgs = buildAudioExtractFfmpegArgs({
          inputPath: actualInputPath,
          outputPath: finalOutputPath,
          options,
          clips: validClips.length > 0 ? validClips : undefined,
        });
        await runFfmpegCommand({
          itemId: item.id,
          ffmpegPath: tools.ffmpegPath,
          args: ffArgs,
          outputPath: finalOutputPath,
          totalDuration: targetDuration,
          basePct: convertBase,
          pctSpan,
          stageLabel,
        });
      }

      if (!fs.existsSync(finalOutputPath)) {
        throw new Error('Conversion completed but output audio file was not created.');
      }

      const stat = fs.statSync(finalOutputPath);
      const outProbe = await probeAudioStream(tools.ffprobePath, tools.ffmpegPath, finalOutputPath).catch(
        () => null
      );

      emit({
        type: 'progress',
        itemId: item.id,
        status: 'converting',
        percent: 100,
        stage: 'Done',
      });

      emit({
        type: 'item-done',
        result: {
          itemId: item.id,
          sourceLabel: stemName,
          outputPath: finalOutputPath,
          fileName: path.basename(finalOutputPath),
          format: options.format,
          codecName: outProbe?.codecName || probe.codecName,
          fileSizeBytes: stat.size,
          duration: outProbe?.duration || targetDuration || probe.duration,
          sampleRate:
            outProbe?.sampleRate ||
            (options.format !== 'copy' && options.sampleRate !== 'original'
              ? Number(options.sampleRate)
              : probe.sampleRate),
          channels:
            outProbe?.channels ||
            (options.format !== 'copy' && options.monoMixdown ? 1 : probe.channels),
          createdAt: new Date().toISOString(),
        },
      });
    } catch (err) {
      const cancelled = err instanceof CancelledItemError || isCancelled(item.id);
      emit({
        type: 'item-error',
        itemId: item.id,
        error: cancelled
          ? 'Cancelled'
          : err instanceof Error
            ? err.message
            : 'Audio extraction failed.',
        cancelled,
      });
    } finally {
      activeChild = null;
      activeItemId = null;
      try {
        if (fs.existsSync(jobTempDir)) {
          fs.rmSync(jobTempDir, { recursive: true, force: true });
        }
      } catch {
        // ignore temp cleanup errors
      }
    }
  }

  emit({ type: 'queue-done', cancelled: cancelAllFlag });
}

void processQueue();

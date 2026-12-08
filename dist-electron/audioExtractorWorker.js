"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_child_process_1 = require("node:child_process");
const node_fs_1 = __importDefault(require("node:fs"));
const node_os_1 = __importDefault(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
const node_worker_threads_1 = require("node:worker_threads");
const audioExtract_1 = require("./audioExtract");
class CancelledItemError extends Error {
    constructor(msg = 'Cancelled by user.') {
        super(msg);
        this.name = 'CancelledItemError';
    }
}
const init = node_worker_threads_1.workerData;
let cancelAllFlag = false;
const cancelledItemIds = new Set();
let activeItemId = null;
let activeChild = null;
let conflictAllPolicy = null;
const pendingConflicts = new Map();
function emit(msg) {
    node_worker_threads_1.parentPort?.postMessage(msg);
}
node_worker_threads_1.parentPort?.on('message', (msg) => {
    if (msg.type === 'cancel-all') {
        cancelAllFlag = true;
        if (activeChild) {
            (0, audioExtract_1.killChildProcessTree)(activeChild);
        }
        for (const [cid, resolve] of pendingConflicts.entries()) {
            pendingConflicts.delete(cid);
            resolve({ decision: 'skip' });
        }
    }
    else if (msg.type === 'cancel-item') {
        cancelledItemIds.add(msg.itemId);
        if (activeItemId === msg.itemId && activeChild) {
            (0, audioExtract_1.killChildProcessTree)(activeChild);
        }
        for (const [cid, resolve] of pendingConflicts.entries()) {
            if (cid.startsWith(`${msg.itemId}:`)) {
                pendingConflicts.delete(cid);
                resolve({ decision: 'skip' });
            }
        }
    }
    else if (msg.type === 'conflict-decision') {
        const resolver = pendingConflicts.get(msg.conflictId);
        if (resolver) {
            pendingConflicts.delete(msg.conflictId);
            resolver({ decision: msg.decision, applyToAll: msg.applyToAll });
        }
    }
});
function isCancelled(itemId) {
    return cancelAllFlag || cancelledItemIds.has(itemId);
}
async function resolveConflictDecision(itemId, sourceLabel, desiredPath, policy) {
    if (!node_fs_1.default.existsSync(desiredPath)) {
        return desiredPath;
    }
    if (policy === 'overwrite' || conflictAllPolicy === 'overwrite') {
        return desiredPath;
    }
    if (policy === 'rename' || conflictAllPolicy === 'rename') {
        return (0, audioExtract_1.resolveUniqueOutputPath)(desiredPath);
    }
    if (conflictAllPolicy === 'skip') {
        return null;
    }
    const renamedPath = (0, audioExtract_1.resolveUniqueOutputPath)(desiredPath);
    const conflictId = `${itemId}:${Date.now()}`;
    const res = await new Promise((resolve) => {
        pendingConflicts.set(conflictId, resolve);
        emit({
            type: 'conflict',
            conflictId,
            itemId,
            sourceLabel,
            existingPath: desiredPath,
            renamedPath,
        });
    });
    if (res.applyToAll) {
        conflictAllPolicy = res.decision;
    }
    if (res.decision === 'skip')
        return null;
    if (res.decision === 'overwrite')
        return desiredPath;
    return renamedPath;
}
async function downloadUrlWithYtDlp(params) {
    const { itemId, url, tempDir, ytdlpCommand, ytdlpArgsPrefix, ffmpegPath } = params;
    node_fs_1.default.mkdirSync(tempDir, { recursive: true });
    const outTemplate = node_path_1.default.join(tempDir, '%(id)s.%(ext)s');
    const args = [
        ...ytdlpArgsPrefix,
        '--no-playlist',
        '--newline',
        '--progress',
        '-f',
        'bestaudio/best',
        '--ffmpeg-location',
        node_path_1.default.dirname(ffmpegPath),
        '--print',
        'after_move:%(title)s|||%(filepath)s',
        '-o',
        outTemplate,
        url,
    ];
    let printedLine = '';
    let stderrTail = '';
    await new Promise((resolve, reject) => {
        const proc = (0, node_child_process_1.spawn)(ytdlpCommand, args);
        activeChild = proc;
        let stdoutBuf = '';
        proc.stdout.on('data', (chunk) => {
            stdoutBuf += chunk.toString();
            const lines = stdoutBuf.split(/\r?\n/);
            stdoutBuf = lines.pop() ?? '';
            for (const line of lines) {
                if (line.includes('|||')) {
                    printedLine = line.trim();
                }
                else {
                    const pct = (0, audioExtract_1.parseYtdlpProgressPercent)(line);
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
        proc.stderr.on('data', (chunk) => {
            const text = chunk.toString();
            stderrTail = (stderrTail + text).slice(-8000);
            for (const line of text.split(/\r?\n/)) {
                const pct = (0, audioExtract_1.parseYtdlpProgressPercent)(line);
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
        if (filepath && node_fs_1.default.existsSync(filepath)) {
            return { downloadedPath: filepath, title: title || node_path_1.default.basename(filepath, node_path_1.default.extname(filepath)) };
        }
    }
    const files = node_fs_1.default
        .readdirSync(tempDir)
        .map((f) => node_path_1.default.join(tempDir, f))
        .filter((p) => node_fs_1.default.statSync(p).isFile());
    if (files.length === 0) {
        throw new Error('yt-dlp finished without saving any audio file.');
    }
    const fallback = files[0];
    return {
        downloadedPath: fallback,
        title: node_path_1.default.basename(fallback, node_path_1.default.extname(fallback)),
    };
}
async function runFfmpegCommand(params) {
    const { itemId, ffmpegPath, args, outputPath, totalDuration, basePct, pctSpan, stageLabel } = params;
    const denom = Math.max(totalDuration, 0.1);
    await new Promise((resolve, reject) => {
        const proc = (0, node_child_process_1.spawn)(ffmpegPath, args);
        activeChild = proc;
        let stderrTail = '';
        const handleProgressText = (text) => {
            const sec = (0, audioExtract_1.parseFfmpegAudioProgressSeconds)(text);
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
        proc.stdout.on('data', (chunk) => {
            handleProgressText(chunk.toString());
        });
        proc.stderr.on('data', (chunk) => {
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
                    if (node_fs_1.default.existsSync(outputPath))
                        node_fs_1.default.unlinkSync(outputPath);
                }
                catch {
                    // ignore
                }
                reject(new CancelledItemError());
                return;
            }
            if (code !== 0) {
                try {
                    if (node_fs_1.default.existsSync(outputPath))
                        node_fs_1.default.unlinkSync(outputPath);
                }
                catch {
                    // ignore
                }
                reject(new Error((0, audioExtract_1.classifyAudioExtractError)(stderrTail, code)));
                return;
            }
            resolve();
        });
    });
}
async function copyConcatMultiClips(params) {
    const { itemId, ffmpegPath, inputPath, outputPath, clips, tempDir, options, totalDuration, basePct, pctSpan } = params;
    node_fs_1.default.mkdirSync(tempDir, { recursive: true });
    const ext = node_path_1.default.extname(outputPath);
    const segPaths = [];
    for (let i = 0; i < clips.length; i++) {
        if (isCancelled(itemId))
            throw new CancelledItemError();
        const segPath = node_path_1.default.join(tempDir, `seg_${i}${ext}`);
        const segArgs = (0, audioExtract_1.buildAudioExtractFfmpegArgs)({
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
    const listPath = node_path_1.default.join(tempDir, 'concat.txt');
    const concatLines = segPaths
        .map((p) => `file '${p.replace(/'/g, "'\\''")}'`)
        .join('\n');
    node_fs_1.default.writeFileSync(listPath, concatLines, 'utf8');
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
async function processQueue() {
    const { items, options, ffmpegPath, ffprobePath, resourcesPath } = init;
    const tools = (0, audioExtract_1.resolveAudioTools)({ ffmpegPath, ffprobePath, resourcesPath });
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
    const resolvedOutDir = node_path_1.default.resolve(options.outputDir);
    try {
        node_fs_1.default.mkdirSync(resolvedOutDir, { recursive: true });
        node_fs_1.default.accessSync(resolvedOutDir, node_fs_1.default.constants.W_OK);
    }
    catch {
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
        const jobTempDir = node_path_1.default.join(node_os_1.default.tmpdir(), 'llbs-cuts-audio-extract', `${item.id}-${Date.now()}`);
        try {
            let actualInputPath = item.source;
            let stemName = (0, audioExtract_1.sanitizeOutputStem)(item.label || node_path_1.default.basename(item.source, node_path_1.default.extname(item.source)));
            let basePct = 0;
            if (item.kind === 'url') {
                if (!(0, audioExtract_1.isValidVideoUrl)(item.source)) {
                    throw new Error('Invalid video URL. Paste a link starting with http:// or https://');
                }
                if (!tools.ytdlpAvailable || !tools.ytdlpCommand) {
                    throw new Error((0, audioExtract_1.getYtDlpMissingMessage)());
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
                stemName = (0, audioExtract_1.sanitizeOutputStem)(dl.title);
                basePct = 46;
            }
            else {
                actualInputPath = node_path_1.default.resolve(item.source);
                if (!node_fs_1.default.existsSync(actualInputPath)) {
                    throw new Error(`Video file not found: ${node_path_1.default.basename(actualInputPath)}`);
                }
                const rawStem = node_path_1.default.basename(actualInputPath, node_path_1.default.extname(actualInputPath));
                const hasCutRange = Boolean(item.clips && item.clips.length > 0);
                stemName = (0, audioExtract_1.sanitizeOutputStem)(hasCutRange ? `${rawStem}_cut` : rawStem);
            }
            if (isCancelled(item.id))
                throw new CancelledItemError();
            emit({
                type: 'progress',
                itemId: item.id,
                status: 'probing',
                percent: Math.max(basePct + 4, 8),
                stage: 'Inspecting audio stream...',
            });
            const probe = await (0, audioExtract_1.probeAudioStream)(tools.ffprobePath, tools.ffmpegPath, actualInputPath);
            if (!probe.hasAudio) {
                throw new Error(`No audio stream found in "${node_path_1.default.basename(actualInputPath)}".`);
            }
            if (isCancelled(item.id))
                throw new CancelledItemError();
            const ext = (0, audioExtract_1.getOutputExtension)(options.format, probe.codecName);
            const desiredOutput = node_path_1.default.join(resolvedOutDir, `${stemName}${ext}`);
            const finalOutputPath = await resolveConflictDecision(item.id, stemName, desiredOutput, options.conflictPolicy);
            if (!finalOutputPath) {
                emit({
                    type: 'item-error',
                    itemId: item.id,
                    error: 'Skipped (file already exists).',
                    cancelled: true,
                });
                continue;
            }
            const targetDuration = (0, audioExtract_1.computeTargetDuration)(probe.duration, item.clips);
            const convertBase = item.kind === 'url' ? 50 : 12;
            const pctSpan = 99 - convertBase;
            const stageLabel = options.format === 'copy'
                ? 'Copying original audio stream...'
                : `Extracting ${options.format.toUpperCase()} audio...`;
            emit({
                type: 'progress',
                itemId: item.id,
                status: 'converting',
                percent: convertBase,
                stage: stageLabel,
            });
            const validClips = (item.clips ?? []).filter((c) => Number.isFinite(c.start) && Number.isFinite(c.end) && c.end > c.start);
            if (validClips.length > 1 && options.format === 'copy') {
                await copyConcatMultiClips({
                    itemId: item.id,
                    ffmpegPath: tools.ffmpegPath,
                    inputPath: actualInputPath,
                    outputPath: finalOutputPath,
                    clips: validClips,
                    tempDir: node_path_1.default.join(jobTempDir, 'concat'),
                    options,
                    totalDuration: targetDuration,
                    basePct: convertBase,
                    pctSpan,
                });
            }
            else {
                const ffArgs = (0, audioExtract_1.buildAudioExtractFfmpegArgs)({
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
            if (!node_fs_1.default.existsSync(finalOutputPath)) {
                throw new Error('Conversion completed but output audio file was not created.');
            }
            const stat = node_fs_1.default.statSync(finalOutputPath);
            const outProbe = await (0, audioExtract_1.probeAudioStream)(tools.ffprobePath, tools.ffmpegPath, finalOutputPath).catch(() => null);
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
                    fileName: node_path_1.default.basename(finalOutputPath),
                    format: options.format,
                    codecName: outProbe?.codecName || probe.codecName,
                    fileSizeBytes: stat.size,
                    duration: outProbe?.duration || targetDuration || probe.duration,
                    sampleRate: outProbe?.sampleRate ||
                        (options.format !== 'copy' && options.sampleRate !== 'original'
                            ? Number(options.sampleRate)
                            : probe.sampleRate),
                    channels: outProbe?.channels ||
                        (options.format !== 'copy' && options.monoMixdown ? 1 : probe.channels),
                    createdAt: new Date().toISOString(),
                },
            });
        }
        catch (err) {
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
        }
        finally {
            activeChild = null;
            activeItemId = null;
            try {
                if (node_fs_1.default.existsSync(jobTempDir)) {
                    node_fs_1.default.rmSync(jobTempDir, { recursive: true, force: true });
                }
            }
            catch {
                // ignore temp cleanup errors
            }
        }
    }
    emit({ type: 'queue-done', cancelled: cancelAllFlag });
}
void processQueue();
//# sourceMappingURL=audioExtractorWorker.js.map
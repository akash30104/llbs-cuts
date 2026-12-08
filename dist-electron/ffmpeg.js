"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getFfmpegPath = getFfmpegPath;
exports.getFfprobePath = getFfprobePath;
exports.probeWithFfmpeg = probeWithFfmpeg;
exports.probeVideo = probeVideo;
exports.computeExportDuration = computeExportDuration;
exports.buildFfmpegArgs = buildFfmpegArgs;
exports.parseFfmpegProgressTime = parseFfmpegProgressTime;
exports.buildFfmpegArgsWithExtraAudio = buildFfmpegArgsWithExtraAudio;
exports.startFfmpegExport = startFfmpegExport;
exports.startThumbnailStripGeneration = startThumbnailStripGeneration;
const node_child_process_1 = require("node:child_process");
const node_fs_1 = __importDefault(require("node:fs"));
const node_os_1 = __importDefault(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
const ffmpeg_static_1 = __importDefault(require("ffmpeg-static"));
const ffprobe_static_1 = __importDefault(require("ffprobe-static"));
const logger_1 = require("./logger");
const processCleanup_1 = require("./processCleanup");
function resolveUnpackedBinary(binaryPath) {
    if (!binaryPath) {
        throw new Error('FFmpeg/FFprobe binary path could not be resolved.');
    }
    const unpacked = binaryPath.replace(/app\.asar([\\/])/i, 'app.asar.unpacked$1');
    if (node_fs_1.default.existsSync(unpacked)) {
        return unpacked;
    }
    return binaryPath;
}
let cachedSystemFfmpeg;
let cachedSystemFfprobe;
function findSystemBinary(name) {
    try {
        const cmd = process.platform === 'win32' ? 'where' : 'which';
        const out = (0, node_child_process_1.execFileSync)(cmd, [name], { encoding: 'utf8', timeout: 2000 }).trim();
        const first = out.split(/\r?\n/).find((line) => line.trim() && node_fs_1.default.existsSync(line.trim()));
        if (first)
            return first.trim();
    }
    catch {
        // try fallback paths
    }
    if (process.platform !== 'win32') {
        for (const dir of ['/opt/homebrew/bin', '/usr/local/bin', node_path_1.default.join(node_os_1.default.homedir(), '.local', 'bin')]) {
            const candidate = node_path_1.default.join(dir, name);
            if (node_fs_1.default.existsSync(candidate))
                return candidate;
        }
    }
    return null;
}
function getFfmpegPath() {
    if (cachedSystemFfmpeg === undefined) {
        cachedSystemFfmpeg = findSystemBinary('ffmpeg');
    }
    return cachedSystemFfmpeg || resolveUnpackedBinary(ffmpeg_static_1.default);
}
function getFfprobePath() {
    if (cachedSystemFfprobe === undefined) {
        cachedSystemFfprobe = findSystemBinary('ffprobe');
    }
    return cachedSystemFfprobe || resolveUnpackedBinary(ffprobe_static_1.default?.path);
}
function parseFps(rateStr) {
    if (!rateStr || rateStr === '0/0')
        return 30;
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
async function runFfprobeJson(ffprobeBin, resolvedPath) {
    const rawJson = await new Promise((resolve, reject) => {
        const proc = (0, processCleanup_1.registerChildProcess)((0, node_child_process_1.spawn)(ffprobeBin, [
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
        proc.stdout.on('data', (chunk) => {
            stdout += chunk.toString();
        });
        proc.stderr.on('data', (chunk) => {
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
    return JSON.parse(rawJson);
}
function parseDurationClock(str) {
    const parts = str.split(':').map(Number);
    if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n)))
        return 0;
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
}
async function probeWithFfmpeg(ffmpegBin, resolvedPath) {
    const stderr = await new Promise((resolve, reject) => {
        const proc = (0, processCleanup_1.registerChildProcess)((0, node_child_process_1.spawn)(ffmpegBin, ['-hide_banner', '-i', resolvedPath]));
        let errText = '';
        proc.stderr.on('data', (chunk) => {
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
    const stat = node_fs_1.default.statSync(resolvedPath);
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
function getFallbackFfprobeCandidates() {
    const exe = process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe';
    const candidates = [exe];
    if (process.platform !== 'win32') {
        candidates.push(node_path_1.default.join(node_os_1.default.homedir(), '.local', 'bin', 'ffprobe'), '/opt/homebrew/bin/ffprobe', '/usr/local/bin/ffprobe');
    }
    return candidates;
}
async function probeVideo(filePath) {
    const resolvedPath = node_path_1.default.resolve(filePath);
    if (!node_fs_1.default.existsSync(resolvedPath)) {
        throw new Error(`Video file not found: ${node_path_1.default.basename(resolvedPath)}`);
    }
    const stat = node_fs_1.default.statSync(resolvedPath);
    let parsed = null;
    const candidates = [getFfprobePath(), ...getFallbackFfprobeCandidates()];
    for (const candidate of candidates) {
        try {
            parsed = await runFfprobeJson(candidate, resolvedPath);
            break;
        }
        catch {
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
    const sideRotate = Number(videoStream.side_data_list?.find((d) => typeof d.rotation === 'number')?.rotation ?? 0);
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
    const isVfr = Boolean(videoStream.avg_frame_rate && videoStream.r_frame_rate) &&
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
function computeExportDuration(state) {
    if (state.clips.length === 0)
        return state.duration;
    return state.clips.reduce((sum, clip) => sum + Math.max(0, clip.end - clip.start), 0);
}
function getVideoEncoderArgs(encoder, crf) {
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
function buildFfmpegArgs(state, outputPath, options = {}) {
    if (!state.sourcePath) {
        throw new Error('Cannot build FFmpeg arguments without a sourcePath.');
    }
    if (!outputPath || !outputPath.trim()) {
        throw new Error('Output path is required.');
    }
    const crf = options.crf ?? 18;
    const videoEncoder = options.videoEncoder ?? 'libx264';
    const clips = state.clips.length > 0
        ? state.clips
        : [{ id: 'clip-1', start: 0, end: state.duration }];
    const hasAudio = state.hasAudio !== false;
    const hasOddSource = state.width % 2 !== 0 || state.height % 2 !== 0;
    let videoFilter = null;
    if (state.crop) {
        videoFilter = `crop=${state.crop.width}:${state.crop.height}:${state.crop.x}:${state.crop.y}`;
    }
    else if (hasOddSource) {
        videoFilter = 'pad=ceil(iw/2)*2:ceil(ih/2)*2';
    }
    const args = ['-y'];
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
        }
        else {
            args.push('-an');
        }
        args.push('-movflags', '+faststart', outputPath);
        return args;
    }
    const streamInputs = [];
    clips.forEach((clip, idx) => {
        args.push('-ss', clip.start.toFixed(3), '-to', clip.end.toFixed(3), '-i', state.sourcePath);
        streamInputs.push(hasAudio ? `[${idx}:v][${idx}:a]` : `[${idx}:v]`);
    });
    const filterParts = [];
    if (hasAudio) {
        if (videoFilter) {
            filterParts.push(`${streamInputs.join('')}concat=n=${clips.length}:v=1:a=1[vcat][aout]`);
            filterParts.push(`[vcat]${videoFilter}[vout]`);
        }
        else {
            filterParts.push(`${streamInputs.join('')}concat=n=${clips.length}:v=1:a=1[vout][aout]`);
        }
    }
    else {
        if (videoFilter) {
            filterParts.push(`${streamInputs.join('')}concat=n=${clips.length}:v=1:a=0[vcat]`);
            filterParts.push(`[vcat]${videoFilter}[vout]`);
        }
        else {
            filterParts.push(`${streamInputs.join('')}concat=n=${clips.length}:v=1:a=0[vout]`);
        }
    }
    args.push('-filter_complex', filterParts.join(';'), '-map', '[vout]');
    if (hasAudio) {
        args.push('-map', '[aout]', '-c:a', 'aac');
    }
    else {
        args.push('-an');
    }
    args.push(...encoderArgs, '-movflags', '+faststart', outputPath);
    return args;
}
function parseFfmpegProgressTime(stderrLine) {
    const match = /time=(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderrLine);
    if (!match)
        return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    const seconds = Number(match[3]);
    if (!Number.isFinite(hours) || !Number.isFinite(minutes) || !Number.isFinite(seconds)) {
        return null;
    }
    return hours * 3600 + minutes * 60 + seconds;
}
function classifyFfmpegError(stderrTail, exitCode) {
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
function getHardwareCandidates() {
    if (process.platform === 'darwin')
        return ['h264_videotoolbox'];
    if (process.platform === 'win32')
        return ['h264_nvenc', 'h264_qsv', 'h264_amf'];
    return [];
}
function buildFfmpegArgsWithExtraAudio(state, outputPath, options) {
    const tracks = options.extraAudioTracks.filter((t) => t.filePath && node_fs_1.default.existsSync(t.filePath));
    if (tracks.length === 0) {
        return buildFfmpegArgs(state, outputPath, options);
    }
    if (!state.sourcePath) {
        throw new Error('Cannot build FFmpeg arguments without a sourcePath.');
    }
    const crf = options.crf ?? 18;
    const videoEncoder = options.videoEncoder ?? 'libx264';
    const clips = state.clips.length > 0
        ? state.clips
        : [{ id: 'clip-1', start: 0, end: state.duration }];
    const hasOddSource = state.width % 2 !== 0 || state.height % 2 !== 0;
    const hasCleanedDialogue = tracks.some((t) => t.role === 'cleaned-dialogue');
    const keepBaseAudio = state.hasAudio !== false && !hasCleanedDialogue;
    let videoFilter = null;
    if (state.crop) {
        videoFilter = `crop=${state.crop.width}:${state.crop.height}:${state.crop.x}:${state.crop.y}`;
    }
    else if (hasOddSource) {
        videoFilter = 'pad=ceil(iw/2)*2:ceil(ih/2)*2';
    }
    const args = ['-y'];
    const encoderArgs = getVideoEncoderArgs(videoEncoder, crf);
    const filterParts = [];
    const baseStreamInputs = [];
    clips.forEach((clip, idx) => {
        args.push('-ss', clip.start.toFixed(3), '-to', clip.end.toFixed(3), '-i', state.sourcePath);
        baseStreamInputs.push(keepBaseAudio ? `[${idx}:v][${idx}:a]` : `[${idx}:v]`);
    });
    if (clips.length === 1) {
        if (videoFilter) {
            filterParts.push(`[0:v]${videoFilter}[vout]`);
        }
        else {
            filterParts.push(`[0:v]null[vout]`);
        }
        if (keepBaseAudio) {
            filterParts.push(`[0:a]anull[abase]`);
        }
    }
    else if (keepBaseAudio) {
        if (videoFilter) {
            filterParts.push(`${baseStreamInputs.join('')}concat=n=${clips.length}:v=1:a=1[vcat][abase]`);
            filterParts.push(`[vcat]${videoFilter}[vout]`);
        }
        else {
            filterParts.push(`${baseStreamInputs.join('')}concat=n=${clips.length}:v=1:a=1[vout][abase]`);
        }
    }
    else if (videoFilter) {
        filterParts.push(`${baseStreamInputs.join('')}concat=n=${clips.length}:v=1:a=0[vcat]`);
        filterParts.push(`[vcat]${videoFilter}[vout]`);
    }
    else {
        filterParts.push(`${baseStreamInputs.join('')}concat=n=${clips.length}:v=1:a=0[vout]`);
    }
    const mixLabels = [];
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
        filterParts.push(`[${inIdx}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${vol.toFixed(2)},adelay=${delayMs}:all=1[atr${i}]`);
        mixLabels.push(`[atr${i}]`);
    });
    if (mixLabels.length === 1) {
        filterParts.push(`${mixLabels[0]}anull[aout]`);
    }
    else {
        filterParts.push(`${mixLabels.join('')}amix=inputs=${mixLabels.length}:duration=first:dropout_transition=2:normalize=0,alimiter=limit=0.95[aout]`);
    }
    args.push('-filter_complex', filterParts.join(';'), '-map', '[vout]', '-map', '[aout]', ...encoderArgs, '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', outputPath);
    return args;
}
function startFfmpegExport(state, outputPath, onProgress, options = {}) {
    const resolvedOut = node_path_1.default.resolve(outputPath);
    // Verify source still exists before starting
    if (!state.sourcePath || !node_fs_1.default.existsSync(state.sourcePath)) {
        return {
            cancel: () => { },
            promise: Promise.reject(new Error('Source video file was moved or deleted. Please reopen the file.')),
        };
    }
    // Verify output folder is writable
    try {
        const outDir = node_path_1.default.dirname(resolvedOut);
        node_fs_1.default.mkdirSync(outDir, { recursive: true });
        node_fs_1.default.accessSync(outDir, node_fs_1.default.constants.W_OK);
    }
    catch {
        return {
            cancel: () => { },
            promise: Promise.reject(new Error(`Export folder is not writable: ${node_path_1.default.dirname(resolvedOut)}`)),
        };
    }
    const ffmpegBin = getFfmpegPath();
    const totalDuration = Math.max(computeExportDuration(state), 0.1);
    const crf = options.crf ?? 18;
    const encoders = options.hardwareAcceleration
        ? [...getHardwareCandidates(), 'libx264']
        : ['libx264'];
    let currentProc = null;
    let cancelled = false;
    const runAttempt = (encoder) => {
        const args = options.extraAudioTracks && options.extraAudioTracks.length > 0
            ? buildFfmpegArgsWithExtraAudio(state, resolvedOut, {
                crf,
                videoEncoder: encoder,
                extraAudioTracks: options.extraAudioTracks,
            })
            : buildFfmpegArgs(state, resolvedOut, { crf, videoEncoder: encoder });
        logger_1.logger.info(`Starting FFmpeg export (${encoder}, crf=${crf}): ${args.join(' ')}`);
        return new Promise((resolve, reject) => {
            const proc = (0, processCleanup_1.registerChildProcess)((0, node_child_process_1.spawn)(ffmpegBin, args));
            currentProc = proc;
            let stderrTail = '';
            proc.stderr?.on('data', (chunk) => {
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
                        if (node_fs_1.default.existsSync(resolvedOut))
                            node_fs_1.default.unlinkSync(resolvedOut);
                    }
                    catch {
                        // ignore cleanup failure
                    }
                    reject(new Error('Export cancelled.'));
                    return;
                }
                if (code !== 0) {
                    try {
                        if (node_fs_1.default.existsSync(resolvedOut))
                            node_fs_1.default.unlinkSync(resolvedOut);
                    }
                    catch {
                        // ignore cleanup failure
                    }
                    const friendly = classifyFfmpegError(stderrTail, code);
                    logger_1.logger.error(`FFmpeg (${encoder}) error: ${friendly}`);
                    reject(new Error(friendly));
                    return;
                }
                onProgress({ percent: 100, timeSeconds: totalDuration });
                logger_1.logger.info(`Export finished successfully (${encoder})`);
                resolve();
            });
        });
    };
    const promise = (async () => {
        let lastError = null;
        for (let i = 0; i < encoders.length; i++) {
            if (cancelled)
                throw new Error('Export cancelled.');
            const encoder = encoders[i];
            try {
                await runAttempt(encoder);
                return;
            }
            catch (err) {
                lastError = err;
                if (cancelled)
                    throw err;
                if (i < encoders.length - 1) {
                    logger_1.logger.warn(`Hardware encoder "${encoder}" failed; falling back to next encoder (${encoders[i + 1]}).`);
                }
            }
        }
        throw lastError instanceof Error ? lastError : new Error('Export failed.');
    })();
    const cancel = () => {
        cancelled = true;
        if (currentProc && !currentProc.killed) {
            (0, processCleanup_1.killProcessTree)(currentProc);
        }
    };
    return { cancel, promise };
}
/**
 * Generates a lightweight timeline thumbnail strip in the background and supports cancellation.
 */
function startThumbnailStripGeneration(videoPath, duration, outDir, count = 8) {
    const resolved = node_path_1.default.resolve(videoPath);
    node_fs_1.default.mkdirSync(outDir, { recursive: true });
    const ffmpegBin = getFfmpegPath();
    let proc = null;
    let cancelled = false;
    const promise = new Promise((resolve) => {
        if (!node_fs_1.default.existsSync(resolved) || duration <= 0) {
            resolve([]);
            return;
        }
        const fps = Math.max(count / duration, 0.0005);
        const pattern = node_path_1.default.join(outDir, 'thumb_%02d.jpg');
        const inputArgs = duration >= 15
            ? ['-skip_frame', 'nokey', '-i', resolved]
            : ['-i', resolved];
        proc = (0, processCleanup_1.registerChildProcess)((0, node_child_process_1.spawn)(ffmpegBin, [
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
                    node_fs_1.default.rmSync(outDir, { recursive: true, force: true });
                }
                catch {
                    // ignore
                }
                resolve([]);
                return;
            }
            try {
                const files = node_fs_1.default
                    .readdirSync(outDir)
                    .filter((f) => f.endsWith('.jpg'))
                    .sort()
                    .map((f) => node_path_1.default.join(outDir, f));
                resolve(files);
            }
            catch {
                resolve([]);
            }
        });
    });
    const cancel = () => {
        cancelled = true;
        if (proc && !proc.killed) {
            (0, processCleanup_1.killProcessTree)(proc);
        }
    };
    return { cancel, promise };
}
//# sourceMappingURL=ffmpeg.js.map
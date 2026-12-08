"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.killProcessTree = void 0;
exports.buildSrtFromSegments = buildSrtFromSegments;
exports.transcribeExtractedAudio = transcribeExtractedAudio;
exports.cleanExtractedAudioFile = cleanExtractedAudioFile;
const node_child_process_1 = require("node:child_process");
const node_fs_1 = __importDefault(require("node:fs"));
const node_os_1 = __importDefault(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
const audioExtract_1 = require("./audioExtract");
const ffmpeg_1 = require("./ffmpeg");
const logger_1 = require("./logger");
const processCleanup_1 = require("./processCleanup");
Object.defineProperty(exports, "killProcessTree", { enumerable: true, get: function () { return processCleanup_1.killProcessTree; } });
const skillsAndRefs_1 = require("./skillsAndRefs");
function formatSrtTimestamp(sec) {
    const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
    const totalMs = Math.round(safe * 1000);
    const ms = totalMs % 1000;
    const totalSec = Math.floor(totalMs / 1000);
    const s = totalSec % 60;
    const totalMin = Math.floor(totalSec / 60);
    const m = totalMin % 60;
    const h = Math.floor(totalMin / 60);
    const pad2 = (n) => String(n).padStart(2, '0');
    const pad3 = (n) => String(n).padStart(3, '0');
    return `${pad2(h)}:${pad2(m)}:${pad2(s)},${pad3(ms)}`;
}
function buildSrtFromSegments(segments, variant = 'tamil') {
    const lines = [];
    segments.forEach((seg, idx) => {
        const content = variant === 'tanglish' ? (seg.en_text || seg.text || '').trim() : (seg.text || '').trim();
        if (!content)
            return;
        lines.push(String(idx + 1), `${formatSrtTimestamp(seg.start)} --> ${formatSrtTimestamp(Math.max(seg.end, seg.start + 0.1))}`, content, '');
    });
    return lines.join('\n');
}
function spawnAsync(bin, args, env) {
    return new Promise((resolve, reject) => {
        const proc = (0, processCleanup_1.registerChildProcess)((0, node_child_process_1.spawn)(bin, args, {
            detached: process.platform !== 'win32',
            env: env ?? process.env,
        }));
        let stdout = '';
        let stderr = '';
        proc.stdout?.on('data', (c) => {
            stdout += c.toString();
        });
        proc.stderr?.on('data', (c) => {
            stderr = (stderr + c.toString()).slice(-8192);
        });
        proc.on('error', reject);
        proc.on('close', (code) => {
            resolve({ stdout, stderr, code });
        });
    });
}
function buildPythonEnv(ffmpegBin, vendorReposDir) {
    return {
        ...process.env,
        LLBS_VENDOR_REPOS_DIR: vendorReposDir,
        ...(process.platform === 'win32' && node_fs_1.default.existsSync('D:\\llbs-pylibs')
            ? {
                PYTHONPATH: `D:\\llbs-pylibs${process.env.PYTHONPATH ? `${node_path_1.default.delimiter}${process.env.PYTHONPATH}` : ''}`,
                HF_HOME: 'D:\\hf-cache',
            }
            : {}),
        PATH: `${node_path_1.default.dirname(ffmpegBin)}${node_path_1.default.delimiter}${process.env.PATH ?? ''}`,
    };
}
/**
 * Ensures audio is 16kHz mono 16-bit PCM WAV for Whisper & Python wave.open compatibility,
 * transcribes it via LLBS Cuts's Whisper flow (with Tamil + Tanglish output), and optionally
 * caches `<sourceVideoStem>_audio_16k.wav` so auto reel captions reuse it automatically.
 */
async function transcribeExtractedAudio(params) {
    const resolvedAudio = node_path_1.default.resolve(params.audioPath);
    if (!node_fs_1.default.existsSync(resolvedAudio)) {
        throw new Error(`Audio file not found: ${node_path_1.default.basename(resolvedAudio)}`);
    }
    const ffmpegBin = (0, ffmpeg_1.getFfmpegPath)();
    const ffprobeBin = (0, ffmpeg_1.getFfprobePath)();
    const probe = await (0, audioExtract_1.probeAudioStream)(ffprobeBin, ffmpegBin, resolvedAudio);
    if (!probe.hasAudio) {
        throw new Error('The selected file has no audio stream to transcribe.');
    }
    const tempDir = node_fs_1.default.mkdtempSync(node_path_1.default.join(node_os_1.default.tmpdir(), 'llbs-whisper-'));
    const wav16kPath = node_path_1.default.join(tempDir, 'whisper_16k_mono.wav');
    const outJsonPath = node_path_1.default.join(tempDir, 'transcript.json');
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
        if (wavRes.code !== 0 || !node_fs_1.default.existsSync(wav16kPath)) {
            throw new Error(`Could not prepare 16 kHz mono WAV for Whisper: ${wavRes.stderr.trim()}`);
        }
        const reelDir = (0, skillsAndRefs_1.getReelEditorDir)();
        const vendorDir = (0, skillsAndRefs_1.getVendorReposDir)();
        const pyBin = (0, skillsAndRefs_1.resolvePythonExecutable)(reelDir);
        const pipelineScript = (0, skillsAndRefs_1.resolvePipelineScriptPath)();
        const env = buildPythonEnv(ffmpegBin, vendorDir);
        const modelName = params.whisperModel || 'base';
        let segments = [];
        let language = 'unknown';
        if (pyBin && pipelineScript) {
            logger_1.logger.info(`Running Whisper Tamil transcription via pipeline subtask on ${node_path_1.default.basename(resolvedAudio)}`);
            const res = await spawnAsync(pyBin, [pipelineScript, '--_whisper-subtask', 'transcribe', wav16kPath, modelName, outJsonPath], env);
            if (res.code === 0 && node_fs_1.default.existsSync(outJsonPath)) {
                const parsed = JSON.parse(node_fs_1.default.readFileSync(outJsonPath, 'utf8'));
                language = String(parsed.language || 'unknown');
                segments = Array.isArray(parsed.segments) ? parsed.segments : [];
            }
            else {
                throw new Error(`Whisper transcription failed: ${res.stderr.trim() || 'Ensure faster-whisper or openai-whisper is installed.'}`);
            }
        }
        else {
            const whisperCli = (0, audioExtract_1.findExecutableBinary)('whisper', 'LLBS_WHISPER_BIN');
            if (!whisperCli) {
                throw new Error('Whisper runtime was not found. Install faster-whisper (Python) or openai-whisper CLI to transcribe extracted audio.');
            }
            const res = await spawnAsync(whisperCli, [wav16kPath, '--model', modelName, '--output_format', 'json', '--output_dir', tempDir], env);
            const cliJson = node_path_1.default.join(tempDir, `${node_path_1.default.basename(wav16kPath, '.wav')}.json`);
            if (res.code !== 0 || !node_fs_1.default.existsSync(cliJson)) {
                throw new Error(`Whisper CLI failed: ${res.stderr.trim() || 'Unknown error'}`);
            }
            const parsed = JSON.parse(node_fs_1.default.readFileSync(cliJson, 'utf8'));
            language = String(parsed.language || 'unknown');
            segments = Array.isArray(parsed.segments) ? parsed.segments : [];
        }
        // Cache 16kHz WAV for auto_reel_pipeline.py if associated with a raw video in the editor
        let cachedWhisperWavPath;
        if (params.sourceVideoPath && node_fs_1.default.existsSync(reelDir)) {
            try {
                const stem = node_path_1.default.basename(params.sourceVideoPath, node_path_1.default.extname(params.sourceVideoPath));
                const cacheTarget = node_path_1.default.join(reelDir, `${stem}_audio_16k.wav`);
                node_fs_1.default.copyFileSync(wav16kPath, cacheTarget);
                cachedWhisperWavPath = cacheTarget;
            }
            catch {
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
    }
    finally {
        try {
            node_fs_1.default.rmSync(tempDir, { recursive: true, force: true });
        }
        catch {
            // ignore cleanup error
        }
    }
}
/**
 * Cleans background noise from an extracted audio file using FFmpeg's afftdn + highpass + loudnorm
 * (or Demucs vocal isolation when requested and available) and saves `<name>_cleaned.wav`.
 */
async function cleanExtractedAudioFile(params) {
    const resolved = node_path_1.default.resolve(params.audioPath);
    if (!node_fs_1.default.existsSync(resolved)) {
        throw new Error(`Audio file not found: ${node_path_1.default.basename(resolved)}`);
    }
    const tools = (0, audioExtract_1.resolveAudioTools)({
        ffmpegPath: (0, ffmpeg_1.getFfmpegPath)(),
        ffprobePath: (0, ffmpeg_1.getFfprobePath)(),
        resourcesPath: process.resourcesPath,
    });
    if (!tools.ffmpegPath) {
        throw new Error('FFmpeg binary is missing.');
    }
    const outDir = node_path_1.default.resolve(params.outputDir?.trim() || node_path_1.default.dirname(resolved));
    node_fs_1.default.mkdirSync(outDir, { recursive: true });
    const rawStem = node_path_1.default.basename(resolved, node_path_1.default.extname(resolved)).replace(/_cleaned$/i, '');
    const desiredOut = node_path_1.default.join(outDir, `${(0, audioExtract_1.sanitizeOutputStem)(rawStem)}_cleaned.wav`);
    const finalOut = (0, audioExtract_1.resolveUniqueOutputPath)(desiredOut);
    let sourceForMaster = resolved;
    const demucsTemp = params.useDemucs
        ? node_fs_1.default.mkdtempSync(node_path_1.default.join(node_os_1.default.tmpdir(), 'llbs-demucs-'))
        : null;
    try {
        if (params.useDemucs && demucsTemp) {
            const reelDir = (0, skillsAndRefs_1.getReelEditorDir)();
            const vendorDir = (0, skillsAndRefs_1.getVendorReposDir)();
            const pyBin = (0, skillsAndRefs_1.resolvePythonExecutable)(reelDir);
            if (pyBin) {
                const demucsOut = node_path_1.default.join(demucsTemp, 'out');
                node_fs_1.default.mkdirSync(demucsOut, { recursive: true });
                const demRes = await spawnAsync(pyBin, ['-m', 'demucs', '--two-stems=vocals', '-o', demucsOut, resolved], buildPythonEnv(tools.ffmpegPath, vendorDir));
                if (demRes.code === 0) {
                    const stack = [demucsOut];
                    while (stack.length > 0) {
                        const cur = stack.pop();
                        for (const entry of node_fs_1.default.readdirSync(cur, { withFileTypes: true })) {
                            const full = node_path_1.default.join(cur, entry.name);
                            if (entry.isDirectory())
                                stack.push(full);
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
        const filterChain = sourceForMaster !== resolved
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
        if (ffRes.code !== 0 || !node_fs_1.default.existsSync(finalOut)) {
            throw new Error(`Audio cleanup failed: ${ffRes.stderr.trim() || 'FFmpeg error'}`);
        }
        const stat = node_fs_1.default.statSync(finalOut);
        const probe = await (0, audioExtract_1.probeAudioStream)(tools.ffprobePath, tools.ffmpegPath, finalOut).catch(() => null);
        return {
            itemId: `cleaned-${Date.now()}`,
            sourceLabel: node_path_1.default.basename(finalOut, '.wav'),
            outputPath: finalOut,
            fileName: node_path_1.default.basename(finalOut),
            format: 'wav',
            codecName: probe?.codecName || 'pcm_s24le',
            fileSizeBytes: stat.size,
            duration: probe?.duration || 0,
            sampleRate: probe?.sampleRate || 48000,
            channels: probe?.channels || 2,
            createdAt: new Date().toISOString(),
        };
    }
    finally {
        if (demucsTemp) {
            try {
                node_fs_1.default.rmSync(demucsTemp, { recursive: true, force: true });
            }
            catch {
                // ignore
            }
        }
    }
}
//# sourceMappingURL=audioTranscription.js.map
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SUPPORTED_AUDIO_SOURCE_EXT_SET = exports.SUPPORTED_AUDIO_SOURCE_EXTENSIONS = void 0;
exports.resolveUnpackedBinary = resolveUnpackedBinary;
exports.findExecutableBinary = findExecutableBinary;
exports.resolveAudioTools = resolveAudioTools;
exports.getYtDlpMissingMessage = getYtDlpMissingMessage;
exports.isSupportedVideoFile = isSupportedVideoFile;
exports.scanVideoFolder = scanVideoFolder;
exports.expandDroppedPaths = expandDroppedPaths;
exports.isValidVideoUrl = isValidVideoUrl;
exports.sanitizeOutputStem = sanitizeOutputStem;
exports.getCopyExtension = getCopyExtension;
exports.getOutputExtension = getOutputExtension;
exports.resolveUniqueOutputPath = resolveUniqueOutputPath;
exports.probeAudioStream = probeAudioStream;
exports.getCodecArgs = getCodecArgs;
exports.computeTargetDuration = computeTargetDuration;
exports.buildAudioExtractFfmpegArgs = buildAudioExtractFfmpegArgs;
exports.parseFfmpegAudioProgressSeconds = parseFfmpegAudioProgressSeconds;
exports.parseYtdlpProgressPercent = parseYtdlpProgressPercent;
exports.classifyAudioExtractError = classifyAudioExtractError;
exports.killChildProcessTree = killChildProcessTree;
const node_child_process_1 = require("node:child_process");
const node_fs_1 = __importDefault(require("node:fs"));
const node_os_1 = __importDefault(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
const ffmpeg_static_1 = __importDefault(require("ffmpeg-static"));
const ffprobe_static_1 = __importDefault(require("ffprobe-static"));
exports.SUPPORTED_AUDIO_SOURCE_EXTENSIONS = [
    '.mp4',
    '.mov',
    '.mkv',
    '.avi',
    '.webm',
    '.m4v',
];
exports.SUPPORTED_AUDIO_SOURCE_EXT_SET = new Set(exports.SUPPORTED_AUDIO_SOURCE_EXTENSIONS);
function resolveUnpackedBinary(binaryPath) {
    if (!binaryPath)
        return null;
    const unpacked = binaryPath.replace(/app\.asar([\\/])/i, 'app.asar.unpacked$1');
    if (node_fs_1.default.existsSync(unpacked))
        return unpacked;
    if (node_fs_1.default.existsSync(binaryPath))
        return binaryPath;
    return null;
}
function getCommonSearchDirs(platform = process.platform) {
    const dirs = [];
    if (platform === 'darwin') {
        dirs.push('/opt/homebrew/bin', '/usr/local/bin', node_path_1.default.join(node_os_1.default.homedir(), '.local', 'bin'), '/opt/local/bin');
    }
    else if (platform === 'win32') {
        const localAppData = process.env.LOCALAPPDATA || node_path_1.default.join(node_os_1.default.homedir(), 'AppData', 'Local');
        const appData = process.env.APPDATA || node_path_1.default.join(node_os_1.default.homedir(), 'AppData', 'Roaming');
        dirs.push(node_path_1.default.join(localAppData, 'Microsoft', 'WinGet', 'Links'));
        for (const base of [
            node_path_1.default.join(localAppData, 'Programs', 'Python'),
            node_path_1.default.join(appData, 'Python'),
        ]) {
            if (node_fs_1.default.existsSync(base)) {
                try {
                    for (const entry of node_fs_1.default.readdirSync(base, { withFileTypes: true })) {
                        if (entry.isDirectory()) {
                            dirs.push(node_path_1.default.join(base, entry.name, 'Scripts'));
                        }
                    }
                }
                catch {
                    // ignore
                }
            }
        }
    }
    else {
        dirs.push('/usr/local/bin', '/usr/bin', node_path_1.default.join(node_os_1.default.homedir(), '.local', 'bin'));
    }
    return dirs;
}
function findExecutableBinary(name, extraEnvVar, resourcesPath) {
    if (extraEnvVar) {
        const override = process.env[extraEnvVar]?.trim();
        if (override && node_fs_1.default.existsSync(override)) {
            return node_path_1.default.resolve(override);
        }
    }
    const exeNames = process.platform === 'win32'
        ? [name.endsWith('.exe') ? name : `${name}.exe`, name]
        : [name];
    if (resourcesPath) {
        for (const exe of exeNames) {
            const bundled = node_path_1.default.join(resourcesPath, 'bin', exe);
            if (node_fs_1.default.existsSync(bundled))
                return node_path_1.default.resolve(bundled);
        }
    }
    try {
        const cmd = process.platform === 'win32' ? 'where' : 'which';
        const out = (0, node_child_process_1.execFileSync)(cmd, [name], { encoding: 'utf8', timeout: 2500 }).trim();
        const first = out
            .split(/\r?\n/)
            .map((l) => l.trim())
            .find((l) => l && node_fs_1.default.existsSync(l));
        if (first)
            return node_path_1.default.resolve(first);
    }
    catch {
        // not directly on PATH
    }
    for (const dir of getCommonSearchDirs()) {
        for (const exe of exeNames) {
            const candidate = node_path_1.default.join(dir, exe);
            if (node_fs_1.default.existsSync(candidate)) {
                return node_path_1.default.resolve(candidate);
            }
        }
    }
    return null;
}
function resolveAudioTools(paths) {
    const resourcesPath = paths?.resourcesPath ?? process.resourcesPath;
    const detectedFfmpeg = (paths?.ffmpegPath && node_fs_1.default.existsSync(paths.ffmpegPath) ? paths.ffmpegPath : null) ||
        findExecutableBinary('ffmpeg', 'LLBS_FFMPEG_BIN', resourcesPath) ||
        resolveUnpackedBinary(ffmpeg_static_1.default);
    const detectedFfprobe = (paths?.ffprobePath && node_fs_1.default.existsSync(paths.ffprobePath) ? paths.ffprobePath : null) ||
        findExecutableBinary('ffprobe', 'LLBS_FFPROBE_BIN', resourcesPath) ||
        resolveUnpackedBinary(ffprobe_static_1.default?.path);
    let ytdlpCommand = findExecutableBinary('yt-dlp', 'LLBS_YTDLP_BIN', resourcesPath);
    let ytdlpArgsPrefix = [];
    if (!ytdlpCommand) {
        const pyBins = process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python'];
        for (const pyBin of pyBins) {
            try {
                (0, node_child_process_1.execFileSync)(pyBin, ['-m', 'yt_dlp', '--version'], { stdio: 'ignore', timeout: 3000 });
                ytdlpCommand = pyBin;
                ytdlpArgsPrefix = ['-m', 'yt_dlp'];
                break;
            }
            catch {
                // try next Python
            }
        }
    }
    const ffmpegAvailable = Boolean(detectedFfmpeg && node_fs_1.default.existsSync(detectedFfmpeg));
    const ffprobeAvailable = Boolean(detectedFfprobe && node_fs_1.default.existsSync(detectedFfprobe));
    const ytdlpAvailable = Boolean(ytdlpCommand);
    const missingErrors = [];
    if (!ffmpegAvailable) {
        missingErrors.push('FFmpeg binary was not found. Reinstall LLBS Cuts or install FFmpeg on PATH.');
    }
    if (!ffprobeAvailable) {
        missingErrors.push('FFprobe binary was not found. Reinstall LLBS Cuts or install FFprobe on PATH.');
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
function getYtDlpMissingMessage() {
    const hint = process.platform === 'win32'
        ? 'Install with: winget install yt-dlp.yt-dlp  (or: pip install yt-dlp)'
        : 'Install with: brew install yt-dlp  (or: pip3 install yt-dlp)';
    return `yt-dlp is required to extract audio from video links (YouTube, Instagram, etc.), but it was not found on this system. ${hint}`;
}
function isSupportedVideoFile(filePath) {
    const ext = node_path_1.default.extname(filePath).toLowerCase();
    return exports.SUPPORTED_AUDIO_SOURCE_EXT_SET.has(ext);
}
function scanVideoFolder(folderPath, recursive = true) {
    const resolved = node_path_1.default.resolve(folderPath);
    if (!node_fs_1.default.existsSync(resolved) || !node_fs_1.default.statSync(resolved).isDirectory()) {
        return [];
    }
    const results = [];
    const visit = (dir) => {
        let entries = [];
        try {
            entries = node_fs_1.default.readdirSync(dir, { withFileTypes: true });
        }
        catch {
            return;
        }
        for (const entry of entries) {
            if (entry.name.startsWith('.'))
                continue;
            const fullPath = node_path_1.default.join(dir, entry.name);
            if (entry.isFile() && isSupportedVideoFile(fullPath)) {
                results.push(node_path_1.default.resolve(fullPath));
            }
            else if (recursive && entry.isDirectory()) {
                visit(fullPath);
            }
        }
    };
    visit(resolved);
    return results.sort((a, b) => a.localeCompare(b));
}
function expandDroppedPaths(paths) {
    const files = [];
    const skipped = [];
    const seen = new Set();
    for (const raw of paths) {
        if (!raw || !raw.trim())
            continue;
        const resolved = node_path_1.default.resolve(raw);
        if (!node_fs_1.default.existsSync(resolved)) {
            skipped.push(raw);
            continue;
        }
        const stat = node_fs_1.default.statSync(resolved);
        if (stat.isDirectory()) {
            const folderFiles = scanVideoFolder(resolved, true);
            if (folderFiles.length === 0) {
                skipped.push(node_path_1.default.basename(resolved));
            }
            else {
                for (const f of folderFiles) {
                    if (!seen.has(f)) {
                        seen.add(f);
                        files.push(f);
                    }
                }
            }
        }
        else if (stat.isFile()) {
            if (isSupportedVideoFile(resolved)) {
                if (!seen.has(resolved)) {
                    seen.add(resolved);
                    files.push(resolved);
                }
            }
            else {
                skipped.push(node_path_1.default.basename(resolved));
            }
        }
    }
    return { files, skipped };
}
function isValidVideoUrl(value) {
    try {
        const parsed = new URL(value.trim());
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    }
    catch {
        return false;
    }
}
function sanitizeOutputStem(rawName) {
    const cleaned = rawName
        .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
        .replace(/\.+$/g, '')
        .trim();
    return (cleaned || 'extracted-audio').slice(0, 140);
}
function getCopyExtension(codecName) {
    const normalized = codecName.trim().toLowerCase();
    if (normalized === 'aac')
        return '.m4a';
    if (normalized === 'mp3' || normalized === 'mp3float')
        return '.mp3';
    if (normalized === 'opus')
        return '.opus';
    return '.mka';
}
function getOutputExtension(format, detectedCodec = '') {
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
function resolveUniqueOutputPath(desiredPath) {
    const resolved = node_path_1.default.resolve(desiredPath);
    if (!node_fs_1.default.existsSync(resolved))
        return resolved;
    const dir = node_path_1.default.dirname(resolved);
    const ext = node_path_1.default.extname(resolved);
    const stem = node_path_1.default.basename(resolved, ext);
    let counter = 1;
    while (counter < 10_000) {
        const candidate = node_path_1.default.join(dir, `${stem} (${counter})${ext}`);
        if (!node_fs_1.default.existsSync(candidate)) {
            return candidate;
        }
        counter += 1;
    }
    return node_path_1.default.join(dir, `${stem}-${Date.now()}${ext}`);
}
async function probeAudioStream(ffprobePath, ffmpegPath, inputPath) {
    const resolved = node_path_1.default.resolve(inputPath);
    if (!node_fs_1.default.existsSync(resolved)) {
        throw new Error(`Input file not found: ${node_path_1.default.basename(resolved)}`);
    }
    if (ffprobePath && node_fs_1.default.existsSync(ffprobePath)) {
        const raw = await new Promise((resolve, reject) => {
            const proc = (0, node_child_process_1.spawn)(ffprobePath, [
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
            proc.stdout.on('data', (c) => {
                stdout += c.toString();
            });
            proc.stderr.on('data', (c) => {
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
        const parsed = JSON.parse(raw);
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
    if (!ffmpegPath || !node_fs_1.default.existsSync(ffmpegPath)) {
        throw new Error('FFprobe and FFmpeg binaries are missing.');
    }
    const stderrText = await new Promise((resolve, reject) => {
        const proc = (0, node_child_process_1.spawn)(ffmpegPath, ['-hide_banner', '-i', resolved]);
        let buf = '';
        proc.stderr.on('data', (c) => {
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
function getCodecArgs(format, outputExt = '') {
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
function computeTargetDuration(totalDuration, clips) {
    if (!clips || clips.length === 0)
        return Math.max(totalDuration, 0);
    return clips.reduce((sum, c) => sum + Math.max(0, c.end - c.start), 0);
}
/**
 * Pure FFmpeg argument builder for Video -> Audio conversion.
 * Core command: ffmpeg -y -i INPUT -vn -map 0:a:0 [codec args] OUTPUT
 */
function buildAudioExtractFfmpegArgs(params) {
    const { inputPath, outputPath, options, clips } = params;
    const ext = node_path_1.default.extname(outputPath).toLowerCase();
    const codecArgs = getCodecArgs(options.format, ext);
    const afParts = [];
    if (options.format !== 'copy') {
        if (options.removeNoise) {
            afParts.push('afftdn=nf=-25');
        }
        if (options.normalizeLoudness) {
            afParts.push('loudnorm=I=-16:TP=-1.5:LRA=11');
        }
    }
    const reencodeRateAndChannels = [];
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
        const filterParts = [];
        const concatInputs = [];
        validClips.forEach((c, idx) => {
            filterParts.push(`[0:a:0]atrim=start=${c.start.toFixed(3)}:end=${c.end.toFixed(3)},asetpts=PTS-STARTPTS[a${idx}]`);
            concatInputs.push(`[a${idx}]`);
        });
        if (afParts.length > 0) {
            filterParts.push(`${concatInputs.join('')}concat=n=${validClips.length}:v=0:a=1[acat]`);
            filterParts.push(`[acat]${afParts.join(',')}[aout]`);
        }
        else {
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
    const rangeBeforeInput = [];
    if (validClips.length === 1) {
        rangeBeforeInput.push('-ss', validClips[0].start.toFixed(3), '-to', validClips[0].end.toFixed(3));
    }
    const filterArgs = afParts.length > 0 ? ['-af', afParts.join(',')] : [];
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
function parseFfmpegAudioProgressSeconds(chunkText) {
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
function parseYtdlpProgressPercent(line) {
    const match = /\[download\]\s+(\d+(?:\.\d+)?)%/.exec(line);
    if (!match)
        return null;
    const pct = Number(match[1]);
    return Number.isFinite(pct) ? Math.min(100, Math.max(0, pct)) : null;
}
function classifyAudioExtractError(stderrTail, exitCode) {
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
function killChildProcessTree(proc) {
    if (!proc)
        return;
    const pid = proc.pid;
    if (!pid || proc.killed)
        return;
    if (process.platform === 'win32') {
        try {
            (0, node_child_process_1.execFileSync)('taskkill', ['/PID', String(pid), '/T', '/F'], {
                stdio: 'ignore',
                timeout: 3000,
            });
            return;
        }
        catch {
            // fallback
        }
    }
    else {
        try {
            process.kill(-pid, 'SIGTERM');
            return;
        }
        catch {
            // fallback
        }
    }
    try {
        proc.kill('SIGKILL');
    }
    catch {
        // ignore
    }
}
//# sourceMappingURL=audioExtract.js.map
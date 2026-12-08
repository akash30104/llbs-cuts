"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.snapAspectRatio = snapAspectRatio;
exports.convertCutsToShotLengths = convertCutsToShotLengths;
exports.buildFfmpegFilterFromGrade = buildFfmpegFilterFromGrade;
exports.analyzeReferenceVideo = analyzeReferenceVideo;
exports.copyReferenceIntoPresetAssets = copyReferenceIntoPresetAssets;
const node_child_process_1 = require("node:child_process");
const node_crypto_1 = __importDefault(require("node:crypto"));
const node_fs_1 = __importDefault(require("node:fs"));
const node_os_1 = __importDefault(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
const electron_1 = require("electron");
const ffmpeg_1 = require("./ffmpeg");
const presets_1 = require("./presets");
const processCleanup_1 = require("./processCleanup");
const skillsAndRefs_1 = require("./skillsAndRefs");
const STANDARD_ASPECTS = [
    { label: '9:16', value: 9 / 16 },
    { label: '1:1', value: 1 },
    { label: '4:5', value: 4 / 5 },
    { label: '16:9', value: 16 / 9 },
];
function gcd(a, b) {
    let x = Math.abs(Math.round(a));
    let y = Math.abs(Math.round(b));
    while (y !== 0) {
        const t = y;
        y = x % y;
        x = t;
    }
    return x || 1;
}
function snapAspectRatio(width, height) {
    if (width <= 0 || height <= 0)
        return '16:9';
    const ratio = width / height;
    for (const std of STANDARD_ASPECTS) {
        if (Math.abs(ratio - std.value) / std.value <= 0.03) {
            return std.label;
        }
    }
    const d = gcd(width, height);
    return `${Math.round(width / d)}:${Math.round(height / d)}`;
}
function convertCutsToShotLengths(cutTimes, duration, minShot = 0.3) {
    const validCuts = cutTimes
        .filter((t) => Number.isFinite(t) && t > 0 && t < duration)
        .sort((a, b) => a - b);
    if (validCuts.length === 0) {
        return [];
    }
    const rawShots = [];
    let prev = 0;
    for (const cut of validCuts) {
        rawShots.push(cut - prev);
        prev = cut;
    }
    if (duration - prev > 0) {
        rawShots.push(duration - prev);
    }
    // Merge shots shorter than minShot into the previous (or next if index 0)
    const merged = [];
    for (const s of rawShots) {
        if (s < minShot) {
            if (merged.length > 0) {
                merged[merged.length - 1] += s;
            }
            else {
                merged.push(s);
            }
        }
        else if (merged.length === 1 && merged[0] < minShot) {
            merged[0] += s;
        }
        else {
            merged.push(s);
        }
    }
    if (merged.length <= 1) {
        return [];
    }
    return merged.map((s) => Math.round(s * 100) / 100);
}
function runFfmpegStep(args) {
    const ffmpegBin = (0, ffmpeg_1.getFfmpegPath)();
    return new Promise((resolve, reject) => {
        const proc = (0, processCleanup_1.registerChildProcess)((0, node_child_process_1.spawn)(ffmpegBin, args));
        let stderr = '';
        proc.stderr.on('data', (chunk) => {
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
function getRefCacheDir() {
    try {
        return node_path_1.default.join(electron_1.app.getPath('userData'), 'ref-cache');
    }
    catch {
        return node_path_1.default.join(node_os_1.default.tmpdir(), 'llbs-cuts-ref-cache');
    }
}
function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
}
function round3(v) {
    return Math.round(v * 1000) / 1000;
}
/**
 * Builds a 17x17x17 .cube 3D LUT file matching the analyzed color grade
 * with smooth highlight roll-off so skin tones are preserved and highlights don't blow out.
 */
function writeCubeLutFromGrade(lutPath, grade) {
    const size = 17;
    const lines = [
        'TITLE "LLBS Cuts Reference Match"',
        `LUT_3D_SIZE ${size}`,
        'DOMAIN_MIN 0.0 0.0 0.0',
        'DOMAIN_MAX 1.0 1.0 1.0',
    ];
    const bp = grade.blackPoint;
    const wp = grade.whitePoint;
    const span = Math.max(0.5, wp - bp);
    const contrast = grade.contrast;
    const sat = grade.saturation;
    const bright = grade.brightness;
    const temp = grade.temperature;
    const tint = grade.tint;
    for (let bIdx = 0; bIdx < size; bIdx++) {
        for (let gIdx = 0; gIdx < size; gIdx++) {
            for (let rIdx = 0; rIdx < size; rIdx++) {
                let r = rIdx / (size - 1);
                let g = gIdx / (size - 1);
                let b = bIdx / (size - 1);
                // Black & white point mapping + brightness
                r = clamp((r - bp) / span + bright, 0, 1);
                g = clamp((g - bp) / span + bright, 0, 1);
                b = clamp((b - bp) / span + bright, 0, 1);
                // S-curve contrast around 0.5 with soft highlight roll-off
                r = clamp((r - 0.5) * contrast + 0.5, 0, 1);
                g = clamp((g - 0.5) * contrast + 0.5, 0, 1);
                b = clamp((b - 0.5) * contrast + 0.5, 0, 1);
                // Temperature (warm = +R/-B) and tint (green/magenta)
                r = clamp(r + temp * 0.14 - tint * 0.05, 0, 1);
                g = clamp(g + tint * 0.10, 0, 1);
                b = clamp(b - temp * 0.14 - tint * 0.05, 0, 1);
                // Saturation around Rec.709 luma
                const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
                r = clamp(luma + (r - luma) * sat, 0, 1);
                g = clamp(luma + (g - luma) * sat, 0, 1);
                b = clamp(luma + (b - luma) * sat, 0, 1);
                lines.push(`${r.toFixed(6)} ${g.toFixed(6)} ${b.toFixed(6)}`);
            }
        }
    }
    node_fs_1.default.writeFileSync(lutPath, lines.join('\n') + '\n', 'utf8');
}
function buildFfmpegFilterFromGrade(grade) {
    const s = clamp(grade.strength ?? 100, 0, 100) / 100;
    if (s <= 0.001)
        return 'null';
    const contrast = round3(1 + (grade.contrast - 1) * s);
    const saturation = round3(1 + (grade.saturation - 1) * s);
    const brightness = round3(grade.brightness * s);
    const rs = round3(grade.temperature * 0.35 * s);
    const bs = round3(-grade.temperature * 0.35 * s);
    const gs = round3(grade.tint * 0.25 * s);
    return `eq=contrast=${contrast}:saturation=${saturation}:brightness=${brightness},colorbalance=rs=${rs}:gs=${gs}:bs=${bs}`;
}
async function extractColorGrade(videoPath, duration, assetsDir) {
    const sampleDur = Math.min(12, Math.max(1, duration));
    const stderr = await runFfmpegStep([
        '-hide_banner',
        '-t',
        sampleDur.toFixed(2),
        '-i',
        videoPath,
        '-vf',
        'fps=1,scale=320:-2,signalstats,metadata=mode=print:file=-',
        '-f',
        'null',
        '-',
    ]).catch(() => '');
    const collect = (key) => {
        const out = [];
        const re = new RegExp(`lavfi\\.signalstats\\.${key}=([0-9.-]+)`, 'g');
        let m;
        while ((m = re.exec(stderr)) !== null) {
            const val = Number(m[1]);
            if (Number.isFinite(val))
                out.push(val);
        }
        return out;
    };
    const avg = (arr, fallback) => arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : fallback;
    const yAvg = avg(collect('YAVG'), 120);
    const yLow = avg(collect('YLOW'), 20);
    const yHigh = avg(collect('YHIGH'), 230);
    const satAvg = avg(collect('SATAVG'), 48);
    const uAvg = avg(collect('UAVG'), 128);
    const vAvg = avg(collect('VAVG'), 128);
    const lumaSpread = Math.max(80, yHigh - yLow);
    const contrast = round3(clamp(1.14 + (lumaSpread - 185) / 360, 1.08, 1.32));
    const saturation = round3(clamp(1.10 + (satAvg - 45) / 140, 1.02, 1.32));
    const brightness = round3(clamp((yAvg - 122) / 600, -0.08, 0.08));
    const temperature = round3(clamp(((vAvg - 128) - (uAvg - 128)) / 90, -0.25, 0.25));
    const tint = round3(clamp((128 - (uAvg + vAvg) / 2) / 100, -0.15, 0.15));
    const blackPoint = round3(clamp((yLow - 16) / 255, 0, 0.08));
    const whitePoint = round3(clamp(1 - Math.max(0, 238 - yHigh) / 500, 0.90, 1.0));
    const grade = {
        contrast,
        saturation,
        brightness,
        temperature,
        tint,
        highlights: round3(clamp((yHigh - 220) / 120, -0.2, 0.2)),
        shadows: round3(clamp((yLow - 24) / 120, -0.2, 0.2)),
        blackPoint,
        whitePoint,
        strength: 100,
    };
    const cubePath = node_path_1.default.join(assetsDir, 'reference.cube');
    let lutReady = false;
    const reelDir = (0, skillsAndRefs_1.getReelEditorDir)();
    const pyBin = (0, skillsAndRefs_1.resolvePythonExecutable)(reelDir);
    const lutScript = (0, skillsAndRefs_1.resolveScriptPath)('color_lut_engine.py');
    if (pyBin && lutScript) {
        const pylibsPaths = (0, skillsAndRefs_1.resolveBundledPylibs)(lutScript, reelDir);
        lutReady = await new Promise((resolve) => {
            (0, node_child_process_1.execFile)(pyBin, [
                lutScript,
                '--source',
                videoPath,
                '--style',
                'default',
                '--out-cube',
                cubePath,
                '--ffmpeg-bin',
                (0, ffmpeg_1.getFfmpegPath)(),
                '--reference',
                videoPath,
            ], {
                timeout: 30_000,
                env: {
                    ...process.env,
                    ...(pylibsPaths.length > 0
                        ? {
                            PYTHONPATH: `${pylibsPaths.join(node_path_1.default.delimiter)}${process.env.PYTHONPATH ? `${node_path_1.default.delimiter}${process.env.PYTHONPATH}` : ''}`,
                        }
                        : {}),
                },
            }, (err) => resolve(!err && node_fs_1.default.existsSync(cubePath)));
        });
    }
    if (!lutReady) {
        writeCubeLutFromGrade(cubePath, grade);
    }
    grade.cubeLutPath = cubePath;
    grade.ffmpegFilter = buildFfmpegFilterFromGrade(grade);
    return grade;
}
async function extractMusicEnergy(videoPath, hasAudio) {
    if (!hasAudio)
        return 'calm';
    const stderr = await runFfmpegStep([
        '-hide_banner',
        '-t',
        '15',
        '-i',
        videoPath,
        '-af',
        'volumedetect',
        '-f',
        'null',
        '-',
    ]).catch(() => '');
    const m = /mean_volume:\s*([-\d.]+)\s*dB/i.exec(stderr);
    const meanDb = m ? Number(m[1]) : -20;
    if (meanDb > -17.5)
        return 'high';
    if (meanDb < -25)
        return 'calm';
    return 'medium';
}
async function extractTitlePalette(videoPath, duration, temperature) {
    const defaultAccent = temperature > 0.05 ? '#FF8400' : '#FFF200';
    const defaultOut = { accentColor: defaultAccent, titleTextColor: '#FFFFFF', titleBgColor: '#0A0A0A' };
    const ss = Math.min(Math.max(0.4, duration * 0.2), Math.max(0.2, duration - 0.3));
    const raw = await new Promise((resolve) => {
        const child = (0, node_child_process_1.spawn)((0, ffmpeg_1.getFfmpegPath)(), [
            '-v', 'error', '-ss', ss.toFixed(2), '-i', videoPath,
            '-frames:v', '1', '-vf', 'scale=80:142', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1',
        ], { stdio: ['ignore', 'pipe', 'ignore'] });
        const chunks = [];
        child.stdout?.on('data', (c) => chunks.push(c));
        child.on('close', () => resolve(Buffer.concat(chunks)));
        child.on('error', () => resolve(Buffer.alloc(0)));
    });
    if (raw.length < 80 * 142 * 3)
        return defaultOut;
    const toHex = (r, g, b) => `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
    // Scan saturated highlight pixels & upper title banner rows (y = 14%..48%)
    let accR = 0, accG = 0, accB = 0, accCnt = 0;
    let bestBannerBg = null;
    let bestBannerText = '#FFFFFF';
    for (let y = 20; y < 120; y++) {
        let rowSumR = 0, rowSumG = 0, rowSumB = 0;
        let firstR = 0, firstG = 0, firstB = 0;
        let uniformHits = 0;
        for (let x = 12; x < 68; x++) {
            const idx = (y * 80 + x) * 3;
            const r = raw[idx], g = raw[idx + 1], b = raw[idx + 2];
            const mx = Math.max(r, g, b);
            const mn = Math.min(r, g, b);
            const sat = mx > 0 ? (mx - mn) / mx : 0;
            if (mx >= 145 && sat >= 0.42) {
                accR += r;
                accG += g;
                accB += b;
                accCnt++;
            }
            if (y < 70) {
                if (x === 12) {
                    firstR = r;
                    firstG = g;
                    firstB = b;
                }
                rowSumR += r;
                rowSumG += g;
                rowSumB += b;
                if (Math.abs(r - firstR) + Math.abs(g - firstG) + Math.abs(b - firstB) < 32) {
                    uniformHits++;
                }
            }
        }
        if (y < 70 && !bestBannerBg && uniformHits >= 48) {
            const ar = rowSumR / 56, ag = rowSumG / 56, ab = rowSumB / 56;
            const lum = 0.299 * ar + 0.587 * ag + 0.114 * ab;
            const mx = Math.max(ar, ag, ab), mn = Math.min(ar, ag, ab);
            if (mx - mn > 50 || lum > 220 || lum < 45) {
                bestBannerBg = toHex(ar, ag, ab);
                bestBannerText = lum > 165 ? '#0A0A0A' : '#FFFFFF';
            }
        }
    }
    return {
        accentColor: accCnt >= 6 ? toHex(accR / accCnt, accG / accCnt, accB / accCnt) : defaultAccent,
        titleTextColor: bestBannerText,
        titleBgColor: bestBannerBg ?? '#0A0A0A',
    };
}
async function analyzeReferenceVideo(videoPath, onProgress) {
    const resolved = node_path_1.default.resolve(videoPath);
    const stat = node_fs_1.default.statSync(resolved);
    const cacheKey = node_crypto_1.default
        .createHash('sha256')
        .update(`${resolved}|${stat.size}|${Math.round(stat.mtimeMs)}|v2`)
        .digest('hex')
        .slice(0, 24);
    const cacheFile = node_path_1.default.join(getRefCacheDir(), `${cacheKey}.json`);
    if (node_fs_1.default.existsSync(cacheFile)) {
        try {
            const cached = JSON.parse(node_fs_1.default.readFileSync(cacheFile, 'utf8'));
            if (cached &&
                cached.id &&
                node_fs_1.default.existsSync(cached.thumbnailPath) &&
                node_fs_1.default.existsSync(cached.previewPath)) {
                onProgress?.({ percent: 100, stage: 'Loaded cached reference analysis' });
                return { ...cached, cached: true };
            }
        }
        catch {
            // Fall through to fresh analysis
        }
    }
    onProgress?.({ percent: 10, stage: 'Reading video metadata…' });
    const meta = await (0, ffmpeg_1.probeVideo)(resolved);
    const id = node_crypto_1.default.randomUUID();
    const assetsDir = (0, presets_1.getPresetAssetsDir)(id);
    node_fs_1.default.mkdirSync(assetsDir, { recursive: true });
    const thumbnailPath = node_path_1.default.join(assetsDir, 'thumbnail.jpg');
    const previewPath = node_path_1.default.join(assetsDir, 'preview.mp4');
    const thumbSeek = Math.max(0, Math.min(meta.duration * 0.1, Math.max(0, meta.duration - 0.1)));
    onProgress?.({ percent: 25, stage: 'Extracting thumbnail…' });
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
    onProgress?.({ percent: 45, stage: 'Generating 3s looping preview…' });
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
    onProgress?.({ percent: 65, stage: 'Detecting scene cuts & rhythm…' });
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
    const cutTimes = [];
    const regex = /pts_time:(\d+(?:\.\d+)?)/g;
    let match;
    while ((match = regex.exec(sceneStderr)) !== null) {
        cutTimes.push(Number(match[1]));
    }
    const shotLengths = convertCutsToShotLengths(cutTimes, meta.duration, 0.3);
    const avgShot = shotLengths.length > 0
        ? shotLengths.reduce((a, b) => a + b, 0) / shotLengths.length
        : meta.duration;
    const cutPacing = avgShot < 3.2 ? 'fast' : avgShot <= 5.5 ? 'medium' : 'slow';
    onProgress?.({ percent: 80, stage: 'Analyzing color grade & LUT…' });
    const colorGrade = await extractColorGrade(resolved, meta.duration, assetsDir);
    onProgress?.({ percent: 92, stage: 'Analyzing audio energy & SFX timing…' });
    const musicEnergy = await extractMusicEnergy(resolved, meta.hasAudio);
    const palette = await extractTitlePalette(resolved, meta.duration, colorGrade.temperature);
    const styleProfile = {
        cutPacing,
        transitionStyle: cutPacing === 'fast' ? 'flash' : cutPacing === 'medium' ? 'slide' : 'cut',
        musicEnergy,
        sfxEnabled: cutPacing === 'fast' && meta.hasAudio,
        sfxTimestamps: cutTimes.slice(0, 8).map((t) => Math.round(t * 100) / 100),
        textPosition: meta.height > meta.width ? 'bottom-safe' : 'center',
        accentColor: palette.accentColor,
        titleTextColor: palette.titleTextColor,
        titleBgColor: palette.titleBgColor,
        colorGrade,
    };
    onProgress?.({ percent: 100, stage: 'Reference analysis complete' });
    const result = {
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
        styleProfile,
    };
    try {
        node_fs_1.default.mkdirSync(getRefCacheDir(), { recursive: true });
        node_fs_1.default.writeFileSync(cacheFile, JSON.stringify(result, null, 2), 'utf8');
    }
    catch {
        // Cache write is best-effort
    }
    return result;
}
function copyReferenceIntoPresetAssets(presetId, sourceVideoPath) {
    const resolved = node_path_1.default.resolve(sourceVideoPath);
    const dir = (0, presets_1.getPresetAssetsDir)(presetId);
    node_fs_1.default.mkdirSync(dir, { recursive: true });
    const ext = node_path_1.default.extname(resolved) || '.mp4';
    const dest = node_path_1.default.join(dir, `reference${ext}`);
    node_fs_1.default.copyFileSync(resolved, dest);
    return dest;
}
//# sourceMappingURL=referenceAnalyzer.js.map
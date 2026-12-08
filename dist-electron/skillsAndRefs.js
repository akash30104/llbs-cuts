"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.copyReelToDestination = copyReelToDestination;
exports.getSkillsRootDir = getSkillsRootDir;
exports.getReelEditorDir = getReelEditorDir;
exports.resolvePythonExecutable = resolvePythonExecutable;
exports.resolveBundledPylibs = resolveBundledPylibs;
exports.getVendorReposDir = getVendorReposDir;
exports.loadColorCorrectLuts = loadColorCorrectLuts;
exports.loadVendorRepos = loadVendorRepos;
exports.parseSkillMarkdown = parseSkillMarkdown;
exports.loadInstalledSkills = loadInstalledSkills;
exports.loadReelEditorStyles = loadReelEditorStyles;
exports.loadSkillsAndStyles = loadSkillsAndStyles;
exports.buildReelStyleFfmpegArgs = buildReelStyleFfmpegArgs;
exports.resolveScriptPath = resolveScriptPath;
exports.resolvePipelineScriptPath = resolvePipelineScriptPath;
exports.resolveStyleTransitionsEnabled = resolveStyleTransitionsEnabled;
exports.startReelStyleRender = startReelStyleRender;
const node_child_process_1 = require("node:child_process");
const node_fs_1 = __importDefault(require("node:fs"));
const node_os_1 = __importDefault(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
const ffmpeg_1 = require("./ffmpeg");
const logger_1 = require("./logger");
const processCleanup_1 = require("./processCleanup");
async function copyReelToDestination(sourcePath, destinationPath) {
    const src = node_path_1.default.resolve(sourcePath);
    const dst = node_path_1.default.resolve(destinationPath);
    if (!node_fs_1.default.existsSync(src)) {
        throw new Error(`Generated reel file not found: ${src}`);
    }
    await node_fs_1.default.promises.mkdir(node_path_1.default.dirname(dst), { recursive: true });
    await node_fs_1.default.promises.copyFile(src, dst);
}
function getSkillsRootDir() {
    if (process.env.LLBS_SKILLS_DIR)
        return process.env.LLBS_SKILLS_DIR;
    const candidates = [
        node_path_1.default.resolve(__dirname, '..', 'skills'),
        node_path_1.default.resolve(process.cwd(), 'skills'),
        node_path_1.default.join(process.resourcesPath ?? '', 'skills'),
        node_path_1.default.join(node_os_1.default.homedir(), '.gemini', 'config', 'skills'),
    ];
    for (const c of candidates) {
        if (c && node_fs_1.default.existsSync(c))
            return c;
    }
    return node_path_1.default.join(node_os_1.default.homedir(), '.gemini', 'config', 'skills');
}
function getReelEditorDir() {
    if (process.env.LLBS_REEL_EDITOR_DIR)
        return process.env.LLBS_REEL_EDITOR_DIR;
    const candidates = [
        node_path_1.default.resolve(__dirname, '..', 'reel-engine'),
        node_path_1.default.resolve(process.cwd(), 'reel-engine'),
        node_path_1.default.join(process.resourcesPath ?? '', 'reel-engine'),
        node_path_1.default.join(node_os_1.default.homedir(), '.gemini', 'antigravity', 'scratch', 'reel-editor'),
    ];
    for (const c of candidates) {
        if (c && node_fs_1.default.existsSync(c))
            return c;
    }
    return node_path_1.default.join(node_os_1.default.homedir(), '.gemini', 'antigravity', 'scratch', 'reel-editor');
}
function getExternalReelWorkspaceDir() {
    if (process.env.LLBS_REEL_EDITOR_DIR)
        return process.env.LLBS_REEL_EDITOR_DIR;
    const parentCandidates = [
        node_path_1.default.resolve(__dirname, '..', '..'),
        node_path_1.default.resolve(process.cwd(), '..'),
        node_path_1.default.join(node_os_1.default.homedir(), 'Downloads', 'REEL EDITOR'),
        node_path_1.default.join(node_os_1.default.homedir(), 'Downloads', 'reel-editor'),
    ];
    for (const candidate of parentCandidates) {
        if (node_fs_1.default.existsSync(node_path_1.default.join(candidate, 'brolls')) ||
            node_fs_1.default.existsSync(node_path_1.default.join(candidate, 'internet_brolls')) ||
            node_fs_1.default.existsSync(node_path_1.default.join(candidate, 'RAW VIDEOS')) ||
            node_fs_1.default.existsSync(node_path_1.default.join(candidate, '.agents', 'skills'))) {
            return candidate;
        }
    }
    return node_path_1.default.join(node_os_1.default.homedir(), '.gemini', 'antigravity', 'scratch', 'reel-editor');
}
function resolvePythonExecutable(reelDir) {
    if (process.env.LLBS_PYTHON_BIN && node_fs_1.default.existsSync(process.env.LLBS_PYTHON_BIN)) {
        return process.env.LLBS_PYTHON_BIN;
    }
    const extDir = getExternalReelWorkspaceDir();
    const appRoot = node_path_1.default.resolve(reelDir, '..');
    const candidates = [
        node_path_1.default.join(appRoot, '.venv', 'Scripts', 'python.exe'),
        node_path_1.default.join(appRoot, '.venv', 'bin', 'python'),
        node_path_1.default.join(process.cwd(), '.venv', 'Scripts', 'python.exe'),
        node_path_1.default.join(process.cwd(), '.venv', 'bin', 'python'),
        node_path_1.default.join(process.resourcesPath ?? '', '.venv', 'Scripts', 'python.exe'),
        node_path_1.default.join(process.resourcesPath ?? '', '.venv', 'bin', 'python'),
        node_path_1.default.join(reelDir, '.venv', 'Scripts', 'python.exe'),
        node_path_1.default.join(reelDir, '.venv', 'bin', 'python'),
        node_path_1.default.join(extDir, '.venv', 'Scripts', 'python.exe'),
        node_path_1.default.join(extDir, '.venv', 'bin', 'python'),
    ];
    for (const c of candidates) {
        if (c && node_fs_1.default.existsSync(c))
            return c;
    }
    const pathBins = process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python'];
    for (const bin of pathBins) {
        try {
            (0, node_child_process_1.execFileSync)(bin, ['--version'], { stdio: 'ignore', timeout: 3000 });
            return bin;
        }
        catch {
            // Try next Python binary on PATH
        }
    }
    return null;
}
function resolveBundledPylibs(scriptPath, reelDir) {
    const candidates = [
        node_path_1.default.join(node_path_1.default.dirname(scriptPath), '..', 'pylibs'),
        node_path_1.default.join(node_path_1.default.resolve(reelDir, '..'), 'pylibs'),
        node_path_1.default.join(process.cwd(), 'pylibs'),
        ...(process.platform === 'win32' && node_fs_1.default.existsSync('D:\\llbs-pylibs') ? ['D:\\llbs-pylibs'] : []),
    ];
    return candidates.filter((c, i, arr) => c && arr.indexOf(c) === i && node_fs_1.default.existsSync(c));
}
function getVendorReposDir() {
    if (process.env.LLBS_VENDOR_REPOS_DIR)
        return process.env.LLBS_VENDOR_REPOS_DIR;
    const candidates = [
        node_path_1.default.resolve(__dirname, '..', 'vendor-repos'),
        node_path_1.default.resolve(process.cwd(), 'vendor-repos'),
        node_path_1.default.join(process.resourcesPath ?? '', 'vendor-repos'),
    ];
    for (const c of candidates) {
        if (c && node_fs_1.default.existsSync(c))
            return c;
    }
    return node_path_1.default.resolve(process.cwd(), 'vendor-repos');
}
function resolveBrollDirs(reelDir) {
    const extDir = getExternalReelWorkspaceDir();
    const downloadsReel = node_path_1.default.join(node_os_1.default.homedir(), 'Downloads', 'REEL EDITOR');
    const candidates = [
        process.env.LLBS_BROLLS_DIR || '',
        node_path_1.default.join(reelDir, 'assets', 'brolls'),
        process.platform === 'win32' && node_fs_1.default.existsSync('D:\\') ? 'D:\\llbs-brolls' : '',
        node_path_1.default.join(node_os_1.default.homedir(), 'llbs-brolls'),
        node_path_1.default.join(reelDir, 'assets', 'brolls_6596'),
        node_path_1.default.join(extDir, 'internet_brolls'),
        node_path_1.default.join(extDir, 'assets', 'brolls_6596'),
        node_path_1.default.join(downloadsReel, 'internet_brolls'),
    ].filter(Boolean);
    const seen = new Set();
    const out = [];
    for (const c of candidates) {
        const abs = node_path_1.default.resolve(c);
        if (!seen.has(abs) && node_fs_1.default.existsSync(abs)) {
            seen.add(abs);
            out.push(abs);
        }
    }
    return out;
}
function loadColorCorrectLuts() {
    const skillsDir = getSkillsRootDir();
    const vendorDir = getVendorReposDir();
    const lutDirs = [
        node_path_1.default.join(skillsDir, 'color-correct', 'luts', 'subtle'),
        node_path_1.default.join(vendorDir, 'color-correct', 'luts', 'subtle'),
        node_path_1.default.join(vendorDir, 'video-Kit', 'assets', 'luts'),
    ];
    const byId = new Map();
    for (const lutsDir of lutDirs) {
        if (!node_fs_1.default.existsSync(lutsDir))
            continue;
        for (const e of node_fs_1.default.readdirSync(lutsDir, { withFileTypes: true })) {
            if (!e.isFile() || !e.name.endsWith('.cube'))
                continue;
            const id = e.name.replace(/\.cube$/i, '');
            if (id === 'identity' || byId.has(id))
                continue;
            const name = id
                .split('-')
                .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
                .join(' ');
            byId.set(id, { id, name, path: node_path_1.default.join(lutsDir, e.name) });
        }
    }
    return Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name));
}
function loadVendorRepos() {
    const vendorDir = getVendorReposDir();
    if (!node_fs_1.default.existsSync(vendorDir))
        return [];
    const manifestPath = node_path_1.default.join(vendorDir, 'manifest.json');
    if (node_fs_1.default.existsSync(manifestPath)) {
        try {
            const parsed = JSON.parse(node_fs_1.default.readFileSync(manifestPath, 'utf8'));
            if (Array.isArray(parsed)) {
                return parsed
                    .map((item) => {
                    const id = String(item.id ?? '');
                    const repoPath = node_path_1.default.join(vendorDir, id);
                    if (!id || !node_fs_1.default.existsSync(repoPath))
                        return null;
                    const readmeName = typeof item.readmeFile === 'string' && item.readmeFile ? item.readmeFile : '';
                    const readmePath = readmeName ? node_path_1.default.join(repoPath, readmeName) : undefined;
                    const out = {
                        id,
                        name: String(item.name ?? id),
                        url: String(item.url ?? ''),
                        commit: String(item.commit ?? ''),
                        category: String(item.category ?? 'general'),
                        purpose: String(item.purpose ?? ''),
                        path: repoPath,
                        readmePath: readmePath && node_fs_1.default.existsSync(readmePath) ? readmePath : undefined,
                    };
                    return out;
                })
                    .filter((r) => r !== null);
            }
        }
        catch {
            // Fallback to directory scan below
        }
    }
    return node_fs_1.default
        .readdirSync(vendorDir, { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => ({
        id: e.name,
        name: e.name,
        url: '',
        commit: '',
        category: 'general',
        purpose: 'Bundled repository',
        path: node_path_1.default.join(vendorDir, e.name),
    }))
        .sort((a, b) => a.name.localeCompare(b.name));
}
const PRIORITY_SKILL_ORDER = [
    'ref5-style',
    'indic-viral-hooks',
    'video-editor',
    'video-kit',
    'ffmpeg',
    'ffmpeg-transitions',
    'color-correct',
    'demucs',
    'podcast-edit',
    'tanglish-content-pack',
];
function classifySkill(id) {
    if (id === 'ref5-style')
        return 'style';
    if ([
        'indic-viral-hooks',
        'video-editor',
        'video-kit',
        'ffmpeg',
        'ffmpeg-transitions',
        'color-correct',
        'demucs',
        'podcast-edit',
    ].includes(id)) {
        return 'audio-video';
    }
    return 'growth';
}
function parseSkillMarkdown(raw, fallbackId) {
    const fmMatch = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
    if (!fmMatch) {
        return { name: fallbackId, description: '', body: raw.trim() };
    }
    const frontmatter = fmMatch[1];
    const body = fmMatch[2].trim();
    const nameMatch = frontmatter.match(/^name:\s*(.+)$/m);
    const name = nameMatch ? nameMatch[1].replace(/^["']|["']$/g, '').trim() : fallbackId;
    let description = '';
    const descLine = frontmatter.match(/^description:\s*(.*)$/m);
    if (descLine) {
        const first = descLine[1].trim();
        if (first === '>-' || first === '>' || first === '|' || first === '|-') {
            const idx = frontmatter.indexOf(descLine[0]) + descLine[0].length;
            const tailLines = [];
            for (const line of frontmatter.slice(idx).split(/\r?\n/)) {
                if (!line.trim())
                    continue;
                if (!/^\s+/.test(line))
                    break;
                tailLines.push(line.trim());
            }
            description = tailLines.join(' ');
        }
        else {
            description = first.replace(/^["']|["']$/g, '').trim();
        }
    }
    return { name, description, body };
}
function loadInstalledSkills() {
    const primaryDir = getSkillsRootDir();
    const extSkillsDir = process.env.LLBS_SKILLS_DIR
        ? ''
        : node_path_1.default.join(getExternalReelWorkspaceDir(), '.agents', 'skills');
    const skillDirs = [primaryDir, extSkillsDir].filter((d, idx, arr) => d && arr.indexOf(d) === idx && node_fs_1.default.existsSync(d));
    const skills = [];
    const seenIds = new Set();
    for (const skillsDir of skillDirs) {
        const entries = node_fs_1.default.readdirSync(skillsDir, { withFileTypes: true });
        for (const entry of entries) {
            if (!entry.isDirectory() || seenIds.has(entry.name))
                continue;
            const skillMd = node_path_1.default.join(skillsDir, entry.name, 'SKILL.md');
            if (!node_fs_1.default.existsSync(skillMd))
                continue;
            try {
                const raw = node_fs_1.default.readFileSync(skillMd, 'utf8');
                const parsed = parseSkillMarkdown(raw, entry.name);
                seenIds.add(entry.name);
                skills.push({
                    id: entry.name,
                    name: parsed.name || entry.name,
                    description: parsed.description,
                    path: skillMd,
                    category: classifySkill(entry.name),
                    content: parsed.body,
                });
            }
            catch {
                // Skip unreadable skill file
            }
        }
    }
    return skills.sort((a, b) => {
        const ia = PRIORITY_SKILL_ORDER.indexOf(a.id);
        const ib = PRIORITY_SKILL_ORDER.indexOf(b.id);
        if (ia >= 0 && ib >= 0)
            return ia - ib;
        if (ia >= 0)
            return -1;
        if (ib >= 0)
            return 1;
        return a.name.localeCompare(b.name);
    });
}
function readJsonSafe(filePath) {
    if (!node_fs_1.default.existsSync(filePath))
        return null;
    try {
        return JSON.parse(node_fs_1.default.readFileSync(filePath, 'utf8'));
    }
    catch {
        return null;
    }
}
function loadReelEditorStyles() {
    const reelDir = getReelEditorDir();
    const fontsDir = node_path_1.default.join(reelDir, 'assets', 'fonts');
    const audioDir = node_path_1.default.join(reelDir, 'assets', 'audio');
    const tpl3Path = node_path_1.default.join(reelDir, 'templates', 'template_ref3.json');
    const tpl4Path = node_path_1.default.join(reelDir, 'templates', 'template_ref4.json');
    const tpl11Path = node_path_1.default.join(reelDir, 'templates', 'template_ref11.json');
    const tpl3 = readJsonSafe(tpl3Path);
    const tpl4 = readJsonSafe(tpl4Path);
    const tpl11 = readJsonSafe(tpl11Path);
    const fontExists = (file) => node_fs_1.default.existsSync(node_path_1.default.join(fontsDir, file));
    const bgmExists = (file) => node_fs_1.default.existsSync(node_path_1.default.join(audioDir, file));
    const fonts = (candidates) => candidates.filter((f) => fontExists(f));
    const ref3Color = tpl3?.color_grade?.ffmpeg_eq_filter;
    const ref4Color = tpl4?.color_grade?.ffmpeg_eq_filter;
    const ref11Color = (tpl11?.active_video_window
        ?.color_grade?.ffmpeg_filter);
    return [
        {
            id: 'ref-5-viral',
            name: 'Ref 5 — Viral Kinetic',
            shortLabel: 'Ref 5',
            sourcePath: node_path_1.default.join(reelDir, 'GEMINI.md'),
            palette: ['#FFF200', '#FFFFFF', '#0A0A0A'],
            framingRule: '1080x1920 @ 30fps full 9:16, <3-4s cuts, 70% B-roll, 1s #0A0A0A reset pause',
            subtitleRule: 'Playfair Display + Montserrat kinetic titles (#FFF200) & boxed white subs (#0A0A0A)',
            audioRule: '-14.0 LUFS dialogue + ducked Tamil Trending BGM (trending_music/tamil-jailer-bodhi.mp3) + SFX hits/whooshes/pops',
            colorFilter: 'eq=contrast=1.20:saturation=1.15:gamma=0.91,colorbalance=rs=0.025:gs=-0.005:bs=-0.025',
            bgmTrack: node_path_1.default.join(audioDir, 'trending_music', 'tamil-jailer-bodhi.mp3'),
            bgmDb: -21,
            hasBgmAsset: bgmExists('trending_music/tamil-jailer-bodhi.mp3'),
            fontsAvailable: fonts([
                'PlayfairDisplay-Italic.ttf',
                'PlayfairDisplay-Regular.ttf',
                'Montserrat-Regular.ttf',
                'Inter-New.ttf',
            ]),
            linkedScript: 'render_ref5_master_reel.py',
        },
        {
            id: 'ref-3-kinetic',
            name: 'Ref 3 — Minimalist Letterbox',
            shortLabel: 'Ref 3',
            sourcePath: node_path_1.default.join(reelDir, 'rules.md'),
            templateFile: node_fs_1.default.existsSync(tpl3Path) ? tpl3Path : undefined,
            palette: ['#FFFFFF', '#000000'],
            framingRule: '1080x1920 pure black canvas, centered 16:9 window (1080x608 @ y=656), static/speaker cut',
            subtitleRule: 'Impact 64-70pt #FFFFFF, 3.5px #000000 stroke, 1-3 word bursts below face (y=1140)',
            audioRule: '-14.0 LUFS dialogue + ramayan_flute_bgm.mp3 (-23 dB), zero SFX',
            colorFilter: ref3Color || 'eq=contrast=1.12:saturation=0.85:brightness=-0.02,colorbalance=rs=0.04:gs=0.02:bs=-0.04',
            bgmTrack: node_path_1.default.join(audioDir, 'ramayan_flute_bgm.mp3'),
            bgmDb: -23,
            hasBgmAsset: bgmExists('ramayan_flute_bgm.mp3'),
            fontsAvailable: fonts(['Anton-Regular.ttf']),
            linkedScript: 'render_ref3_kinetic.py',
        },
        {
            id: 'ref-4-split',
            name: 'Ref 4 — Split-Screen Highlight',
            shortLabel: 'Ref 4',
            sourcePath: node_path_1.default.join(reelDir, 'rules.md'),
            templateFile: node_fs_1.default.existsSync(tpl4Path) ? tpl4Path : undefined,
            palette: ['#FFD700', '#FFFFFF', '#0A0A0A'],
            framingRule: '50/50 vertical split screen (1080x960 top/bottom) + 3-6s letterboxed B-roll cutaways',
            subtitleRule: 'Center seam dark strip (y=780..1140) with #FFFFFF setup & #FFD700 focal keyword',
            audioRule: '-14.0 LUFS dialogue + ramayan_flute_bgm.mp3 (-23 dB), zero SFX',
            colorFilter: ref4Color || 'eq=contrast=1.08:saturation=0.92:brightness=-0.01,colorbalance=rs=0.03:gs=0.01:bs=-0.03',
            bgmTrack: node_path_1.default.join(audioDir, 'ramayan_flute_bgm.mp3'),
            bgmDb: -23,
            hasBgmAsset: bgmExists('ramayan_flute_bgm.mp3'),
            fontsAvailable: fonts(['NotoSansTamil-Bold.ttf', 'MuktaMalar-Bold.ttf']),
            linkedScript: 'render_ref4_final.py',
        },
        {
            id: 'ref-11-banner',
            name: 'Ref 11 — Orange Banner Word',
            shortLabel: 'Ref 11',
            sourcePath: node_path_1.default.join(reelDir, 'rules.md'),
            templateFile: node_fs_1.default.existsSync(tpl11Path) ? tpl11Path : undefined,
            palette: ['#FF8400', '#000000', '#FFFFFF'],
            framingRule: '#FF8400 banner (y=408..558) + active-speaker 1080x940 window (y=558..1498), full natural color',
            subtitleRule: 'MyHandwriting 92pt #FF8400 single-word synced captions with 7px #000000 stroke (y=1365)',
            audioRule: '-14.0 LUFS dialogue + subtle ducked Tamil instrumental (trending_music/tamil-radhimaa-cinematic.mp3), SDR BT.709 locked',
            colorFilter: ref11Color || 'eq=contrast=1.08:saturation=0.92:brightness=-0.01,colorbalance=rs=0.03:gs=0.01:bs=-0.03',
            bgmTrack: node_path_1.default.join(audioDir, 'trending_music', 'tamil-radhimaa-cinematic.mp3'),
            bgmDb: -21,
            hasBgmAsset: bgmExists('trending_music/tamil-radhimaa-cinematic.mp3'),
            fontsAvailable: fonts(['MyHandwriting.ttf', 'Montserrat-Regular.ttf']),
            linkedScript: 'render_ref11_master.py',
        },
        {
            id: 'ref-header-banner',
            name: 'Reel Editor — Dual Banner',
            shortLabel: 'Header Banner',
            sourcePath: node_path_1.default.join(reelDir, 'README.md'),
            palette: ['#EA8207', '#FFFFFF', '#000000'],
            framingRule: '#EA8207 header banner (y=408..558) + active-speaker 1080x940 window, full natural color',
            subtitleRule: 'MyHandwriting 92pt #FF8400 single-word synced captions with 7px #000000 stroke (y=1365)',
            audioRule: '-14.0 LUFS dialogue + subtle ducked Tamil instrumental (trending_music/tamil-radhimaa-cinematic.mp3)',
            colorFilter: 'eq=contrast=1.16:saturation=1.10:gamma=0.93,colorbalance=rs=0.032:gs=0.008:bs=-0.032',
            bgmTrack: node_path_1.default.join(audioDir, 'trending_music', 'tamil-radhimaa-cinematic.mp3'),
            bgmDb: -21,
            hasBgmAsset: bgmExists('trending_music/tamil-radhimaa-cinematic.mp3'),
            fontsAvailable: fonts(['NotoSansTamil-Bold.ttf', 'MuktaMalar-Bold.ttf']),
            linkedScript: 'edit_reel.py',
        },
        {
            id: 'ref-rounded-career',
            name: 'Rounded Window — Career / Story',
            shortLabel: 'Rounded Window',
            sourcePath: node_path_1.default.join(reelDir, 'README.md'),
            palette: ['#FFFFFF', '#EA8207', '#000000'],
            framingRule: 'Centered 990x960 rounded-corner window on #000000 + B-rolls inside rounded mask',
            subtitleRule: '2-line bold uppercase header (White + #EA8207 Orange) + safe-zone captions',
            audioRule: '-14.9 LUFS dialogue + soft ducked Tamil flute BGM (trending_music/tamil-amma-vip-flute.mp3)',
            colorFilter: 'eq=contrast=1.18:saturation=1.12:gamma=0.92,colorbalance=rs=0.028:gs=0.004:bs=-0.028',
            bgmDb: -21,
            hasBgmAsset: bgmExists('trending_music/tamil-amma-vip-flute.mp3'),
            fontsAvailable: fonts(['Montserrat-Regular.ttf', 'Inter-New.ttf']),
            linkedScript: 'edit_reel.py',
        },
        {
            id: 'ref-kinetic-script',
            name: 'Kinetic Script — Mixed Serif & Cursive',
            shortLabel: 'Kinetic Script',
            sourcePath: node_path_1.default.join(reelDir, 'GEMINI.md'),
            palette: ['#FFF200', '#FFFFFF', '#0A0A0A'],
            framingRule: 'Full 9:16 dynamic portrait, 1.5–2.6s rhythmic cuts, fast B-rolls, subtle bottom vignette',
            subtitleRule: 'DancingScript + Poppins + Playfair Bold #FFF200 + Apple emojis strictly below speaker face',
            audioRule: '-14.0 LUFS dialogue + ducked Tamil Trending BGM (trending_music/tamil-arr-believe.mp3) + Wyzowl SFX',
            colorFilter: 'eq=contrast=1.20:saturation=1.16:gamma=0.91,colorbalance=rs=0.028:gs=-0.004:bs=-0.028',
            bgmTrack: node_path_1.default.join(audioDir, 'trending_music', 'tamil-arr-believe.mp3'),
            bgmDb: -21,
            hasBgmAsset: bgmExists('trending_music/tamil-arr-believe.mp3'),
            fontsAvailable: fonts([
                'DancingScript-Bold.ttf',
                'Satisfy-Regular.ttf',
                'Poppins-Regular.ttf',
                'PlayfairDisplay-Bold.ttf',
                'PTSerif-Bold.ttf',
            ]),
            linkedScript: 'auto_reel_pipeline.py',
        },
        {
            id: 'ref-backseat-qa',
            name: 'Backseat Q&A — Bold Clean White',
            shortLabel: 'Backseat Q&A',
            sourcePath: node_path_1.default.join(reelDir, 'GEMINI.md'),
            palette: ['#FFFFFF', '#18181B', '#0A0A0A'],
            framingRule: 'Full 9:16 portrait close-up, crisp natural grade, quick emphasis punch-ins',
            subtitleRule: 'Stacked crisp pure #FFFFFF Montserrat Black captions (small italic setup over huge focal word) at chest level',
            audioRule: '-14.0 LUFS dialogue + warm Tamil Trending BGM (trending_music/tamil-moonu-mahaan.mp3)',
            colorFilter: 'eq=contrast=1.18:saturation=1.12:gamma=0.92,colorbalance=rs=0.028:gs=-0.005:bs=-0.028',
            bgmDb: -21,
            hasBgmAsset: bgmExists('trending_music/tamil-moonu-mahaan.mp3'),
            fontsAvailable: fonts(['Montserrat-Black.ttf', 'Montserrat-ExtraBold.ttf', 'Poppins-Bold.ttf']),
            linkedScript: 'auto_reel_pipeline.py',
        },
        {
            id: 'ref-cardone-glow',
            name: 'Cardone Stage — Neon Yellow & Green Glow',
            shortLabel: 'Cardone Glow',
            sourcePath: node_path_1.default.join(reelDir, 'GEMINI.md'),
            palette: ['#39FF14', '#FFF200', '#0A0A0A'],
            framingRule: 'Full 9:16 rich stage contrast portrait + black #FFF200 opening hook box',
            subtitleRule: 'Oversized 82pt Montserrat Black ALL-CAPS with soft #FFFFFF/#39FF14 glow at chest height',
            audioRule: '-14.0 LUFS dialogue + Tamil Trending Mass BGM (trending_music/tamil-anirudh-mass.mp3) + whip/flash SFX',
            colorFilter: 'eq=contrast=1.22:saturation=1.18:gamma=0.90,colorbalance=rs=0.030:gs=-0.010:bs=-0.030',
            bgmTrack: node_path_1.default.join(audioDir, 'trending_music', 'tamil-anirudh-mass.mp3'),
            bgmDb: -21,
            hasBgmAsset: bgmExists('trending_music/tamil-anirudh-mass.mp3'),
            fontsAvailable: fonts(['Montserrat-Black.ttf', 'Montserrat-ExtraBold.ttf', 'Poppins-Bold.ttf']),
            linkedScript: 'auto_reel_pipeline.py',
        },
        {
            id: 'ref-white-banner-2027',
            name: '2027 Creator — White Box & Crisp Sans',
            shortLabel: '2027 White Box',
            sourcePath: node_path_1.default.join(reelDir, 'GEMINI.md'),
            palette: ['#FFFFFF', '#0A0A0A', '#27272A'],
            framingRule: 'Full 9:16 editorial portrait + crisp solid #FFFFFF top hook box with #0A0A0A text',
            subtitleRule: 'Clean white Poppins paired-weight captions (regular setup + huge bold keyword) below face',
            audioRule: '-14.0 LUFS dialogue + Tamil Trending BGM (trending_music/tamil-inspiring-strings.mp3)',
            colorFilter: 'eq=contrast=1.16:saturation=1.08:gamma=0.93,colorbalance=rs=0.018:gs=0.004:bs=-0.018',
            bgmDb: -21,
            hasBgmAsset: bgmExists('trending_music/tamil-inspiring-strings.mp3'),
            fontsAvailable: fonts(['Poppins-Bold.ttf', 'Poppins-Regular.ttf', 'Inter-New.ttf']),
            linkedScript: 'auto_reel_pipeline.py',
        },
    ];
}
function loadSkillsAndStyles() {
    return {
        skillsDir: getSkillsRootDir(),
        reelEditorDir: getReelEditorDir(),
        vendorReposDir: getVendorReposDir(),
        skills: loadInstalledSkills(),
        styles: loadReelEditorStyles(),
        luts: loadColorCorrectLuts(),
        repos: loadVendorRepos(),
    };
}
function escapeDrawtext(text) {
    return text
        .replace(/\\/g, '\\\\')
        .replace(/:/g, '\\:')
        .replace(/'/g, "\\'")
        .replace(/%/g, '\\%');
}
function buildReelStyleFfmpegArgs(options) {
    const { style, project, outputPath, title, includeBgm = true, fontsDir } = options;
    if (!project.sourcePath || project.clips.length === 0) {
        throw new Error('Open a video with at least one clip before rendering.');
    }
    const clips = project.clips;
    const totalDuration = clips.reduce((sum, c) => sum + Math.max(0, c.end - c.start), 0);
    const hasAudio = project.hasAudio !== false;
    const inputs = ['-y', '-i', node_path_1.default.resolve(project.sourcePath)];
    const useBgm = Boolean(includeBgm) &&
        Boolean(style.bgmTrack) &&
        node_fs_1.default.existsSync(style.bgmTrack) &&
        hasAudio;
    if (useBgm && style.bgmTrack) {
        inputs.push('-stream_loop', '-1', '-i', style.bgmTrack);
    }
    const filterParts = [];
    // 1. Trim / concat clips from project state
    let vSrcLabel = '[0:v]';
    let aSrcLabel = '[0:a]';
    if (clips.length === 1) {
        const c = clips[0];
        filterParts.push(`[0:v]trim=start=${c.start.toFixed(3)}:end=${c.end.toFixed(3)},setpts=PTS-STARTPTS[vtrim]`);
        vSrcLabel = '[vtrim]';
        if (hasAudio) {
            filterParts.push(`[0:a]atrim=start=${c.start.toFixed(3)}:end=${c.end.toFixed(3)},asetpts=PTS-STARTPTS[atrim]`);
            aSrcLabel = '[atrim]';
        }
    }
    else {
        const concatInputs = [];
        clips.forEach((c, idx) => {
            filterParts.push(`[0:v]trim=start=${c.start.toFixed(3)}:end=${c.end.toFixed(3)},setpts=PTS-STARTPTS[v${idx}]`);
            concatInputs.push(`[v${idx}]`);
            if (hasAudio) {
                filterParts.push(`[0:a]atrim=start=${c.start.toFixed(3)}:end=${c.end.toFixed(3)},asetpts=PTS-STARTPTS[a${idx}]`);
                concatInputs.push(`[a${idx}]`);
            }
        });
        if (hasAudio) {
            filterParts.push(`${concatInputs.join('')}concat=n=${clips.length}:v=1:a=1[vtrim][atrim]`);
            aSrcLabel = '[atrim]';
        }
        else {
            filterParts.push(`${concatInputs.join('')}concat=n=${clips.length}:v=1:a=0[vtrim]`);
        }
        vSrcLabel = '[vtrim]';
    }
    // 2. Style framing + color grade on 1080x1920 @ 30fps BT.709
    const userCropChain = project.crop
        ? `crop=${project.crop.width}:${project.crop.height}:${project.crop.x}:${project.crop.y},`
        : '';
    let styleVideoChain = '';
    const fontMont = node_path_1.default.join(fontsDir, 'Montserrat-Regular.ttf');
    const fontBoldArg = node_fs_1.default.existsSync(fontMont) ? `:fontfile='${escapeDrawtext(fontMont)}'` : '';
    const safeTitle = title?.trim() ? escapeDrawtext(title.trim()) : '';
    switch (style.id) {
        case 'ref-3-kinetic': {
            styleVideoChain =
                `${userCropChain}${style.colorFilter},` +
                    `scale=1080:608:force_original_aspect_ratio=increase,crop=1080:608,` +
                    `pad=1080:1920:0:656:color=black`;
            break;
        }
        case 'ref-11-banner':
        case 'ref-header-banner': {
            const bannerHex = style.id === 'ref-11-banner' ? '0xFF8400' : '0xEA8207';
            const titleLayer = safeTitle
                ? `,drawtext=text='${safeTitle}'${fontBoldArg}:fontsize=48:fontcolor=black:x=(w-text_w)/2:y=408+(150-text_h)/2`
                : '';
            styleVideoChain =
                `${userCropChain}hue=s=0:enable='lt(t,0.6)',${style.colorFilter},` +
                    `scale=1080:940:force_original_aspect_ratio=increase,crop=1080:940,` +
                    `pad=1080:1920:0:558:color=black,` +
                    `drawbox=x=0:y=408:w=1080:h=150:color=${bannerHex}:t=fill,` +
                    `drawbox=x=0:y=408:w=1080:h=3:color=black:t=fill,` +
                    `drawbox=x=0:y=555:w=1080:h=3:color=black:t=fill${titleLayer}`;
            break;
        }
        case 'ref-4-split': {
            const stripLayer = safeTitle
                ? `,drawbox=x=0:y=820:w=1080:h=280:color=0x0A0A0A@0.88:t=fill,` +
                    `drawbox=x=0:y=820:w=1080:h=3:color=white:t=fill,` +
                    `drawbox=x=0:y=1097:w=1080:h=3:color=white:t=fill,` +
                    `drawtext=text='${safeTitle}'${fontBoldArg}:fontsize=54:fontcolor=0xFFD700:borderw=3:bordercolor=black:x=(w-text_w)/2:y=960-text_h/2`
                : `,drawbox=x=0:y=959:w=1080:h=2:color=black:t=fill`;
            styleVideoChain =
                `${userCropChain}${style.colorFilter},` +
                    `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920${stripLayer}`;
            break;
        }
        case 'ref-kinetic-script': {
            const titleLayer = safeTitle
                ? `,drawtext=text='${safeTitle}'${fontBoldArg}:fontsize=68:fontcolor=0xFFF200:borderw=4:bordercolor=black:x=(w-text_w)/2:y=h*0.74-text_h/2`
                : '';
            styleVideoChain =
                `${userCropChain}${style.colorFilter},` +
                    `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920${titleLayer}`;
            break;
        }
        case 'ref-backseat-qa': {
            const titleLayer = safeTitle
                ? `,drawtext=text='${safeTitle}'${fontBoldArg}:fontsize=68:fontcolor=white:borderw=4:bordercolor=black:x=(w-text_w)/2:y=h*0.66-text_h/2:enable='lt(t,3.0)'`
                : '';
            styleVideoChain =
                `${userCropChain}${style.colorFilter},` +
                    `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920${titleLayer}`;
            break;
        }
        case 'ref-cardone-glow': {
            const titleLayer = safeTitle
                ? `,drawbox=x=70:y=1080:w=940:h=140:color=0x0A0A0A@0.95:t=fill:enable='lt(t,2.5)',` +
                    `drawtext=text='${safeTitle}'${fontBoldArg}:fontsize=52:fontcolor=0xFFF200:x=(w-text_w)/2:y=1080+(140-text_h)/2:enable='lt(t,2.5)'`
                : '';
            styleVideoChain =
                `${userCropChain}${style.colorFilter},` +
                    `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920${titleLayer}`;
            break;
        }
        case 'ref-white-banner-2027': {
            const titleLayer = safeTitle
                ? `,drawbox=x=90:y=290:w=900:h=105:color=white@0.98:t=fill:enable='lt(t,5.0)',` +
                    `drawtext=text='${safeTitle}'${fontBoldArg}:fontsize=48:fontcolor=0x0A0A0A:x=(w-text_w)/2:y=290+(105-text_h)/2:enable='lt(t,5.0)'`
                : '';
            styleVideoChain =
                `${userCropChain}${style.colorFilter},` +
                    `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920${titleLayer}`;
            break;
        }
        case 'ref-5-viral':
        default: {
            const titleLayer = safeTitle
                ? `,drawbox=x=80:y=1140:w=920:h=120:color=0xFFF200@0.95:t=fill,` +
                    `drawtext=text='${safeTitle}'${fontBoldArg}:fontsize=52:fontcolor=0x0A0A0A:x=(w-text_w)/2:y=1140+(120-text_h)/2`
                : '';
            styleVideoChain =
                `${userCropChain}${style.colorFilter},` +
                    `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920${titleLayer}`;
            break;
        }
    }
    filterParts.push(`${vSrcLabel}${styleVideoChain},setsar=1,fps=30,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709,format=yuv420p[vout]`);
    // 3. Audio mastering (-14 LUFS + optional ducked BGM)
    if (hasAudio) {
        filterParts.push(`${aSrcLabel}loudnorm=I=-14:TP=-1.0:LRA=11,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[dialog]`);
        if (useBgm) {
            const fadeOutStart = Math.max(0, totalDuration - 2.0).toFixed(3);
            filterParts.push(`[1:a]atrim=0:${totalDuration.toFixed(3)},asetpts=PTS-STARTPTS,volume=${style.bgmDb}dB,afade=t=in:st=0:d=1.0,afade=t=out:st=${fadeOutStart}:d=2.0,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[bgm]`, `[dialog][bgm]amix=inputs=2:duration=first:dropout_transition=2:normalize=0,alimiter=limit=0.95[aout]`);
        }
        else {
            filterParts.push(`[dialog]acopy[aout]`);
        }
    }
    const args = [
        ...inputs,
        '-progress',
        'pipe:1',
        '-nostats',
        '-filter_complex',
        filterParts.join(';'),
        '-map',
        '[vout]',
        ...(hasAudio ? ['-map', '[aout]'] : ['-an']),
        '-c:v',
        'libx264',
        '-preset',
        'medium',
        '-crf',
        '19',
        '-pix_fmt',
        'yuv420p',
        '-color_primaries',
        'bt709',
        '-color_trc',
        'bt709',
        '-colorspace',
        'bt709',
        ...(hasAudio ? ['-c:a', 'aac', '-b:a', '192k'] : []),
        '-movflags',
        '+faststart',
        node_path_1.default.resolve(outputPath),
    ];
    return { args, totalDuration };
}
function resolveScriptPath(scriptName) {
    const candidates = [
        node_path_1.default.resolve(__dirname, '..', 'scripts', scriptName),
        node_path_1.default.resolve(process.cwd(), 'scripts', scriptName),
        node_path_1.default.join(process.resourcesPath ?? '', 'scripts', scriptName),
    ];
    for (const c of candidates) {
        if (c && node_fs_1.default.existsSync(c))
            return c;
    }
    return null;
}
function resolvePipelineScriptPath() {
    return resolveScriptPath('auto_reel_pipeline.py');
}
function resolveStyleTransitionsEnabled(styleId, requested) {
    return styleId === 'ref-backseat-qa' ? false : (requested ?? true);
}
function startReelStyleRender(req, onProgress, onReelGenerated) {
    const styles = loadReelEditorStyles();
    const style = styles.find((s) => s.id === req.styleId) ?? styles[0];
    if (!style) {
        throw new Error(`Reel style "${req.styleId}" not found.`);
    }
    if (!req.project.sourcePath || req.project.clips.length === 0) {
        throw new Error('Open a video first before editing in a style.');
    }
    const count = Math.max(1, Math.min(20, Math.round(req.count ?? 1)));
    // Global Editing Rules 2 & 4: Music is mandatory; transitions are disabled on ref-backseat-qa (clean straight cuts).
    const resolvedMusicMode = req.musicMode && req.musicMode !== 'none' ? req.musicMode : 'auto';
    const resolvedTransitions = resolveStyleTransitionsEnabled(style.id, req.includeTransitions);
    const resolvedPersonFocus = req.personFocus ?? 'auto';
    const resolvedColorLut = req.colorLut?.trim() || 'none';
    const resolvedCleanVocals = Boolean(req.cleanVocals);
    const reelDir = getReelEditorDir();
    const skillsDir = getSkillsRootDir();
    const vendorReposDir = getVendorReposDir();
    const brollDirs = resolveBrollDirs(reelDir);
    const extDir = getExternalReelWorkspaceDir();
    const sourceStem = node_path_1.default.basename(req.project.sourcePath, node_path_1.default.extname(req.project.sourcePath)) || 'reel';
    const defaultOutDir = process.platform === 'win32' && node_fs_1.default.existsSync('D:\\')
        ? 'D:\\LLBS-Exports'
        : node_fs_1.default.existsSync(node_path_1.default.join(reelDir, 'EXPORT'))
            ? node_path_1.default.join(reelDir, 'EXPORT')
            : node_fs_1.default.existsSync(node_path_1.default.join(extDir, 'EXPORT'))
                ? node_path_1.default.join(extDir, 'EXPORT')
                : node_path_1.default.dirname(node_path_1.default.resolve(req.project.sourcePath));
    const resolvedOut = node_path_1.default.resolve(req.outputPath?.trim() || node_path_1.default.join(defaultOutDir, `${sourceStem}-${style.id}.mp4`));
    node_fs_1.default.mkdirSync(node_path_1.default.dirname(resolvedOut), { recursive: true });
    const ffmpegBin = (0, ffmpeg_1.getFfmpegPath)();
    const venvPython = resolvePythonExecutable(reelDir);
    const scriptPath = resolvePipelineScriptPath();
    let cancelled = false;
    let proc = null;
    // Prefer full Python + Whisper + Indic Viral Hooks + B-roll + PIL/ASS Subtitles pipeline when available
    if (venvPython && scriptPath) {
        const promise = new Promise((resolve, reject) => {
            logger_1.logger.info(`Auto-analyzing & editing ${count} reel(s) in "${style.name}" via Whisper+ReelEngine -> ${node_path_1.default.basename(resolvedOut)}`);
            onProgress({ percent: 3, stage: `Starting ${style.shortLabel} analysis (${count} reel${count > 1 ? 's' : ''})...` });
            const tempDirForRender = process.platform === 'win32' && node_fs_1.default.existsSync('D:\\')
                ? 'D:\\temp'
                : node_os_1.default.tmpdir();
            if (tempDirForRender === 'D:\\temp') {
                try {
                    node_fs_1.default.mkdirSync(tempDirForRender, { recursive: true });
                }
                catch {
                    // ignore
                }
            }
            const pylibsPaths = resolveBundledPylibs(scriptPath, reelDir);
            const resolvedRefVideo = (() => {
                if (req.referenceVideoPath) {
                    if (node_fs_1.default.existsSync(req.referenceVideoPath))
                        return node_path_1.default.resolve(req.referenceVideoPath);
                    const bundled = node_path_1.default.join(reelDir, 'references', node_path_1.default.basename(req.referenceVideoPath));
                    if (node_fs_1.default.existsSync(bundled))
                        return bundled;
                }
                return undefined;
            })();
            proc = (0, processCleanup_1.registerChildProcess)((0, node_child_process_1.spawn)(venvPython, [
                scriptPath,
                '--input',
                node_path_1.default.resolve(req.project.sourcePath),
                '--style',
                style.id,
                '--output',
                resolvedOut,
                '--ffmpeg-bin',
                ffmpegBin,
                '--reel-dir',
                reelDir,
                '--skills-dir',
                skillsDir,
                '--vendor-dir',
                vendorReposDir,
                '--broll-dirs',
                JSON.stringify(brollDirs),
                '--title',
                req.title ?? '',
                '--clips-json',
                JSON.stringify(req.project.clips),
                '--crop-json',
                resolvedPersonFocus === 'auto' ? '' : JSON.stringify(req.project.crop),
                '--whisper-model',
                req.whisperModel || 'base',
                '--count',
                String(count),
                '--music',
                resolvedMusicMode,
                '--transitions',
                resolvedTransitions ? 'on' : 'off',
                '--person-focus',
                resolvedPersonFocus,
                '--lut',
                resolvedColorLut,
                '--overrides-json',
                JSON.stringify({
                    ...(typeof req.titleScale === 'number' ? { titleScale: req.titleScale } : {}),
                    ...(typeof req.subtitleScale === 'number' ? { subtitleScale: req.subtitleScale } : {}),
                    ...(typeof req.titleYOffset === 'number' ? { titleYOffset: req.titleYOffset } : {}),
                    ...(typeof req.subtitleYOffset === 'number' ? { subtitleYOffset: req.subtitleYOffset } : {}),
                    enableBroll: true,
                    ...(req.cutPacing ? { cutPacing: req.cutPacing } : {}),
                    ...(req.accentColor ? { accentColor: req.accentColor } : {}),
                    ...(req.titleTextColor ? { titleTextColor: req.titleTextColor } : {}),
                    ...(req.titleBgColor ? { titleBgColor: req.titleBgColor } : {}),
                    ...(req.colorGradeFilter ? { colorGradeFilter: req.colorGradeFilter } : {}),
                    ...(req.subtitleFont ? { subtitleFont: req.subtitleFont } : {}),
                    ...(typeof req.allowTamilScript === 'boolean' ? { allowTamilScript: req.allowTamilScript } : {}),
                    ...(resolvedRefVideo ? { referenceVideoPath: resolvedRefVideo } : {}),
                }),
                ...(resolvedCleanVocals ? ['--clean-vocals'] : []),
            ], {
                detached: process.platform !== 'win32',
                env: {
                    ...process.env,
                    TEMP: tempDirForRender,
                    TMP: tempDirForRender,
                    LLBS_VENDOR_REPOS_DIR: vendorReposDir,
                    ...(pylibsPaths.length > 0
                        ? {
                            PYTHONPATH: `${pylibsPaths.join(node_path_1.default.delimiter)}${process.env.PYTHONPATH ? `${node_path_1.default.delimiter}${process.env.PYTHONPATH}` : ''}`,
                        }
                        : {}),
                    ...(process.platform === 'win32' && node_fs_1.default.existsSync('D:\\hf-cache')
                        ? { HF_HOME: 'D:\\hf-cache' }
                        : {}),
                    PATH: `${node_path_1.default.dirname(ffmpegBin)}${node_path_1.default.delimiter}${process.env.PATH ?? ''}`,
                },
            }));
            let stdoutBuf = '';
            let stderr = '';
            let parsedSummary = null;
            const generatedReels = [];
            const normalizeReelItem = (raw, idxFallback) => {
                const outP = node_path_1.default.resolve(String(raw.outputPath || resolvedOut));
                const idx = typeof raw.index === 'number' ? raw.index : idxFallback;
                const total = typeof raw.total === 'number' ? raw.total : count;
                return {
                    id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
                    index: idx,
                    total,
                    outputPath: outP,
                    fileName: node_path_1.default.basename(outP),
                    styleId: String(raw.styleId || style.id),
                    styleName: style.name,
                    title: typeof raw.title === 'string' ? raw.title : undefined,
                    duration: typeof raw.duration === 'number' ? raw.duration : undefined,
                    clips: Array.isArray(raw.clips)
                        ? raw.clips
                        : undefined,
                    wordCount: typeof raw.wordCount === 'number' ? raw.wordCount : undefined,
                    brollCount: typeof raw.brollCount === 'number' ? raw.brollCount : undefined,
                    brollFiles: Array.isArray(raw.brollFiles) ? raw.brollFiles : undefined,
                    usedWhisper: typeof raw.usedWhisper === 'boolean' ? raw.usedWhisper : undefined,
                    usedBgm: typeof raw.usedBgm === 'boolean' ? raw.usedBgm : undefined,
                    usedTransitions: typeof raw.usedTransitions === 'boolean' ? raw.usedTransitions : undefined,
                    usedPersonTracking: typeof raw.usedPersonTracking === 'boolean' ? raw.usedPersonTracking : undefined,
                    createdAt: new Date().toISOString(),
                };
            };
            proc.stdout?.on('data', (chunk) => {
                stdoutBuf += chunk.toString();
                const lines = stdoutBuf.split(/\r?\n/);
                stdoutBuf = lines.pop() ?? '';
                for (const line of lines) {
                    const progMatch = line.match(/^PROGRESS\s+(\d+)\s+(.+)$/);
                    if (progMatch) {
                        onProgress({ percent: Number(progMatch[1]), stage: progMatch[2].trim() });
                    }
                    else if (line.startsWith('REEL_DONE ')) {
                        try {
                            const raw = JSON.parse(line.slice(10));
                            const item = normalizeReelItem(raw, generatedReels.length + 1);
                            generatedReels.push(item);
                            onReelGenerated?.(item);
                        }
                        catch {
                            // ignore malformed reel notification
                        }
                    }
                    else if (line.startsWith('RESULT ')) {
                        try {
                            parsedSummary = JSON.parse(line.slice(7));
                        }
                        catch {
                            // ignore malformed summary
                        }
                    }
                }
            });
            proc.stderr?.on('data', (chunk) => {
                stderr += chunk.toString();
            });
            proc.on('error', (err) => reject(err));
            proc.on('close', (code) => {
                if (cancelled) {
                    reject(new Error('Reel edit cancelled.'));
                    return;
                }
                if (code !== 0) {
                    reject(new Error(`Reel edit failed (code ${code}): ${stderr.slice(-500).trim()}`));
                    return;
                }
                if (generatedReels.length === 0 && parsedSummary?.outputPath) {
                    const fallbackItem = normalizeReelItem(parsedSummary, 1);
                    generatedReels.push(fallbackItem);
                    onReelGenerated?.(fallbackItem);
                }
                const firstReel = generatedReels[0];
                onProgress({ percent: 100, stage: 'Complete' });
                resolve({
                    outputPath: firstReel?.outputPath || parsedSummary?.outputPath || resolvedOut,
                    styleId: style.id,
                    styleName: style.name,
                    title: firstReel?.title ?? parsedSummary?.title,
                    duration: firstReel?.duration ?? parsedSummary?.duration,
                    clips: firstReel?.clips ?? parsedSummary?.clips,
                    wordCount: firstReel?.wordCount ?? parsedSummary?.wordCount,
                    brollCount: firstReel?.brollCount ?? parsedSummary?.brollCount,
                    brollFiles: firstReel?.brollFiles ?? parsedSummary?.brollFiles,
                    usedWhisper: firstReel?.usedWhisper ?? parsedSummary?.usedWhisper,
                    usedBgm: firstReel?.usedBgm ?? parsedSummary?.usedBgm,
                    usedTransitions: firstReel?.usedTransitions ?? parsedSummary?.usedTransitions,
                    usedPersonTracking: firstReel?.usedPersonTracking ?? parsedSummary?.usedPersonTracking,
                    reels: generatedReels,
                });
            });
        });
        const cancel = () => {
            cancelled = true;
            if (proc && proc.pid) {
                (0, processCleanup_1.killProcessTree)(proc);
            }
        };
        return { cancel, promise };
    }
    // Fallback FFmpeg-only style render when Python venv is unavailable
    const fontsDir = node_path_1.default.join(reelDir, 'assets', 'fonts');
    const { args, totalDuration } = buildReelStyleFfmpegArgs({
        style,
        project: req.project,
        outputPath: resolvedOut,
        title: req.title,
        includeBgm: req.includeBgm ?? true,
        fontsDir,
    });
    const promise = new Promise((resolve, reject) => {
        logger_1.logger.info(`Rendering Reel style "${style.name}" -> ${node_path_1.default.basename(resolvedOut)}`);
        proc = (0, processCleanup_1.registerChildProcess)((0, node_child_process_1.spawn)(ffmpegBin, args));
        let stderr = '';
        let stdoutBuf = '';
        proc.stdout?.on('data', (chunk) => {
            stdoutBuf += chunk.toString();
            const lines = stdoutBuf.split(/\r?\n/);
            stdoutBuf = lines.pop() ?? '';
            for (const line of lines) {
                const m = line.match(/^out_time_us=(\d+)/);
                if (m && totalDuration > 0) {
                    const outSec = Number(m[1]) / 1_000_000;
                    const pct = Math.max(0, Math.min(99, Math.round((outSec / totalDuration) * 100)));
                    onProgress({ percent: pct, stage: `Rendering ${style.shortLabel}...` });
                }
            }
        });
        proc.stderr?.on('data', (chunk) => {
            stderr += chunk.toString();
        });
        proc.on('error', (err) => reject(err));
        proc.on('close', (code) => {
            if (cancelled) {
                reject(new Error('Reel render cancelled.'));
                return;
            }
            if (code !== 0) {
                reject(new Error(`Reel render failed (code ${code}): ${stderr.slice(-400).trim()}`));
                return;
            }
            const fallbackItem = {
                id: `${Date.now()}-1`,
                index: 1,
                total: 1,
                outputPath: resolvedOut,
                fileName: node_path_1.default.basename(resolvedOut),
                styleId: style.id,
                styleName: style.name,
                title: req.title,
                duration: Math.round(totalDuration * 100) / 100,
                usedWhisper: false,
                usedBgm: style.hasBgmAsset,
                createdAt: new Date().toISOString(),
            };
            onReelGenerated?.(fallbackItem);
            onProgress({ percent: 100, stage: 'Complete' });
            resolve({
                outputPath: resolvedOut,
                styleId: style.id,
                styleName: style.name,
                usedWhisper: false,
                usedBgm: style.hasBgmAsset,
                reels: [fallbackItem],
            });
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
//# sourceMappingURL=skillsAndRefs.js.map
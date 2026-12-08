"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setSwarmBackupDirOverride = setSwarmBackupDirOverride;
exports.isValidLlbsRepoRoot = isValidLlbsRepoRoot;
exports.resolveSwarmRepoRoot = resolveSwarmRepoRoot;
exports.resolveSafeRepoFile = resolveSafeRepoFile;
exports.detectCliAgents = detectCliAgents;
exports.getSwarmStatus = getSwarmStatus;
exports.selectContextFilesForInstruction = selectContextFilesForInstruction;
exports.rollbackLastSwarmRun = rollbackLastSwarmRun;
exports.runSwarmRebuild = runSwarmRebuild;
exports.commitAndPushSwarmRepo = commitAndPushSwarmRepo;
exports.cancelActiveSwarmRun = cancelActiveSwarmRun;
const node_child_process_1 = require("node:child_process");
const node_crypto_1 = __importDefault(require("node:crypto"));
const node_fs_1 = __importDefault(require("node:fs"));
const node_os_1 = __importDefault(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
const electron_1 = require("electron");
const processCleanup_1 = require("./processCleanup");
const skillsAndRefs_1 = require("./skillsAndRefs");
const SKIP_DIRS = new Set([
    'node_modules',
    '.git',
    'dist',
    'dist-electron',
    'dist-mcp',
    'release',
    'vendor-repos',
    '.venv',
    'pylibs',
    '__pycache__',
]);
const TEXT_EXTS = new Set(['.ts', '.tsx', '.py', '.json', '.md', '.css', '.html', '.bat', '.sh']);
const GITHUB_MAX_BYTES = 95 * 1024 * 1024;
let backupDirOverride = null;
let activeController = null;
function setSwarmBackupDirOverride(dir) {
    backupDirOverride = dir;
}
function getBackupDir() {
    if (backupDirOverride)
        return backupDirOverride;
    try {
        return node_path_1.default.join(electron_1.app.getPath('userData'), 'swarm-backups');
    }
    catch {
        return node_path_1.default.join(node_os_1.default.tmpdir(), 'llbs-cuts-swarm-backups');
    }
}
function isValidLlbsRepoRoot(dir) {
    if (!dir || !node_fs_1.default.existsSync(dir))
        return false;
    const pkgPath = node_path_1.default.join(dir, 'package.json');
    if (!node_fs_1.default.existsSync(pkgPath))
        return false;
    try {
        const pkg = JSON.parse(node_fs_1.default.readFileSync(pkgPath, 'utf8'));
        return (pkg.name === 'llbs-cuts' &&
            node_fs_1.default.existsSync(node_path_1.default.join(dir, 'electron')) &&
            node_fs_1.default.existsSync(node_path_1.default.join(dir, 'src')));
    }
    catch {
        return false;
    }
}
function resolveSwarmRepoRoot(configuredPath) {
    const candidates = [
        configuredPath?.trim() || '',
        process.env.LLBS_REPO_PATH || '',
        process.cwd(),
        node_path_1.default.resolve(process.cwd(), 'llbs-cuts'),
        node_path_1.default.resolve(__dirname, '..'),
        node_path_1.default.resolve(__dirname, '..', '..'),
        node_path_1.default.join(node_os_1.default.homedir(), 'Downloads', 'REEL EDITOR', 'llbs-cuts'),
        node_path_1.default.join(node_os_1.default.homedir(), 'Downloads', 'llbs-cuts'),
        node_path_1.default.join(node_os_1.default.homedir(), 'Documents', 'llbs-cuts'),
    ].filter(Boolean);
    for (const c of candidates) {
        const resolved = node_path_1.default.resolve(c);
        if (isValidLlbsRepoRoot(resolved))
            return resolved;
    }
    return null;
}
function resolveSafeRepoFile(repoRoot, relPath) {
    const cleaned = relPath.replace(/\\/g, '/').replace(/^\/+/, '').trim();
    if (!cleaned || node_path_1.default.isAbsolute(relPath)) {
        throw new Error(`Unsafe file path rejected: "${relPath}"`);
    }
    const abs = node_path_1.default.resolve(repoRoot, cleaned);
    const rootWithSep = repoRoot.endsWith(node_path_1.default.sep) ? repoRoot : `${repoRoot}${node_path_1.default.sep}`;
    if (abs !== repoRoot && !abs.startsWith(rootWithSep)) {
        throw new Error(`Path escapes repository root: "${relPath}"`);
    }
    return abs;
}
function runGitCapture(repoRoot, args) {
    try {
        return (0, node_child_process_1.execFileSync)('git', args, {
            cwd: repoRoot,
            encoding: 'utf8',
            timeout: 8000,
            stdio: ['ignore', 'pipe', 'pipe'],
        }).trim();
    }
    catch {
        return '';
    }
}
function detectCliAgents() {
    const probeCmd = process.platform === 'win32' ? 'where' : 'which';
    const out = [];
    for (const name of ['claude', 'gemini', 'codex', 'aider']) {
        try {
            (0, node_child_process_1.execFileSync)(probeCmd, [name], { stdio: 'ignore', timeout: 2500 });
            out.push(name);
        }
        catch {
            // CLI not installed
        }
    }
    return out;
}
function getSwarmStatus(configuredRepoPath) {
    const repoPath = resolveSwarmRepoRoot(configuredRepoPath);
    const validRepo = Boolean(repoPath);
    let isGitRepo = false;
    let branch = '';
    let dirtyCount = 0;
    let lastCommit = '';
    if (repoPath && node_fs_1.default.existsSync(node_path_1.default.join(repoPath, '.git'))) {
        isGitRepo = true;
        branch = runGitCapture(repoPath, ['rev-parse', '--abbrev-ref', 'HEAD']) || 'main';
        const statusRaw = runGitCapture(repoPath, ['status', '--porcelain']);
        dirtyCount = statusRaw ? statusRaw.split(/\r?\n/).filter(Boolean).length : 0;
        lastCommit = runGitCapture(repoPath, ['log', '-1', '--oneline']);
    }
    const latestManifestPath = node_path_1.default.join(getBackupDir(), 'latest.json');
    let hasRollbackBackup = false;
    let lastBackupSummary;
    if (node_fs_1.default.existsSync(latestManifestPath)) {
        try {
            const m = JSON.parse(node_fs_1.default.readFileSync(latestManifestPath, 'utf8'));
            hasRollbackBackup = Array.isArray(m.files) && m.files.length > 0;
            if (hasRollbackBackup) {
                lastBackupSummary = `${m.files.length} file(s) from "${m.instruction.slice(0, 48)}"`;
            }
        }
        catch {
            // ignore corrupted manifest
        }
    }
    return {
        repoPath,
        validRepo,
        isGitRepo,
        branch,
        dirtyCount,
        lastCommit,
        detectedClis: detectCliAgents(),
        hasEnvGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim()),
        hasEnvOpenAiKey: Boolean(process.env.OPENAI_API_KEY?.trim()),
        hasEnvAnthropicKey: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
        hasRollbackBackup,
        lastBackupSummary,
    };
}
function selectContextFilesForInstruction(repoRoot, instruction, maxFiles = 6) {
    const lower = instruction.toLowerCase();
    const tokens = Array.from(new Set(lower
        .replace(/[^a-z0-9_.\-/]+/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 3)));
    const candidates = [];
    const walk = (dir, depth) => {
        if (depth > 4)
            return;
        let entries;
        try {
            entries = node_fs_1.default.readdirSync(dir, { withFileTypes: true });
        }
        catch {
            return;
        }
        for (const ent of entries) {
            if (SKIP_DIRS.has(ent.name))
                continue;
            const full = node_path_1.default.join(dir, ent.name);
            if (ent.isDirectory()) {
                if (ent.name === 'assets' || ent.name === 'models' || ent.name === 'references')
                    continue;
                walk(full, depth + 1);
                continue;
            }
            if (!ent.isFile())
                continue;
            const ext = node_path_1.default.extname(ent.name).toLowerCase();
            if (!TEXT_EXTS.has(ext))
                continue;
            const st = node_fs_1.default.statSync(full);
            if (st.size > 400_000)
                continue;
            const rel = node_path_1.default.relative(repoRoot, full).replace(/\\/g, '/');
            const relLow = rel.toLowerCase();
            let score = 0;
            if (lower.includes(ent.name.toLowerCase()) || lower.includes(relLow))
                score += 60;
            for (const tok of tokens) {
                if (relLow.includes(tok))
                    score += 12;
            }
            if (/(color|lut|grade|hue|contrast|saturation)/.test(lower) && relLow.includes('color_lut'))
                score += 40;
            if (/(color|lut|grade|reference|analyzer)/.test(lower) && relLow.includes('referenceanalyzer'))
                score += 30;
            if (/(transition|subtitle|whisper|music|broll|speaker|hook|pipeline)/.test(lower) && relLow.includes('auto_reel_pipeline'))
                score += 35;
            if (/(preset|style|render|generate)/.test(lower) && relLow.includes('skillsandrefs'))
                score += 28;
            if (/(modal|ui|tab|panel|button|theme)/.test(lower) && relLow.includes('src/components/'))
                score += 18;
            if (rel === 'package.json')
                score += 4;
            if (score > 0) {
                candidates.push({ rel, score });
            }
        }
    };
    walk(repoRoot, 0);
    candidates.sort((a, b) => b.score - a.score || a.rel.localeCompare(b.rel));
    const picked = candidates.slice(0, maxFiles).map((c) => c.rel);
    if (picked.length === 0) {
        for (const fallback of [
            'scripts/auto_reel_pipeline.py',
            'scripts/color_lut_engine.py',
            'electron/skillsAndRefs.ts',
            'src/components/PresetsPanel.tsx',
        ]) {
            if (node_fs_1.default.existsSync(node_path_1.default.join(repoRoot, fallback)))
                picked.push(fallback);
        }
    }
    return picked.slice(0, maxFiles);
}
function saveRollbackBackup(repoRoot, runId, instruction, relPaths) {
    const dir = getBackupDir();
    node_fs_1.default.mkdirSync(dir, { recursive: true });
    const files = relPaths.map((relPath) => {
        const abs = resolveSafeRepoFile(repoRoot, relPath);
        if (node_fs_1.default.existsSync(abs)) {
            return { relPath, existed: true, content: node_fs_1.default.readFileSync(abs, 'utf8') };
        }
        return { relPath, existed: false, content: null };
    });
    const manifest = {
        runId,
        createdAt: new Date().toISOString(),
        repoPath: repoRoot,
        instruction,
        files,
    };
    node_fs_1.default.writeFileSync(node_path_1.default.join(dir, 'latest.json'), JSON.stringify(manifest, null, 2), 'utf8');
}
function rollbackLastSwarmRun() {
    const latestPath = node_path_1.default.join(getBackupDir(), 'latest.json');
    if (!node_fs_1.default.existsSync(latestPath)) {
        throw new Error('No Swarm Rebuild backup snapshot found to roll back.');
    }
    const manifest = JSON.parse(node_fs_1.default.readFileSync(latestPath, 'utf8'));
    const restoredFiles = [];
    for (const entry of manifest.files) {
        const abs = resolveSafeRepoFile(manifest.repoPath, entry.relPath);
        if (entry.existed && entry.content !== null) {
            node_fs_1.default.mkdirSync(node_path_1.default.dirname(abs), { recursive: true });
            node_fs_1.default.writeFileSync(abs, entry.content, 'utf8');
        }
        else if (!entry.existed && node_fs_1.default.existsSync(abs)) {
            node_fs_1.default.rmSync(abs, { force: true });
        }
        restoredFiles.push(entry.relPath);
    }
    return {
        restoredFiles,
        summary: `Rolled back ${restoredFiles.length} file(s) from run "${manifest.instruction.slice(0, 60)}".`,
    };
}
function resolveEffectiveProvider(requested, apiKey, detectedClis) {
    const key = apiKey.trim();
    const envGemini = process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim() || '';
    const envOpenAi = process.env.OPENAI_API_KEY?.trim() || '';
    const envAnthropic = process.env.ANTHROPIC_API_KEY?.trim() || '';
    if (requested === 'cli') {
        if (detectedClis.length === 0) {
            throw new Error('No local AI CLI (claude, gemini, codex, aider) was found on PATH.');
        }
        return { kind: 'cli', cliName: detectedClis[0], key: '' };
    }
    if (requested === 'gemini') {
        const k = key || envGemini;
        if (!k)
            throw new Error('Gemini API key is required for the Gemini Swarm provider.');
        return { kind: 'gemini', key: k };
    }
    if (requested === 'openai') {
        const k = key || envOpenAi;
        if (!k)
            throw new Error('OpenAI API key is required for the OpenAI Swarm provider.');
        return { kind: 'openai', key: k };
    }
    if (requested === 'anthropic') {
        const k = key || envAnthropic;
        if (!k)
            throw new Error('Anthropic API key is required for the Anthropic Swarm provider.');
        return { kind: 'anthropic', key: k };
    }
    if (requested === 'local') {
        return { kind: 'local', key: '' };
    }
    // Auto priority: explicit key heuristic -> local CLI -> env keys -> local rule engine
    if (key.startsWith('sk-ant-'))
        return { kind: 'anthropic', key };
    if (key.startsWith('sk-'))
        return { kind: 'openai', key };
    if (key.length >= 20)
        return { kind: 'gemini', key };
    if (detectedClis.length > 0)
        return { kind: 'cli', cliName: detectedClis[0], key: '' };
    if (envGemini)
        return { kind: 'gemini', key: envGemini };
    if (envOpenAi)
        return { kind: 'openai', key: envOpenAi };
    if (envAnthropic)
        return { kind: 'anthropic', key: envAnthropic };
    return { kind: 'local', key: '' };
}
function buildAgentPrompt(repoRoot, instruction, contextFiles, priorError) {
    const fileSections = contextFiles
        .map((rel) => {
        const abs = node_path_1.default.join(repoRoot, rel);
        const raw = node_fs_1.default.existsSync(abs) ? node_fs_1.default.readFileSync(abs, 'utf8') : '';
        const clipped = raw.length > 18000 ? `${raw.slice(0, 18000)}\n// ... [truncated for context budget]` : raw;
        return `=== FILE: ${rel} ===\n${clipped}`;
    })
        .join('\n\n');
    const retryBlock = priorError
        ? `\n\nPREVIOUS VERIFICATION FAILED WITH ERROR:\n${priorError.slice(0, 2500)}\nFix the cause cleanly.`
        : '';
    return [
        'You are the LLBS Cuts Swarm Rebuild Editor Agent.',
        'Follow user instructions carefully inside the LLBS Cuts repository.',
        'Return STRICT JSON ONLY (no markdown fences) matching this exact schema:',
        '{"summary":"short description of edits","edits":[{"path":"relative/file.ext","search":"exact existing substring to replace","replace":"replacement text"}]}',
        'To create a new file, omit "search" and set "fullContent" cleanly.',
        'Keep existing comments/tests green. Do NOT invent non-existent APIs.',
        '',
        `USER INSTRUCTION: ${instruction}`,
        retryBlock,
        '',
        fileSections,
    ].join('\n');
}
function parseAiJsonResponse(rawText) {
    const cleaned = rawText
        .trim()
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
    const parsed = JSON.parse(cleaned);
    if (!parsed || typeof parsed !== 'object') {
        throw new Error('Model returned non-object JSON.');
    }
    return parsed;
}
async function callRemoteCodingModel(provider, apiKey, modelOverride, prompt) {
    if (provider === 'gemini') {
        const model = modelOverride?.trim() || 'gemini-2.5-flash';
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: { temperature: 0.15, responseMimeType: 'application/json' },
            }),
        });
        if (!res.ok) {
            throw new Error(`Gemini API HTTP ${res.status}: ${(await res.text()).slice(0, 250)}`);
        }
        const data = (await res.json());
        const txt = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
        return parseAiJsonResponse(txt);
    }
    if (provider === 'openai') {
        const model = modelOverride?.trim() || 'gpt-4.1-mini';
        const res = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
                model,
                temperature: 0.15,
                response_format: { type: 'json_object' },
                messages: [{ role: 'user', content: prompt }],
            }),
        });
        if (!res.ok) {
            throw new Error(`OpenAI API HTTP ${res.status}: ${(await res.text()).slice(0, 250)}`);
        }
        const data = (await res.json());
        return parseAiJsonResponse(data.choices?.[0]?.message?.content || '');
    }
    const model = modelOverride?.trim() || 'claude-3-7-sonnet-latest';
    const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
            model,
            max_tokens: 4096,
            messages: [{ role: 'user', content: prompt }],
        }),
    });
    if (!res.ok) {
        throw new Error(`Anthropic API HTTP ${res.status}: ${(await res.text()).slice(0, 250)}`);
    }
    const data = (await res.json());
    return parseAiJsonResponse(data.content?.[0]?.text || '');
}
function applyProposedEdits(repoRoot, runId, instruction, edits) {
    const uniquePaths = Array.from(new Set(edits.map((e) => e.path.replace(/\\/g, '/').trim()).filter(Boolean)));
    if (uniquePaths.length === 0)
        return [];
    saveRollbackBackup(repoRoot, runId, instruction, uniquePaths);
    const modified = [];
    for (const edit of edits) {
        const abs = resolveSafeRepoFile(repoRoot, edit.path);
        if (typeof edit.fullContent === 'string' && !edit.search) {
            node_fs_1.default.mkdirSync(node_path_1.default.dirname(abs), { recursive: true });
            node_fs_1.default.writeFileSync(abs, edit.fullContent, 'utf8');
            if (!modified.includes(edit.path))
                modified.push(edit.path);
            continue;
        }
        if (!node_fs_1.default.existsSync(abs)) {
            throw new Error(`Target file not found for edit: ${edit.path}`);
        }
        const raw = node_fs_1.default.readFileSync(abs, 'utf8');
        if (typeof edit.search !== 'string' || !edit.search || typeof edit.replace !== 'string') {
            throw new Error(`Malformed edit block for ${edit.path}`);
        }
        if (!raw.includes(edit.search)) {
            throw new Error(`Search block not found in ${edit.path}`);
        }
        node_fs_1.default.writeFileSync(abs, raw.replace(edit.search, edit.replace), 'utf8');
        if (!modified.includes(edit.path))
            modified.push(edit.path);
    }
    return modified;
}
/**
 * Built-in offline rule/preset patcher so common LLBS configuration tweaks
 * work instantaneously even when no external LLM API key is configured.
 */
function applyLocalDeterministicPatch(repoRoot, runId, instruction) {
    const lower = instruction.toLowerCase();
    const isBuildOnly = /\b(rebuild|compile|test|verify|push|commit|sync)\b/.test(lower) &&
        !/\b(change|disable|enable|set|add|remove|fix|update|contrast|saturation|transition)\b/.test(lower);
    if (isBuildOnly) {
        return { summary: 'Running verification / rebuild / git workflow.', changedFiles: [] };
    }
    // Support toggling transition rule on any style id
    const transMatch = lower.match(/\b(disable|remove|turn off|enable|turn on)\s+transitions?\b.*?\b(ref-[a-z0-9-]+)\b/);
    if (transMatch) {
        const enable = transMatch[1] === 'enable' || transMatch[1] === 'turn on';
        const styleId = transMatch[2];
        const rel = 'reel-engine/default-presets/' + `${styleId}.json`;
        const abs = node_path_1.default.join(repoRoot, rel);
        if (node_fs_1.default.existsSync(abs)) {
            saveRollbackBackup(repoRoot, runId, instruction, [rel]);
            const data = JSON.parse(node_fs_1.default.readFileSync(abs, 'utf8'));
            data.styleProfile = data.styleProfile || {};
            data.styleProfile.transitionStyle = enable ? 'flash' : 'cut';
            data.styleProfile.sfxEnabled = enable;
            node_fs_1.default.writeFileSync(abs, JSON.stringify(data, null, 2), 'utf8');
            return {
                summary: `${enable ? 'Enabled' : 'Disabled'} transitions on preset ${styleId}.`,
                changedFiles: [rel],
            };
        }
    }
    // Support tweaking color grade contrast/saturation on default LUT engine
    const contrastMatch = lower.match(/contrast\s*(?:to|=|:)?\s*(1?\.\d+|\d\.\d+)/);
    const satMatch = lower.match(/saturation\s*(?:to|=|:)?\s*(1?\.\d+|\d\.\d+)/);
    if (contrastMatch || satMatch) {
        const rel = 'scripts/color_lut_engine.py';
        const abs = node_path_1.default.join(repoRoot, rel);
        if (node_fs_1.default.existsSync(abs)) {
            let src = node_fs_1.default.readFileSync(abs, 'utf8');
            const updates = [];
            saveRollbackBackup(repoRoot, runId, instruction, [rel]);
            if (contrastMatch) {
                const v = Math.max(0.95, Math.min(1.45, Number(contrastMatch[1]))).toFixed(2);
                src = src.replace(/("contrast":\s*)([0-9.]+)/g, `$1${v}`);
                updates.push(`contrast=${v}`);
            }
            if (satMatch) {
                const v = Math.max(0.85, Math.min(1.45, Number(satMatch[1]))).toFixed(2);
                src = src.replace(/("saturation":\s*)([0-9.]+)/g, `$1${v}`);
                updates.push(`saturation=${v}`);
            }
            node_fs_1.default.writeFileSync(abs, src, 'utf8');
            return {
                summary: `Updated color grading defaults (${updates.join(', ')}) in color_lut_engine.py.`,
                changedFiles: [rel],
            };
        }
    }
    throw new Error('Arbitrary source edits require a Gemini / OpenAI / Anthropic API key in Settings (or claude/gemini/codex CLI installed). You can still run Tests, Rebuild App, or Git Commit & Push directly.');
}
function streamProcess(cmd, args, cwd, useShell, onLine, registerCancel) {
    return new Promise((resolve, reject) => {
        const proc = (0, processCleanup_1.registerChildProcess)((0, node_child_process_1.spawn)(cmd, args, {
            cwd,
            shell: useShell,
            env: process.env,
            stdio: ['ignore', 'pipe', 'pipe'],
        }));
        let cancelled = false;
        registerCancel(() => {
            cancelled = true;
            (0, processCleanup_1.killProcessTree)(proc);
        });
        const wireStream = (stream, isErr) => {
            if (!stream)
                return;
            let buf = '';
            stream.on('data', (chunk) => {
                buf += chunk.toString();
                const lines = buf.split(/\r?\n/);
                buf = lines.pop() ?? '';
                for (const ln of lines) {
                    if (ln.trim())
                        onLine(ln, isErr);
                }
            });
            stream.on('end', () => {
                if (buf.trim())
                    onLine(buf.trim(), isErr);
            });
        };
        wireStream(proc.stdout, false);
        wireStream(proc.stderr, true);
        proc.on('error', (err) => reject(err));
        proc.on('close', (code) => {
            if (cancelled) {
                resolve(-999);
                return;
            }
            resolve(typeof code === 'number' ? code : 1);
        });
    });
}
function checkNoOversizedFiles(repoRoot) {
    const raw = runGitCapture(repoRoot, ['status', '--porcelain']);
    if (!raw)
        return;
    for (const line of raw.split(/\r?\n/)) {
        const rel = line.slice(3).trim().replace(/^"|"$/g, '');
        if (!rel)
            continue;
        const abs = node_path_1.default.join(repoRoot, rel);
        if (node_fs_1.default.existsSync(abs) && node_fs_1.default.statSync(abs).isFile() && node_fs_1.default.statSync(abs).size >= GITHUB_MAX_BYTES) {
            throw new Error(`File "${rel}" is ${(node_fs_1.default.statSync(abs).size / 1048576).toFixed(1)} MB (exceeds GitHub 100 MB push limit).`);
        }
    }
}
async function runSwarmRebuild(req, onProgress, onLog) {
    const runId = node_crypto_1.default.randomUUID().slice(0, 8);
    let cancelled = false;
    let cancelChild = null;
    activeController = {
        cancel: () => {
            cancelled = true;
            cancelChild?.();
        },
    };
    const emitLog = (agent, level, line) => {
        onLog({
            runId,
            agent,
            level,
            line,
            timestamp: new Date().toLocaleTimeString(),
        });
    };
    const emitProgress = (stage, percent, statusText) => {
        onProgress({ runId, stage, percent, statusText });
    };
    try {
        const repoRoot = resolveSwarmRepoRoot(req.repoPath);
        if (!repoRoot) {
            throw new Error('Could not locate the LLBS Cuts source repository folder. Pick your llbs-cuts repository folder first.');
        }
        const instruction = req.instruction.trim();
        if (!instruction) {
            throw new Error('Enter an instruction for Swarm Rebuild first.');
        }
        emitProgress('architect', 10, 'Architect scanning repository context...');
        emitLog('Architect', 'info', `Repository: ${repoRoot}`);
        const contextFiles = selectContextFilesForInstruction(repoRoot, instruction);
        emitLog('Architect', 'info', `Located context files: ${contextFiles.join(', ')}`);
        if (cancelled)
            throw new Error('Cancelled by user.');
        // Stage 2: Edit
        const statusInfo = getSwarmStatus(repoRoot);
        const prov = resolveEffectiveProvider(req.provider, req.apiKey || '', statusInfo.detectedClis);
        emitProgress('editing', 28, `Editor (${prov.kind}) applying changes...`);
        emitLog('Editor', 'info', `Active provider: ${prov.kind}${prov.cliName ? ` (${prov.cliName})` : ''}`);
        let changedFiles = [];
        let summary = '';
        const runEditOnce = async (priorError) => {
            if (prov.kind === 'cli' && prov.cliName) {
                const cliArgs = prov.cliName === 'claude'
                    ? ['-p', instruction]
                    : prov.cliName === 'gemini'
                        ? ['-p', instruction]
                        : prov.cliName === 'codex'
                            ? ['exec', instruction]
                            : ['--yes', '--message', instruction];
                const code = await streamProcess(prov.cliName, cliArgs, repoRoot, process.platform === 'win32', (ln, isErr) => emitLog('Editor', isErr ? 'warn' : 'info', ln), (fn) => {
                    cancelChild = fn;
                });
                if (code === -999)
                    throw new Error('Cancelled by user.');
                if (code !== 0)
                    throw new Error(`${prov.cliName} exited with code ${code}.`);
                const st = runGitCapture(repoRoot, ['status', '--porcelain']);
                changedFiles = st
                    ? st.split(/\r?\n/).map((l) => l.slice(3).trim()).filter(Boolean)
                    : [];
                summary = `Applied edits via ${prov.cliName} CLI.`;
            }
            else if (prov.kind === 'gemini' || prov.kind === 'openai' || prov.kind === 'anthropic') {
                const prompt = buildAgentPrompt(repoRoot, instruction, contextFiles, priorError);
                const aiRes = await callRemoteCodingModel(prov.kind, prov.key, req.model, prompt);
                summary = aiRes.summary?.trim() || 'Applied AI code updates.';
                const applied = applyProposedEdits(repoRoot, runId, instruction, aiRes.edits || []);
                changedFiles = applied;
                emitLog('Editor', 'success', `${summary} (${applied.length} file(s) modified)`);
            }
            else {
                const localRes = applyLocalDeterministicPatch(repoRoot, runId, instruction);
                summary = localRes.summary;
                changedFiles = localRes.changedFiles;
                emitLog('Editor', 'success', summary);
            }
        };
        await runEditOnce();
        if (cancelled)
            throw new Error('Cancelled by user.');
        // Stage 3: Verify (TypeScript + Python compile + Vitest)
        let verified = false;
        if (req.runTests !== false) {
            emitProgress('verifying', 55, 'Verifier checking Python, TypeScript & unit tests...');
            const pyBin = (0, skillsAndRefs_1.resolvePythonExecutable)((0, skillsAndRefs_1.getReelEditorDir)()) || 'python';
            const pyScripts = ['scripts/auto_reel_pipeline.py', 'scripts/color_lut_engine.py']
                .map((s) => node_path_1.default.join(repoRoot, s))
                .filter((p) => node_fs_1.default.existsSync(p));
            if (pyScripts.length > 0) {
                const pyCode = await streamProcess(pyBin, ['-m', 'py_compile', ...pyScripts], repoRoot, false, (ln, isErr) => emitLog('Verifier', isErr ? 'warn' : 'info', ln), (fn) => {
                    cancelChild = fn;
                });
                if (pyCode === -999)
                    throw new Error('Cancelled by user.');
                if (pyCode !== 0)
                    throw new Error('Python py_compile verification failed.');
                emitLog('Verifier', 'success', 'Python scripts compiled cleanly.');
            }
            const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
            let errBuf = '';
            const tsCode = await streamProcess(npmBin, ['run', 'typecheck'], repoRoot, process.platform === 'win32', (ln, isErr) => {
                if (isErr || /error TS\d+/i.test(ln))
                    errBuf += `${ln}\n`;
                emitLog('Verifier', isErr ? 'warn' : 'info', ln);
            }, (fn) => {
                cancelChild = fn;
            });
            if (tsCode === -999)
                throw new Error('Cancelled by user.');
            if (tsCode !== 0 && (prov.kind === 'gemini' || prov.kind === 'openai' || prov.kind === 'anthropic')) {
                emitLog('Verifier', 'warn', 'Typecheck failed — asking Editor AI for 1 self-heal pass...');
                await runEditOnce(errBuf || 'TypeScript typecheck failed');
                const retryCode = await streamProcess(npmBin, ['run', 'typecheck'], repoRoot, process.platform === 'win32', (ln, isErr) => emitLog('Verifier', isErr ? 'warn' : 'info', ln), (fn) => {
                    cancelChild = fn;
                });
                if (retryCode !== 0)
                    throw new Error('TypeScript verification failed after retry.');
            }
            else if (tsCode !== 0) {
                throw new Error('TypeScript verification failed.');
            }
            const testCode = await streamProcess(npmBin, ['test'], repoRoot, process.platform === 'win32', (ln, isErr) => emitLog('Verifier', isErr ? 'warn' : 'info', ln), (fn) => {
                cancelChild = fn;
            });
            if (testCode === -999)
                throw new Error('Cancelled by user.');
            if (testCode !== 0)
                throw new Error('Vitest unit suite failed.');
            verified = true;
            emitLog('Verifier', 'success', 'All verification checks passed.');
        }
        if (cancelled)
            throw new Error('Cancelled by user.');
        // Stage 4: Rebuild bundles (dist/, dist-electron/, dist-mcp/)
        let rebuilt = false;
        if (req.rebuildApp !== false) {
            emitProgress('rebuilding', 78, 'Builder compiling app bundle (npm run compile)...');
            const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
            const buildCode = await streamProcess(npmBin, ['run', 'compile'], repoRoot, process.platform === 'win32', (ln, isErr) => emitLog('Builder', isErr ? 'warn' : 'info', ln), (fn) => {
                cancelChild = fn;
            });
            if (buildCode === -999)
                throw new Error('Cancelled by user.');
            if (buildCode !== 0)
                throw new Error('App rebuild (npm run compile) failed.');
            rebuilt = true;
            emitLog('Builder', 'success', 'App bundle compiled cleanly.');
        }
        if (cancelled)
            throw new Error('Cancelled by user.');
        // Stage 5: Optional Git Commit & Push
        let pushed = false;
        let commitHash;
        if (req.gitPush) {
            const pushRes = await commitAndPushSwarmRepo(repoRoot, req.commitMessage || `swarm: ${instruction.slice(0, 64)}`, (ln, lvl) => emitLog('Git', lvl, ln), (fn) => {
                cancelChild = fn;
            });
            pushed = pushRes.pushed;
            commitHash = pushRes.commitHash;
        }
        emitProgress('done', 100, rebuilt ? 'Swarm Rebuild complete (Relaunch to load update)' : 'Swarm complete');
        return {
            runId,
            ok: true,
            summary,
            repoPath: repoRoot,
            providerUsed: prov.kind,
            changedFiles,
            verified,
            rebuilt,
            pushed,
            needsRelaunch: rebuilt,
            canRollback: changedFiles.length > 0 && node_fs_1.default.existsSync(node_path_1.default.join(getBackupDir(), 'latest.json')),
            commitHash,
        };
    }
    catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const isCancel = cancelled || /cancelled by user/i.test(msg);
        emitProgress(isCancel ? 'cancelled' : 'error', 0, msg);
        emitLog('System', isCancel ? 'warn' : 'error', msg);
        return {
            runId,
            ok: false,
            cancelled: isCancel,
            summary: msg,
            repoPath: resolveSwarmRepoRoot(req.repoPath) || '',
            providerUsed: req.provider || 'auto',
            changedFiles: [],
            verified: false,
            rebuilt: false,
            pushed: false,
            needsRelaunch: false,
            canRollback: node_fs_1.default.existsSync(node_path_1.default.join(getBackupDir(), 'latest.json')),
        };
    }
    finally {
        activeController = null;
    }
}
async function commitAndPushSwarmRepo(repoRoot, commitMessage, onLog, registerCancel) {
    if (!node_fs_1.default.existsSync(node_path_1.default.join(repoRoot, '.git'))) {
        throw new Error('Selected repository folder is not a git repository.');
    }
    checkNoOversizedFiles(repoRoot);
    const log = (ln, lvl = 'info') => onLog?.(ln, lvl);
    const branch = runGitCapture(repoRoot, ['rev-parse', '--abbrev-ref', 'HEAD']) || 'main';
    const statusRaw = runGitCapture(repoRoot, ['status', '--porcelain']);
    if (statusRaw) {
        const addCode = await streamProcess('git', ['add', '-A'], repoRoot, false, (ln, isErr) => log(ln, isErr ? 'warn' : 'info'), registerCancel ?? (() => { }));
        if (addCode !== 0)
            throw new Error('git add -A failed.');
        const commitCode = await streamProcess('git', ['commit', '-m', commitMessage.trim() || 'swarm: app update'], repoRoot, false, (ln, isErr) => log(ln, isErr ? 'warn' : 'info'), registerCancel ?? (() => { }));
        if (commitCode !== 0)
            throw new Error('git commit failed.');
    }
    else {
        log('Working tree clean — pushing any local commits...', 'info');
    }
    const pushCode = await streamProcess('git', ['push', 'origin', branch], repoRoot, false, (ln, isErr) => log(ln, isErr ? 'warn' : 'info'), registerCancel ?? (() => { }));
    if (pushCode !== 0)
        throw new Error(`git push origin ${branch} failed.`);
    const commitHash = runGitCapture(repoRoot, ['rev-parse', '--short', 'HEAD']);
    log(`Pushed ${commitHash || 'HEAD'} to origin/${branch}.`, 'success');
    return { pushed: true, commitHash: commitHash || undefined };
}
function cancelActiveSwarmRun() {
    activeController?.cancel();
}
//# sourceMappingURL=swarmRebuild.js.map
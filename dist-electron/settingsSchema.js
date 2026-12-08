"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppSettingsSchema = exports.AudioExtractSettingsSchema = exports.AudioTimelineScopeSchema = exports.AudioConflictPolicySchema = exports.AudioSampleRateSchema = exports.AudioOutputFormatSchema = exports.SwarmSettingsSchema = exports.SwarmProviderSchema = exports.ThemeModeSchema = exports.ExportQualitySchema = exports.CursorSpeedSchema = void 0;
exports.createDefaultSwarmSettings = createDefaultSwarmSettings;
exports.createDefaultAudioExtractSettings = createDefaultAudioExtractSettings;
exports.qualityToCrf = qualityToCrf;
exports.createDefaultSettings = createDefaultSettings;
const zod_1 = require("zod");
exports.CursorSpeedSchema = zod_1.z.enum(['slow', 'normal', 'fast', 'instant']);
exports.ExportQualitySchema = zod_1.z.enum(['high', 'balanced', 'small']);
exports.ThemeModeSchema = zod_1.z.enum(['dark', 'light', 'system']);
exports.SwarmProviderSchema = zod_1.z.enum(['auto', 'gemini', 'openai', 'anthropic', 'cli', 'local']);
exports.SwarmSettingsSchema = zod_1.z.object({
    repoPath: zod_1.z.string().default(''),
    provider: exports.SwarmProviderSchema.default('auto'),
    apiKey: zod_1.z.string().default(''),
    model: zod_1.z.string().default(''),
    autoRunTests: zod_1.z.boolean().default(true),
    autoRebuildApp: zod_1.z.boolean().default(true),
    autoGitPush: zod_1.z.boolean().default(false),
});
function createDefaultSwarmSettings() {
    return {
        repoPath: '',
        provider: 'auto',
        apiKey: '',
        model: '',
        autoRunTests: true,
        autoRebuildApp: true,
        autoGitPush: false,
    };
}
exports.AudioOutputFormatSchema = zod_1.z.enum(['wav', 'flac', 'mp3', 'm4a', 'copy']);
exports.AudioSampleRateSchema = zod_1.z.enum(['original', '44100', '48000', '16000']);
exports.AudioConflictPolicySchema = zod_1.z.enum(['ask', 'rename', 'overwrite']);
exports.AudioTimelineScopeSchema = zod_1.z.enum(['full', 'cut']);
exports.AudioExtractSettingsSchema = zod_1.z.object({
    format: exports.AudioOutputFormatSchema.default('wav'),
    normalizeLoudness: zod_1.z.boolean().default(false),
    monoMixdown: zod_1.z.boolean().default(false),
    sampleRate: exports.AudioSampleRateSchema.default('original'),
    removeNoise: zod_1.z.boolean().default(false),
    outputFolder: zod_1.z.string().default(''),
    conflictPolicy: exports.AudioConflictPolicySchema.default('ask'),
    timelineScope: exports.AudioTimelineScopeSchema.default('full'),
});
function createDefaultAudioExtractSettings(defaultOutputFolder = '') {
    return {
        format: 'wav',
        normalizeLoudness: false,
        monoMixdown: false,
        sampleRate: 'original',
        removeNoise: false,
        outputFolder: defaultOutputFolder,
        conflictPolicy: 'ask',
        timelineScope: 'full',
    };
}
exports.AppSettingsSchema = zod_1.z.object({
    version: zod_1.z.literal(1).default(1),
    cursorSpeed: exports.CursorSpeedSchema.default('normal'),
    showAiCursor: zod_1.z.boolean().default(true),
    defaultExportFolder: zod_1.z.string().default(''),
    defaultFormat: zod_1.z.literal('mp4').default('mp4'),
    exportQuality: exports.ExportQualitySchema.default('high'),
    hardwareAcceleration: zod_1.z.boolean().default(false),
    theme: exports.ThemeModeSchema.default('dark'),
    tutorialCompleted: zod_1.z.boolean().default(false),
    audioExtract: exports.AudioExtractSettingsSchema.default(createDefaultAudioExtractSettings()),
    swarm: exports.SwarmSettingsSchema.default(createDefaultSwarmSettings()),
});
function qualityToCrf(quality) {
    switch (quality) {
        case 'high':
            return 18;
        case 'balanced':
            return 23;
        case 'small':
            return 28;
    }
}
function createDefaultSettings(defaultExportFolder = '') {
    return {
        version: 1,
        cursorSpeed: 'normal',
        showAiCursor: true,
        defaultExportFolder,
        defaultFormat: 'mp4',
        exportQuality: 'high',
        hardwareAcceleration: false,
        theme: 'dark',
        tutorialCompleted: false,
        audioExtract: createDefaultAudioExtractSettings(defaultExportFolder),
        swarm: createDefaultSwarmSettings(),
    };
}
//# sourceMappingURL=settingsSchema.js.map
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setSettingsPathOverride = setSettingsPathOverride;
exports.getSettingsFilePath = getSettingsFilePath;
exports.loadSettings = loadSettings;
exports.saveSettings = saveSettings;
exports.resetSettings = resetSettings;
const node_fs_1 = __importDefault(require("node:fs"));
const node_os_1 = __importDefault(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
const electron_1 = require("electron");
const logger_1 = require("./logger");
const settingsSchema_1 = require("./settingsSchema");
let settingsPathOverride = null;
function setSettingsPathOverride(filePath) {
    settingsPathOverride = filePath;
}
function getSettingsFilePath() {
    if (settingsPathOverride)
        return settingsPathOverride;
    return node_path_1.default.join(electron_1.app.getPath('userData'), 'settings.json');
}
function resolveDefaultExportDir() {
    try {
        return electron_1.app.getPath('videos') || node_os_1.default.homedir();
    }
    catch {
        return node_os_1.default.homedir();
    }
}
function loadSettings() {
    const filePath = getSettingsFilePath();
    const defaults = (0, settingsSchema_1.createDefaultSettings)(resolveDefaultExportDir());
    if (!node_fs_1.default.existsSync(filePath)) {
        saveSettings(defaults);
        return { settings: defaults, wasReset: false };
    }
    try {
        const raw = JSON.parse(node_fs_1.default.readFileSync(filePath, 'utf8'));
        const parsed = settingsSchema_1.AppSettingsSchema.safeParse(raw);
        if (!parsed.success) {
            logger_1.logger.warn('Corrupted or invalid settings.json schema; resetting to defaults.');
            saveSettings(defaults);
            return { settings: defaults, wasReset: true };
        }
        const merged = {
            ...defaults,
            ...parsed.data,
            defaultExportFolder: parsed.data.defaultExportFolder || defaults.defaultExportFolder,
            audioExtract: {
                ...defaults.audioExtract,
                ...(parsed.data.audioExtract ?? {}),
                outputFolder: parsed.data.audioExtract?.outputFolder || defaults.audioExtract.outputFolder,
            },
        };
        return { settings: merged, wasReset: false };
    }
    catch {
        logger_1.logger.warn('Failed to parse settings.json; resetting to defaults.');
        saveSettings(defaults);
        return { settings: defaults, wasReset: true };
    }
}
function saveSettings(next) {
    const filePath = getSettingsFilePath();
    const defaults = (0, settingsSchema_1.createDefaultSettings)(resolveDefaultExportDir());
    let existing = defaults;
    if (node_fs_1.default.existsSync(filePath)) {
        try {
            const parsed = settingsSchema_1.AppSettingsSchema.safeParse(JSON.parse(node_fs_1.default.readFileSync(filePath, 'utf8')));
            if (parsed.success)
                existing = parsed.data;
        }
        catch {
            existing = defaults;
        }
    }
    const nextAudioExtract = next.audioExtract
        ? {
            ...defaults.audioExtract,
            ...(existing.audioExtract ?? {}),
            ...next.audioExtract,
            outputFolder: next.audioExtract.outputFolder !== undefined
                ? next.audioExtract.outputFolder
                : existing.audioExtract?.outputFolder || defaults.audioExtract.outputFolder,
        }
        : {
            ...defaults.audioExtract,
            ...(existing.audioExtract ?? {}),
            outputFolder: existing.audioExtract?.outputFolder || defaults.audioExtract.outputFolder,
        };
    const candidate = settingsSchema_1.AppSettingsSchema.parse({
        ...existing,
        ...next,
        version: 1,
        defaultExportFolder: next.defaultExportFolder ?? (existing.defaultExportFolder || defaults.defaultExportFolder),
        audioExtract: nextAudioExtract,
    });
    node_fs_1.default.mkdirSync(node_path_1.default.dirname(filePath), { recursive: true });
    node_fs_1.default.writeFileSync(filePath, JSON.stringify(candidate, null, 2), 'utf8');
    return candidate;
}
function resetSettings() {
    const defaults = (0, settingsSchema_1.createDefaultSettings)(resolveDefaultExportDir());
    const filePath = getSettingsFilePath();
    node_fs_1.default.mkdirSync(node_path_1.default.dirname(filePath), { recursive: true });
    node_fs_1.default.writeFileSync(filePath, JSON.stringify(defaults, null, 2), 'utf8');
    logger_1.logger.info('Settings reset to defaults.');
    return defaults;
}
//# sourceMappingURL=settings.js.map
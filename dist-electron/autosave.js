"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setAutosavePathOverride = setAutosavePathOverride;
exports.getAutosaveFilePath = getAutosaveFilePath;
exports.writeAutosave = writeAutosave;
exports.markAutosaveCleanExit = markAutosaveCleanExit;
exports.clearAutosave = clearAutosave;
exports.readRestorableAutosave = readRestorableAutosave;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const electron_1 = require("electron");
const zod_1 = require("zod");
const logger_1 = require("./logger");
const AutosaveSchema = zod_1.z.object({
    cleanExit: zod_1.z.boolean(),
    savedAt: zod_1.z.string(),
    cropAspect: zod_1.z.enum(['free', '9:16', '1:1', '4:5', '16:9']).default('free'),
    project: zod_1.z.object({
        sourcePath: zod_1.z.string().nullable(),
        duration: zod_1.z.number(),
        width: zod_1.z.number(),
        height: zod_1.z.number(),
        fps: zod_1.z.number(),
        clips: zod_1.z.array(zod_1.z.object({
            id: zod_1.z.string(),
            start: zod_1.z.number(),
            end: zod_1.z.number(),
        })),
        crop: zod_1.z
            .object({
            x: zod_1.z.number(),
            y: zod_1.z.number(),
            width: zod_1.z.number(),
            height: zod_1.z.number(),
        })
            .nullable(),
    }),
});
let autosavePathOverride = null;
function setAutosavePathOverride(filePath) {
    autosavePathOverride = filePath;
}
function getAutosaveFilePath() {
    if (autosavePathOverride)
        return autosavePathOverride;
    return node_path_1.default.join(electron_1.app.getPath('userData'), 'autosave.json');
}
function writeAutosave(project, cropAspect, cleanExit = false) {
    try {
        const filePath = getAutosaveFilePath();
        node_fs_1.default.mkdirSync(node_path_1.default.dirname(filePath), { recursive: true });
        const payload = {
            cleanExit,
            savedAt: new Date().toISOString(),
            cropAspect,
            project,
        };
        node_fs_1.default.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf8');
    }
    catch (err) {
        logger_1.logger.warn(`Failed to write autosave: ${err instanceof Error ? err.message : String(err)}`);
    }
}
function markAutosaveCleanExit() {
    try {
        const filePath = getAutosaveFilePath();
        if (!node_fs_1.default.existsSync(filePath))
            return;
        const raw = JSON.parse(node_fs_1.default.readFileSync(filePath, 'utf8'));
        const parsed = AutosaveSchema.safeParse(raw);
        if (!parsed.success)
            return;
        node_fs_1.default.writeFileSync(filePath, JSON.stringify({ ...parsed.data, cleanExit: true }, null, 2), 'utf8');
    }
    catch {
        // ignore
    }
}
function clearAutosave() {
    try {
        const filePath = getAutosaveFilePath();
        if (node_fs_1.default.existsSync(filePath)) {
            node_fs_1.default.unlinkSync(filePath);
        }
    }
    catch {
        // ignore
    }
}
function readRestorableAutosave() {
    try {
        const filePath = getAutosaveFilePath();
        if (!node_fs_1.default.existsSync(filePath))
            return null;
        const raw = JSON.parse(node_fs_1.default.readFileSync(filePath, 'utf8'));
        const parsed = AutosaveSchema.safeParse(raw);
        if (!parsed.success) {
            clearAutosave();
            return null;
        }
        if (parsed.data.cleanExit || !parsed.data.project.sourcePath) {
            return null;
        }
        if (!node_fs_1.default.existsSync(parsed.data.project.sourcePath)) {
            return null;
        }
        return parsed.data;
    }
    catch {
        return null;
    }
}
//# sourceMappingURL=autosave.js.map
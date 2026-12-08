"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PresetPackSchema = exports.PresetSchema = exports.PresetReferenceSchema = exports.StyleProfileSchema = exports.ColorGradeSpecSchema = exports.PresetRhythmModeSchema = exports.PresetLengthModeSchema = exports.PresetAnchorSchema = void 0;
const zod_1 = require("zod");
exports.PresetAnchorSchema = zod_1.z.enum(['center', 'top', 'bottom', 'left', 'right']);
exports.PresetLengthModeSchema = zod_1.z.enum(['exact', 'max', 'keep']);
exports.PresetRhythmModeSchema = zod_1.z.enum(['none', 'even', 'pattern']);
exports.ColorGradeSpecSchema = zod_1.z.object({
    contrast: zod_1.z.number().min(0.5).max(2.0).default(1.0),
    saturation: zod_1.z.number().min(0.0).max(2.0).default(1.0),
    brightness: zod_1.z.number().min(-0.5).max(0.5).default(0.0),
    temperature: zod_1.z.number().min(-0.5).max(0.5).default(0.0),
    tint: zod_1.z.number().min(-0.5).max(0.5).default(0.0),
    highlights: zod_1.z.number().min(-0.5).max(0.5).default(0.0),
    shadows: zod_1.z.number().min(-0.5).max(0.5).default(0.0),
    blackPoint: zod_1.z.number().min(0).max(0.25).default(0.0),
    whitePoint: zod_1.z.number().min(0.75).max(1.0).default(1.0),
    strength: zod_1.z.number().min(0).max(100).default(100),
    ffmpegFilter: zod_1.z.string().optional(),
    cubeLutPath: zod_1.z.string().optional(),
});
exports.StyleProfileSchema = zod_1.z.object({
    cutPacing: zod_1.z.enum(['fast', 'medium', 'slow']).default('medium'),
    transitionStyle: zod_1.z.enum(['cut', 'flash', 'slide']).default('cut'),
    musicEnergy: zod_1.z.enum(['high', 'medium', 'calm']).default('medium'),
    sfxEnabled: zod_1.z.boolean().default(false),
    sfxTimestamps: zod_1.z.array(zod_1.z.number().nonnegative()).default([]),
    textPosition: zod_1.z.enum(['top-banner', 'center', 'bottom-safe']).default('bottom-safe'),
    accentColor: zod_1.z.string().default('#FFF200'),
    titleTextColor: zod_1.z.string().optional(),
    titleBgColor: zod_1.z.string().optional(),
    colorGrade: exports.ColorGradeSpecSchema.optional(),
});
exports.PresetReferenceSchema = zod_1.z.object({
    videoPath: zod_1.z.string().optional(),
    thumbnailPath: zod_1.z.string().optional(),
    previewPath: zod_1.z.string().optional(),
    duration: zod_1.z.number().nonnegative(),
    width: zod_1.z.number().int().nonnegative(),
    height: zod_1.z.number().int().nonnegative(),
});
exports.PresetSchema = zod_1.z.object({
    version: zod_1.z.literal(1),
    id: zod_1.z.string().min(1),
    name: zod_1.z.string().min(1).max(120),
    description: zod_1.z.string().max(500).default(''),
    createdAt: zod_1.z.string().min(1),
    lastUsedAt: zod_1.z.string().optional(),
    builtIn: zod_1.z.boolean().optional(),
    locked: zod_1.z.boolean().optional(),
    reference: exports.PresetReferenceSchema,
    crop: zod_1.z.object({
        aspect: zod_1.z.string().min(1),
        anchor: exports.PresetAnchorSchema,
    }),
    length: zod_1.z.object({
        mode: exports.PresetLengthModeSchema,
        seconds: zod_1.z.number().nonnegative(),
    }),
    rhythm: zod_1.z.object({
        mode: exports.PresetRhythmModeSchema,
        shotLengths: zod_1.z.array(zod_1.z.number().positive()),
    }),
    styleProfile: exports.StyleProfileSchema.optional(),
    tags: zod_1.z.array(zod_1.z.string()).default([]),
});
exports.PresetPackSchema = zod_1.z.object({
    version: zod_1.z.literal(1).optional(),
    presets: zod_1.z.array(exports.PresetSchema),
});
//# sourceMappingURL=presetSchema.js.map
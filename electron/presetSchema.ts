import { z } from 'zod';

export const PresetAnchorSchema = z.enum(['center', 'top', 'bottom', 'left', 'right']);
export type PresetAnchor = z.infer<typeof PresetAnchorSchema>;

export const PresetLengthModeSchema = z.enum(['exact', 'max', 'keep']);
export type PresetLengthMode = z.infer<typeof PresetLengthModeSchema>;

export const PresetRhythmModeSchema = z.enum(['none', 'even', 'pattern']);
export type PresetRhythmMode = z.infer<typeof PresetRhythmModeSchema>;

export const ColorGradeSpecSchema = z.object({
  contrast: z.number().min(0.5).max(2.0).default(1.0),
  saturation: z.number().min(0.0).max(2.0).default(1.0),
  brightness: z.number().min(-0.5).max(0.5).default(0.0),
  temperature: z.number().min(-0.5).max(0.5).default(0.0),
  tint: z.number().min(-0.5).max(0.5).default(0.0),
  highlights: z.number().min(-0.5).max(0.5).default(0.0),
  shadows: z.number().min(-0.5).max(0.5).default(0.0),
  blackPoint: z.number().min(0).max(0.25).default(0.0),
  whitePoint: z.number().min(0.75).max(1.0).default(1.0),
  strength: z.number().min(0).max(100).default(100),
  ffmpegFilter: z.string().optional(),
  cubeLutPath: z.string().optional(),
});
export type ColorGradeSpec = z.infer<typeof ColorGradeSpecSchema>;

export const StyleProfileSchema = z.object({
  cutPacing: z.enum(['fast', 'medium', 'slow']).default('medium'),
  transitionStyle: z.enum(['cut', 'flash', 'slide']).default('cut'),
  musicEnergy: z.enum(['high', 'medium', 'calm']).default('medium'),
  sfxEnabled: z.boolean().default(false),
  sfxTimestamps: z.array(z.number().nonnegative()).default([]),
  textPosition: z.enum(['top-banner', 'center', 'bottom-safe']).default('bottom-safe'),
  accentColor: z.string().default('#FFF200'),
  titleTextColor: z.string().optional(),
  titleBgColor: z.string().optional(),
  colorGrade: ColorGradeSpecSchema.optional(),
});
export type StyleProfile = z.infer<typeof StyleProfileSchema>;

export const PresetReferenceSchema = z.object({
  videoPath: z.string().optional(),
  thumbnailPath: z.string().optional(),
  previewPath: z.string().optional(),
  duration: z.number().nonnegative(),
  width: z.number().int().nonnegative(),
  height: z.number().int().nonnegative(),
});

export const PresetSchema = z.object({
  version: z.literal(1),
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  description: z.string().max(500).default(''),
  createdAt: z.string().min(1),
  lastUsedAt: z.string().optional(),
  builtIn: z.boolean().optional(),
  locked: z.boolean().optional(),
  reference: PresetReferenceSchema,
  crop: z.object({
    aspect: z.string().min(1),
    anchor: PresetAnchorSchema,
  }),
  length: z.object({
    mode: PresetLengthModeSchema,
    seconds: z.number().nonnegative(),
  }),
  rhythm: z.object({
    mode: PresetRhythmModeSchema,
    shotLengths: z.array(z.number().positive()),
  }),
  styleProfile: StyleProfileSchema.optional(),
  tags: z.array(z.string()).default([]),
});

export type Preset = z.infer<typeof PresetSchema>;

export const PresetPackSchema = z.object({
  version: z.literal(1).optional(),
  presets: z.array(PresetSchema),
});

export interface PresetLoadResult {
  presets: Preset[];
  warnings: string[];
}

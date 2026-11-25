import { z } from 'zod';

export const PresetAnchorSchema = z.enum(['center', 'top', 'bottom', 'left', 'right']);
export type PresetAnchor = z.infer<typeof PresetAnchorSchema>;

export const PresetLengthModeSchema = z.enum(['exact', 'max', 'keep']);
export type PresetLengthMode = z.infer<typeof PresetLengthModeSchema>;

export const PresetRhythmModeSchema = z.enum(['none', 'even', 'pattern']);
export type PresetRhythmMode = z.infer<typeof PresetRhythmModeSchema>;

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

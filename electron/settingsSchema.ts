import { z } from 'zod';

export const CursorSpeedSchema = z.enum(['slow', 'normal', 'fast', 'instant']);
export const ExportQualitySchema = z.enum(['high', 'balanced', 'small']);
export const ThemeModeSchema = z.enum(['dark', 'light', 'system']);
export const AiProviderSchema = z.enum(['builtin', 'gemini', 'openai', 'ollama']);

export const AppSettingsSchema = z.object({
  version: z.literal(1).default(1),
  cursorSpeed: CursorSpeedSchema.default('normal'),
  showAiCursor: z.boolean().default(true),
  defaultExportFolder: z.string().default(''),
  defaultFormat: z.literal('mp4').default('mp4'),
  exportQuality: ExportQualitySchema.default('high'),
  hardwareAcceleration: z.boolean().default(false),
  theme: ThemeModeSchema.default('dark'),
  tutorialCompleted: z.boolean().default(false),
  aiProvider: AiProviderSchema.default('builtin'),
  aiApiKey: z.string().default(''),
  aiModel: z.string().default(''),
  ollamaBaseUrl: z.string().default('http://127.0.0.1:11434'),
});

export type AppSettings = z.infer<typeof AppSettingsSchema>;
export type CursorSpeed = z.infer<typeof CursorSpeedSchema>;
export type ExportQuality = z.infer<typeof ExportQualitySchema>;
export type ThemeMode = z.infer<typeof ThemeModeSchema>;
export type AiProvider = z.infer<typeof AiProviderSchema>;

export function qualityToCrf(quality: ExportQuality): number {
  switch (quality) {
    case 'high':
      return 18;
    case 'balanced':
      return 23;
    case 'small':
      return 28;
  }
}

export function createDefaultSettings(defaultExportFolder = ''): AppSettings {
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
    aiProvider: 'builtin',
    aiApiKey: '',
    aiModel: '',
    ollamaBaseUrl: 'http://127.0.0.1:11434',
  };
}

import { z } from 'zod';

export const CursorSpeedSchema = z.enum(['slow', 'normal', 'fast', 'instant']);
export const ExportQualitySchema = z.enum(['high', 'balanced', 'small']);
export const ThemeModeSchema = z.enum(['dark', 'light', 'system']);
export const SwarmProviderSchema = z.enum(['auto', 'gemini', 'openai', 'anthropic', 'cli', 'local']);

export const SwarmSettingsSchema = z.object({
  repoPath: z.string().default(''),
  provider: SwarmProviderSchema.default('auto'),
  apiKey: z.string().default(''),
  model: z.string().default(''),
  autoRunTests: z.boolean().default(true),
  autoRebuildApp: z.boolean().default(true),
  autoGitPush: z.boolean().default(false),
});

export type SwarmProvider = z.infer<typeof SwarmProviderSchema>;
export type SwarmSettings = z.infer<typeof SwarmSettingsSchema>;

export function createDefaultSwarmSettings(): SwarmSettings {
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

export const AudioOutputFormatSchema = z.enum(['wav', 'flac', 'mp3', 'm4a', 'copy']);
export const AudioSampleRateSchema = z.enum(['original', '44100', '48000', '16000']);
export const AudioConflictPolicySchema = z.enum(['ask', 'rename', 'overwrite']);
export const AudioTimelineScopeSchema = z.enum(['full', 'cut']);

export const AudioExtractSettingsSchema = z.object({
  format: AudioOutputFormatSchema.default('wav'),
  normalizeLoudness: z.boolean().default(false),
  monoMixdown: z.boolean().default(false),
  sampleRate: AudioSampleRateSchema.default('original'),
  removeNoise: z.boolean().default(false),
  outputFolder: z.string().default(''),
  conflictPolicy: AudioConflictPolicySchema.default('ask'),
  timelineScope: AudioTimelineScopeSchema.default('full'),
});

export type AudioExtractSettings = z.infer<typeof AudioExtractSettingsSchema>;

export function createDefaultAudioExtractSettings(defaultOutputFolder = ''): AudioExtractSettings {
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
  audioExtract: AudioExtractSettingsSchema.default(createDefaultAudioExtractSettings()),
  swarm: SwarmSettingsSchema.default(createDefaultSwarmSettings()),
});

export type AppSettings = z.infer<typeof AppSettingsSchema>;
export type CursorSpeed = z.infer<typeof CursorSpeedSchema>;
export type ExportQuality = z.infer<typeof ExportQualitySchema>;
export type ThemeMode = z.infer<typeof ThemeModeSchema>;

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
    audioExtract: createDefaultAudioExtractSettings(defaultExportFolder),
    swarm: createDefaultSwarmSettings(),
  };
}

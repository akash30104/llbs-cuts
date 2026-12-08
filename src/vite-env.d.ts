export interface VideoMetadata {
  sourcePath: string;
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  fileSizeBytes?: number;
  isVfr?: boolean;
}

export interface ExportProgress {
  percent: number;
  timeSeconds: number;
}

export interface Clip {
  id: string;
  start: number;
  end: number;
}

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ProjectState {
  sourcePath: string | null;
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasAudio?: boolean;
  clips: Clip[];
  crop: CropRect | null;
}

export interface McpToolRequest {
  id: string;
  tool: string;
  args: Record<string, unknown>;
}

export interface McpToolResponse {
  id: string;
  ok: boolean;
  result?: unknown;
  error?: string;
}

export interface McpConfigInfo {
  serverPath: string;
  port: number;
  connected: boolean;
}

import type {
  AudioClipRange,
  AudioExtractItemInput,
  AudioExtractOptions,
  AudioExtractResultItem,
  AudioOutputFormat,
  AudioSampleRateOption,
  AudioToolsStatus,
  ConflictPolicy,
} from '../electron/audioExtract';
import type {
  AudioTranscriptionResult,
  TranscriptSegment,
} from '../electron/audioTranscription';
import type { AutosaveData } from '../electron/autosave';
import type { ExtraAudioTrackExport } from '../electron/ffmpeg';
import type { AppSettings, AudioExtractSettings } from '../electron/settingsSchema';
import type {
  SwarmLogEvent,
  SwarmProgressEvent,
  SwarmRebuildRequest,
  SwarmRebuildResult,
  SwarmStage,
  SwarmStatus,
} from '../electron/swarmRebuild';
import type {
  ColorLutInfo,
  GeneratedReelItem,
  MusicMode,
  PersonFocusMode,
  ReelStyleInfo,
  RenderReelStyleRequest,
  RenderReelStyleResult,
  SkillInfo,
  SkillsAndStylesPayload,
  VendorRepoInfo,
} from '../electron/skillsAndRefs';
import type { Preset, PresetLoadResult } from './presets/schema';

export type {
  AudioClipRange,
  AudioExtractItemInput,
  AudioExtractOptions,
  AudioExtractResultItem,
  AudioExtractSettings,
  AudioOutputFormat,
  AudioSampleRateOption,
  AudioToolsStatus,
  AudioTranscriptionResult,
  ColorLutInfo,
  ConflictPolicy,
  ExtraAudioTrackExport,
  GeneratedReelItem,
  MusicMode,
  PersonFocusMode,
  ReelStyleInfo,
  RenderReelStyleRequest,
  RenderReelStyleResult,
  SkillInfo,
  SkillsAndStylesPayload,
  SwarmLogEvent,
  SwarmProgressEvent,
  SwarmRebuildRequest,
  SwarmRebuildResult,
  SwarmStage,
  SwarmStatus,
  TranscriptSegment,
  VendorRepoInfo,
};

export interface AnalyzedReference {
  id: string;
  videoPath: string;
  thumbnailPath: string;
  previewPath: string;
  duration: number;
  width: number;
  height: number;
  fps: number;
  aspect: string;
  rhythmMode: 'none' | 'pattern';
  shotLengths: number[];
  styleProfile?: Preset['styleProfile'];
}

export interface VideoEditorAPI {
  ping: () => Promise<string>;
  getAppInfo: () => Promise<{ name: string; version: string; platform: string; arch: string }>;
  openExternal: (url: string) => Promise<void>;
  onMenuAction: (cb: (payload: { action: string; payload?: unknown }) => void) => () => void;
  openVideoDialog: () => Promise<string | null>;
  saveVideoDialog: (defaultName?: string) => Promise<string | null>;
  probeVideo: (filePath: string) => Promise<VideoMetadata>;
  getPathForFile: (file: File) => string;
  exportVideo: (
    state: ProjectState,
    outputPath: string,
    extraAudioTracks?: ExtraAudioTrackExport[]
  ) => Promise<void>;
  cancelExport: () => Promise<void>;
  onExportProgress: (cb: (progress: ExportProgress) => void) => () => void;
  getMcpConfigInfo: () => Promise<McpConfigInfo>;
  testMcpConnection: () => Promise<{ ok: boolean; message: string }>;
  onMcpExecuteTool: (cb: (req: McpToolRequest) => void) => () => void;
  sendMcpToolResult: (res: McpToolResponse) => void;
  onMcpConnectionStatus: (cb: (status: { connected: boolean }) => void) => () => void;
  loadPresets: () => Promise<PresetLoadResult>;
  savePreset: (preset: Preset, keepReferenceCopy?: boolean) => Promise<Preset>;
  touchPresetLastUsed: (presetId: string) => Promise<Preset | null>;
  duplicatePreset: (presetId: string) => Promise<Preset>;
  deletePreset: (presetId: string) => Promise<void>;
  exportPresetDialog: (preset: Preset) => Promise<string | null>;
  importPresetsDialog: () => Promise<{ imported: Preset[]; warnings: string[] }>;
  analyzeReference: (videoPath: string) => Promise<AnalyzedReference>;
  onAnalyzeProgress: (cb: (progress: { percent: number; stage: string }) => void) => () => void;
  getSkillsAndStyles: () => Promise<SkillsAndStylesPayload>;
  renderReelStyle: (req: RenderReelStyleRequest) => Promise<RenderReelStyleResult>;
  cancelReelStyleRender: () => Promise<void>;
  onReelStyleProgress: (cb: (progress: { percent: number; stage: string }) => void) => () => void;
  onReelStyleGenerated: (cb: (reel: GeneratedReelItem) => void) => () => void;
  downloadGeneratedReel: (sourcePath: string, suggestedName?: string) => Promise<string | null>;
  getSettings: () => Promise<{ settings: AppSettings; wasReset: boolean }>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  resetSettings: () => Promise<AppSettings>;
  chooseExportFolder: () => Promise<string | null>;
  openLogsFolder: () => Promise<void>;
  writeLog: (level: 'INFO' | 'WARN' | 'ERROR', message: string) => Promise<void>;
  getRecentLogs: () => Promise<string[]>;
  checkFileExists: (filePath: string) => Promise<boolean>;
  generateThumbnails: (filePath: string, duration: number) => Promise<string[]>;
  cancelThumbnails: () => Promise<void>;
  writeAutosave: (
    project: ProjectState,
    cropAspect: 'free' | '9:16' | '1:1' | '4:5' | '16:9'
  ) => Promise<void>;
  clearAutosave: () => Promise<void>;
  readRestorableAutosave: () => Promise<AutosaveData | null>;
  onAppError: (
    cb: (err: { title: string; message: string; details?: string }) => void
  ) => () => void;
  checkAudioTools: () => Promise<AudioToolsStatus>;
  pickAudioSourceFiles: () => Promise<string[]>;
  pickAudioSourceFolder: () => Promise<{ folderPath: string | null; files: string[] }>;
  scanAudioSourcePaths: (paths: string[]) => Promise<{ files: string[]; skipped: string[] }>;
  chooseAudioOutputFolder: () => Promise<string | null>;
  startAudioExtract: (
    items: AudioExtractItemInput[],
    options: AudioExtractOptions
  ) => Promise<{ cancelled: boolean }>;
  cancelAudioExtract: (itemId?: string) => Promise<void>;
  resolveAudioConflict: (payload: {
    conflictId: string;
    decision: 'overwrite' | 'rename' | 'skip';
    applyToAll?: boolean;
  }) => Promise<void>;
  showAudioInFolder: (filePath: string) => Promise<void>;
  transcribeExtractedAudio: (payload: {
    audioPath: string;
    whisperModel?: string;
    sourceVideoPath?: string | null;
  }) => Promise<AudioTranscriptionResult>;
  saveAudioSrt: (payload: { defaultName: string; srtContent: string }) => Promise<string | null>;
  cleanExtractedAudio: (payload: {
    audioPath: string;
    outputDir?: string;
    useDemucs?: boolean;
  }) => Promise<AudioExtractResultItem>;
  onAudioExtractProgress: (
    cb: (progress: {
      itemId: string;
      status: 'downloading' | 'probing' | 'converting';
      percent: number;
      stage: string;
    }) => void
  ) => () => void;
  onAudioExtractDone: (cb: (result: AudioExtractResultItem) => void) => () => void;
  onAudioExtractError: (
    cb: (err: { itemId: string; error: string; cancelled?: boolean }) => void
  ) => () => void;
  onAudioExtractConflict: (
    cb: (conflict: {
      conflictId: string;
      itemId: string;
      sourceLabel: string;
      existingPath: string;
      renamedPath: string;
    }) => void
  ) => () => void;
  onAudioExtractQueueDone: (cb: (payload: { cancelled: boolean }) => void) => () => void;
  getSwarmStatus: (repoOverride?: string) => Promise<SwarmStatus>;
  chooseSwarmRepo: () => Promise<string | null>;
  runSwarmRebuild: (req: SwarmRebuildRequest) => Promise<SwarmRebuildResult>;
  cancelSwarmRebuild: () => Promise<void>;
  rollbackSwarmRebuild: () => Promise<{ restoredFiles: string[]; summary: string }>;
  commitAndPushSwarm: (commitMessage?: string) => Promise<{ pushed: boolean; commitHash?: string }>;
  relaunchSwarmApp: () => Promise<void>;
  onSwarmProgress: (cb: (ev: SwarmProgressEvent) => void) => () => void;
  onSwarmLog: (cb: (ev: SwarmLogEvent) => void) => () => void;
}

declare global {
  interface Window {
    videoEditorAPI: VideoEditorAPI;
  }
}

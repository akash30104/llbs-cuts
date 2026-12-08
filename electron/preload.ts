import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type {
  AudioExtractItemInput,
  AudioExtractOptions,
  AudioExtractResultItem,
  AudioToolsStatus,
} from './audioExtract';
import type { AudioTranscriptionResult } from './audioTranscription';
import type { AutosaveData } from './autosave';
import type { ExtraAudioTrackExport } from './ffmpeg';
import type { Preset, PresetLoadResult } from './presetSchema';
import type { AppSettings } from './settingsSchema';
import type {
  SwarmLogEvent,
  SwarmProgressEvent,
  SwarmRebuildRequest,
  SwarmRebuildResult,
  SwarmStatus,
} from './swarmRebuild';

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

export interface ProjectStatePayload {
  sourcePath: string | null;
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasAudio?: boolean;
  clips: Array<{ id: string; start: number; end: number }>;
  crop: { x: number; y: number; width: number; height: number } | null;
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
}

const api = {
  ping: (): Promise<string> => ipcRenderer.invoke('app:ping'),
  getAppInfo: (): Promise<{ name: string; version: string; platform: string; arch: string }> =>
    ipcRenderer.invoke('app:get-info'),
  openExternal: (url: string): Promise<void> => ipcRenderer.invoke('app:open-external', url),
  onMenuAction: (cb: (payload: { action: string; payload?: unknown }) => void): (() => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      data: { action: string; payload?: unknown }
    ) => cb(data);
    ipcRenderer.on('menu:action', listener);
    return () => ipcRenderer.removeListener('menu:action', listener);
  },
  openVideoDialog: (): Promise<string | null> => ipcRenderer.invoke('dialog:open-video'),
  saveVideoDialog: (defaultName?: string): Promise<string | null> =>
    ipcRenderer.invoke('dialog:save-video', defaultName),
  probeVideo: (filePath: string): Promise<VideoMetadata> =>
    ipcRenderer.invoke('video:probe', filePath),
  getPathForFile: (file: File): string => webUtils.getPathForFile(file),
  exportVideo: (
    state: ProjectStatePayload,
    outputPath: string,
    extraAudioTracks?: ExtraAudioTrackExport[]
  ): Promise<void> => ipcRenderer.invoke('video:export', state, outputPath, extraAudioTracks),
  cancelExport: (): Promise<void> => ipcRenderer.invoke('video:export-cancel'),
  onExportProgress: (cb: (progress: ExportProgress) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, progress: ExportProgress) => cb(progress);
    ipcRenderer.on('video:export-progress', listener);
    return () => ipcRenderer.removeListener('video:export-progress', listener);
  },
  getMcpConfigInfo: (): Promise<McpConfigInfo> => ipcRenderer.invoke('mcp:get-config-info'),
  testMcpConnection: (): Promise<{ ok: boolean; message: string }> =>
    ipcRenderer.invoke('mcp:test-connection'),
  onMcpExecuteTool: (cb: (req: McpToolRequest) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, req: McpToolRequest) => cb(req);
    ipcRenderer.on('mcp:execute-tool', listener);
    return () => ipcRenderer.removeListener('mcp:execute-tool', listener);
  },
  sendMcpToolResult: (res: McpToolResponse): void => {
    ipcRenderer.send('mcp:tool-result', res);
  },
  onMcpConnectionStatus: (cb: (status: { connected: boolean }) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, status: { connected: boolean }) =>
      cb(status);
    ipcRenderer.on('mcp:connection-status', listener);
    return () => ipcRenderer.removeListener('mcp:connection-status', listener);
  },

  // Presets
  loadPresets: (): Promise<PresetLoadResult> => ipcRenderer.invoke('presets:load-all'),
  savePreset: (preset: Preset, keepReferenceCopy?: boolean): Promise<Preset> =>
    ipcRenderer.invoke('presets:save', preset, keepReferenceCopy),
  touchPresetLastUsed: (presetId: string): Promise<Preset | null> =>
    ipcRenderer.invoke('presets:touch-used', presetId),
  duplicatePreset: (presetId: string): Promise<Preset> =>
    ipcRenderer.invoke('presets:duplicate', presetId),
  deletePreset: (presetId: string): Promise<void> =>
    ipcRenderer.invoke('presets:delete', presetId),
  exportPresetDialog: (preset: Preset): Promise<string | null> =>
    ipcRenderer.invoke('presets:export-dialog', preset),
  importPresetsDialog: (): Promise<{ imported: Preset[]; warnings: string[] }> =>
    ipcRenderer.invoke('presets:import-dialog'),
  analyzeReference: (videoPath: string): Promise<AnalyzedReference> =>
    ipcRenderer.invoke('presets:analyze-reference', videoPath),
  onAnalyzeProgress: (cb: (progress: { percent: number; stage: string }) => void): (() => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      progress: { percent: number; stage: string }
    ) => cb(progress);
    ipcRenderer.on('presets:analyze-progress', listener);
    return () => ipcRenderer.removeListener('presets:analyze-progress', listener);
  },

  // Skills & Reel Editor Style References
  getSkillsAndStyles: () => ipcRenderer.invoke('skills:load-all'),
  renderReelStyle: (req: unknown) => ipcRenderer.invoke('skills:render-style', req),
  cancelReelStyleRender: () => ipcRenderer.invoke('skills:render-cancel'),
  onReelStyleProgress: (
    cb: (progress: { percent: number; stage: string }) => void
  ): (() => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      progress: { percent: number; stage: string }
    ) => cb(progress);
    ipcRenderer.on('skills:render-progress', listener);
    return () => ipcRenderer.removeListener('skills:render-progress', listener);
  },
  onReelStyleGenerated: (cb: (reel: unknown) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, reel: unknown) => cb(reel);
    ipcRenderer.on('skills:reel-generated', listener);
    return () => ipcRenderer.removeListener('skills:reel-generated', listener);
  },
  downloadGeneratedReel: (sourcePath: string, suggestedName?: string): Promise<string | null> =>
    ipcRenderer.invoke('skills:download-reel', sourcePath, suggestedName),

  // Settings & Logs
  getSettings: (): Promise<{ settings: AppSettings; wasReset: boolean }> =>
    ipcRenderer.invoke('settings:get'),
  updateSettings: (patch: Partial<AppSettings>): Promise<AppSettings> =>
    ipcRenderer.invoke('settings:update', patch),
  resetSettings: (): Promise<AppSettings> => ipcRenderer.invoke('settings:reset'),
  chooseExportFolder: (): Promise<string | null> =>
    ipcRenderer.invoke('settings:choose-export-folder'),
  openLogsFolder: (): Promise<void> => ipcRenderer.invoke('logs:open-folder'),
  writeLog: (level: 'INFO' | 'WARN' | 'ERROR', message: string): Promise<void> =>
    ipcRenderer.invoke('logs:write', level, message),
  getRecentLogs: (): Promise<string[]> => ipcRenderer.invoke('logs:recent'),
  checkFileExists: (filePath: string): Promise<boolean> =>
    ipcRenderer.invoke('video:check-exists', filePath),
  generateThumbnails: (filePath: string, duration: number): Promise<string[]> =>
    ipcRenderer.invoke('video:thumbnails-start', filePath, duration),
  cancelThumbnails: (): Promise<void> => ipcRenderer.invoke('video:thumbnails-cancel'),
  writeAutosave: (
    project: ProjectStatePayload,
    cropAspect: 'free' | '9:16' | '1:1' | '4:5' | '16:9'
  ): Promise<void> => ipcRenderer.invoke('autosave:write', project, cropAspect),
  clearAutosave: (): Promise<void> => ipcRenderer.invoke('autosave:clear'),
  readRestorableAutosave: (): Promise<AutosaveData | null> =>
    ipcRenderer.invoke('autosave:read-restorable'),
  onAppError: (
    cb: (err: { title: string; message: string; details?: string }) => void
  ): (() => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      err: { title: string; message: string; details?: string }
    ) => cb(err);
    ipcRenderer.on('app:error', listener);
    return () => ipcRenderer.removeListener('app:error', listener);
  },

  // Video to Audio Extract
  checkAudioTools: (): Promise<AudioToolsStatus> =>
    ipcRenderer.invoke('audio-extract:check-tools'),
  pickAudioSourceFiles: (): Promise<string[]> => ipcRenderer.invoke('audio-extract:pick-files'),
  pickAudioSourceFolder: (): Promise<{ folderPath: string | null; files: string[] }> =>
    ipcRenderer.invoke('audio-extract:pick-folder'),
  scanAudioSourcePaths: (
    paths: string[]
  ): Promise<{ files: string[]; skipped: string[] }> =>
    ipcRenderer.invoke('audio-extract:scan-paths', paths),
  chooseAudioOutputFolder: (): Promise<string | null> =>
    ipcRenderer.invoke('audio-extract:choose-output-folder'),
  startAudioExtract: (
    items: AudioExtractItemInput[],
    options: AudioExtractOptions
  ): Promise<{ cancelled: boolean }> => ipcRenderer.invoke('audio-extract:start', items, options),
  cancelAudioExtract: (itemId?: string): Promise<void> =>
    ipcRenderer.invoke('audio-extract:cancel', itemId),
  resolveAudioConflict: (payload: {
    conflictId: string;
    decision: 'overwrite' | 'rename' | 'skip';
    applyToAll?: boolean;
  }): Promise<void> => ipcRenderer.invoke('audio-extract:resolve-conflict', payload),
  showAudioInFolder: (filePath: string): Promise<void> =>
    ipcRenderer.invoke('audio-extract:show-in-folder', filePath),
  transcribeExtractedAudio: (payload: {
    audioPath: string;
    whisperModel?: string;
    sourceVideoPath?: string | null;
  }): Promise<AudioTranscriptionResult> =>
    ipcRenderer.invoke('audio-extract:transcribe', payload),
  saveAudioSrt: (payload: { defaultName: string; srtContent: string }): Promise<string | null> =>
    ipcRenderer.invoke('audio-extract:save-srt', payload),
  cleanExtractedAudio: (payload: {
    audioPath: string;
    outputDir?: string;
    useDemucs?: boolean;
  }): Promise<AudioExtractResultItem> => ipcRenderer.invoke('audio-extract:clean-audio', payload),
  onAudioExtractProgress: (
    cb: (progress: {
      itemId: string;
      status: 'downloading' | 'probing' | 'converting';
      percent: number;
      stage: string;
    }) => void
  ): (() => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      data: {
        itemId: string;
        status: 'downloading' | 'probing' | 'converting';
        percent: number;
        stage: string;
      }
    ) => cb(data);
    ipcRenderer.on('audio-extract:progress', listener);
    return () => ipcRenderer.removeListener('audio-extract:progress', listener);
  },
  onAudioExtractDone: (cb: (result: AudioExtractResultItem) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: AudioExtractResultItem) => cb(data);
    ipcRenderer.on('audio-extract:item-done', listener);
    return () => ipcRenderer.removeListener('audio-extract:item-done', listener);
  },
  onAudioExtractError: (
    cb: (err: { itemId: string; error: string; cancelled?: boolean }) => void
  ): (() => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      data: { itemId: string; error: string; cancelled?: boolean }
    ) => cb(data);
    ipcRenderer.on('audio-extract:item-error', listener);
    return () => ipcRenderer.removeListener('audio-extract:item-error', listener);
  },
  onAudioExtractConflict: (
    cb: (conflict: {
      conflictId: string;
      itemId: string;
      sourceLabel: string;
      existingPath: string;
      renamedPath: string;
    }) => void
  ): (() => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      data: {
        conflictId: string;
        itemId: string;
        sourceLabel: string;
        existingPath: string;
        renamedPath: string;
      }
    ) => cb(data);
    ipcRenderer.on('audio-extract:conflict', listener);
    return () => ipcRenderer.removeListener('audio-extract:conflict', listener);
  },
  onAudioExtractQueueDone: (cb: (payload: { cancelled: boolean }) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: { cancelled: boolean }) => cb(data);
    ipcRenderer.on('audio-extract:queue-done', listener);
    return () => ipcRenderer.removeListener('audio-extract:queue-done', listener);
  },
  getSwarmStatus: (repoOverride?: string): Promise<SwarmStatus> =>
    ipcRenderer.invoke('swarm:get-status', repoOverride),
  chooseSwarmRepo: (): Promise<string | null> => ipcRenderer.invoke('swarm:choose-repo'),
  runSwarmRebuild: (req: SwarmRebuildRequest): Promise<SwarmRebuildResult> =>
    ipcRenderer.invoke('swarm:run', req),
  cancelSwarmRebuild: (): Promise<void> => ipcRenderer.invoke('swarm:cancel'),
  rollbackSwarmRebuild: (): Promise<{ restoredFiles: string[]; summary: string }> =>
    ipcRenderer.invoke('swarm:rollback'),
  commitAndPushSwarm: (commitMessage?: string): Promise<{ pushed: boolean; commitHash?: string }> =>
    ipcRenderer.invoke('swarm:commit-push', commitMessage),
  relaunchSwarmApp: (): Promise<void> => ipcRenderer.invoke('swarm:relaunch'),
  onSwarmProgress: (cb: (ev: SwarmProgressEvent) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: SwarmProgressEvent) => cb(data);
    ipcRenderer.on('swarm:progress', listener);
    return () => ipcRenderer.removeListener('swarm:progress', listener);
  },
  onSwarmLog: (cb: (ev: SwarmLogEvent) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: SwarmLogEvent) => cb(data);
    ipcRenderer.on('swarm:log', listener);
    return () => ipcRenderer.removeListener('swarm:log', listener);
  },
};

contextBridge.exposeInMainWorld('videoEditorAPI', api);

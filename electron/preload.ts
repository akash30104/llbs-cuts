import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { AutosaveData } from './autosave';
import type { Preset, PresetLoadResult } from './presetSchema';
import type { AppSettings } from './settingsSchema';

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
  exportVideo: (state: ProjectStatePayload, outputPath: string): Promise<void> =>
    ipcRenderer.invoke('video:export', state, outputPath),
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
};

contextBridge.exposeInMainWorld('videoEditorAPI', api);

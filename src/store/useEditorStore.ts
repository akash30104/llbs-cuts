import { create } from 'zustand';
import { type AppSettings, createDefaultSettings } from '../../electron/settingsSchema';
import type { AppErrorInfo } from '../components/ErrorModal';
import type { Preset } from '../presets/schema';
import type {
  AudioClipRange,
  AudioExtractResultItem,
  AudioTranscriptionResult,
  ColorLutInfo,
  GeneratedReelItem,
  MusicMode,
  PersonFocusMode,
  ProjectState,
  ReelStyleInfo,
  SkillInfo,
  SwarmLogEvent,
  SwarmProgressEvent,
  SwarmRebuildResult,
  VendorRepoInfo,
} from '../vite-env';

export type AspectRatioOption = 'free' | '9:16' | '1:1' | '4:5' | '16:9';
export type CursorSpeed = 'slow' | 'normal' | 'fast' | 'instant';
export type InspectorTab = 'edit' | 'presets' | 'audio' | 'chat' | 'swarm';

export interface EditorAudioTrack {
  id: string;
  filePath: string;
  fileName: string;
  format: string;
  duration: number;
  sampleRate?: number;
  channels?: number;
  role: 'track' | 'cleaned-dialogue' | 'sfx';
  startTime: number;
  volume: number;
  muted: boolean;
}

export interface AudioExtractPreloadRequest {
  id: string;
  kind: 'file' | 'timeline';
  source: string;
  label: string;
  clips?: AudioClipRange[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  status?: 'ok' | 'error' | 'info';
  steps?: Array<{ label: string; ok: boolean; detail?: string }>;
  generatedReelsSnapshot?: Array<{ index: number; outputPath: string; title: string }>;
}

export interface ReelGenerationOptions {
  includeBgm: boolean;
  musicMode: Exclude<MusicMode, 'none'>;
  includeTransitions: boolean;
  personFocus: PersonFocusMode;
  colorLut: string;
  cleanVocals: boolean;
  titleScale?: number;
  subtitleScale?: number;
  titleYOffset?: number;
  subtitleYOffset?: number;
  enableBroll?: boolean;
  cutPacing?: 'fast' | 'medium' | 'slow';
  accentColor?: string;
  titleTextColor?: string;
  titleBgColor?: string;
  colorGradeFilter?: string;
  subtitleFont?: string;
  allowTamilScript?: boolean;
}

export interface ActiveColorGrade {
  label: string;
  contrast: number;
  saturation: number;
  brightness: number;
  temperature: number;
  tint: number;
  strength: number;
  ffmpegFilter?: string;
  cubeLutPath?: string;
}

export interface TextOverlayItem {
  id: string;
  kind: 'title' | 'emphasis' | 'lower-third';
  text: string;
  color: string;
  yPct: number;
}

export interface HistoryEntry {
  project: ProjectState;
  cropAspect: AspectRatioOption;
}

export interface ActivityLogItem {
  id: string;
  timestamp: string;
  toolName: string;
  args: Record<string, unknown>;
  status: 'running' | 'success' | 'error';
  message?: string;
}

export interface ToastMessage {
  type: 'success' | 'error' | 'info';
  text: string;
}

export const INITIAL_PROJECT_STATE: ProjectState = {
  sourcePath: null,
  duration: 0,
  width: 0,
  height: 0,
  fps: 0,
  clips: [],
  crop: null,
};

export interface EditorStoreState {
  project: ProjectState;
  hasAudio: boolean;
  playhead: number;
  isPlaying: boolean;
  selectedClipId: string | null;
  cropAspect: AspectRatioOption;
  isLoadingVideo: boolean;
  isExporting: boolean;
  exportProgress: number;
  toast: ToastMessage | null;

  // Phase 2: Undo / Redo history
  historyPast: HistoryEntry[];
  historyFuture: HistoryEntry[];

  // Phase 2: AI execution & cursor state
  aiActionRunning: boolean;
  aiActionLabel: string | null;
  aiPaused: boolean;
  aiPauseReason: string | null;
  cursorSpeed: CursorSpeed;
  mcpConnected: boolean;
  activityLog: ActivityLogItem[];

  // Phase 3: Presets state
  inspectorTab: InspectorTab;
  presets: Preset[];
  presetWarnings: string[];
  selectedPresetId: string | null;
  highlightedPresetId: string | null;

  // Installed Skills & Reel Editor Style References
  skills: SkillInfo[];
  reelStyles: ReelStyleInfo[];
  colorLuts: ColorLutInfo[];
  vendorRepos: VendorRepoInfo[];
  isRenderingStyle: boolean;
  styleRenderProgress: number;
  styleRenderStage: string;
  generatedReels: GeneratedReelItem[];
  rawSourcePath: string | null;
  activeStyleId: string | null;
  activeTitle: string;
  activeCount: number;
  reelOptions: ReelGenerationOptions;
  colorGrade: ActiveColorGrade | null;
  beforeColorPreview: boolean;
  textOverlays: TextOverlayItem[];
  sfxTimes: number[];

  // Video to Audio Extract & Editor Audio Tracks
  editorAudioTracks: EditorAudioTrack[];
  audioExtractResults: AudioExtractResultItem[];
  extractedTranscripts: Record<string, AudioTranscriptionResult>;
  pendingAudioExtractRequests: AudioExtractPreloadRequest[];

  // Phase 4: Settings & Reliability
  settings: AppSettings;
  videoWarnings: string[];
  appError: AppErrorInfo | null;
  welcomeOpen: boolean;
  tutorialOpen: boolean;
  shortcutsOpen: boolean;
  aboutOpen: boolean;
  settingsOpen: boolean;
  feedbackOpen: boolean;
  feedbackInitialMessage: string;
  chatMessages: ChatMessage[];
  swarmBusy: boolean;
  swarmProgress: SwarmProgressEvent | null;
  swarmLogs: SwarmLogEvent[];
  swarmLastResult: SwarmRebuildResult | null;
  swarmPendingPrompt: string;

  setPlayhead: (time: number) => void;
  setIsPlaying: (playing: boolean) => void;
  setSelectedClipId: (id: string | null) => void;
  setToast: (toast: ToastMessage | null) => void;
  setCursorSpeed: (speed: CursorSpeed) => void;
  setInspectorTab: (tab: InspectorTab) => void;
  setSelectedPresetId: (id: string | null) => void;
  setSettings: (settings: AppSettings) => void;
  setAppError: (err: AppErrorInfo | null) => void;
  setWelcomeOpen: (open: boolean) => void;
  setTutorialOpen: (open: boolean) => void;
  setShortcutsOpen: (open: boolean) => void;
  setAboutOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  openFeedback: (initialMessage?: string) => void;
  closeFeedback: () => void;
  addGeneratedReel: (reel: GeneratedReelItem) => void;
  clearGeneratedReels: () => void;
  setRawSourcePath: (filePath: string | null) => void;
  setActiveRenderContext: (ctx: { styleId?: string | null; title?: string; count?: number }) => void;
  setReelOptions: (patch: Partial<ReelGenerationOptions>) => void;
  setColorGrade: (grade: ActiveColorGrade | null) => void;
  setBeforeColorPreview: (before: boolean) => void;
  addTextOverlay: (kind: TextOverlayItem['kind']) => void;
  updateTextOverlay: (id: string, text: string) => void;
  removeTextOverlay: (id: string) => void;
  setSfxTimes: (times: number[]) => void;
  addEditorAudioTrack: (track: Omit<EditorAudioTrack, 'id'>) => void;
  updateEditorAudioTrack: (id: string, patch: Partial<EditorAudioTrack>) => void;
  removeEditorAudioTrack: (id: string) => void;
  addAudioExtractResult: (item: AudioExtractResultItem) => void;
  setExtractedTranscript: (audioPath: string, transcript: AudioTranscriptionResult) => void;
  requestExtractAudioForSource: (req: Omit<AudioExtractPreloadRequest, 'id'>) => void;
  consumePendingAudioExtractRequests: () => AudioExtractPreloadRequest[];
  applyTranscriptAsCaptions: (segments: AudioTranscriptionResult['segments'], useTanglish: boolean) => void;
  addChatMessage: (msg: Omit<ChatMessage, 'id' | 'timestamp'>) => void;
  clearChatMessages: () => void;
  setSwarmBusy: (busy: boolean) => void;
  setSwarmProgress: (ev: SwarmProgressEvent | null) => void;
  appendSwarmLog: (ev: SwarmLogEvent) => void;
  clearSwarmLogs: () => void;
  setSwarmLastResult: (res: SwarmRebuildResult | null) => void;
  setSwarmPendingPrompt: (prompt: string) => void;
}

export const useEditorStore = create<EditorStoreState>((set) => ({
  project: { ...INITIAL_PROJECT_STATE },
  hasAudio: true,
  playhead: 0,
  isPlaying: false,
  selectedClipId: null,
  cropAspect: 'free',
  isLoadingVideo: false,
  isExporting: false,
  exportProgress: 0,
  toast: null,

  historyPast: [],
  historyFuture: [],

  aiActionRunning: false,
  aiActionLabel: null,
  aiPaused: false,
  aiPauseReason: null,
  cursorSpeed: 'normal',
  mcpConnected: false,
  activityLog: [],

  inspectorTab: 'edit',
  presets: [],
  presetWarnings: [],
  selectedPresetId: null,
  highlightedPresetId: null,

  skills: [],
  reelStyles: [],
  colorLuts: [],
  vendorRepos: [],
  isRenderingStyle: false,
  styleRenderProgress: 0,
  styleRenderStage: '',
  generatedReels: [],
  rawSourcePath: null,
  activeStyleId: null,
  activeTitle: '',
  activeCount: 1,
  reelOptions: {
    includeBgm: true,
    musicMode: 'auto',
    includeTransitions: true,
    personFocus: 'auto',
    colorLut: 'none',
    cleanVocals: false,
  },
  colorGrade: null,
  beforeColorPreview: false,
  textOverlays: [],
  sfxTimes: [],

  editorAudioTracks: [],
  audioExtractResults: [],
  extractedTranscripts: {},
  pendingAudioExtractRequests: [],

  settings: createDefaultSettings(),
  videoWarnings: [],
  appError: null,
  welcomeOpen: false,
  tutorialOpen: false,
  shortcutsOpen: false,
  aboutOpen: false,
  settingsOpen: false,
  swarmBusy: false,
  swarmProgress: null,
  swarmLogs: [],
  swarmLastResult: null,
  swarmPendingPrompt: '',
  feedbackOpen: false,
  feedbackInitialMessage: '',

  chatMessages: [
    {
      id: 'chat-welcome',
      role: 'assistant',
      text: 'LLBS Cuts AI Editor — Tell me any change you want for your video and I will apply and re-render it:\n• Layout & Text: "move text down", "increase text size", "bigger subtitle", "yellow title", "change title to \'...\'"\n• Style & Visuals: "use stubborn reference", "switch to ref 11", "remove broll", "apply golden hour", "faster cuts"\n• Audio & Cuts: "remove music", "only keep voice", "clean vocals", "focus left speaker", "cut out 5s to 9s", "play reel 2", "download"',
      timestamp: '',
      status: 'info',
    },
  ],

  setPlayhead: (time) => set({ playhead: time }),
  setIsPlaying: (playing) => set({ isPlaying: playing }),
  setSelectedClipId: (id) => set({ selectedClipId: id }),
  setToast: (toast) => set({ toast }),
  setCursorSpeed: (speed) => set({ cursorSpeed: speed }),
  setInspectorTab: (tab) => set({ inspectorTab: tab }),
  setSelectedPresetId: (id) => set({ selectedPresetId: id }),
  setSettings: (settings) => set({ settings, cursorSpeed: settings.cursorSpeed }),
  setAppError: (appError) => set({ appError }),
  setWelcomeOpen: (welcomeOpen) => set({ welcomeOpen }),
  setTutorialOpen: (tutorialOpen) => set({ tutorialOpen }),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
  setAboutOpen: (aboutOpen) => set({ aboutOpen }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  openFeedback: (initialMessage = '') =>
    set({ feedbackOpen: true, feedbackInitialMessage: initialMessage }),
  closeFeedback: () => set({ feedbackOpen: false, feedbackInitialMessage: '' }),
  addGeneratedReel: (reel) =>
    set((state) => ({
      generatedReels: [
        ...state.generatedReels.filter((r) => r.outputPath !== reel.outputPath),
        reel,
      ],
    })),
  clearGeneratedReels: () => set({ generatedReels: [] }),
  setRawSourcePath: (rawSourcePath) => set({ rawSourcePath }),
  setActiveRenderContext: (ctx) =>
    set((state) => ({
      activeStyleId: ctx.styleId !== undefined ? ctx.styleId : state.activeStyleId,
      activeTitle: ctx.title !== undefined ? ctx.title : state.activeTitle,
      activeCount: ctx.count !== undefined ? ctx.count : state.activeCount,
    })),
  setReelOptions: (patch) =>
    set((state) => ({
      reelOptions: { ...state.reelOptions, ...patch },
    })),
  setColorGrade: (colorGrade) => set({ colorGrade }),
  setBeforeColorPreview: (beforeColorPreview) => set({ beforeColorPreview }),
  addTextOverlay: (kind) =>
    set((state) => {
      const defaults: Record<TextOverlayItem['kind'], { text: string; color: string; yPct: number }> = {
        title: { text: 'HOOK TITLE HERE', color: '#FFF200', yPct: 16 },
        emphasis: { text: 'KEY INSIGHT', color: '#FF8400', yPct: 48 },
        'lower-third': { text: 'Caption / Speaker Name', color: '#FFFFFF', yPct: 76 },
      };
      const cfg = defaults[kind];
      return {
        textOverlays: [
          ...state.textOverlays,
          {
            id: `txt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            kind,
            ...cfg,
          },
        ],
      };
    }),
  updateTextOverlay: (id, text) =>
    set((state) => ({
      textOverlays: state.textOverlays.map((t) => (t.id === id ? { ...t, text } : t)),
    })),
  removeTextOverlay: (id) =>
    set((state) => ({
      textOverlays: state.textOverlays.filter((t) => t.id !== id),
    })),
  setSfxTimes: (sfxTimes) => set({ sfxTimes }),
  addEditorAudioTrack: (track) =>
    set((state) => ({
      editorAudioTracks: [
        ...state.editorAudioTracks,
        {
          ...track,
          id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        },
      ],
      ...(track.role === 'sfx'
        ? { sfxTimes: [...state.sfxTimes, Math.max(0, Math.round(track.startTime * 100) / 100)] }
        : {}),
    })),
  updateEditorAudioTrack: (id, patch) =>
    set((state) => ({
      editorAudioTracks: state.editorAudioTracks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    })),
  removeEditorAudioTrack: (id) =>
    set((state) => ({
      editorAudioTracks: state.editorAudioTracks.filter((t) => t.id !== id),
    })),
  addAudioExtractResult: (item) =>
    set((state) => ({
      audioExtractResults: [
        item,
        ...state.audioExtractResults.filter((r) => r.outputPath !== item.outputPath),
      ].slice(0, 100),
    })),
  setExtractedTranscript: (audioPath, transcript) =>
    set((state) => ({
      extractedTranscripts: {
        ...state.extractedTranscripts,
        [audioPath]: transcript,
      },
    })),
  requestExtractAudioForSource: (req) =>
    set((state) => ({
      inspectorTab: 'audio',
      pendingAudioExtractRequests: [
        ...state.pendingAudioExtractRequests,
        {
          ...req,
          id: `req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        },
      ],
    })),
  consumePendingAudioExtractRequests: () => {
    let drained: AudioExtractPreloadRequest[] = [];
    set((state) => {
      drained = state.pendingAudioExtractRequests;
      return { pendingAudioExtractRequests: [] };
    });
    return drained;
  },
  applyTranscriptAsCaptions: (segments, useTanglish) =>
    set((state) => {
      const topSegments = segments
        .filter((s) => (useTanglish ? (s.en_text || s.text || '').trim() : (s.text || '').trim()))
        .slice(0, 12);
      if (topSegments.length === 0) return state;
      const firstLine = useTanglish
        ? (topSegments[0].en_text || topSegments[0].text || '').trim()
        : (topSegments[0].text || '').trim();
      const nonCaption = state.textOverlays.filter((t) => t.kind !== 'lower-third');
      return {
        textOverlays: [
          ...nonCaption,
          {
            id: `txt-${Date.now()}-cap`,
            kind: 'lower-third',
            text: firstLine.slice(0, 90),
            color: '#FFFFFF',
            yPct: 78,
          },
        ],
      };
    }),
  addChatMessage: (msg) =>
    set((state) => ({
      chatMessages: [
        ...state.chatMessages,
        {
          ...msg,
          id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ].slice(-100),
    })),
  clearChatMessages: () =>
    set((state) => ({
      chatMessages: state.chatMessages.slice(0, 1),
    })),
  setSwarmBusy: (swarmBusy) => set({ swarmBusy }),
  setSwarmProgress: (swarmProgress) => set({ swarmProgress }),
  appendSwarmLog: (ev) =>
    set((state) => ({
      swarmLogs: [...state.swarmLogs, ev].slice(-250),
    })),
  clearSwarmLogs: () => set({ swarmLogs: [], swarmProgress: null }),
  setSwarmLastResult: (swarmLastResult) => set({ swarmLastResult }),
  setSwarmPendingPrompt: (swarmPendingPrompt) => set({ swarmPendingPrompt }),
}));

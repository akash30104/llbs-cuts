import { create } from 'zustand';
import { type AppSettings, createDefaultSettings } from '../../electron/settingsSchema';
import type { AppErrorInfo } from '../components/ErrorModal';
import type { Preset } from '../presets/schema';
import type {
  ColorLutInfo,
  GeneratedReelItem,
  MusicMode,
  PersonFocusMode,
  ProjectState,
  ReelStyleInfo,
  SkillInfo,
} from '../vite-env';

export type AspectRatioOption = 'free' | '9:16' | '1:1' | '4:5' | '16:9';
export type CursorSpeed = 'slow' | 'normal' | 'fast' | 'instant';
export type InspectorTab = 'edit' | 'presets' | 'chat';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  status?: 'ok' | 'error' | 'info';
  steps?: Array<{ label: string; ok: boolean; detail?: string }>;
}

export interface ReelGenerationOptions {
  includeBgm: boolean;
  musicMode: Exclude<MusicMode, 'none'>;
  includeTransitions: boolean;
  personFocus: PersonFocusMode;
  colorLut: string;
  cleanVocals: boolean;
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
  isRenderingStyle: boolean;
  styleRenderProgress: number;
  styleRenderStage: string;
  generatedReels: GeneratedReelItem[];
  rawSourcePath: string | null;
  reelOptions: ReelGenerationOptions;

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
  setReelOptions: (patch: Partial<ReelGenerationOptions>) => void;
  addChatMessage: (msg: Omit<ChatMessage, 'id' | 'timestamp'>) => void;
  clearChatMessages: () => void;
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
  isRenderingStyle: false,
  styleRenderProgress: 0,
  styleRenderStage: '',
  generatedReels: [],
  rawSourcePath: null,
  reelOptions: {
    includeBgm: true,
    musicMode: 'auto',
    includeTransitions: true,
    personFocus: 'auto',
    colorLut: 'none',
    cleanVocals: false,
  },

  settings: createDefaultSettings(),
  videoWarnings: [],
  appError: null,
  welcomeOpen: false,
  tutorialOpen: false,
  shortcutsOpen: false,
  aboutOpen: false,
  settingsOpen: false,
  feedbackOpen: false,
  feedbackInitialMessage: '',

  chatMessages: [
    {
      id: 'chat-welcome',
      role: 'assistant',
      text: 'Offline Edit Chat (zero tokens, works even when Antigravity is closed).\nTry "generate 3 reels in ref 5", "no music", "add transitions", "track speaker", "trim 5s to 12s", or click/type @ to pick any style or skill.',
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
  setReelOptions: (patch) =>
    set((state) => ({
      reelOptions: { ...state.reelOptions, ...patch },
    })),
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
}));

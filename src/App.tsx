import { useEffect, useRef, useState } from 'react';
import { History, X } from 'lucide-react';
import type { AutosaveData } from '../electron/autosave';
import { AboutModal } from './components/AboutModal';
import { AiCursorOverlay } from './components/AiCursorOverlay';
import { CropOverlay } from './components/CropOverlay';
import { ErrorModal } from './components/ErrorModal';
import { FeedbackModal } from './components/FeedbackModal';
import { Inspector } from './components/Inspector';
import { PlaybackControls } from './components/PlaybackControls';
import { ShortcutsModal } from './components/ShortcutsModal';
import { Timeline } from './components/Timeline';
import { TopBar } from './components/TopBar';
import { TutorialOverlay } from './components/TutorialOverlay';
import { VideoPreview } from './components/VideoPreview';
import { WelcomeModal } from './components/WelcomeModal';
import { editEngine, getTrimRange } from './editEngine';
import { handleMcpToolRequest, pauseAiExecution, stopAiExecution } from './mcp/executor';
import { useEditorStore } from './store/useEditorStore';

export default function App() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const isExporting = useEditorStore((s) => s.isExporting);
  const isRenderingStyle = useEditorStore((s) => s.isRenderingStyle);
  const styleRenderProgress = useEditorStore((s) => s.styleRenderProgress);
  const styleRenderStage = useEditorStore((s) => s.styleRenderStage);
  const aiActionRunning = useEditorStore((s) => s.aiActionRunning);
  const exportProgress = useEditorStore((s) => s.exportProgress);
  const theme = useEditorStore((s) => s.settings.theme);
  const project = useEditorStore((s) => s.project);
  const cropAspect = useEditorStore((s) => s.cropAspect);
  const appError = useEditorStore((s) => s.appError);
  const setAppError = useEditorStore((s) => s.setAppError);
  const welcomeOpen = useEditorStore((s) => s.welcomeOpen);
  const setWelcomeOpen = useEditorStore((s) => s.setWelcomeOpen);
  const tutorialOpen = useEditorStore((s) => s.tutorialOpen);
  const setTutorialOpen = useEditorStore((s) => s.setTutorialOpen);
  const shortcutsOpen = useEditorStore((s) => s.shortcutsOpen);
  const setShortcutsOpen = useEditorStore((s) => s.setShortcutsOpen);
  const aboutOpen = useEditorStore((s) => s.aboutOpen);
  const setAboutOpen = useEditorStore((s) => s.setAboutOpen);
  const toast = useEditorStore((s) => s.toast);
  const setToast = useEditorStore((s) => s.setToast);

  const [restorableSession, setRestorableSession] = useState<AutosaveData | null>(null);

  const controlsDisabled = isExporting || isRenderingStyle || aiActionRunning;

  // Apply theme (dark / light / system)
  useEffect(() => {
    const apply = () => {
      const prefersLight =
        theme === 'light' ||
        (theme === 'system' && window.matchMedia('(prefers-color-scheme: light)').matches);
      document.documentElement.classList.toggle('theme-light', prefersLight);
      document.documentElement.classList.toggle('dark', !prefersLight);
    };
    apply();
    if (theme !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);

  useEffect(() => {
    if (window.videoEditorAPI?.getSettings) {
      window.videoEditorAPI
        .getSettings()
        .then(({ settings, wasReset }) => {
          useEditorStore.getState().setSettings(settings);
          if (!settings.tutorialCompleted) {
            useEditorStore.getState().setWelcomeOpen(true);
          }
          if (wasReset) {
            useEditorStore.getState().setToast({
              type: 'info',
              text: 'Corrupted settings file was reset to defaults.',
            });
          }
        })
        .catch(() => {});
    }
    if (window.videoEditorAPI?.readRestorableAutosave) {
      window.videoEditorAPI
        .readRestorableAutosave()
        .then((saved) => {
          if (saved) setRestorableSession(saved);
        })
        .catch(() => {});
    }
    if (window.videoEditorAPI?.loadPresets) {
      window.videoEditorAPI
        .loadPresets()
        .then((res) => {
          useEditorStore.setState({ presets: res.presets, presetWarnings: res.warnings });
        })
        .catch(() => {});
    }
    if (window.videoEditorAPI?.getSkillsAndStyles) {
      window.videoEditorAPI
        .getSkillsAndStyles()
        .then((res) => {
          useEditorStore.setState({
            skills: res.skills,
            reelStyles: res.styles,
            colorLuts: res.luts ?? [],
            vendorRepos: res.repos ?? [],
          });
        })
        .catch(() => {});
    }
    const unsubStyleProg = window.videoEditorAPI?.onReelStyleProgress?.((p) => {
      useEditorStore.setState({ styleRenderProgress: p.percent, styleRenderStage: p.stage });
    });
    const unsubReelGen = window.videoEditorAPI?.onReelStyleGenerated?.((reel) => {
      useEditorStore.getState().addGeneratedReel(reel);
    });
    return () => {
      unsubStyleProg?.();
      unsubReelGen?.();
    };
  }, []);

  // Track the original raw video path separately from generated reel previews
  useEffect(() => {
    const src = project.sourcePath;
    if (!src) return;
    const state = useEditorStore.getState();
    const isGeneratedPreview = state.generatedReels.some((r) => r.outputPath === src);
    if (!isGeneratedPreview && state.rawSourcePath !== src) {
      if (state.rawSourcePath && state.rawSourcePath !== src && state.generatedReels.length > 0) {
        state.clearGeneratedReels();
      }
      state.setActiveRenderContext({ styleId: null, title: '', count: 1 });
      state.setRawSourcePath(src);
    }
  }, [project.sourcePath]);

  // Global renderer & main-process error handlers
  useEffect(() => {
    const onWinError = (e: ErrorEvent) => {
      window.videoEditorAPI?.writeLog?.('ERROR', `Renderer error: ${e.message}`).catch(() => {});
      setAppError({
        title: 'Application Error',
        message: e.message || 'An unexpected error occurred.',
        details: e.error?.stack,
      });
    };
    const onRejection = (e: PromiseRejectionEvent) => {
      const msg = e.reason instanceof Error ? e.reason.message : String(e.reason);
      const stack = e.reason instanceof Error ? e.reason.stack : undefined;
      window.videoEditorAPI?.writeLog?.('ERROR', `Unhandled promise rejection: ${msg}`).catch(() => {});
      setAppError({
        title: 'Unexpected Error',
        message: msg,
        details: stack,
      });
    };

    window.addEventListener('error', onWinError);
    window.addEventListener('unhandledrejection', onRejection);
    const unsubMainErr = window.videoEditorAPI?.onAppError?.((err) => {
      setAppError(err);
    });
    return () => {
      window.removeEventListener('error', onWinError);
      window.removeEventListener('unhandledrejection', onRejection);
      unsubMainErr?.();
    };
  }, [setAppError]);

  // Autosave on every edit (debounced) + every 10 seconds
  useEffect(() => {
    if (!project.sourcePath || !window.videoEditorAPI?.writeAutosave) return;
    const debounced = setTimeout(() => {
      window.videoEditorAPI.writeAutosave(project, cropAspect).catch(() => {});
    }, 400);
    const interval = setInterval(() => {
      const s = useEditorStore.getState();
      if (s.project.sourcePath) {
        window.videoEditorAPI.writeAutosave(s.project, s.cropAspect).catch(() => {});
      }
    }, 10_000);
    return () => {
      clearTimeout(debounced);
      clearInterval(interval);
    };
  }, [project, cropAspect]);

  useEffect(() => {
    if (!window.videoEditorAPI?.onExportProgress) return;
    return window.videoEditorAPI.onExportProgress((progress) => {
      useEditorStore.setState({ exportProgress: progress.percent });
    });
  }, []);

  useEffect(() => {
    if (!window.videoEditorAPI?.onMenuAction) return;
    return window.videoEditorAPI.onMenuAction(async ({ action, payload }) => {
      const state = useEditorStore.getState();
      if (action === 'open-about') state.setAboutOpen(true);
      else if (action === 'open-settings') state.setSettingsOpen(true);
      else if (action === 'open-audio-extract') state.setInspectorTab('audio');
      else if (action === 'open-tutorial') state.setTutorialOpen(true);
      else if (action === 'open-shortcuts') state.setShortcutsOpen(true);
      else if (action === 'open-feedback') state.openFeedback();
      else if (action === 'settings-updated' && payload) {
        state.setSettings(payload as typeof state.settings);
      } else if (action === 'undo') {
        if (!state.isExporting && !state.aiActionRunning && state.historyPast.length > 0) {
          editEngine.undo();
        }
      } else if (action === 'redo') {
        if (!state.isExporting && !state.aiActionRunning && state.historyFuture.length > 0) {
          editEngine.redo();
        }
      } else if (action === 'open-video') {
        if (state.isExporting || state.aiActionRunning) return;
        const selected = await window.videoEditorAPI.openVideoDialog();
        if (selected) await editEngine.loadVideo(selected);
      } else if (action === 'export-video') {
        if (!state.project.sourcePath || state.isExporting || state.aiActionRunning) return;
        const baseName =
          state.project.sourcePath.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, '') || 'edited';
        const outputPath = await window.videoEditorAPI.saveVideoDialog(`${baseName}-edited.mp4`);
        if (outputPath) await editEngine.exportVideo(outputPath);
      }
    });
  }, []);

  useEffect(() => {
    if (!window.videoEditorAPI?.onMcpExecuteTool) return;
    const unsubTool = window.videoEditorAPI.onMcpExecuteTool(async (req) => {
      const response = await handleMcpToolRequest(req);
      window.videoEditorAPI.sendMcpToolResult(response);
    });
    const unsubStatus = window.videoEditorAPI.onMcpConnectionStatus((status) => {
      useEditorStore.setState({ mcpConnected: status.connected });
    });
    return () => {
      unsubTool();
      unsubStatus();
    };
  }, []);

  // Pause AI script on real user mouse movement or typing; cancel on Escape
  useEffect(() => {
    let lastMousePos: { x: number; y: number } | null = null;

    const onMouseMove = (e: MouseEvent) => {
      const state = useEditorStore.getState();
      if (!state.aiActionRunning || state.aiPaused) {
        lastMousePos = { x: e.clientX, y: e.clientY };
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-edit-id="ai-status-chip"]')) {
        lastMousePos = { x: e.clientX, y: e.clientY };
        return;
      }
      if (!lastMousePos) {
        lastMousePos = { x: e.clientX, y: e.clientY };
        return;
      }
      const moved = Math.hypot(e.clientX - lastMousePos.x, e.clientY - lastMousePos.y);
      lastMousePos = { x: e.clientX, y: e.clientY };
      if (moved > 8) {
        pauseAiExecution('User moved mouse');
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const state = useEditorStore.getState();

      if (state.aiActionRunning) {
        if (e.key === 'Escape') {
          e.preventDefault();
          stopAiExecution();
          return;
        }
        if (!state.aiPaused) {
          e.preventDefault();
          pauseAiExecution('User pressed a key');
        }
        return;
      }

      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        state.setShortcutsOpen(!state.shortcutsOpen);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (state.isExporting) return;
        try {
          if (e.shiftKey) {
            if (state.historyFuture.length > 0) editEngine.redo();
          } else {
            if (state.historyPast.length > 0) editEngine.undo();
          }
        } catch {
          // ignore empty undo/redo
        }
        return;
      }

      if (!state.project.sourcePath || state.isExporting) return;

      if (e.code === 'Space') {
        e.preventDefault();
        state.setIsPlaying(!state.isPlaying);
      } else if (e.key === 'i' || e.key === 'I') {
        e.preventDefault();
        const { end } = getTrimRange(state.project);
        try {
          editEngine.setTrim(state.playhead, end);
        } catch (err) {
          state.setToast({
            type: 'error',
            text: err instanceof Error ? err.message : 'Invalid start time.',
          });
        }
      } else if (e.key === 'o' || e.key === 'O') {
        e.preventDefault();
        const { start } = getTrimRange(state.project);
        try {
          editEngine.setTrim(start, state.playhead);
        } catch (err) {
          state.setToast({
            type: 'error',
            text: err instanceof Error ? err.message : 'Invalid end time.',
          });
        }
      } else if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        try {
          editEngine.splitAt(state.playhead);
        } catch (err) {
          state.setToast({
            type: 'error',
            text: err instanceof Error ? err.message : 'Cannot split at playhead.',
          });
        }
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast, setToast]);

  return (
    <div className="flex h-screen w-screen flex-col bg-zinc-950 text-zinc-100">
      <TopBar disabled={controlsDisabled} />

      {restorableSession && (
        <div
          data-edit-id="restore-session-banner"
          className="flex items-center justify-between border-b border-amber-500/30 bg-amber-950/40 px-4 py-2 text-xs text-amber-100"
        >
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-amber-400" />
            <span>
              LLBS Cuts did not close cleanly last time. Restore{' '}
              <strong>{restorableSession.project.sourcePath?.split(/[\\/]/).pop()}</strong>?
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-edit-id="restore-session-dismiss"
              onClick={() => {
                setRestorableSession(null);
                window.videoEditorAPI?.clearAutosave?.().catch(() => {});
              }}
              className="rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-zinc-200 hover:bg-zinc-700"
            >
              Dismiss
            </button>
            <button
              type="button"
              data-edit-id="restore-session-confirm"
              onClick={async () => {
                try {
                  await editEngine.restoreSession(
                    restorableSession.project,
                    restorableSession.cropAspect
                  );
                  setRestorableSession(null);
                  setToast({ type: 'success', text: 'Previous session restored.' });
                } catch (err) {
                  setRestorableSession(null);
                  setAppError({
                    title: 'Restore Failed',
                    message: err instanceof Error ? err.message : 'Could not restore last session.',
                  });
                }
              }}
              className="rounded-md bg-amber-500 px-3 py-1 font-medium text-zinc-950 hover:bg-amber-400"
            >
              Restore last session
            </button>
          </div>
        </div>
      )}

      {isRenderingStyle && (
        <div
          data-edit-id="style-render-progress-banner"
          className="flex items-center gap-4 border-b border-amber-500/30 bg-amber-950/40 px-4 py-2"
        >
          <span className="truncate text-xs font-medium text-amber-200">
            {styleRenderStage || 'Analyzing & editing Reel…'} ({styleRenderProgress}%)
          </span>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800">
            <div
              className="h-full bg-amber-500 transition-all duration-150"
              style={{ width: `${styleRenderProgress}%` }}
            />
          </div>
          <button
            type="button"
            onClick={() => window.videoEditorAPI.cancelReelStyleRender()}
            className="flex items-center gap-1 rounded-md border border-red-500/40 bg-red-950/60 px-2.5 py-1 text-xs font-medium text-red-200 transition hover:bg-red-900/70"
          >
            <X className="h-3.5 w-3.5" />
            <span>Cancel</span>
          </button>
        </div>
      )}

      {isExporting && (
        <div
          data-edit-id="export-progress-banner"
          className="flex items-center gap-4 border-b border-indigo-500/30 bg-indigo-950/40 px-4 py-2"
        >
          <span className="text-xs font-medium text-indigo-200">
            Exporting video… {exportProgress}%
          </span>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800">
            <div
              data-edit-id="export-progress-bar"
              className="h-full bg-indigo-500 transition-all duration-150"
              style={{ width: `${exportProgress}%` }}
            />
          </div>
          <button
            type="button"
            data-edit-id="cancel-export-button"
            onClick={() => window.videoEditorAPI.cancelExport()}
            className="flex items-center gap-1 rounded-md border border-red-500/40 bg-red-950/60 px-2.5 py-1 text-xs font-medium text-red-200 transition hover:bg-red-900/70"
          >
            <X className="h-3.5 w-3.5" />
            <span>Cancel</span>
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <VideoPreview videoRef={videoRef} disabled={controlsDisabled}>
            <CropOverlay videoRef={videoRef} disabled={controlsDisabled} />
          </VideoPreview>
          <PlaybackControls disabled={controlsDisabled} />
          <Timeline disabled={controlsDisabled} />
        </div>
        <Inspector disabled={controlsDisabled} />
      </div>

      <AiCursorOverlay />
      <WelcomeModal
        open={welcomeOpen}
        onSkip={() => {
          setWelcomeOpen(false);
          window.videoEditorAPI
            ?.updateSettings?.({ tutorialCompleted: true })
            .then((next) => useEditorStore.getState().setSettings(next))
            .catch(() => {});
        }}
        onStartTutorial={() => {
          setWelcomeOpen(false);
          setTutorialOpen(true);
        }}
      />
      <TutorialOverlay
        open={tutorialOpen}
        onFinish={() => {
          setTutorialOpen(false);
          window.videoEditorAPI
            ?.updateSettings?.({ tutorialCompleted: true })
            .then((next) => useEditorStore.getState().setSettings(next))
            .catch(() => {});
        }}
      />
      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <AboutModal open={aboutOpen} onClose={() => setAboutOpen(false)} />
      <FeedbackModal />
      <ErrorModal error={appError} onClose={() => setAppError(null)} />

      {toast && (
        <div
          className={`fixed bottom-4 left-4 z-50 rounded-lg border px-4 py-2.5 text-sm shadow-xl ${
            toast.type === 'error'
              ? 'border-red-500/40 bg-red-950/90 text-red-200'
              : toast.type === 'success'
                ? 'border-emerald-500/40 bg-emerald-950/90 text-emerald-200'
                : 'border-zinc-700 bg-zinc-900/95 text-zinc-200'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}

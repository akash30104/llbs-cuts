import { useState } from 'react';
import { Bot, Crop, Film, FolderOpen, Scissors, Sparkles, Upload, X } from 'lucide-react';
import { editEngine } from '../editEngine';
import { useEditorStore } from '../store/useEditorStore';

interface WelcomeModalProps {
  open: boolean;
  onSkip: () => void;
  onStartTutorial: () => void;
}

export function WelcomeModal({ open, onSkip, onStartTutorial }: WelcomeModalProps) {
  const [dragging, setDragging] = useState(false);
  const setToast = useEditorStore((s) => s.setToast);

  if (!open) return null;

  const handleOpenVideo = async () => {
    try {
      const file = await window.videoEditorAPI.openVideoDialog();
      if (file) {
        await editEngine.loadVideo(file);
        onSkip();
      }
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to open video.',
      });
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const filePath = window.videoEditorAPI.getPathForFile(file);
    if (!filePath) return;
    try {
      await editEngine.loadVideo(filePath);
      onSkip();
    } catch {
      // Toast handled in editEngine
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-modal-title"
      className="fixed inset-0 z-[9990] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div
        data-edit-id="welcome-modal"
        className="w-full max-w-xl rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <Film className="h-5 w-5" />
            </div>
            <div>
              <h2 id="welcome-modal-title" className="text-base font-semibold text-zinc-100">
                Welcome to LLBS Cuts
              </h2>
              <p className="text-xs text-zinc-400">
                Fast, local video trimming, cutting, cropping, presets & AI control.
              </p>
            </div>
          </div>
          <button
            type="button"
            data-edit-id="welcome-skip-x"
            aria-label="Skip welcome screen"
            onClick={onSkip}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-3 text-xs">
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
            <FolderOpen className="mb-2 h-4 w-4 text-indigo-400" />
            <div className="font-semibold text-zinc-100">1. Open a video</div>
            <p className="mt-1 text-[11px] text-zinc-400">
              Open or drop MP4, MOV, MKV, or WebM files. Everything stays local.
            </p>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
            <div className="mb-2 flex gap-1.5 text-amber-400">
              <Scissors className="h-4 w-4" />
              <Crop className="h-4 w-4" />
            </div>
            <div className="font-semibold text-zinc-100">2. Trim, cut & crop</div>
            <p className="mt-1 text-[11px] text-zinc-400">
              Set Start/End, split clips at playhead, and frame 9:16, 1:1, 4:5, or 16:9.
            </p>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
            <div className="mb-2 flex gap-1.5 text-emerald-400">
              <Sparkles className="h-4 w-4" />
              <Bot className="h-4 w-4" />
            </div>
            <div className="font-semibold text-zinc-100">3. Presets or AI</div>
            <p className="mt-1 text-[11px] text-zinc-400">
              Apply reference presets or connect Antigravity to watch AI edit live.
            </p>
          </div>
        </div>

        {/* Drag and drop + Open Video */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`mt-5 flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-5 text-center transition ${
            dragging
              ? 'border-indigo-400 bg-indigo-500/15'
              : 'border-zinc-700 bg-zinc-950/60'
          }`}
        >
          <Upload className="mb-2 h-6 w-6 text-zinc-400" />
          <p className="text-xs text-zinc-300">Drag & drop a video file here to get started</p>
          <button
            type="button"
            data-edit-id="welcome-open-video"
            onClick={() => void handleOpenVideo()}
            className="mt-3 flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span>Open a video</span>
          </button>
        </div>

        <div className="mt-5 flex items-center justify-between">
          <button
            type="button"
            data-edit-id="welcome-skip"
            onClick={onSkip}
            className="text-xs text-zinc-400 hover:text-zinc-200"
          >
            Skip
          </button>
          <button
            type="button"
            data-edit-id="welcome-start-tutorial"
            onClick={onStartTutorial}
            className="rounded-lg border border-indigo-500/40 bg-indigo-600/20 px-3.5 py-2 text-xs font-medium text-indigo-200 hover:bg-indigo-600/30"
          >
            Take quick interactive tour
          </button>
        </div>
      </div>
    </div>
  );
}

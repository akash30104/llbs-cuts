import { Pause, Play, Scissors } from 'lucide-react';
import { editEngine } from '../editEngine';
import { useEditorStore } from '../store/useEditorStore';
import { formatTime } from '../utils/time';

interface PlaybackControlsProps {
  disabled?: boolean;
}

export function PlaybackControls({ disabled = false }: PlaybackControlsProps) {
  const project = useEditorStore((s) => s.project);
  const playhead = useEditorStore((s) => s.playhead);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const setIsPlaying = useEditorStore((s) => s.setIsPlaying);
  const setToast = useEditorStore((s) => s.setToast);

  const hasVideo = Boolean(project.sourcePath);

  const handleSplit = () => {
    if (disabled || !hasVideo) return;
    try {
      editEngine.splitAt(playhead);
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Cannot split here.',
      });
    }
  };

  return (
    <div className="flex items-center justify-between border-t border-zinc-800 bg-zinc-900/70 px-4 py-2.5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          data-edit-id="play-pause-button"
          disabled={disabled || !hasVideo}
          onClick={() => setIsPlaying(!isPlaying)}
          className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-800 text-zinc-100 transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
          title="Play / Pause (Space)"
        >
          {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 translate-x-0.5" />}
        </button>

        <div className="font-mono text-sm text-zinc-300" data-edit-id="time-display">
          <span>{formatTime(playhead)}</span>
          <span className="mx-1.5 text-zinc-600">/</span>
          <span className="text-zinc-500">{formatTime(project.duration)}</span>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          data-edit-id="cut-button"
          disabled={disabled || !hasVideo}
          onClick={handleSplit}
          className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
          title="Split at playhead (S)"
        >
          <Scissors className="h-3.5 w-3.5" />
          <span>Split at playhead</span>
        </button>
      </div>
    </div>
  );
}

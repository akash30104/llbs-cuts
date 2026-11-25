import { useEffect, useState } from 'react';
import { Film, Sparkles, X } from 'lucide-react';
import type { ReelStyleInfo } from '../vite-env';

interface GenerateReelsModalProps {
  open: boolean;
  style: ReelStyleInfo | null;
  initialTitle?: string;
  onCancel: () => void;
  onConfirm: (count: number, title: string) => void;
}

const QUICK_COUNTS = [1, 2, 3, 5, 8, 10];

export function GenerateReelsModal({
  open,
  style,
  initialTitle = '',
  onCancel,
  onConfirm,
}: GenerateReelsModalProps) {
  const [count, setCount] = useState(3);
  const [title, setTitle] = useState(initialTitle);

  useEffect(() => {
    if (open) {
      setTitle(initialTitle);
      setCount((prev) => (prev >= 1 && prev <= 20 ? prev : 3));
    }
  }, [open, initialTitle, style?.id]);

  if (!open || !style) return null;

  const safeCount = Math.max(1, Math.min(20, Number.isFinite(count) ? Math.round(count) : 1));

  return (
    <div
      data-edit-id="generate-reels-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-zinc-700 bg-zinc-900 p-5 text-zinc-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
              <Sparkles className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">{style.name}</h2>
              <p className="text-[11px] text-zinc-400">
                Whisper + Viral Hooks + B-rolls + Subtitles + -14 LUFS Audio
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <div>
            <label
              htmlFor="reel-count-input"
              className="block text-xs font-medium text-zinc-200"
            >
              How many reels do you want to generate?
            </label>
            <p className="mt-0.5 text-[11px] text-zinc-400">
              AI scans your video for the best viral moments and edits each reel in{' '}
              <span className="text-amber-300">{style.shortLabel}</span> style.
            </p>

            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {QUICK_COUNTS.map((n) => (
                <button
                  key={n}
                  type="button"
                  data-edit-id={`reel-count-quick-${n}`}
                  onClick={() => setCount(n)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    safeCount === n
                      ? 'bg-amber-500 text-zinc-950'
                      : 'border border-zinc-700 bg-zinc-950 text-zinc-300 hover:border-zinc-500 hover:text-white'
                  }`}
                >
                  {n} {n === 1 ? 'Reel' : 'Reels'}
                </button>
              ))}
            </div>

            <div className="mt-2.5 flex items-center gap-2">
              <span className="text-[11px] text-zinc-400">Custom number (1–20):</span>
              <input
                id="reel-count-input"
                type="number"
                min={1}
                max={20}
                data-edit-id="reel-count-input"
                value={count}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  setCount(Number.isNaN(val) ? 1 : Math.max(1, Math.min(20, val)));
                }}
                className="w-20 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-center font-mono text-xs text-white focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="modal-reel-title-input"
              className="mb-1 block text-xs font-medium text-zinc-300"
            >
              Optional banner / hook title (auto-generated per reel if blank)
            </label>
            <input
              id="modal-reel-title-input"
              type="text"
              data-edit-id="modal-reel-title-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Leave empty to auto-detect hook per reel"
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-2.5 text-[11px] text-zinc-400">
            <div className="flex items-center gap-1.5 font-medium text-zinc-300">
              <Film className="h-3.5 w-3.5 text-amber-400" />
              <span>Style Rules Applied</span>
            </div>
            <p className="mt-1">{style.framingRule}</p>
            <p>{style.subtitleRule}</p>
            <p>{style.audioRule}</p>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            data-edit-id="cancel-generate-reels-button"
            onClick={onCancel}
            className="rounded-lg border border-zinc-700 bg-zinc-800 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
          >
            Cancel
          </button>
          <button
            type="button"
            data-edit-id="confirm-generate-reels-button"
            onClick={() => onConfirm(safeCount, title)}
            className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>
              Generate {safeCount} {safeCount === 1 ? 'Reel' : 'Reels'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

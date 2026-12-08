import { useEffect, useState } from 'react';
import { Palette, Sparkles, X } from 'lucide-react';
import { type ReelGenerationOptions } from '../store/useEditorStore';
import type { ColorLutInfo, ReelStyleInfo } from '../vite-env';

interface GenerateReelsModalProps {
  open: boolean;
  style: ReelStyleInfo | null;
  initialTitle?: string;
  initialOptions: ReelGenerationOptions;
  luts: ColorLutInfo[];
  onCancel: () => void;
  onConfirm: (count: number, title: string, options: ReelGenerationOptions) => void;
}

const QUICK_COUNTS = [1, 2, 3, 5, 8, 10];

export function GenerateReelsModal({
  open,
  style,
  initialTitle,
  initialOptions,
  luts,
  onCancel,
  onConfirm,
}: GenerateReelsModalProps) {
  const [count, setCount] = useState(1);
  const [title, setTitle] = useState(initialTitle ?? '');
  const [colorLut, setColorLut] = useState(initialOptions.colorLut);

  useEffect(() => {
    if (open) {
      setCount((prev) => (prev >= 1 && prev <= 20 ? prev : 1));
      setTitle(initialTitle ?? '');
      setColorLut(initialOptions.colorLut);
    }
  }, [open, initialTitle, initialOptions.colorLut, style?.id]);

  if (!open || !style) return null;

  const safeCount = Math.max(1, Math.min(20, Number.isFinite(count) ? Math.round(count) : 1));

  return (
    <div
      data-edit-id="generate-reels-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      onClick={onCancel}
    >
      <div
        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-zinc-700 bg-zinc-900 p-5 text-zinc-100 shadow-2xl"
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
                0:00–0:03 hook title, tracked speaker, synced English/Tanglish captions, B-rolls &amp; ducked music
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

        <div className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="reel-count-input"
              className="block text-xs font-medium text-zinc-200"
            >
              How many reels do you want to generate?
            </label>
            <div className="mt-2 flex flex-wrap gap-1.5">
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
              htmlFor="modal-hook-title-input"
              className="block text-xs font-medium text-zinc-200"
            >
              Hook Title (0:00 – 0:03, editable before export)
            </label>
            <input
              id="modal-hook-title-input"
              type="text"
              data-edit-id="modal-hook-title-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Leave blank to auto-generate 6–8 word title from speech..."
              className="mt-1.5 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
            <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-200">
              <Palette className="h-3.5 w-3.5 text-pink-400" />
              <span>Color Filter</span>
            </div>
            <select
              data-edit-id="modal-color-lut"
              value={colorLut}
              onChange={(e) => setColorLut(e.target.value)}
              className="mt-2 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
            >
              <option value="none">Default Reference Grade</option>
              {colorLut && colorLut !== 'none' && !luts.some((l) => l.id === colorLut) && (
                <option value={colorLut}>Reference Matched Grade (.cube)</option>
              )}
              {luts.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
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
            onClick={() =>
              onConfirm(safeCount, title.trim(), {
                ...initialOptions,
                includeBgm: true,
                musicMode: initialOptions.musicMode ?? 'auto',
                includeTransitions:
                  style.id !== 'ref-backseat-qa' && (initialOptions.includeTransitions ?? true),
                personFocus: initialOptions.personFocus ?? 'auto',
                colorLut,
                cleanVocals: initialOptions.cleanVocals ?? false,
              })
            }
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

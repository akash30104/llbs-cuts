import { useEffect, useState } from 'react';
import { Film, Mic, Music, Palette, Sparkles, UserCheck, VolumeX, Wand2, X } from 'lucide-react';
import { type ReelGenerationOptions } from '../store/useEditorStore';
import type { ColorLutInfo, MusicMode, PersonFocusMode, ReelStyleInfo } from '../vite-env';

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

const MUSIC_OPTIONS: Array<{ value: Exclude<MusicMode, 'none'>; label: string }> = [
  { value: 'auto', label: 'Auto (Matched to Style)' },
  { value: 'ref5', label: 'Ref 5 Modern Groove' },
  { value: 'flute', label: 'Flute Emotional Score' },
  { value: 'epic', label: 'Epic Dramatic Score' },
  { value: 'bed', label: 'Soft Ambient Bed' },
];

const PERSON_OPTIONS: Array<{ value: PersonFocusMode; label: string }> = [
  { value: 'auto', label: 'Auto Track Speaker' },
  { value: 'left', label: 'Focus Left Person' },
  { value: 'right', label: 'Focus Right Person' },
  { value: 'center', label: 'Fixed Center Crop' },
];

export function GenerateReelsModal({
  open,
  style,
  initialTitle = '',
  initialOptions,
  luts,
  onCancel,
  onConfirm,
}: GenerateReelsModalProps) {
  const [count, setCount] = useState(3);
  const [title, setTitle] = useState(initialTitle);
  const [includeBgm, setIncludeBgm] = useState(initialOptions.includeBgm);
  const [musicMode, setMusicMode] = useState<Exclude<MusicMode, 'none'>>(initialOptions.musicMode);
  const [includeTransitions, setIncludeTransitions] = useState(initialOptions.includeTransitions);
  const [personFocus, setPersonFocus] = useState<PersonFocusMode>(initialOptions.personFocus);
  const [colorLut, setColorLut] = useState(initialOptions.colorLut);
  const [cleanVocals, setCleanVocals] = useState(initialOptions.cleanVocals);

  useEffect(() => {
    if (open) {
      setTitle(initialTitle);
      setCount((prev) => (prev >= 1 && prev <= 20 ? prev : 3));
      setIncludeBgm(initialOptions.includeBgm);
      setMusicMode(initialOptions.musicMode);
      setIncludeTransitions(initialOptions.includeTransitions);
      setPersonFocus(initialOptions.personFocus);
      setColorLut(initialOptions.colorLut);
      setCleanVocals(initialOptions.cleanVocals);
    }
  }, [open, initialTitle, initialOptions, style?.id]);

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
                Reel Engine + 17 Skills (Face Track, B-Rolls, Transitions, Color LUT)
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

            <div className="mt-2 flex items-center gap-2">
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

          {/* Background Music Toggle & Track */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-200">
                {includeBgm ? (
                  <Music className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5 text-zinc-400" />
                )}
                <span>Background Music</span>
              </div>
              <div className="flex rounded-lg bg-zinc-900 p-0.5 text-[11px]">
                <button
                  type="button"
                  data-edit-id="modal-music-on"
                  onClick={() => setIncludeBgm(true)}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    includeBgm ? 'bg-emerald-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  With Music
                </button>
                <button
                  type="button"
                  data-edit-id="modal-music-off"
                  onClick={() => setIncludeBgm(false)}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    !includeBgm ? 'bg-zinc-700 text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  No Music
                </button>
              </div>
            </div>
            {includeBgm && (
              <select
                data-edit-id="modal-music-track"
                value={musicMode}
                onChange={(e) => setMusicMode(e.target.value as Exclude<MusicMode, 'none'>)}
                className="mt-2 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-[11px] text-zinc-100 focus:border-amber-500 focus:outline-none"
              >
                {MUSIC_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Transitions + Person Tracking */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              data-edit-id="modal-transitions-toggle"
              onClick={() => setIncludeTransitions((v) => !v)}
              className={`flex items-center justify-between rounded-xl border p-2.5 text-left text-[11px] transition ${
                includeTransitions
                  ? 'border-indigo-500/50 bg-indigo-950/30 text-indigo-100'
                  : 'border-zinc-800 bg-zinc-950/70 text-zinc-400'
              }`}
            >
              <div>
                <div className="flex items-center gap-1 font-medium">
                  <Wand2 className="h-3.5 w-3.5 text-indigo-400" />
                  <span>Transitions</span>
                </div>
                <p className="mt-0.5 text-[10px] opacity-80">
                  {includeTransitions ? 'Fade/Slide + SFX' : 'Clean hard cuts'}
                </p>
              </div>
              <span className="font-mono text-[10px] font-semibold uppercase">
                {includeTransitions ? 'ON' : 'OFF'}
              </span>
            </button>

            <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-2">
              <div className="flex items-center gap-1 text-[11px] font-medium text-zinc-200">
                <UserCheck className="h-3.5 w-3.5 text-amber-400" />
                <span>Person Frame</span>
              </div>
              <select
                data-edit-id="modal-person-focus"
                value={personFocus}
                onChange={(e) => setPersonFocus(e.target.value as PersonFocusMode)}
                className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-1.5 py-1 text-[10px] text-zinc-100 focus:border-amber-500 focus:outline-none"
              >
                {PERSON_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Color Correct LUT + Demucs AI Vocal Clean */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-2">
              <div className="flex items-center gap-1 text-[11px] font-medium text-zinc-200">
                <Palette className="h-3.5 w-3.5 text-pink-400" />
                <span>Color Look</span>
              </div>
              <select
                data-edit-id="modal-color-lut"
                value={colorLut}
                onChange={(e) => setColorLut(e.target.value)}
                className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-1.5 py-1 text-[10px] text-zinc-100 focus:border-amber-500 focus:outline-none"
              >
                <option value="none">Default Style Grade</option>
                {luts.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              data-edit-id="modal-demucs-toggle"
              onClick={() => setCleanVocals((v) => !v)}
              className={`flex items-center justify-between rounded-xl border p-2.5 text-left text-[11px] transition ${
                cleanVocals
                  ? 'border-emerald-500/50 bg-emerald-950/30 text-emerald-100'
                  : 'border-zinc-800 bg-zinc-950/70 text-zinc-400'
              }`}
            >
              <div>
                <div className="flex items-center gap-1 font-medium">
                  <Mic className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Demucs AI</span>
                </div>
                <p className="mt-0.5 text-[10px] opacity-80">
                  {cleanVocals ? 'Isolate voice' : 'Original mic'}
                </p>
              </div>
              <span className="font-mono text-[10px] font-semibold uppercase">
                {cleanVocals ? 'ON' : 'OFF'}
              </span>
            </button>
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
              onConfirm(safeCount, title, {
                includeBgm,
                musicMode,
                includeTransitions,
                personFocus,
                colorLut,
                cleanVocals,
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

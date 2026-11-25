import { useEffect, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import type { Preset, PresetAnchor, PresetLengthMode, PresetRhythmMode } from '../presets/schema';

interface ReviewPresetModalProps {
  open: boolean;
  initialPreset: Preset | null;
  isNewReference?: boolean;
  onSave: (preset: Preset, keepReferenceCopy: boolean) => Promise<void>;
  onCancel: () => void;
}

const ANCHORS: PresetAnchor[] = ['center', 'top', 'bottom', 'left', 'right'];
const LENGTH_MODES: Array<{ value: PresetLengthMode; label: string }> = [
  { value: 'exact', label: 'Exact' },
  { value: 'max', label: 'Max' },
  { value: 'keep', label: 'Keep' },
];
const RHYTHM_MODES: Array<{ value: PresetRhythmMode; label: string }> = [
  { value: 'none', label: 'None' },
  { value: 'even', label: 'Even' },
  { value: 'pattern', label: 'Pattern' },
];

export function ReviewPresetModal({
  open,
  initialPreset,
  isNewReference = false,
  onSave,
  onCancel,
}: ReviewPresetModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [aspect, setAspect] = useState('9:16');
  const [anchor, setAnchor] = useState<PresetAnchor>('center');
  const [lengthMode, setLengthMode] = useState<PresetLengthMode>('max');
  const [seconds, setSeconds] = useState('15');
  const [rhythmMode, setRhythmMode] = useState<PresetRhythmMode>('none');
  const [shotsText, setShotsText] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [keepCopy, setKeepCopy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !initialPreset) return;
    setName(initialPreset.name);
    setDescription(initialPreset.description);
    setAspect(initialPreset.crop.aspect);
    setAnchor(initialPreset.crop.anchor);
    setLengthMode(initialPreset.length.mode);
    setSeconds(String(initialPreset.length.seconds));
    setRhythmMode(initialPreset.rhythm.mode);
    setShotsText(initialPreset.rhythm.shotLengths.join(', '));
    setTagsText(initialPreset.tags.join(', '));
    setKeepCopy(false);
    setError(null);
  }, [open, initialPreset]);

  if (!open || !initialPreset) return null;

  const parsedShots = shotsText
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n > 0);
  const maxShot = Math.max(...parsedShots, 1);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Preset name is required.');
      return;
    }
    const secVal = Number(seconds);
    if (!Number.isFinite(secVal) || secVal < 0) {
      setError('Length seconds must be >= 0.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const updated: Preset = {
        ...initialPreset,
        name: name.trim(),
        description: description.trim(),
        crop: {
          aspect: aspect.trim() || 'free',
          anchor,
        },
        length: {
          mode: lengthMode,
          seconds: lengthMode === 'keep' ? 0 : secVal,
        },
        rhythm: {
          mode: rhythmMode,
          shotLengths: rhythmMode === 'none' ? [] : parsedShots,
        },
        tags: tagsText
          .split(',')
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean),
      };
      await onSave(updated, keepCopy);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save preset.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[9990] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <form
        onSubmit={handleSubmit}
        data-edit-id="review-preset-modal"
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-indigo-400" />
            <h3 className="text-sm font-semibold text-zinc-100">
              {isNewReference ? 'Review Detected Preset' : 'Edit Preset'}
            </h3>
          </div>
          <button
            type="button"
            data-edit-id="review-preset-cancel"
            onClick={onCancel}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-5 text-xs">
          {error && (
            <div className="rounded-lg border border-red-500/40 bg-red-950/60 px-3 py-2 text-red-200">
              {error}
            </div>
          )}

          <div>
            <label className="mb-1 block text-zinc-400">Name</label>
            <input
              type="text"
              data-edit-id="review-preset-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-zinc-400">Description</label>
            <input
              type="text"
              data-edit-id="review-preset-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short summary..."
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-zinc-400">Aspect ratio</label>
              <input
                type="text"
                data-edit-id="review-preset-aspect"
                value={aspect}
                onChange={(e) => setAspect(e.target.value)}
                placeholder="9:16, 1:1, 4:5, 16:9, free"
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-zinc-400">Crop anchor</label>
              <select
                data-edit-id="review-preset-anchor"
                value={anchor}
                onChange={(e) => setAnchor(e.target.value as PresetAnchor)}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
              >
                {ANCHORS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-zinc-400">Length mode</label>
              <select
                data-edit-id="review-preset-length-mode"
                value={lengthMode}
                onChange={(e) => setLengthMode(e.target.value as PresetLengthMode)}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
              >
                {LENGTH_MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-zinc-400">Length (seconds)</label>
              <input
                type="number"
                step="0.1"
                min="0"
                disabled={lengthMode === 'keep'}
                data-edit-id="review-preset-seconds"
                value={lengthMode === 'keep' ? '0' : seconds}
                onChange={(e) => setSeconds(e.target.value)}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none disabled:opacity-40"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-zinc-400">Cut rhythm mode</label>
            <div className="grid grid-cols-3 gap-2">
              {RHYTHM_MODES.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  data-edit-id={`review-preset-rhythm-${m.value}`}
                  onClick={() => setRhythmMode(m.value)}
                  className={`rounded-lg border py-1.5 font-medium transition ${
                    rhythmMode === m.value
                      ? 'border-indigo-500 bg-indigo-600/30 text-indigo-100'
                      : 'border-zinc-700 bg-zinc-800/70 text-zinc-300 hover:bg-zinc-700'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {rhythmMode !== 'none' && (
            <div>
              <label className="mb-1 block text-zinc-400">
                Shot lengths in seconds (comma-separated)
              </label>
              <input
                type="text"
                data-edit-id="review-preset-shots"
                value={shotsText}
                onChange={(e) => setShotsText(e.target.value)}
                placeholder="1.2, 0.8, 2.0, 1.5"
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
              />
              {parsedShots.length > 0 && (
                <div className="mt-2 flex h-7 items-end gap-1 rounded-lg border border-zinc-800 bg-zinc-950 p-1.5">
                  {parsedShots.slice(0, 30).map((len, i) => (
                    <div
                      key={`${i}-${len}`}
                      style={{
                        height: `${Math.max(20, Math.round((len / maxShot) * 100))}%`,
                        flexGrow: Math.max(0.4, len),
                      }}
                      title={`Shot #${i + 1}: ${len}s`}
                      className="rounded-sm bg-indigo-500/80"
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          <div>
            <label className="mb-1 block text-zinc-400">Tags (comma-separated)</label>
            <input
              type="text"
              data-edit-id="review-preset-tags"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="reels, fast, podcast"
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {isNewReference && initialPreset.reference.videoPath && (
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-zinc-300">
              <input
                type="checkbox"
                data-edit-id="review-preset-keep-copy"
                checked={keepCopy}
                onChange={(e) => setKeepCopy(e.target.checked)}
                className="rounded border-zinc-600 bg-zinc-900 text-indigo-500"
              />
              <span>Keep a copy of the reference video inside the app</span>
            </label>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-zinc-800 px-5 py-3">
          <button
            type="button"
            data-edit-id="review-preset-cancel-btn"
            onClick={onCancel}
            className="rounded-lg border border-zinc-700 bg-zinc-800 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            data-edit-id="review-preset-save"
            className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </div>
  );
}

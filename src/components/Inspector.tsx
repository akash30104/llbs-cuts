import { useEffect, useState } from 'react';
import { AudioLines, Crop, Hammer, MessageSquare, RotateCcw, SlidersHorizontal, Sparkles } from 'lucide-react';
import { editEngine, getTrimRange } from '../editEngine';
import { type AspectRatioOption, useEditorStore } from '../store/useEditorStore';
import { formatTime, parseTime } from '../utils/time';
import { AudioExtractPanel } from './AudioExtractPanel';
import { ChatPanel } from './ChatPanel';
import { PresetsPanel } from './PresetsPanel';
import { SwarmRebuildPanel } from './SwarmRebuildPanel';

interface InspectorProps {
  disabled?: boolean;
}

const ASPECT_OPTIONS: Array<{ value: AspectRatioOption; label: string }> = [
  { value: 'free', label: 'Free' },
  { value: '9:16', label: '9:16' },
  { value: '1:1', label: '1:1' },
  { value: '4:5', label: '4:5' },
  { value: '16:9', label: '16:9' },
];

export function Inspector({ disabled = false }: InspectorProps) {
  const project = useEditorStore((s) => s.project);
  const cropAspect = useEditorStore((s) => s.cropAspect);
  const inspectorTab = useEditorStore((s) => s.inspectorTab);
  const setInspectorTab = useEditorStore((s) => s.setInspectorTab);
  const setToast = useEditorStore((s) => s.setToast);

  const hasVideo = Boolean(project.sourcePath);
  const { start, end } = getTrimRange(project);

  const [startDraft, setStartDraft] = useState(formatTime(start));
  const [endDraft, setEndDraft] = useState(formatTime(end));
  const [editingTime, setEditingTime] = useState<'start' | 'end' | null>(null);

  const effectiveCrop = project.crop ?? {
    x: 0,
    y: 0,
    width: project.width,
    height: project.height,
  };

  const [cropDraft, setCropDraft] = useState({
    x: String(effectiveCrop.x),
    y: String(effectiveCrop.y),
    width: String(effectiveCrop.width),
    height: String(effectiveCrop.height),
  });
  const [editingCropField, setEditingCropField] = useState<keyof typeof cropDraft | null>(null);

  useEffect(() => {
    if (editingTime !== 'start') {
      setStartDraft(hasVideo ? formatTime(start) : '00:00.000');
    }
  }, [start, hasVideo, editingTime]);

  useEffect(() => {
    if (editingTime !== 'end') {
      setEndDraft(hasVideo ? formatTime(end) : '00:00.000');
    }
  }, [end, hasVideo, editingTime]);

  useEffect(() => {
    if (!editingCropField) {
      setCropDraft({
        x: String(effectiveCrop.x),
        y: String(effectiveCrop.y),
        width: String(effectiveCrop.width),
        height: String(effectiveCrop.height),
      });
    }
  }, [effectiveCrop.x, effectiveCrop.y, effectiveCrop.width, effectiveCrop.height, editingCropField]);

  const commitStart = () => {
    setEditingTime(null);
    if (!hasVideo) return;
    const parsed = parseTime(startDraft);
    if (parsed === null) {
      setStartDraft(formatTime(start));
      setToast({ type: 'error', text: 'Invalid start time format. Use mm:ss.ms (e.g. 00:05.000).' });
      return;
    }
    try {
      editEngine.setTrim(parsed, end);
    } catch (err) {
      setStartDraft(formatTime(start));
      setToast({ type: 'error', text: err instanceof Error ? err.message : 'Invalid start time.' });
    }
  };

  const commitEnd = () => {
    setEditingTime(null);
    if (!hasVideo) return;
    const parsed = parseTime(endDraft);
    if (parsed === null) {
      setEndDraft(formatTime(end));
      setToast({ type: 'error', text: 'Invalid end time format. Use mm:ss.ms (e.g. 00:12.000).' });
      return;
    }
    try {
      editEngine.setTrim(start, parsed);
    } catch (err) {
      setEndDraft(formatTime(end));
      setToast({ type: 'error', text: err instanceof Error ? err.message : 'Invalid end time.' });
    }
  };

  const commitCropField = (field: keyof typeof cropDraft) => {
    setEditingCropField(null);
    if (!hasVideo) return;
    const val = Number(cropDraft[field]);
    if (!Number.isFinite(val)) {
      setCropDraft({
        x: String(effectiveCrop.x),
        y: String(effectiveCrop.y),
        width: String(effectiveCrop.width),
        height: String(effectiveCrop.height),
      });
      return;
    }
    try {
      editEngine.setCrop({
        ...effectiveCrop,
        [field]: val,
      });
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Invalid crop dimensions.',
      });
    }
  };

  return (
    <aside
      className={`flex shrink-0 flex-col border-l border-zinc-800 bg-zinc-900/60 transition-[width] duration-150 ${
        inspectorTab === 'audio' ? 'w-96' : 'w-80'
      }`}
    >
      {/* Tab switcher */}
      <div className="grid grid-cols-5 gap-1 border-b border-zinc-800 p-2">
        <button
          type="button"
          data-edit-id="edit-tab"
          onClick={() => setInspectorTab('edit')}
          className={`flex items-center justify-center gap-1 rounded-lg py-2 text-[11px] font-medium transition ${
            inspectorTab === 'edit'
              ? 'bg-zinc-800 text-zinc-100 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <SlidersHorizontal className="h-3 w-3" />
          <span>Edit</span>
        </button>

        <button
          type="button"
          data-edit-id="presets-tab"
          onClick={() => setInspectorTab('presets')}
          className={`flex items-center justify-center gap-1 rounded-lg py-2 text-[11px] font-medium transition ${
            inspectorTab === 'presets'
              ? 'bg-zinc-800 text-zinc-100 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Sparkles className="h-3 w-3 text-indigo-400" />
          <span>Presets</span>
        </button>

        <button
          type="button"
          data-edit-id="audio-tab"
          onClick={() => setInspectorTab('audio')}
          className={`flex items-center justify-center gap-1 rounded-lg py-2 text-[11px] font-medium transition ${
            inspectorTab === 'audio'
              ? 'bg-zinc-800 text-zinc-100 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
          title="Video to Audio Extract"
        >
          <AudioLines className="h-3 w-3 text-sky-400" />
          <span>Audio</span>
        </button>

        <button
          type="button"
          data-edit-id="chat-tab"
          onClick={() => setInspectorTab('chat')}
          className={`flex items-center justify-center gap-1 rounded-lg py-2 text-[11px] font-medium transition ${
            inspectorTab === 'chat'
              ? 'bg-zinc-800 text-zinc-100 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <MessageSquare className="h-3 w-3 text-emerald-400" />
          <span>Chat</span>
        </button>

        <button
          type="button"
          data-edit-id="swarm-tab"
          onClick={() => setInspectorTab('swarm')}
          className={`flex items-center justify-center gap-1 rounded-lg py-2 text-[11px] font-medium transition ${
            inspectorTab === 'swarm'
              ? 'bg-zinc-800 text-zinc-100 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
          title="Swarm Rebuild — AI Self-Edit & Rebuild"
        >
          <Hammer className="h-3 w-3 text-amber-400" />
          <span>Swarm</span>
        </button>
      </div>

      {inspectorTab === 'swarm' ? (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-3">
          <SwarmRebuildPanel disabled={disabled} />
        </div>
      ) : inspectorTab === 'audio' ? (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-3">
          <AudioExtractPanel disabled={disabled} />
        </div>
      ) : inspectorTab === 'chat' ? (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-3">
          <ChatPanel disabled={disabled} />
        </div>
      ) : inspectorTab === 'presets' ? (
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden p-4">
          <PresetsPanel disabled={disabled} />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
          {/* Trim Section */}
          <div>
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Trim Range
            </h2>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Start</label>
                <input
                  type="text"
                  data-edit-id="start-input"
                  disabled={disabled || !hasVideo}
                  value={startDraft}
                  onFocus={() => setEditingTime('start')}
                  onChange={(e) => setStartDraft(e.target.value)}
                  onBlur={commitStart}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                    else if (e.key === 'Escape') {
                      setStartDraft(formatTime(start));
                      setEditingTime(null);
                      e.currentTarget.blur();
                    }
                  }}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-2 font-mono text-sm text-zinc-100 focus:border-indigo-500 focus:outline-none disabled:opacity-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">End</label>
                <input
                  type="text"
                  data-edit-id="end-input"
                  disabled={disabled || !hasVideo}
                  value={endDraft}
                  onFocus={() => setEditingTime('end')}
                  onChange={(e) => setEndDraft(e.target.value)}
                  onBlur={commitEnd}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                    else if (e.key === 'Escape') {
                      setEndDraft(formatTime(end));
                      setEditingTime(null);
                      e.currentTarget.blur();
                    }
                  }}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-2 font-mono text-sm text-zinc-100 focus:border-indigo-500 focus:outline-none disabled:opacity-50"
                />
              </div>
            </div>
            <button
              type="button"
              data-edit-id="reset-trim-button"
              disabled={disabled || !hasVideo}
              onClick={() => editEngine.resetTrim()}
              className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/80 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700 disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset trim</span>
            </button>
          </div>

          {/* Crop Section */}
          <div className="border-t border-zinc-800 pt-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                <Crop className="h-3.5 w-3.5" />
                <span>Crop</span>
              </h2>
              {project.crop && (
                <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-medium text-indigo-300">
                  Active
                </span>
              )}
            </div>

            <div className="mb-3 grid grid-cols-5 gap-1.5">
              {ASPECT_OPTIONS.map((opt) => {
                const active = cropAspect === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    data-edit-id={`aspect-${opt.value}`}
                    disabled={disabled || !hasVideo}
                    onClick={() => editEngine.setCropAspect(opt.value)}
                    className={`rounded-md border py-1.5 text-xs font-medium transition disabled:opacity-40 ${
                      active
                        ? 'border-indigo-500 bg-indigo-600/30 text-indigo-100'
                        : 'border-zinc-700 bg-zinc-800/70 text-zinc-300 hover:bg-zinc-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  { key: 'x', label: 'X', editId: 'crop-x-input' },
                  { key: 'y', label: 'Y', editId: 'crop-y-input' },
                  { key: 'width', label: 'Width', editId: 'crop-width-input' },
                  { key: 'height', label: 'Height', editId: 'crop-height-input' },
                ] as const
              ).map((f) => (
                <div key={f.key}>
                  <label className="mb-1 block text-xs text-zinc-400">{f.label}</label>
                  <input
                    type="number"
                    data-edit-id={f.editId}
                    disabled={disabled || !hasVideo}
                    value={hasVideo ? cropDraft[f.key] : '0'}
                    onFocus={() => setEditingCropField(f.key)}
                    onChange={(e) => setCropDraft((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    onBlur={() => commitCropField(f.key)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur();
                    }}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-2 font-mono text-sm text-zinc-100 focus:border-indigo-500 focus:outline-none disabled:opacity-50"
                  />
                </div>
              ))}
            </div>

            <button
              type="button"
              data-edit-id="reset-crop-button"
              disabled={disabled || !hasVideo}
              onClick={() => editEngine.resetCrop()}
              className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/80 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700 disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset crop</span>
            </button>
          </div>

          {hasVideo && (
            <div className="border-t border-zinc-800 pt-4 space-y-3">
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Text (Click Video to Edit)
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => useEditorStore.getState().addTextOverlay('title')}
                    className="rounded border border-zinc-700 bg-zinc-800/80 py-1 text-[11px] text-amber-300 hover:bg-zinc-700 disabled:opacity-40"
                  >
                    + Title
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => useEditorStore.getState().addTextOverlay('emphasis')}
                    className="rounded border border-zinc-700 bg-zinc-800/80 py-1 text-[11px] text-orange-300 hover:bg-zinc-700 disabled:opacity-40"
                  >
                    + Emphasis
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => useEditorStore.getState().addTextOverlay('lower-third')}
                    className="rounded border border-zinc-700 bg-zinc-800/80 py-1 text-[11px] text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
                  >
                    + Caption
                  </button>
                </div>
              </div>

              {useEditorStore.getState().colorGrade && (
                <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-2.5 text-xs">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="font-medium text-zinc-200">
                      Color: {useEditorStore.getState().colorGrade?.label}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        useEditorStore
                          .getState()
                          .setBeforeColorPreview(!useEditorStore.getState().beforeColorPreview)
                      }
                      className="rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-200 hover:bg-zinc-700"
                    >
                      {useEditorStore.getState().beforeColorPreview ? 'After' : 'Before'}
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-zinc-400">Strength</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={useEditorStore.getState().colorGrade?.strength ?? 100}
                      onChange={(e) => {
                        const g = useEditorStore.getState().colorGrade;
                        if (g) {
                          useEditorStore
                            .getState()
                            .setColorGrade({ ...g, strength: Number(e.target.value) });
                        }
                      }}
                      className="flex-1 accent-indigo-500"
                    />
                    <span className="w-8 text-right font-mono text-[10px] text-zinc-300">
                      {useEditorStore.getState().colorGrade?.strength ?? 100}%
                    </span>
                  </div>
                </div>
              )}

              <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3 text-xs text-zinc-400">
                <div className="flex justify-between py-0.5">
                  <span>Resolution</span>
                  <span className="font-mono text-zinc-200">
                    {project.width} × {project.height}
                  </span>
                </div>
                <div className="flex justify-between py-0.5">
                  <span>Frame rate</span>
                  <span className="font-mono text-zinc-200">{project.fps} fps</span>
                </div>
                <div className="flex justify-between py-0.5">
                  <span>Duration</span>
                  <span className="font-mono text-zinc-200">{formatTime(project.duration)}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}

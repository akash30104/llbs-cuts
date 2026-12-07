import { useEffect, useRef, useState } from 'react';
import { Trash2, Volume2, VolumeX, X } from 'lucide-react';
import {
  captureSnapshot,
  editEngine,
  getTrimRange,
  MIN_CLIP_DURATION,
  pushHistorySnapshot,
} from '../editEngine';
import { useEditorStore } from '../store/useEditorStore';
import { formatTime, roundTime } from '../utils/time';
import { ContextMenu } from './ContextMenu';

interface TimelineProps {
  disabled?: boolean;
}

export function Timeline({ disabled = false }: TimelineProps) {
  const project = useEditorStore((s) => s.project);
  const playhead = useEditorStore((s) => s.playhead);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const setPlayhead = useEditorStore((s) => s.setPlayhead);
  const setIsPlaying = useEditorStore((s) => s.setIsPlaying);
  const setSelectedClipId = useEditorStore((s) => s.setSelectedClipId);
  const setToast = useEditorStore((s) => s.setToast);
  const includeBgm = useEditorStore((s) => s.reelOptions.includeBgm);
  const sfxTimes = useEditorStore((s) => s.sfxTimes);
  const editorAudioTracks = useEditorStore((s) => s.editorAudioTracks);
  const updateEditorAudioTrack = useEditorStore((s) => s.updateEditorAudioTrack);
  const removeEditorAudioTrack = useEditorStore((s) => s.removeEditorAudioTrack);
  const requestExtractAudioForSource = useEditorStore((s) => s.requestExtractAudioForSource);

  const trackRef = useRef<HTMLDivElement>(null);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [ctxMenu, setCtxMenu] = useState<{
    x: number;
    y: number;
    clipRange?: { start: number; end: number };
  } | null>(null);

  const hasVideo = Boolean(project.sourcePath) && project.duration > 0;
  const duration = project.duration || 1;
  const { start: trimStart, end: trimEnd } = getTrimRange(project);

  // Background cancellable timeline thumbnail generation
  useEffect(() => {
    setThumbs([]);
    if (!project.sourcePath || project.duration <= 0 || !window.videoEditorAPI?.generateThumbnails) {
      return;
    }
    let cancelled = false;
    window.videoEditorAPI
      .generateThumbnails(project.sourcePath, project.duration)
      .then((files) => {
        if (!cancelled) setThumbs(files);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      window.videoEditorAPI?.cancelThumbnails?.().catch(() => {});
    };
  }, [project.sourcePath, project.duration]);

  const timeFromClientX = (clientX: number): number => {
    const el = trackRef.current;
    if (!el || !hasVideo) return 0;
    const rect = el.getBoundingClientRect();
    const ratio = Math.min(Math.max((clientX - rect.left) / Math.max(rect.width, 1), 0), 1);
    return roundTime(ratio * duration);
  };

  const startTrackDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || !hasVideo) return;
    if ((e.target as HTMLElement).closest('[data-handle]')) return;
    e.preventDefault();
    setIsPlaying(false);
    setPlayhead(timeFromClientX(e.clientX));

    let pendingRaf = 0;
    let latestX = e.clientX;
    const onMove = (ev: PointerEvent) => {
      latestX = ev.clientX;
      if (pendingRaf) return;
      pendingRaf = requestAnimationFrame(() => {
        pendingRaf = 0;
        setPlayhead(timeFromClientX(latestX));
      });
    };
    const onUp = () => {
      if (pendingRaf) cancelAnimationFrame(pendingRaf);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startHandleDrag = (which: 'start' | 'end', e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || !hasVideo) return;
    e.stopPropagation();
    e.preventDefault();
    setIsPlaying(false);
    const snapshot = captureSnapshot();

    let pendingRaf = 0;
    let latestX = e.clientX;

    const applyAtX = (clientX: number) => {
      const t = timeFromClientX(clientX);
      const current = useEditorStore.getState().project;
      const range = getTrimRange(current);

      if (which === 'start') {
        const maxStart =
          current.clips.length > 1
            ? roundTime(current.clips[0].end - MIN_CLIP_DURATION)
            : roundTime(range.end - MIN_CLIP_DURATION);
        const clamped = Math.min(Math.max(t, 0), maxStart);
        try {
          editEngine.setTrim(clamped, range.end, { recordHistory: false });
        } catch {
          // Ignore intermediate invalid values during drag
        }
      } else {
        const minEnd =
          current.clips.length > 1
            ? roundTime(current.clips[current.clips.length - 1].start + MIN_CLIP_DURATION)
            : roundTime(range.start + MIN_CLIP_DURATION);
        const clamped = Math.max(Math.min(t, current.duration), minEnd);
        try {
          editEngine.setTrim(range.start, clamped, { recordHistory: false });
        } catch {
          // Ignore intermediate invalid values during drag
        }
      }
    };

    const onMove = (ev: PointerEvent) => {
      latestX = ev.clientX;
      if (pendingRaf) return;
      pendingRaf = requestAnimationFrame(() => {
        pendingRaf = 0;
        applyAtX(latestX);
      });
    };

    const onUp = () => {
      if (pendingRaf) {
        cancelAnimationFrame(pendingRaf);
        applyAtX(latestX);
      }
      pushHistorySnapshot(snapshot);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleDeleteClip = (clipId: string) => {
    if (disabled) return;
    try {
      editEngine.deleteClip(clipId);
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Cannot delete clip.',
      });
    }
  };

  const pct = (t: number) => `${(Math.min(Math.max(t / duration, 0), 1) * 100).toFixed(4)}%`;

  const selectedClip = project.clips.find((c) => c.id === selectedClipId) ?? project.clips[0] ?? null;

  return (
    <div className="border-t border-zinc-800 bg-zinc-900/90 px-4 py-3">
      <div className="mb-2 flex items-center justify-between text-xs text-zinc-400">
        <div className="flex items-center gap-3">
          <span>Timeline</span>
          {hasVideo && (
            <span className="font-mono text-[11px] text-zinc-500">
              {project.clips.length} {project.clips.length === 1 ? 'clip' : 'clips'} · Selected:{' '}
              {formatTime(trimStart)} → {formatTime(trimEnd)}
            </span>
          )}
        </div>

        <button
          type="button"
          data-edit-id="delete-clip-button"
          aria-label="Delete selected clip"
          disabled={disabled || !hasVideo || project.clips.length <= 1 || !selectedClip}
          onClick={() => selectedClip && handleDeleteClip(selectedClip.id)}
          className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200 transition hover:border-red-500/50 hover:bg-red-950/60 hover:text-red-200 disabled:cursor-not-allowed disabled:opacity-40"
          title="Delete selected clip"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>Delete clip</span>
        </button>
      </div>

      <div
        ref={trackRef}
        data-edit-id="timeline-track"
        role="slider"
        aria-label="Video timeline"
        aria-valuemin={0}
        aria-valuemax={duration}
        aria-valuenow={playhead}
        tabIndex={0}
        onPointerDown={startTrackDrag}
        onContextMenu={(e) => {
          if (!hasVideo || !project.sourcePath) return;
          e.preventDefault();
          setCtxMenu({ x: e.clientX, y: e.clientY });
        }}
        className="relative h-14 w-full cursor-pointer select-none overflow-visible rounded-lg border border-zinc-800 bg-zinc-950"
      >
        {/* Background thumbnail strip */}
        {hasVideo && thumbs.length > 0 && (
          <div className="pointer-events-none absolute inset-0 flex overflow-hidden rounded-lg opacity-35">
            {thumbs.map((thumbPath) => (
              <img
                key={thumbPath}
                src={`media://video/stream?path=${encodeURIComponent(thumbPath)}`}
                alt=""
                className="h-full flex-1 object-cover"
              />
            ))}
          </div>
        )}

        {/* Dimmed outside areas */}
        {hasVideo && (
          <>
            <div
              className="pointer-events-none absolute inset-y-0 left-0 rounded-l-lg bg-black/65"
              style={{ width: pct(trimStart) }}
            />
            <div
              className="pointer-events-none absolute inset-y-0 right-0 rounded-r-lg bg-black/65"
              style={{ left: pct(trimEnd) }}
            />
          </>
        )}

        {/* Clip segments */}
        {hasVideo &&
          project.clips.map((clip, index) => {
            const leftPct = (clip.start / duration) * 100;
            const widthPct = ((clip.end - clip.start) / duration) * 100;
            const isSelected = selectedClip?.id === clip.id;
            return (
              <div
                key={clip.id}
                data-edit-id={`clip-${clip.id}`}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!disabled) setSelectedClipId(clip.id);
                }}
                onContextMenu={(e) => {
                  if (!hasVideo || !project.sourcePath) return;
                  e.preventDefault();
                  e.stopPropagation();
                  if (!disabled) setSelectedClipId(clip.id);
                  setCtxMenu({
                    x: e.clientX,
                    y: e.clientY,
                    clipRange: { start: clip.start, end: clip.end },
                  });
                }}
                style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                className={`group absolute inset-y-1 flex items-center justify-between overflow-hidden rounded border px-2 transition ${
                  isSelected
                    ? 'border-indigo-400 bg-indigo-500/25 text-indigo-100'
                    : 'border-indigo-500/40 bg-indigo-500/15 text-zinc-200 hover:bg-indigo-500/20'
                }`}
              >
                <span className="truncate font-mono text-[11px] font-medium">
                  #{index + 1} ({(clip.end - clip.start).toFixed(1)}s)
                </span>
                {project.clips.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Delete clip ${index + 1}`}
                    data-edit-id={`delete-clip-${clip.id}`}
                    disabled={disabled}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteClip(clip.id);
                    }}
                    className="ml-1 hidden rounded p-0.5 text-zinc-300 hover:bg-red-500/30 hover:text-red-200 group-hover:inline-flex"
                    title="Delete this clip"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}

        {/* Start Trim Handle */}
        {hasVideo && (
          <div
            data-handle="start"
            data-edit-id="start-handle"
            aria-label="Trim start handle"
            onPointerDown={(e) => startHandleDrag('start', e)}
            style={{ left: pct(trimStart) }}
            className="absolute inset-y-0 z-10 w-3 -translate-x-1/2 cursor-ew-resize"
            title={`Start: ${formatTime(trimStart)}`}
          >
            <div className="mx-auto h-full w-1.5 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.6)]" />
          </div>
        )}

        {/* End Trim Handle */}
        {hasVideo && (
          <div
            data-handle="end"
            data-edit-id="end-handle"
            aria-label="Trim end handle"
            onPointerDown={(e) => startHandleDrag('end', e)}
            style={{ left: pct(trimEnd) }}
            className="absolute inset-y-0 z-10 w-3 -translate-x-1/2 cursor-ew-resize"
            title={`End: ${formatTime(trimEnd)}`}
          >
            <div className="mx-auto h-full w-1.5 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.6)]" />
          </div>
        )}

        {/* Playhead */}
        {hasVideo && (
          <div
            data-edit-id="playhead"
            style={{ left: pct(playhead) }}
            className="pointer-events-none absolute -top-1 bottom-0 z-20 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_6px_rgba(255,255,255,0.8)]"
          >
            <div className="mx-auto -mt-1 h-2.5 w-2.5 -translate-x-[4px] rotate-45 bg-white" />
          </div>
        )}
      </div>

      {/* Audio Timeline */}
      {hasVideo && (
        <div
          data-edit-id="audio-timeline"
          className="mt-1.5 space-y-1 rounded-md border border-zinc-800/80 bg-zinc-950/70 px-2 py-1.5"
        >
          <div className="flex items-center gap-2 text-[10px]">
            <span className="w-12 shrink-0 font-medium text-emerald-300">Voice</span>
            <div className="relative h-2.5 flex-1 overflow-hidden rounded bg-zinc-900">
              {project.clips.map((clip) => (
                <div
                  key={`v-${clip.id}`}
                  style={{
                    left: `${(clip.start / duration) * 100}%`,
                    width: `${((clip.end - clip.start) / duration) * 100}%`,
                  }}
                  className="absolute inset-y-0 rounded bg-emerald-500/45"
                />
              ))}
            </div>
          </div>
          <div className="flex items-center gap-2 text-[10px]">
            <span className="w-12 shrink-0 font-medium text-sky-300">Music</span>
            <div className="relative h-2 flex-1 overflow-hidden rounded bg-zinc-900">
              {includeBgm ? (
                <div className="h-full w-full rounded bg-sky-500/35" title="Auto-ducked -18 dB under speech" />
              ) : (
                <span className="px-1 text-[9px] text-zinc-500">Muted</span>
              )}
            </div>
          </div>
          {sfxTimes.length > 0 && (
            <div className="flex items-center gap-2 text-[10px]">
              <span className="w-12 shrink-0 font-medium text-amber-300">SFX</span>
              <div className="relative h-2 flex-1 rounded bg-zinc-900">
                {sfxTimes.map((t, i) => (
                  <div
                    key={`sfx-${i}`}
                    style={{ left: `${Math.min(99, (t / duration) * 100)}%` }}
                    className="absolute inset-y-0 w-1 rounded bg-amber-400"
                    title={`SFX @ ${t.toFixed(2)}s`}
                  />
                ))}
              </div>
            </div>
          )}
          {editorAudioTracks.map((tr) => {
            const leftPct = Math.min(98, Math.max(0, (tr.startTime / duration) * 100));
            const widthPct = Math.min(
              100 - leftPct,
              Math.max(4, ((tr.duration || duration) / duration) * 100)
            );
            return (
              <div
                key={tr.id}
                data-edit-id={`editor-audio-track-${tr.id}`}
                className="flex items-center gap-2 text-[10px]"
              >
                <span className="w-12 shrink-0 truncate font-medium text-violet-300" title={tr.fileName}>
                  {tr.role === 'sfx' ? 'SFX' : tr.role === 'cleaned-dialogue' ? 'Clean' : 'Audio'}
                </span>
                <div className="relative h-4 flex-1 overflow-hidden rounded bg-zinc-900">
                  <div
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    className={`absolute inset-y-0 flex items-center justify-between gap-1 rounded px-1.5 ${
                      tr.muted
                        ? 'border border-zinc-700 bg-zinc-800/70 text-zinc-500'
                        : 'border border-violet-500/40 bg-violet-500/30 text-violet-100'
                    }`}
                  >
                    <span className="truncate text-[9px] font-medium">{tr.fileName}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => updateEditorAudioTrack(tr.id, { muted: !tr.muted })}
                  title={tr.muted ? 'Unmute track' : 'Mute track'}
                  className="rounded p-0.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                >
                  {tr.muted ? <VolumeX className="h-3 w-3 text-red-400" /> : <Volume2 className="h-3 w-3 text-violet-300" />}
                </button>
                <button
                  type="button"
                  onClick={() => removeEditorAudioTrack(tr.id)}
                  title="Remove audio track"
                  className="rounded p-0.5 text-zinc-500 hover:bg-red-950 hover:text-red-300"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {ctxMenu && project.sourcePath && (
        <ContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          onClose={() => setCtxMenu(null)}
          items={[
            ...(ctxMenu.clipRange
              ? [
                  {
                    id: 'extract-audio-clip',
                    label: `Extract audio (${formatTime(ctxMenu.clipRange.start)}–${formatTime(ctxMenu.clipRange.end)})`,
                    onClick: () => {
                      const baseName =
                        project.sourcePath?.split(/[\\/]/).pop() || 'Timeline Video';
                      requestExtractAudioForSource({
                        kind: 'timeline',
                        source: project.sourcePath!,
                        label: `${baseName} (${formatTime(ctxMenu.clipRange!.start)}–${formatTime(ctxMenu.clipRange!.end)})`,
                        clips: [ctxMenu.clipRange!],
                      });
                    },
                  },
                ]
              : [
                  {
                    id: 'extract-audio-cut',
                    label: 'Extract audio (selected cut range)',
                    onClick: () => {
                      const baseName =
                        project.sourcePath?.split(/[\\/]/).pop() || 'Timeline Video';
                      requestExtractAudioForSource({
                        kind: 'timeline',
                        source: project.sourcePath!,
                        label: `${baseName} (Cut range)`,
                        clips: project.clips.map((c) => ({ start: c.start, end: c.end })),
                      });
                    },
                  },
                ]),
            {
              id: 'extract-audio-full',
              label: 'Extract audio (full video)',
              onClick: () => {
                const baseName = project.sourcePath?.split(/[\\/]/).pop() || 'Timeline Video';
                requestExtractAudioForSource({
                  kind: 'file',
                  source: project.sourcePath!,
                  label: baseName,
                });
              },
            },
          ]}
        />
      )}

      <div className="mt-1.5 flex justify-between font-mono text-[10px] text-zinc-500">
        <span>00:00.000</span>
        <span>Shortcuts: Space Play · I Start · O End · S Split · ? Help</span>
        <span>{hasVideo ? formatTime(project.duration) : '00:00.000'}</span>
      </div>
    </div>
  );
}

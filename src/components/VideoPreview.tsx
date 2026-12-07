import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Upload } from 'lucide-react';
import { editEngine, getTrimRange } from '../editEngine';
import { useEditorStore } from '../store/useEditorStore';
import { ContextMenu } from './ContextMenu';

interface VideoPreviewProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  disabled?: boolean;
  children?: React.ReactNode;
}

export function VideoPreview({ videoRef, disabled = false, children }: VideoPreviewProps) {
  const project = useEditorStore((s) => s.project);
  const videoWarnings = useEditorStore((s) => s.videoWarnings);
  const playhead = useEditorStore((s) => s.playhead);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const setPlayhead = useEditorStore((s) => s.setPlayhead);
  const setIsPlaying = useEditorStore((s) => s.setIsPlaying);
  const setAppError = useEditorStore((s) => s.setAppError);
  const colorGrade = useEditorStore((s) => s.colorGrade);
  const beforeColorPreview = useEditorStore((s) => s.beforeColorPreview);
  const textOverlays = useEditorStore((s) => s.textOverlays);
  const updateTextOverlay = useEditorStore((s) => s.updateTextOverlay);
  const removeTextOverlay = useEditorStore((s) => s.removeTextOverlay);
  const editorAudioTracks = useEditorStore((s) => s.editorAudioTracks);
  const requestExtractAudioForSource = useEditorStore((s) => s.requestExtractAudioForSource);

  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [editingOverlayId, setEditingOverlayId] = useState<string | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number } | null>(null);
  const seekingFromStoreRef = useRef(false);
  const audioRefs = useRef<Map<string, HTMLAudioElement>>(new Map());

  const hasCleanedDialogueOverride = editorAudioTracks.some(
    (t) => !t.muted && t.role === 'cleaned-dialogue'
  );

  // Synchronize attached editor audio tracks with video playhead & play/pause
  useEffect(() => {
    const video = videoRef.current;
    if (video) {
      video.muted = hasCleanedDialogueOverride;
    }
    for (const track of editorAudioTracks) {
      const el = audioRefs.current.get(track.id);
      if (!el) continue;
      el.volume = track.muted ? 0 : Math.max(0, Math.min(1, track.volume));
      const relTime = playhead - track.startTime;
      const inWindow = relTime >= 0 && (!track.duration || relTime <= track.duration);
      if (isPlaying && !track.muted && inWindow) {
        if (Math.abs(el.currentTime - relTime) > 0.25) {
          el.currentTime = Math.max(0, relTime);
        }
        if (el.paused) {
          el.play().catch(() => {});
        }
      } else {
        if (!el.paused) el.pause();
        if (inWindow && Math.abs(el.currentTime - relTime) > 0.15) {
          el.currentTime = Math.max(0, relTime);
        }
      }
    }
  }, [editorAudioTracks, isPlaying, playhead, hasCleanedDialogueOverride, videoRef]);

  const previewCssFilter = (() => {
    if (!colorGrade || beforeColorPreview || colorGrade.strength <= 0) return undefined;
    const s = Math.max(0, Math.min(100, colorGrade.strength)) / 100;
    const contrast = 1 + (colorGrade.contrast - 1) * s;
    const saturate = 1 + (colorGrade.saturation - 1) * s;
    const brightness = 1 + colorGrade.brightness * s;
    const sepia = colorGrade.temperature > 0 ? Math.min(0.25, colorGrade.temperature * 0.4 * s) : 0;
    const hue = colorGrade.tint * 20 * s;
    return `contrast(${contrast.toFixed(3)}) saturate(${saturate.toFixed(3)}) brightness(${brightness.toFixed(3)}) sepia(${sepia.toFixed(3)}) hue-rotate(${hue.toFixed(1)}deg)`;
  })();

  const mediaUrl = project.sourcePath
    ? `media://video/stream?path=${encodeURIComponent(project.sourcePath)}`
    : undefined;

  // Sync video element play/pause state with store
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !project.sourcePath) return;

    if (isPlaying) {
      const { start, end } = getTrimRange(project);
      if (video.currentTime < start || video.currentTime >= end - 0.02) {
        video.currentTime = start;
      }
      video.play().catch(() => {
        setIsPlaying(false);
      });
    } else {
      video.pause();
    }
  }, [isPlaying, project.sourcePath, videoRef, setIsPlaying]);

  // Sync external playhead scrubs to the HTML5 video element
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !project.sourcePath) return;
    if (Math.abs(video.currentTime - playhead) > 0.04) {
      seekingFromStoreRef.current = true;
      video.currentTime = playhead;
    }
  }, [playhead, project.sourcePath, videoRef]);

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video || !project.sourcePath) return;

    if (seekingFromStoreRef.current) {
      seekingFromStoreRef.current = false;
      return;
    }

    const current = video.currentTime;
    const { clips } = project;
    if (clips.length === 0) return;

    const lastEnd = clips[clips.length - 1].end;
    if (current >= lastEnd) {
      video.pause();
      video.currentTime = lastEnd;
      setPlayhead(lastEnd);
      setIsPlaying(false);
      return;
    }

    // If inside a deleted gap between clips, jump to the start of the next clip
    const inClip = clips.some((c) => current >= c.start - 0.02 && current <= c.end + 0.02);
    if (!inClip && isPlaying) {
      const nextClip = clips.find((c) => c.start > current);
      if (nextClip) {
        video.currentTime = nextClip.start;
        setPlayhead(nextClip.start);
        return;
      }
    }

    setPlayhead(current);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    if (disabled) return;
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const filePath = window.videoEditorAPI.getPathForFile(file);
    if (!filePath) return;

    try {
      await editEngine.loadVideo(filePath);
    } catch {
      // Toast handled in editEngine
    }
  };

  const handleDropZoneClick = async () => {
    if (disabled || project.sourcePath) return;
    const selected = await window.videoEditorAPI.openVideoDialog();
    if (selected) {
      await editEngine.loadVideo(selected);
    }
  };

  const handleVideoError = async () => {
    setIsPlaying(false);
    if (!project.sourcePath) return;
    const exists = await window.videoEditorAPI?.checkFileExists?.(project.sourcePath).catch(() => true);
    if (exists === false) {
      setAppError({
        title: 'Source Video Missing',
        message: 'The video file was moved or deleted after opening. Please reopen the file.',
      });
    } else {
      setAppError({
        title: 'Video Playback Error',
        message:
          'Unable to decode this video preview in the player. The codec or container may be unsupported or corrupted.',
      });
    }
  };

  return (
    <div
      className="relative flex flex-1 items-center justify-center overflow-hidden bg-zinc-950 p-4"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={() => setIsDraggingFile(false)}
      onDrop={handleDrop}
    >
      {project.sourcePath && videoWarnings.length > 0 && (
        <div
          data-edit-id="video-warnings-banner"
          className="absolute left-4 top-3 z-20 flex max-w-xl items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-950/85 px-3 py-1.5 text-[11px] text-amber-200 shadow-lg"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
          <span>{videoWarnings.join(' · ')}</span>
        </div>
      )}

      {project.sourcePath && mediaUrl ? (
        <div className="relative flex max-h-full max-w-full items-center justify-center">
          <video
            ref={videoRef}
            src={mediaUrl}
            onTimeUpdate={handleTimeUpdate}
            onEnded={() => setIsPlaying(false)}
            onError={() => void handleVideoError()}
            onClick={() => !disabled && setIsPlaying(!isPlaying)}
            onContextMenu={(e) => {
              if (!project.sourcePath) return;
              e.preventDefault();
              setCtxMenu({ x: e.clientX, y: e.clientY });
            }}
            data-edit-id="video-preview"
            style={previewCssFilter ? { filter: previewCssFilter } : undefined}
            className="max-h-[calc(100vh-270px)] max-w-full cursor-pointer rounded bg-black shadow-2xl"
          />
          {textOverlays.length > 0 && (
            <div className="pointer-events-none absolute inset-x-4 inset-y-6 z-10 overflow-hidden">
              {textOverlays.map((ov) => {
                const isEditing = editingOverlayId === ov.id;
                return (
                  <div
                    key={ov.id}
                    style={{ top: `${ov.yPct}%` }}
                    className="pointer-events-auto absolute inset-x-0 flex -translate-y-1/2 items-center justify-center px-3"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {isEditing ? (
                      <input
                        type="text"
                        autoFocus
                        value={ov.text}
                        onChange={(e) => updateTextOverlay(ov.id, e.target.value)}
                        onBlur={() => setEditingOverlayId(null)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === 'Escape') setEditingOverlayId(null);
                        }}
                        className="w-full max-w-[85%] rounded border border-amber-400 bg-black/85 px-2.5 py-1 text-center text-sm font-bold text-white outline-none"
                      />
                    ) : (
                      <div className="group relative inline-flex items-center gap-1 rounded bg-black/55 px-2.5 py-1 shadow-md">
                        <span
                          onClick={() => setEditingOverlayId(ov.id)}
                          title="Click to edit text"
                          style={{ color: ov.color }}
                          className={`cursor-text font-bold tracking-wide drop-shadow-[0_2px_3px_rgba(0,0,0,0.95)] ${
                            ov.kind === 'title'
                              ? 'text-base uppercase'
                              : ov.kind === 'emphasis'
                                ? 'text-sm uppercase'
                                : 'text-xs'
                          }`}
                        >
                          {ov.text}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeTextOverlay(ov.id)}
                          className="ml-1 hidden rounded px-1 text-[10px] text-zinc-300 hover:bg-red-600/80 hover:text-white group-hover:inline-block"
                          title="Remove text"
                        >
                          ×
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {children}
        </div>
      ) : (
        <button
          type="button"
          data-edit-id="drop-zone"
          onClick={handleDropZoneClick}
          className={`flex h-72 w-full max-w-lg flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-8 text-center transition ${
            isDraggingFile
              ? 'border-indigo-400 bg-indigo-500/10 text-indigo-200'
              : 'border-zinc-700 bg-zinc-900/50 text-zinc-400 hover:border-zinc-500 hover:text-zinc-200'
          }`}
        >
          <Upload className="h-10 w-10 text-zinc-400" />
          <div className="text-base font-medium text-zinc-200">
            Drop a video here or click to open
          </div>
          <div className="text-xs text-zinc-500">Supports MP4, MOV, MKV, WebM</div>
        </button>
      )}

      {isDraggingFile && project.sourcePath && (
        <div className="pointer-events-none absolute inset-3 flex items-center justify-center rounded-2xl border-2 border-dashed border-indigo-400 bg-indigo-950/70 text-base font-medium text-indigo-100">
          Drop video to replace current project
        </div>
      )}

      {editorAudioTracks.map((track) => (
        <audio
          key={track.id}
          ref={(el) => {
            if (el) audioRefs.current.set(track.id, el);
            else audioRefs.current.delete(track.id);
          }}
          src={`media://video/stream?path=${encodeURIComponent(track.filePath)}`}
          className="hidden"
        />
      ))}

      {ctxMenu && project.sourcePath && (
        <ContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          onClose={() => setCtxMenu(null)}
          items={[
            {
              id: 'preview-extract-full',
              label: 'Extract audio (full video)',
              onClick: () => {
                const name = project.sourcePath?.split(/[\\/]/).pop() || 'Timeline Video';
                requestExtractAudioForSource({
                  kind: 'file',
                  source: project.sourcePath!,
                  label: name,
                });
              },
            },
            {
              id: 'preview-extract-cut',
              label: 'Extract audio (selected cut range)',
              onClick: () => {
                const name = project.sourcePath?.split(/[\\/]/).pop() || 'Timeline Video';
                requestExtractAudioForSource({
                  kind: 'timeline',
                  source: project.sourcePath!,
                  label: `${name} (Cut range)`,
                  clips: project.clips.map((c) => ({ start: c.start, end: c.end })),
                });
              },
            },
          ]}
        />
      )}
    </div>
  );
}

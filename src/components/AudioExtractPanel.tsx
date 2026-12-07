import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  AudioLines,
  CheckCircle2,
  FileAudio,
  Film,
  FolderOpen,
  FolderPlus,
  Link2,
  Loader2,
  Pause,
  Play,
  Plus,
  Sparkles,
  Subtitles,
  Trash2,
  Upload,
  Volume2,
  Wand2,
  X,
  XCircle,
} from 'lucide-react';
import { getTrimRange } from '../editEngine';
import { useEditorStore } from '../store/useEditorStore';
import { formatTime } from '../utils/time';
import type {
  AudioClipRange,
  AudioExtractItemInput,
  AudioExtractResultItem,
  AudioOutputFormat,
  AudioSampleRateOption,
  AudioToolsStatus,
  ConflictPolicy,
} from '../vite-env';

interface AudioExtractPanelProps {
  disabled?: boolean;
}

interface QueueEntry {
  id: string;
  kind: 'file' | 'url' | 'timeline';
  source: string;
  label: string;
  clips?: AudioClipRange[];
  status: 'queued' | 'downloading' | 'probing' | 'converting' | 'done' | 'error' | 'cancelled';
  percent: number;
  stage: string;
  error?: string;
}

interface ConflictPromptState {
  conflictId: string;
  itemId: string;
  sourceLabel: string;
  existingPath: string;
  renamedPath: string;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function AudioExtractPanel({ disabled = false }: AudioExtractPanelProps) {
  const project = useEditorStore((s) => s.project);
  const playhead = useEditorStore((s) => s.playhead);
  const settings = useEditorStore((s) => s.settings);
  const setSettings = useEditorStore((s) => s.setSettings);
  const setToast = useEditorStore((s) => s.setToast);
  const addEditorAudioTrack = useEditorStore((s) => s.addEditorAudioTrack);
  const audioExtractResults = useEditorStore((s) => s.audioExtractResults);
  const addAudioExtractResult = useEditorStore((s) => s.addAudioExtractResult);
  const extractedTranscripts = useEditorStore((s) => s.extractedTranscripts);
  const setExtractedTranscript = useEditorStore((s) => s.setExtractedTranscript);
  const applyTranscriptAsCaptions = useEditorStore((s) => s.applyTranscriptAsCaptions);
  const pendingRequests = useEditorStore((s) => s.pendingAudioExtractRequests);
  const consumePendingAudioExtractRequests = useEditorStore(
    (s) => s.consumePendingAudioExtractRequests
  );
  const setReelOptions = useEditorStore((s) => s.setReelOptions);

  const savedAudioCfg = settings.audioExtract ?? {
    format: 'wav' as AudioOutputFormat,
    normalizeLoudness: false,
    monoMixdown: false,
    sampleRate: 'original' as AudioSampleRateOption,
    removeNoise: false,
    outputFolder: settings.defaultExportFolder || '',
    conflictPolicy: 'ask' as ConflictPolicy,
    timelineScope: 'full' as 'full' | 'cut',
  };

  const [format, setFormat] = useState<AudioOutputFormat>(savedAudioCfg.format);
  const [normalizeLoudness, setNormalizeLoudness] = useState(savedAudioCfg.normalizeLoudness);
  const [monoMixdown, setMonoMixdown] = useState(savedAudioCfg.monoMixdown);
  const [sampleRate, setSampleRate] = useState<AudioSampleRateOption>(savedAudioCfg.sampleRate);
  const [removeNoise, setRemoveNoise] = useState(savedAudioCfg.removeNoise);
  const [outputFolder, setOutputFolder] = useState(
    savedAudioCfg.outputFolder || settings.defaultExportFolder || ''
  );
  const [conflictPolicy, setConflictPolicy] = useState<ConflictPolicy>(savedAudioCfg.conflictPolicy);
  const [timelineScope, setTimelineScope] = useState<'full' | 'cut'>(savedAudioCfg.timelineScope);

  const [toolsStatus, setToolsStatus] = useState<AudioToolsStatus | null>(null);
  const [linkInput, setLinkInput] = useState('');
  const [queue, setQueue] = useState<QueueEntry[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [conflict, setConflict] = useState<ConflictPromptState | null>(null);
  const [applyToAllConflicts, setApplyToAllConflicts] = useState(false);

  const [playingResultPath, setPlayingResultPath] = useState<string | null>(null);
  const [audioPlayTime, setAudioPlayTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

  const [transcribingPath, setTranscribingPath] = useState<string | null>(null);
  const [cleaningPath, setCleaningPath] = useState<string | null>(null);
  const [expandedTranscriptPath, setExpandedTranscriptPath] = useState<string | null>(null);
  const [transcriptScriptMode, setTranscriptScriptMode] = useState<'tamil' | 'tanglish'>('tamil');

  const isCopyMode = format === 'copy';
  const hasTimelineVideo = Boolean(project.sourcePath && project.duration > 0);
  const trimRange = getTrimRange(project);

  // Sync persisted preferences when settings finish loading on startup
  useEffect(() => {
    const cfg = settings.audioExtract;
    if (!cfg) return;
    setFormat(cfg.format);
    setNormalizeLoudness(cfg.normalizeLoudness);
    setMonoMixdown(cfg.monoMixdown);
    setSampleRate(cfg.sampleRate);
    setRemoveNoise(cfg.removeNoise);
    setConflictPolicy(cfg.conflictPolicy);
    setTimelineScope(cfg.timelineScope);
    if (cfg.outputFolder || settings.defaultExportFolder) {
      setOutputFolder((prev) => cfg.outputFolder || settings.defaultExportFolder || prev);
    }
  }, [settings.audioExtract, settings.defaultExportFolder]);

  const persistAudioPrefs = (patch: Partial<typeof savedAudioCfg>) => {
    const next = {
      format,
      normalizeLoudness,
      monoMixdown,
      sampleRate,
      removeNoise,
      outputFolder,
      conflictPolicy,
      timelineScope,
      ...patch,
    };
    window.videoEditorAPI
      ?.updateSettings?.({ audioExtract: next })
      .then(setSettings)
      .catch(() => {});
  };

  useEffect(() => {
    window.videoEditorAPI?.checkAudioTools?.().then(setToolsStatus).catch(() => {});
  }, []);

  // Consume right-click "Extract audio" requests
  useEffect(() => {
    if (pendingRequests.length === 0) return;
    const reqs = consumePendingAudioExtractRequests();
    if (reqs.length === 0) return;

    setQueue((prev) => {
      const next = [...prev];
      for (const r of reqs) {
        if (r.kind === 'timeline' && r.clips && r.clips.length > 0) {
          setTimelineScope('cut');
        }
        next.push({
          id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind: r.kind,
          source: r.source,
          label: r.label,
          clips: r.clips,
          status: 'queued',
          percent: 0,
          stage: 'Ready',
        });
      }
      return next;
    });
  }, [pendingRequests, consumePendingAudioExtractRequests]);

  // Listen to background worker events
  useEffect(() => {
    const api = window.videoEditorAPI;
    if (!api?.onAudioExtractProgress) return;

    const unsubProg = api.onAudioExtractProgress((p) => {
      setQueue((prev) =>
        prev.map((q) =>
          q.id === p.itemId ? { ...q, status: p.status, percent: p.percent, stage: p.stage } : q
        )
      );
    });
    const unsubDone = api.onAudioExtractDone((res) => {
      addAudioExtractResult(res);
      setQueue((prev) =>
        prev.map((q) =>
          q.id === res.itemId ? { ...q, status: 'done', percent: 100, stage: 'Done' } : q
        )
      );
    });
    const unsubErr = api.onAudioExtractError((err) => {
      setQueue((prev) =>
        prev.map((q) =>
          q.id === err.itemId
            ? {
                ...q,
                status: err.cancelled ? 'cancelled' : 'error',
                stage: err.cancelled ? 'Cancelled' : 'Failed',
                error: err.error,
              }
            : q
        )
      );
    });
    const unsubConf = api.onAudioExtractConflict((c) => {
      setApplyToAllConflicts(false);
      setConflict(c);
    });
    const unsubQueueDone = api.onAudioExtractQueueDone((payload) => {
      setIsRunning(false);
      setConflict(null);
      if (payload.cancelled) {
        setToast({ type: 'info', text: 'Audio extraction cancelled.' });
      }
    });

    return () => {
      unsubProg();
      unsubDone();
      unsubErr();
      unsubConf();
      unsubQueueDone();
    };
  }, [addAudioExtractResult, setToast]);

  // Sync audio preview element
  useEffect(() => {
    const el = audioPlayerRef.current;
    if (!el) return;
    if (!playingResultPath) {
      el.pause();
      return;
    }
    el.src = `media://video/stream?path=${encodeURIComponent(playingResultPath)}`;
    el.play().catch(() => setPlayingResultPath(null));
  }, [playingResultPath]);

  const appendFilePaths = (paths: string[]) => {
    if (paths.length === 0) return;
    const defaultFolderFromSource =
      !outputFolder && paths[0] ? paths[0].replace(/[\\/][^\\/]+$/, '') : outputFolder;
    if (defaultFolderFromSource && defaultFolderFromSource !== outputFolder) {
      setOutputFolder(defaultFolderFromSource);
      persistAudioPrefs({ outputFolder: defaultFolderFromSource });
    }
    setQueue((prev) => {
      const existingKeys = new Set(prev.filter((q) => q.status === 'queued').map((q) => q.source));
      const additions: QueueEntry[] = paths
        .filter((p) => !existingKeys.has(p))
        .map((p) => ({
          id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind: 'file',
          source: p,
          label: p.split(/[\\/]/).pop() || p,
          status: 'queued',
          percent: 0,
          stage: 'Ready',
        }));
      return [...prev, ...additions];
    });
  };

  const handlePickFiles = async () => {
    if (disabled || isRunning) return;
    const picked = await window.videoEditorAPI.pickAudioSourceFiles();
    appendFilePaths(picked);
  };

  const handlePickFolder = async () => {
    if (disabled || isRunning) return;
    const { folderPath, files } = await window.videoEditorAPI.pickAudioSourceFolder();
    if (!folderPath) return;
    if (files.length === 0) {
      setToast({
        type: 'info',
        text: 'No supported videos (mp4, mov, mkv, avi, webm, m4v) found in that folder.',
      });
      return;
    }
    appendFilePaths(files);
    setToast({ type: 'success', text: `Queued ${files.length} video(s) from folder.` });
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (disabled || isRunning) return;
    const fileList = Array.from(e.dataTransfer.files || []);
    const rawPaths = fileList
      .map((f) => window.videoEditorAPI.getPathForFile(f))
      .filter(Boolean);
    if (rawPaths.length === 0) return;

    const scanned = await window.videoEditorAPI.scanAudioSourcePaths(rawPaths);
    appendFilePaths(scanned.files);
    if (scanned.skipped.length > 0) {
      setToast({
        type: 'info',
        text: `Skipped unsupported file(s): ${scanned.skipped.slice(0, 3).join(', ')}`,
      });
    }
  };

  const handleAddLink = () => {
    const raw = linkInput.trim();
    if (!raw) return;
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error();
      }
    } catch {
      setToast({ type: 'error', text: 'Enter a valid http:// or https:// video URL.' });
      return;
    }

    if (toolsStatus && !toolsStatus.ytdlpAvailable) {
      setToast({
        type: 'error',
        text: 'yt-dlp was not detected on PATH. Install yt-dlp to download video links.',
      });
    }

    const shortHost = (() => {
      try {
        const u = new URL(raw);
        return `${u.hostname}${u.pathname.slice(0, 28)}`;
      } catch {
        return raw.slice(0, 40);
      }
    })();

    setQueue((prev) => [
      ...prev,
      {
        id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: 'url',
        source: raw,
        label: shortHost,
        status: 'queued',
        percent: 0,
        stage: 'Ready (Link)',
      },
    ]);
    setLinkInput('');
  };

  const handleAddTimelineVideo = () => {
    if (!project.sourcePath) return;
    const baseName = project.sourcePath.split(/[\\/]/).pop() || 'Timeline Video';
    const clips =
      timelineScope === 'cut'
        ? project.clips.map((c) => ({ start: c.start, end: c.end }))
        : undefined;
    const label =
      timelineScope === 'cut'
        ? `${baseName} (Cut ${formatTime(trimRange.start)}–${formatTime(trimRange.end)})`
        : `${baseName} (Full video)`;

    setQueue((prev) => [
      ...prev,
      {
        id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: 'timeline',
        source: project.sourcePath!,
        label,
        clips,
        status: 'queued',
        percent: 0,
        stage: 'Ready (Timeline)',
      },
    ]);

    if (!outputFolder) {
      const srcDir = project.sourcePath.replace(/[\\/][^\\/]+$/, '');
      setOutputFolder(srcDir);
      persistAudioPrefs({ outputFolder: srcDir });
    }
  };

  const applyWhisperPreset = () => {
    setFormat('wav');
    setSampleRate('16000');
    setMonoMixdown(true);
    persistAudioPrefs({
      format: 'wav',
      sampleRate: '16000',
      monoMixdown: true,
    });
    setToast({
      type: 'success',
      text: 'Whisper Preset applied: WAV 16 kHz Mono (ideal for Tamil transcription).',
    });
  };

  const pendingOrIdleItems = useMemo(
    () => queue.filter((q) => q.status === 'queued' || q.status === 'error' || q.status === 'cancelled'),
    [queue]
  );

  const handleConvert = async () => {
    if (disabled || isRunning) return;

    // Auto-stage typed URL if user pasted one and hit Convert directly
    let currentQueue = [...queue];
    const trimmedLink = linkInput.trim();
    if (trimmedLink) {
      try {
        const u = new URL(trimmedLink);
        if (u.protocol === 'http:' || u.protocol === 'https:') {
          const entry: QueueEntry = {
            id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            kind: 'url',
            source: trimmedLink,
            label: `${u.hostname}${u.pathname.slice(0, 28)}`,
            status: 'queued',
            percent: 0,
            stage: 'Ready (Link)',
          };
          currentQueue = [...currentQueue, entry];
          setQueue(currentQueue);
          setLinkInput('');
        }
      } catch {
        setToast({ type: 'error', text: 'Invalid URL in link field.' });
        return;
      }
    }

    // If queue has no pending items but timeline has a video loaded, use it automatically
    let itemsToConvert = currentQueue.filter(
      (q) => q.status === 'queued' || q.status === 'error' || q.status === 'cancelled'
    );
    if (itemsToConvert.length === 0 && hasTimelineVideo && project.sourcePath) {
      const baseName = project.sourcePath.split(/[\\/]/).pop() || 'Timeline Video';
      const clips =
        timelineScope === 'cut'
          ? project.clips.map((c) => ({ start: c.start, end: c.end }))
          : undefined;
      const autoEntry: QueueEntry = {
        id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: 'timeline',
        source: project.sourcePath,
        label:
          timelineScope === 'cut'
            ? `${baseName} (Cut ${formatTime(trimRange.start)}–${formatTime(trimRange.end)})`
            : `${baseName} (Full video)`,
        clips,
        status: 'queued',
        percent: 0,
        stage: 'Ready (Timeline)',
      };
      currentQueue = [...currentQueue, autoEntry];
      itemsToConvert = [autoEntry];
      setQueue(currentQueue);
    }

    if (itemsToConvert.length === 0) {
      setToast({ type: 'error', text: 'Drop a video, paste a link, or open a video in the timeline first.' });
      return;
    }

    let resolvedOutDir = outputFolder.trim();
    if (!resolvedOutDir) {
      const firstFile = itemsToConvert.find((i) => i.kind !== 'url')?.source;
      resolvedOutDir =
        settings.defaultExportFolder ||
        (firstFile ? firstFile.replace(/[\\/][^\\/]+$/, '') : '') ||
        '';
      if (!resolvedOutDir) {
        const pickedDir = await window.videoEditorAPI.chooseAudioOutputFolder();
        if (!pickedDir) return;
        resolvedOutDir = pickedDir;
      }
      setOutputFolder(resolvedOutDir);
      persistAudioPrefs({ outputFolder: resolvedOutDir });
    }

    setQueue((prev) =>
      prev.map((q) =>
        itemsToConvert.some((it) => it.id === q.id)
          ? { ...q, status: 'queued', percent: 0, stage: 'Waiting...', error: undefined }
          : q
      )
    );
    setIsRunning(true);

    const payloadItems: AudioExtractItemInput[] = itemsToConvert.map((it) => ({
      id: it.id,
      kind: it.kind,
      source: it.source,
      label: it.label,
      clips: it.clips,
    }));

    try {
      await window.videoEditorAPI.startAudioExtract(payloadItems, {
        format,
        normalizeLoudness,
        monoMixdown,
        sampleRate,
        removeNoise,
        outputDir: resolvedOutDir,
        conflictPolicy,
      });
    } catch (err) {
      setIsRunning(false);
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Audio extraction failed.',
      });
    }
  };

  const handleTranscribe = async (result: AudioExtractResultItem) => {
    if (transcribingPath) return;
    setTranscribingPath(result.outputPath);
    try {
      const tr = await window.videoEditorAPI.transcribeExtractedAudio({
        audioPath: result.outputPath,
        whisperModel: 'base',
        sourceVideoPath: project.sourcePath,
      });
      setExtractedTranscript(result.outputPath, tr);
      setExpandedTranscriptPath(result.outputPath);
      setToast({
        type: 'success',
        text: `Whisper transcribed ${tr.segments.length} segment(s) (${tr.language.toUpperCase()}).`,
      });
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Whisper transcription failed.',
      });
    } finally {
      setTranscribingPath(null);
    }
  };

  const handleCleanAudio = async (result: AudioExtractResultItem, useDemucs = false) => {
    if (cleaningPath) return;
    setCleaningPath(result.outputPath);
    try {
      const cleaned = await window.videoEditorAPI.cleanExtractedAudio({
        audioPath: result.outputPath,
        outputDir: outputFolder || undefined,
        useDemucs,
      });
      addAudioExtractResult(cleaned);
      setReelOptions({ cleanVocals: true });
      setToast({
        type: 'success',
        text: `Cleaned background sound -> ${cleaned.fileName}`,
      });
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Background sound cleanup failed.',
      });
    } finally {
      setCleaningPath(null);
    }
  };

  const handleSendToEditor = (
    result: AudioExtractResultItem,
    role: 'track' | 'cleaned-dialogue' | 'sfx'
  ) => {
    addEditorAudioTrack({
      filePath: result.outputPath,
      fileName: result.fileName,
      format: result.format,
      duration: result.duration,
      sampleRate: result.sampleRate,
      channels: result.channels,
      role,
      startTime: role === 'sfx' ? playhead : 0,
      volume: 1,
      muted: false,
    });
    if (role === 'cleaned-dialogue') {
      setReelOptions({ cleanVocals: true });
    }
    setToast({
      type: 'success',
      text:
        role === 'sfx'
          ? `Placed "${result.fileName}" as SFX at ${formatTime(playhead)}.`
          : `Added "${result.fileName}" to editor timeline.`,
    });
  };

  const handleResolveConflict = (decision: 'overwrite' | 'rename' | 'skip') => {
    if (!conflict) return;
    window.videoEditorAPI
      .resolveAudioConflict({
        conflictId: conflict.conflictId,
        decision,
        applyToAll: applyToAllConflicts,
      })
      .catch(() => {});
    setConflict(null);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1 text-xs">
      <audio
        ref={audioPlayerRef}
        onTimeUpdate={(e) => setAudioPlayTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setAudioDuration(e.currentTarget.duration || 0)}
        onEnded={() => setPlayingResultPath(null)}
        onError={() => {
          setPlayingResultPath(null);
          setToast({ type: 'error', text: 'Could not preview this audio format in player.' });
        }}
        className="hidden"
      />

      {/* Tool health warning */}
      {toolsStatus && (!toolsStatus.ffmpegAvailable || !toolsStatus.ffprobeAvailable) && (
        <div
          data-edit-id="audio-tools-error"
          className="flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-950/60 p-2.5 text-[11px] text-red-200"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <div>
            <p className="font-semibold">Audio tools missing</p>
            <p className="text-red-300/90">{toolsStatus.missingErrors.join(' ')}</p>
          </div>
        </div>
      )}

      {/* Drop Zone & Pickers */}
      <div
        data-edit-id="audio-drop-zone"
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`rounded-xl border-2 border-dashed p-3 text-center transition ${
          isDragging
            ? 'border-indigo-400 bg-indigo-500/15 text-indigo-100'
            : 'border-zinc-700 bg-zinc-950/60 text-zinc-300 hover:border-zinc-500'
        }`}
      >
        <Upload className="mx-auto mb-1.5 h-5 w-5 text-indigo-400" />
        <p className="font-medium text-zinc-100">Drop video file(s) or folder here</p>
        <p className="mt-0.5 text-[10px] text-zinc-500">MP4, MOV, MKV, AVI, WebM, M4V</p>
        <div className="mt-2.5 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            data-edit-id="audio-pick-files-button"
            disabled={disabled || isRunning}
            onClick={() => void handlePickFiles()}
            className="flex items-center justify-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-[11px] font-medium text-zinc-100 hover:bg-zinc-700 disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Pick Video(s)</span>
          </button>
          <button
            type="button"
            data-edit-id="audio-pick-folder-button"
            disabled={disabled || isRunning}
            onClick={() => void handlePickFolder()}
            className="flex items-center justify-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-[11px] font-medium text-zinc-100 hover:bg-zinc-700 disabled:opacity-40"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            <span>Pick Folder</span>
          </button>
        </div>
      </div>

      {/* Paste Link (yt-dlp) */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-2.5">
        <div className="mb-1.5 flex items-center justify-between">
          <label
            htmlFor="audio-link-input"
            className="flex items-center gap-1 text-[11px] font-medium text-zinc-300"
          >
            <Link2 className="h-3.5 w-3.5 text-sky-400" />
            <span>Paste video link (YouTube, Instagram, etc.)</span>
          </label>
          {toolsStatus && (
            <span
              className={`rounded px-1.5 py-0.5 text-[9px] font-medium ${
                toolsStatus.ytdlpAvailable
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-amber-500/15 text-amber-300'
              }`}
              title={
                toolsStatus.ytdlpAvailable
                  ? 'yt-dlp ready'
                  : 'Install yt-dlp (winget install yt-dlp.yt-dlp / brew install yt-dlp)'
              }
            >
              {toolsStatus.ytdlpAvailable ? 'yt-dlp ready' : 'yt-dlp missing'}
            </span>
          )}
        </div>
        <div className="flex gap-1.5">
          <input
            id="audio-link-input"
            type="url"
            data-edit-id="audio-link-input"
            disabled={disabled || isRunning}
            value={linkInput}
            onChange={(e) => setLinkInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddLink();
              }
            }}
            placeholder="https://youtube.com/watch?v=... or instagram.com/reel/..."
            className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-[11px] text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none disabled:opacity-50"
          />
          <button
            type="button"
            data-edit-id="audio-add-link-button"
            disabled={disabled || isRunning || !linkInput.trim()}
            onClick={handleAddLink}
            className="shrink-0 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-[11px] font-medium text-zinc-100 hover:bg-zinc-700 disabled:opacity-40"
          >
            Add
          </button>
        </div>
      </div>

      {/* Use Timeline Video */}
      {hasTimelineVideo && project.sourcePath && (
        <div className="rounded-xl border border-indigo-500/30 bg-indigo-950/20 p-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <Film className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
              <span className="truncate font-medium text-zinc-100">
                {project.sourcePath.split(/[\\/]/).pop()}
              </span>
            </div>
            <button
              type="button"
              data-edit-id="audio-use-timeline-button"
              disabled={disabled || isRunning}
              onClick={handleAddTimelineVideo}
              className="shrink-0 rounded-md bg-indigo-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-indigo-500 disabled:opacity-40"
            >
              + Queue
            </button>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-1 rounded-lg bg-zinc-950/70 p-0.5">
            <button
              type="button"
              data-edit-id="audio-scope-full"
              onClick={() => {
                setTimelineScope('full');
                persistAudioPrefs({ timelineScope: 'full' });
              }}
              className={`rounded-md py-1 text-[10px] font-medium transition ${
                timelineScope === 'full'
                  ? 'bg-indigo-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Full video ({formatTime(project.duration)})
            </button>
            <button
              type="button"
              data-edit-id="audio-scope-cut"
              onClick={() => {
                setTimelineScope('cut');
                persistAudioPrefs({ timelineScope: 'cut' });
              }}
              className={`rounded-md py-1 text-[10px] font-medium transition ${
                timelineScope === 'cut'
                  ? 'bg-indigo-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Cut range ({formatTime(trimRange.start)}–{formatTime(trimRange.end)})
            </button>
          </div>
        </div>
      )}

      {/* Batch Queue */}
      {queue.length > 0 && (
        <div
          data-edit-id="audio-queue-list"
          className="space-y-1.5 rounded-xl border border-zinc-800 bg-zinc-950/70 p-2.5"
        >
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-zinc-300">Queue ({queue.length})</span>
            {!isRunning && (
              <button
                type="button"
                onClick={() => setQueue([])}
                className="text-[10px] text-zinc-500 hover:text-zinc-200"
              >
                Clear list
              </button>
            )}
          </div>
          <div className="max-h-36 space-y-1.5 overflow-y-auto pr-0.5">
            {queue.map((item) => {
              const active =
                item.status === 'downloading' ||
                item.status === 'probing' ||
                item.status === 'converting';
              return (
                <div
                  key={item.id}
                  data-edit-id={`audio-queue-item-${item.id}`}
                  className="rounded-lg border border-zinc-800 bg-zinc-900/80 p-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium text-zinc-100" title={item.source}>
                      {item.label}
                    </span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {active ? (
                        <>
                          <span className="font-mono text-[10px] text-indigo-300">
                            {item.percent}%
                          </span>
                          <button
                            type="button"
                            onClick={() => void window.videoEditorAPI.cancelAudioExtract(item.id)}
                            title="Cancel this file"
                            className="rounded p-0.5 text-red-400 hover:bg-red-950"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </>
                      ) : item.status === 'done' ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      ) : item.status === 'error' || item.status === 'cancelled' ? (
                        <XCircle className="h-3.5 w-3.5 text-red-400" />
                      ) : (
                        <button
                          type="button"
                          onClick={() => setQueue((prev) => prev.filter((q) => q.id !== item.id))}
                          title="Remove from queue"
                          className="rounded p-0.5 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  {(active || item.status === 'done') && (
                    <div className="mt-1.5">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                        <div
                          className={`h-full transition-all duration-150 ${
                            item.status === 'done' ? 'bg-emerald-500' : 'bg-indigo-500'
                          }`}
                          style={{ width: `${item.percent}%` }}
                        />
                      </div>
                      <p className="mt-0.5 text-[10px] text-zinc-400">{item.stage}</p>
                    </div>
                  )}
                  {item.error && (
                    <p className="mt-1 text-[10px] text-red-300">{item.error}</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Format & Preset */}
      <div className="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="audio-format-select"
            className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400"
          >
            Output Format
          </label>
          <button
            type="button"
            data-edit-id="audio-whisper-preset-button"
            disabled={disabled || isRunning}
            onClick={applyWhisperPreset}
            className="flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-40"
            title="Set WAV + 16 kHz + Mono for Tamil Whisper transcription"
          >
            <Subtitles className="h-3 w-3" />
            <span>Whisper 16k Mono</span>
          </button>
        </div>

        <select
          id="audio-format-select"
          data-edit-id="audio-format-select"
          disabled={disabled || isRunning}
          value={format}
          onChange={(e) => {
            const val = e.target.value as AudioOutputFormat;
            setFormat(val);
            persistAudioPrefs({ format: val });
          }}
          className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none disabled:opacity-50"
        >
          <option value="wav">WAV — 24-bit PCM lossless (Default)</option>
          <option value="flac">FLAC — Lossless compressed</option>
          <option value="mp3">MP3 — 320 kbps</option>
          <option value="m4a">M4A (AAC) — 256 kbps</option>
          <option value="copy">Original (copy) — Stream copy, fastest</option>
        </select>

        {isCopyMode && (
          <p className="rounded-lg border border-amber-500/30 bg-amber-950/30 px-2.5 py-1.5 text-[10px] text-amber-200">
            Stream copy auto-detects codec (.m4a, .mp3, .opus, or .mka) with zero re-encoding.
            Loudness, mono, sample rate, and denoise options are skipped.
          </p>
        )}

        {/* Options */}
        <div className="space-y-2 border-t border-zinc-800/80 pt-2.5">
          <label className="flex cursor-pointer items-center justify-between">
            <span className={isCopyMode ? 'text-zinc-500' : 'text-zinc-200'}>
              Normalize loudness (-16 LUFS)
            </span>
            <input
              type="checkbox"
              data-edit-id="audio-normalize-toggle"
              disabled={disabled || isRunning || isCopyMode}
              checked={normalizeLoudness}
              onChange={(e) => {
                setNormalizeLoudness(e.target.checked);
                persistAudioPrefs({ normalizeLoudness: e.target.checked });
              }}
              className="h-4 w-4 rounded border-zinc-600 bg-zinc-900 text-indigo-500"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between">
            <span className={isCopyMode ? 'text-zinc-500' : 'text-zinc-200'}>
              Mono mixdown (speech / Whisper)
            </span>
            <input
              type="checkbox"
              data-edit-id="audio-mono-toggle"
              disabled={disabled || isRunning || isCopyMode}
              checked={monoMixdown}
              onChange={(e) => {
                setMonoMixdown(e.target.checked);
                persistAudioPrefs({ monoMixdown: e.target.checked });
              }}
              className="h-4 w-4 rounded border-zinc-600 bg-zinc-900 text-indigo-500"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between">
            <span className={isCopyMode ? 'text-zinc-500' : 'text-zinc-200'}>
              Remove background noise (afftdn)
            </span>
            <input
              type="checkbox"
              data-edit-id="audio-denoise-toggle"
              disabled={disabled || isRunning || isCopyMode}
              checked={removeNoise}
              onChange={(e) => {
                setRemoveNoise(e.target.checked);
                persistAudioPrefs({ removeNoise: e.target.checked });
              }}
              className="h-4 w-4 rounded border-zinc-600 bg-zinc-900 text-indigo-500"
            />
          </label>

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <label
              htmlFor="audio-samplerate-select"
              className={isCopyMode ? 'text-zinc-500' : 'text-zinc-200'}
            >
              Sample rate
            </label>
            <select
              id="audio-samplerate-select"
              data-edit-id="audio-samplerate-select"
              disabled={disabled || isRunning || isCopyMode}
              value={sampleRate}
              onChange={(e) => {
                const val = e.target.value as AudioSampleRateOption;
                setSampleRate(val);
                persistAudioPrefs({ sampleRate: val });
              }}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 text-zinc-100 disabled:opacity-40"
            >
              <option value="original">Keep original</option>
              <option value="44100">44100 Hz</option>
              <option value="48000">48000 Hz</option>
              <option value="16000">16000 Hz (Whisper)</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-2">
            <label htmlFor="audio-conflict-select" className="text-zinc-200">
              Existing output file
            </label>
            <select
              id="audio-conflict-select"
              data-edit-id="audio-conflict-select"
              disabled={disabled || isRunning}
              value={conflictPolicy}
              onChange={(e) => {
                const val = e.target.value as ConflictPolicy;
                setConflictPolicy(val);
                persistAudioPrefs({ conflictPolicy: val });
              }}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 text-zinc-100 disabled:opacity-40"
            >
              <option value="ask">Ask each time</option>
              <option value="rename">Auto-rename</option>
              <option value="overwrite">Overwrite</option>
            </select>
          </div>
        </div>
      </div>

      {/* Output Folder */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-2.5">
        <label className="mb-1 block text-[11px] font-medium text-zinc-400">Output folder</label>
        <div className="flex gap-1.5">
          <input
            type="text"
            readOnly
            value={outputFolder}
            placeholder="Same as source or default export folder"
            className="min-w-0 flex-1 truncate rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1.5 font-mono text-[10px] text-zinc-300"
          />
          <button
            type="button"
            data-edit-id="audio-output-folder-button"
            disabled={disabled || isRunning}
            onClick={async () => {
              const dir = await window.videoEditorAPI.chooseAudioOutputFolder();
              if (dir) {
                setOutputFolder(dir);
                persistAudioPrefs({ outputFolder: dir });
              }
            }}
            className="flex shrink-0 items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span>Browse</span>
          </button>
        </div>
      </div>

      {/* Big Convert / Cancel Button */}
      {isRunning ? (
        <button
          type="button"
          data-edit-id="audio-cancel-all-button"
          onClick={() => void window.videoEditorAPI.cancelAudioExtract()}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-500/40 bg-red-950/70 py-2.5 text-sm font-semibold text-red-100 transition hover:bg-red-900/80"
        >
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Cancel Conversion</span>
        </button>
      ) : (
        <button
          type="button"
          data-edit-id="audio-convert-button"
          disabled={disabled}
          onClick={() => void handleConvert()}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white shadow-lg transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <AudioLines className="h-4 w-4" />
          <span>
            {pendingOrIdleItems.length > 0
              ? `Convert (${pendingOrIdleItems.length})`
              : 'Convert to Audio'}
          </span>
        </button>
      )}

      {/* Results List */}
      <div data-edit-id="audio-results-list" className="space-y-2 pb-2">
        <div className="flex items-center justify-between text-[11px] text-zinc-400">
          <span className="font-semibold uppercase tracking-wider">
            Extracted Audio ({audioExtractResults.length})
          </span>
        </div>

        {audioExtractResults.length === 0 ? (
          <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/40 p-4 text-center text-[11px] text-zinc-500">
            Converted audio tracks will appear here with preview playback, folder access, Whisper
            Tamil transcription, sound cleanup, and timeline placement.
          </div>
        ) : (
          audioExtractResults.map((res) => {
            const isPlaying = playingResultPath === res.outputPath;
            const transcript = extractedTranscripts[res.outputPath];
            const isTranscribing = transcribingPath === res.outputPath;
            const isCleaning = cleaningPath === res.outputPath;
            const showTranscript = expandedTranscriptPath === res.outputPath && transcript;

            return (
              <div
                key={res.outputPath}
                data-edit-id={`audio-result-${res.fileName}`}
                className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/80 p-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <FileAudio className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      <span
                        className="truncate text-xs font-semibold text-zinc-100"
                        title={res.outputPath}
                      >
                        {res.fileName}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-400">
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono uppercase text-zinc-200">
                        {res.format === 'copy' ? res.codecName || 'copy' : res.format}
                      </span>
                      <span>{formatBytes(res.fileSizeBytes)}</span>
                      <span>·</span>
                      <span className="font-mono">{formatTime(res.duration)}</span>
                      {res.sampleRate > 0 && (
                        <>
                          <span>·</span>
                          <span>{Math.round(res.sampleRate / 100) / 10}kHz</span>
                        </>
                      )}
                      {res.channels > 0 && (
                        <span>{res.channels === 1 ? 'Mono' : `${res.channels}ch`}</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Inline Audio Seekbar while previewing */}
                {isPlaying && (
                  <div className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/80 px-2 py-1">
                    <span className="font-mono text-[10px] text-emerald-300">
                      {formatTime(audioPlayTime)}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(audioDuration, res.duration, 0.1)}
                      step={0.05}
                      value={audioPlayTime}
                      onChange={(e) => {
                        const t = Number(e.target.value);
                        if (audioPlayerRef.current) audioPlayerRef.current.currentTime = t;
                        setAudioPlayTime(t);
                      }}
                      className="flex-1 accent-emerald-400"
                    />
                    <span className="font-mono text-[10px] text-zinc-500">
                      {formatTime(audioDuration || res.duration)}
                    </span>
                  </div>
                )}

                {/* Primary Actions Row */}
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    data-edit-id={`audio-play-${res.fileName}`}
                    onClick={() => {
                      if (isPlaying) {
                        setPlayingResultPath(null);
                      } else {
                        setAudioPlayTime(0);
                        setPlayingResultPath(res.outputPath);
                      }
                    }}
                    className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                      isPlaying
                        ? 'bg-emerald-600 text-white'
                        : 'border border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700'
                    }`}
                  >
                    {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                    <span>{isPlaying ? 'Pause' : 'Play'}</span>
                  </button>

                  <button
                    type="button"
                    data-edit-id={`audio-open-folder-${res.fileName}`}
                    onClick={() =>
                      void window.videoEditorAPI
                        .showAudioInFolder(res.outputPath)
                        .catch((err) =>
                          setToast({
                            type: 'error',
                            text: err instanceof Error ? err.message : 'Folder could not be opened.',
                          })
                        )
                    }
                    className="flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-700"
                  >
                    <FolderOpen className="h-3 w-3" />
                    <span>Open folder</span>
                  </button>

                  <button
                    type="button"
                    data-edit-id={`audio-send-editor-${res.fileName}`}
                    onClick={() => handleSendToEditor(res, 'track')}
                    className="flex items-center gap-1 rounded-md bg-indigo-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-indigo-500"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Send to editor</span>
                  </button>
                </div>

                {/* Connections Row: Whisper Tamil, Clean Sound, SFX placement */}
                <div className="flex flex-wrap gap-1 border-t border-zinc-800/80 pt-1.5">
                  <button
                    type="button"
                    data-edit-id={`audio-transcribe-${res.fileName}`}
                    disabled={Boolean(transcribingPath)}
                    onClick={() => void handleTranscribe(res)}
                    className="flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-1 text-[10px] font-medium text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-40"
                    title="Transcribe via 16kHz Mono Whisper flow (Tamil & Tanglish captions)"
                  >
                    {isTranscribing ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Subtitles className="h-3 w-3" />
                    )}
                    <span>{isTranscribing ? 'Transcribing...' : 'Whisper Tamil'}</span>
                  </button>

                  <button
                    type="button"
                    data-edit-id={`audio-clean-${res.fileName}`}
                    disabled={Boolean(cleaningPath)}
                    onClick={() => void handleCleanAudio(res, false)}
                    className="flex items-center gap-1 rounded-md border border-amber-500/35 bg-amber-500/10 px-2 py-1 text-[10px] font-medium text-amber-200 hover:bg-amber-500/20 disabled:opacity-40"
                    title="Denoise & clean background noise into a new WAV"
                  >
                    {isCleaning ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Wand2 className="h-3 w-3" />
                    )}
                    <span>{isCleaning ? 'Cleaning...' : 'Clean Sound'}</span>
                  </button>

                  <button
                    type="button"
                    data-edit-id={`audio-sfx-place-${res.fileName}`}
                    onClick={() => handleSendToEditor(res, 'sfx')}
                    className="flex items-center gap-1 rounded-md border border-sky-500/35 bg-sky-500/10 px-2 py-1 text-[10px] font-medium text-sky-200 hover:bg-sky-500/20"
                    title={`Place audio as SFX marker at playhead (${formatTime(playhead)})`}
                  >
                    <Volume2 className="h-3 w-3" />
                    <span>SFX @ Playhead</span>
                  </button>

                  {transcript && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedTranscriptPath(showTranscript ? null : res.outputPath)
                      }
                      className="rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1 text-[10px] text-zinc-200 hover:bg-zinc-700"
                    >
                      {showTranscript ? 'Hide Transcript' : 'Show Transcript'}
                    </button>
                  )}
                </div>

                {/* Inline Tamil / Tanglish Whisper Transcript Drawer */}
                {showTranscript && transcript && (
                  <div className="space-y-1.5 rounded-lg border border-emerald-500/30 bg-zinc-900/90 p-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold text-emerald-300">
                        Whisper ({transcript.language.toUpperCase()}) · {transcript.segments.length}{' '}
                        segments
                      </span>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => setTranscriptScriptMode('tamil')}
                          className={`rounded px-1.5 py-0.5 text-[10px] ${
                            transcriptScriptMode === 'tamil'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-zinc-800 text-zinc-400'
                          }`}
                        >
                          Tamil
                        </button>
                        <button
                          type="button"
                          onClick={() => setTranscriptScriptMode('tanglish')}
                          className={`rounded px-1.5 py-0.5 text-[10px] ${
                            transcriptScriptMode === 'tanglish'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-zinc-800 text-zinc-400'
                          }`}
                        >
                          Tanglish
                        </button>
                      </div>
                    </div>

                    <div className="max-h-28 overflow-y-auto rounded bg-zinc-950 p-1.5 text-[11px] leading-relaxed text-zinc-200">
                      {transcriptScriptMode === 'tamil'
                        ? transcript.tamilText || 'No speech detected.'
                        : transcript.tanglishText || 'No speech detected.'}
                    </div>

                    <div className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        onClick={async () => {
                          const srt =
                            transcriptScriptMode === 'tamil'
                              ? transcript.srtTamil
                              : transcript.srtTanglish;
                          const saved = await window.videoEditorAPI.saveAudioSrt({
                            defaultName: res.fileName,
                            srtContent: srt,
                          });
                          if (saved) {
                            setToast({ type: 'success', text: `Saved captions -> ${saved}` });
                          }
                        }}
                        className="rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-200 hover:bg-zinc-700"
                      >
                        Save .SRT
                      </button>

                      {hasTimelineVideo && (
                        <button
                          type="button"
                          onClick={() => {
                            applyTranscriptAsCaptions(
                              transcript.segments,
                              transcriptScriptMode === 'tanglish'
                            );
                            setToast({
                              type: 'success',
                              text: 'Added transcript caption overlay to timeline preview.',
                            });
                          }}
                          className="flex items-center gap-1 rounded bg-indigo-600 px-2 py-0.5 text-[10px] font-medium text-white hover:bg-indigo-500"
                        >
                          <Sparkles className="h-2.5 w-2.5" />
                          <span>Apply Captions</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Output Conflict Prompt Modal */}
      {conflict && (
        <div
          data-edit-id="audio-conflict-modal"
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[9996] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-zinc-700 bg-zinc-900 p-5 text-xs text-zinc-100 shadow-2xl">
            <h3 className="text-sm font-semibold text-white">Output file already exists</h3>
            <p className="mt-1.5 text-zinc-300">
              A file already exists at:
            </p>
            <p className="mt-1 break-all rounded-lg bg-zinc-950 p-2 font-mono text-[11px] text-amber-200">
              {conflict.existingPath}
            </p>
            <p className="mt-2 text-[11px] text-zinc-400">
              Auto-rename will save as:{' '}
              <span className="font-mono text-zinc-200">
                {conflict.renamedPath.split(/[\\/]/).pop()}
              </span>
            </p>

            <label className="mt-3 flex cursor-pointer items-center gap-2 text-zinc-300">
              <input
                type="checkbox"
                checked={applyToAllConflicts}
                onChange={(e) => setApplyToAllConflicts(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-zinc-600 bg-zinc-950 text-indigo-500"
              />
              <span>Apply this choice to all remaining conflicts in queue</span>
            </label>

            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                data-edit-id="audio-conflict-skip"
                onClick={() => handleResolveConflict('skip')}
                className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 font-medium text-zinc-300 hover:bg-zinc-700"
              >
                Skip
              </button>
              <button
                type="button"
                data-edit-id="audio-conflict-rename"
                onClick={() => handleResolveConflict('rename')}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-500"
              >
                Auto-rename
              </button>
              <button
                type="button"
                data-edit-id="audio-conflict-overwrite"
                onClick={() => handleResolveConflict('overwrite')}
                className="rounded-lg border border-red-500/40 bg-red-950/70 px-3 py-1.5 font-medium text-red-100 hover:bg-red-900/80"
              >
                Overwrite
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

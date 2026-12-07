import {
  type AspectRatioOption,
  type HistoryEntry,
  INITIAL_PROJECT_STATE,
  useEditorStore,
} from '../store/useEditorStore';
import { type PresetPlan, planPresetApplication } from '../presets/applyEngine';
import type { Preset } from '../presets/schema';
import { roundTime } from '../utils/time';
import type { Clip, CropRect, ProjectState, VideoMetadata } from '../vite-env';

export const MIN_CLIP_DURATION = 0.1;

let clipCounter = 1;
function nextClipId(): string {
  clipCounter += 1;
  return `clip-${clipCounter}`;
}

function cloneProject(project: ProjectState): ProjectState {
  return {
    sourcePath: project.sourcePath,
    duration: project.duration,
    width: project.width,
    height: project.height,
    fps: project.fps,
    clips: project.clips.map((c) => ({ ...c })),
    crop: project.crop ? { ...project.crop } : null,
  };
}

export function captureSnapshot(): HistoryEntry {
  const { project, cropAspect } = useEditorStore.getState();
  return {
    project: cloneProject(project),
    cropAspect,
  };
}

export function pushHistorySnapshot(snapshot: HistoryEntry): void {
  const { project, cropAspect, historyPast } = useEditorStore.getState();
  const changed =
    JSON.stringify(snapshot.project) !== JSON.stringify(project) ||
    snapshot.cropAspect !== cropAspect;
  if (!changed) return;

  useEditorStore.setState({
    historyPast: [...historyPast.slice(-99), snapshot],
    historyFuture: [],
  });
}

export function getProjectState(): ProjectState {
  return useEditorStore.getState().project;
}

export function getTrimRange(project: ProjectState): { start: number; end: number } {
  if (project.clips.length === 0) {
    return { start: 0, end: project.duration };
  }
  return {
    start: project.clips[0].start,
    end: project.clips[project.clips.length - 1].end,
  };
}

function makeEven(n: number, minVal = 2): number {
  const floored = Math.floor(n);
  const even = floored % 2 === 0 ? floored : floored - 1;
  return Math.max(minVal, even);
}

export function normalizeCrop(
  crop: CropRect,
  videoWidth: number,
  videoHeight: number
): CropRect {
  if (videoWidth < 2 || videoHeight < 2) {
    throw new Error('Video dimensions are too small for cropping.');
  }
  const maxW = makeEven(videoWidth);
  const maxH = makeEven(videoHeight);

  let width = makeEven(Math.min(Math.max(crop.width, 2), maxW));
  let height = makeEven(Math.min(Math.max(crop.height, 2), maxH));

  let x = Math.round(crop.x);
  let y = Math.round(crop.y);

  if (x < 0) x = 0;
  if (y < 0) y = 0;
  if (x + width > videoWidth) {
    x = Math.max(0, videoWidth - width);
  }
  if (y + height > videoHeight) {
    y = Math.max(0, videoHeight - height);
  }
  width = makeEven(Math.min(width, videoWidth - x));
  height = makeEven(Math.min(height, videoHeight - y));

  return { x, y, width, height };
}

export interface EditOptions {
  recordHistory?: boolean;
}

export async function loadVideo(
  filePath: string,
  probeFn: (p: string) => Promise<VideoMetadata> = (p) => window.videoEditorAPI.probeVideo(p)
): Promise<ProjectState> {
  if (!filePath || !filePath.trim()) {
    throw new Error('Video file path is required.');
  }

  useEditorStore.setState({ isLoadingVideo: true, toast: null });
  try {
    const meta = await probeFn(filePath);
    const duration = roundTime(meta.duration);
    const firstClip: Clip = {
      id: 'clip-1',
      start: 0,
      end: duration,
    };
    clipCounter = 1;

    const project: ProjectState = {
      sourcePath: meta.sourcePath,
      duration,
      width: meta.width,
      height: meta.height,
      fps: meta.fps,
      clips: [firstClip],
      crop: null,
    };

    const warnings: string[] = [];
    if (!meta.hasAudio) {
      warnings.push('No audio track detected (export will produce video only).');
    }
    if (meta.isVfr) {
      warnings.push('Variable frame rate detected; export will normalize frame timing.');
    }
    if (meta.width % 2 !== 0 || meta.height % 2 !== 0) {
      warnings.push(
        `Odd dimensions (${meta.width}×${meta.height}) will be auto-padded to even pixels on export.`
      );
    }
    const twoHoursSec = 2 * 60 * 60;
    const twoGbBytes = 2 * 1024 * 1024 * 1024;
    if (duration > twoHoursSec || (meta.fileSizeBytes ?? 0) > twoGbBytes) {
      warnings.push(
        'Large video (> 2 GB or > 2 hours): playback and export may take longer.'
      );
    }

    useEditorStore.setState({
      project,
      hasAudio: meta.hasAudio,
      videoWarnings: warnings,
      playhead: 0,
      isPlaying: false,
      selectedClipId: firstClip.id,
      cropAspect: 'free',
      isLoadingVideo: false,
      historyPast: [],
      historyFuture: [],
    });

    return project;
  } catch (err) {
    useEditorStore.setState({
      isLoadingVideo: false,
      toast: {
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load video.',
      },
    });
    throw err;
  }
}

export function setTrim(start: number, end: number, options: EditOptions = {}): ProjectState {
  const { project, historyPast, cropAspect } = useEditorStore.getState();
  if (!project.sourcePath) {
    throw new Error('No video loaded.');
  }
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    throw new Error('Start and end times must be valid numbers.');
  }

  const s = roundTime(start);
  const e = roundTime(end);

  if (s < 0) {
    throw new Error(`Start time (${s}s) must be >= 0.`);
  }
  if (e > project.duration) {
    throw new Error(`End time (${e}s) must be <= duration (${project.duration}s).`);
  }
  if (e - s < MIN_CLIP_DURATION) {
    throw new Error(`End time must be at least ${MIN_CLIP_DURATION}s after start time.`);
  }

  let updatedClips: Clip[];
  if (project.clips.length <= 1) {
    const existingId = project.clips[0]?.id ?? 'clip-1';
    updatedClips = [{ id: existingId, start: s, end: e }];
  } else {
    const first = project.clips[0];
    const last = project.clips[project.clips.length - 1];
    if (s > roundTime(first.end - MIN_CLIP_DURATION)) {
      throw new Error(
        `Start time (${s}s) cannot exceed the end of the first clip (${roundTime(first.end - MIN_CLIP_DURATION)}s).`
      );
    }
    if (e < roundTime(last.start + MIN_CLIP_DURATION)) {
      throw new Error(
        `End time (${e}s) cannot precede the start of the last clip (${roundTime(last.start + MIN_CLIP_DURATION)}s).`
      );
    }
    updatedClips = project.clips.map((clip, idx) => {
      if (idx === 0) return { ...clip, start: s };
      if (idx === project.clips.length - 1) return { ...clip, end: e };
      return clip;
    });
  }

  const snapshot = captureSnapshot();
  const nextProject: ProjectState = {
    ...project,
    clips: updatedClips,
  };

  const currentPlayhead = useEditorStore.getState().playhead;
  const clampedPlayhead = Math.min(Math.max(currentPlayhead, s), e);

  const shouldRecord =
    options.recordHistory !== false &&
    JSON.stringify(snapshot.project) !== JSON.stringify(nextProject);

  useEditorStore.setState({
    project: nextProject,
    playhead: clampedPlayhead,
    ...(shouldRecord
      ? {
          historyPast: [...historyPast.slice(-99), { project: snapshot.project, cropAspect }],
          historyFuture: [],
        }
      : {}),
  });

  return nextProject;
}

export function splitAt(time: number, options: EditOptions = {}): ProjectState {
  const { project, historyPast } = useEditorStore.getState();
  if (!project.sourcePath) {
    throw new Error('No video loaded.');
  }
  if (!Number.isFinite(time)) {
    throw new Error('Split time must be a valid number.');
  }

  const t = roundTime(time);
  const targetIndex = project.clips.findIndex(
    (c) => t >= roundTime(c.start + MIN_CLIP_DURATION) && t <= roundTime(c.end - MIN_CLIP_DURATION)
  );

  if (targetIndex === -1) {
    throw new Error(
      `Cannot split at ${t}s: playhead must be at least ${MIN_CLIP_DURATION}s inside an existing clip.`
    );
  }

  const snapshot = captureSnapshot();
  const target = project.clips[targetIndex];
  const left: Clip = { id: target.id, start: target.start, end: t };
  const right: Clip = { id: nextClipId(), start: t, end: target.end };

  const nextClips = [
    ...project.clips.slice(0, targetIndex),
    left,
    right,
    ...project.clips.slice(targetIndex + 1),
  ];

  const nextProject: ProjectState = {
    ...project,
    clips: nextClips,
  };

  useEditorStore.setState({
    project: nextProject,
    selectedClipId: right.id,
    ...(options.recordHistory !== false
      ? { historyPast: [...historyPast.slice(-99), snapshot], historyFuture: [] }
      : {}),
  });

  return nextProject;
}

export function deleteClip(clipId: string, options: EditOptions = {}): ProjectState {
  const { project, selectedClipId, playhead, historyPast } = useEditorStore.getState();
  if (!project.sourcePath) {
    throw new Error('No video loaded.');
  }
  if (project.clips.length <= 1) {
    throw new Error('Cannot delete the only remaining clip.');
  }
  const index = project.clips.findIndex((c) => c.id === clipId);
  if (index === -1) {
    throw new Error(`Clip "${clipId}" not found.`);
  }

  const snapshot = captureSnapshot();
  const nextClips = project.clips.filter((c) => c.id !== clipId);
  const nextProject: ProjectState = {
    ...project,
    clips: nextClips,
  };

  const nextSelected =
    selectedClipId === clipId ? (nextClips[Math.min(index, nextClips.length - 1)]?.id ?? null) : selectedClipId;
  const { start, end } = getTrimRange(nextProject);
  const nextPlayhead = Math.min(Math.max(playhead, start), end);

  useEditorStore.setState({
    project: nextProject,
    selectedClipId: nextSelected,
    playhead: nextPlayhead,
    ...(options.recordHistory !== false
      ? { historyPast: [...historyPast.slice(-99), snapshot], historyFuture: [] }
      : {}),
  });

  return nextProject;
}

export function setCrop(rect: CropRect, options: EditOptions = {}): ProjectState {
  const { project, historyPast } = useEditorStore.getState();
  if (!project.sourcePath) {
    throw new Error('No video loaded.');
  }
  if (
    !Number.isFinite(rect.x) ||
    !Number.isFinite(rect.y) ||
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height)
  ) {
    throw new Error('Crop coordinates and size must be valid numbers.');
  }
  if (rect.width < 2 || rect.height < 2) {
    throw new Error('Crop width and height must be at least 2 pixels.');
  }

  const snapshot = captureSnapshot();
  const normalized = normalizeCrop(rect, project.width, project.height);
  const nextProject: ProjectState = {
    ...project,
    crop: normalized,
  };

  const shouldRecord =
    options.recordHistory !== false &&
    JSON.stringify(snapshot.project) !== JSON.stringify(nextProject);

  useEditorStore.setState({
    project: nextProject,
    ...(shouldRecord
      ? { historyPast: [...historyPast.slice(-99), snapshot], historyFuture: [] }
      : {}),
  });
  return nextProject;
}

function parseAspectRatioValue(ratio: AspectRatioOption): number | null {
  switch (ratio) {
    case '9:16':
      return 9 / 16;
    case '1:1':
      return 1;
    case '4:5':
      return 4 / 5;
    case '16:9':
      return 16 / 9;
    case 'free':
    default:
      return null;
  }
}

export function setCropAspect(ratio: AspectRatioOption, options: EditOptions = {}): ProjectState {
  const { project, historyPast } = useEditorStore.getState();
  if (!project.sourcePath) {
    throw new Error('No video loaded.');
  }

  const snapshot = captureSnapshot();
  const numericRatio = parseAspectRatioValue(ratio);
  if (numericRatio === null) {
    useEditorStore.setState({ cropAspect: 'free' });
    return project;
  }

  const vw = project.width;
  const vh = project.height;

  let width: number;
  let height: number;
  if (vw / vh > numericRatio) {
    height = makeEven(vh);
    width = makeEven(height * numericRatio);
  } else {
    width = makeEven(vw);
    height = makeEven(width / numericRatio);
  }

  width = Math.min(width, makeEven(vw));
  height = Math.min(height, makeEven(vh));

  const x = Math.round((vw - width) / 2);
  const y = Math.round((vh - height) / 2);

  const normalized = normalizeCrop({ x, y, width, height }, vw, vh);
  const nextProject: ProjectState = {
    ...project,
    crop: normalized,
  };

  const shouldRecord =
    options.recordHistory !== false &&
    (JSON.stringify(snapshot.project) !== JSON.stringify(nextProject) ||
      snapshot.cropAspect !== ratio);

  useEditorStore.setState({
    project: nextProject,
    cropAspect: ratio,
    ...(shouldRecord
      ? { historyPast: [...historyPast.slice(-99), snapshot], historyFuture: [] }
      : {}),
  });

  return nextProject;
}

export function resetTrim(options: EditOptions = {}): ProjectState {
  const { project, historyPast } = useEditorStore.getState();
  if (!project.sourcePath) {
    throw new Error('No video loaded.');
  }

  const snapshot = captureSnapshot();
  const clip: Clip = {
    id: 'clip-1',
    start: 0,
    end: project.duration,
  };
  clipCounter = 1;
  const nextProject: ProjectState = {
    ...project,
    clips: [clip],
  };

  const shouldRecord =
    options.recordHistory !== false &&
    JSON.stringify(snapshot.project) !== JSON.stringify(nextProject);

  useEditorStore.setState({
    project: nextProject,
    selectedClipId: clip.id,
    ...(shouldRecord
      ? { historyPast: [...historyPast.slice(-99), snapshot], historyFuture: [] }
      : {}),
  });
  return nextProject;
}

export function resetCrop(options: EditOptions = {}): ProjectState {
  const { project, historyPast } = useEditorStore.getState();
  if (!project.sourcePath) {
    throw new Error('No video loaded.');
  }
  const snapshot = captureSnapshot();
  const nextProject: ProjectState = {
    ...project,
    crop: null,
  };

  const shouldRecord =
    options.recordHistory !== false &&
    (JSON.stringify(snapshot.project) !== JSON.stringify(nextProject) ||
      snapshot.cropAspect !== 'free');

  useEditorStore.setState({
    project: nextProject,
    cropAspect: 'free',
    ...(shouldRecord
      ? { historyPast: [...historyPast.slice(-99), snapshot], historyFuture: [] }
      : {}),
  });
  return nextProject;
}

export function undo(): ProjectState {
  const { historyPast, historyFuture, project, cropAspect, playhead } = useEditorStore.getState();
  if (historyPast.length === 0) {
    throw new Error('Nothing to undo.');
  }

  const previous = historyPast[historyPast.length - 1];
  const currentEntry: HistoryEntry = {
    project: cloneProject(project),
    cropAspect,
  };

  const restored = cloneProject(previous.project);
  const { start, end } = getTrimRange(restored);
  const clampedPlayhead = Math.min(Math.max(playhead, start), end);

  useEditorStore.setState({
    project: restored,
    cropAspect: previous.cropAspect,
    selectedClipId: restored.clips[0]?.id ?? null,
    playhead: clampedPlayhead,
    historyPast: historyPast.slice(0, -1),
    historyFuture: [currentEntry, ...historyFuture.slice(0, 99)],
  });

  return restored;
}

export function redo(): ProjectState {
  const { historyPast, historyFuture, project, cropAspect, playhead } = useEditorStore.getState();
  if (historyFuture.length === 0) {
    throw new Error('Nothing to redo.');
  }

  const next = historyFuture[0];
  const currentEntry: HistoryEntry = {
    project: cloneProject(project),
    cropAspect,
  };

  const restored = cloneProject(next.project);
  const { start, end } = getTrimRange(restored);
  const clampedPlayhead = Math.min(Math.max(playhead, start), end);

  useEditorStore.setState({
    project: restored,
    cropAspect: next.cropAspect,
    selectedClipId: restored.clips[0]?.id ?? null,
    playhead: clampedPlayhead,
    historyPast: [...historyPast.slice(-99), currentEntry],
    historyFuture: historyFuture.slice(1),
  });

  return restored;
}

export function clearProject(): void {
  useEditorStore.setState({
    project: { ...INITIAL_PROJECT_STATE },
    hasAudio: true,
    playhead: 0,
    isPlaying: false,
    selectedClipId: null,
    cropAspect: 'free',
    toast: null,
    historyPast: [],
    historyFuture: [],
  });
}

export async function exportVideo(outputPath: string): Promise<void> {
  const { project, hasAudio, editorAudioTracks } = useEditorStore.getState();
  if (!project.sourcePath) {
    throw new Error('No video loaded.');
  }
  if (!outputPath || !outputPath.trim()) {
    throw new Error('Output path is required.');
  }

  const extraAudioTracks = editorAudioTracks
    .filter((t) => !t.muted && t.filePath)
    .map((t) => ({
      filePath: t.filePath,
      startTime: t.startTime,
      volume: t.volume,
      role: t.role,
    }));

  useEditorStore.setState({ isExporting: true, exportProgress: 0, toast: null });
  try {
    await window.videoEditorAPI.exportVideo(
      { ...project, hasAudio },
      outputPath,
      extraAudioTracks.length > 0 ? extraAudioTracks : undefined
    );
    useEditorStore.setState({
      isExporting: false,
      exportProgress: 100,
      toast: { type: 'success', text: `Exported successfully to ${outputPath}` },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Export failed.';
    useEditorStore.setState({
      isExporting: false,
      exportProgress: 0,
      toast: { type: 'error', text: message },
    });
    throw err;
  }
}

export function applyPreset(preset: Preset): {
  state: ProjectState;
  warnings: string[];
  plan: PresetPlan;
} {
  const { project } = useEditorStore.getState();
  if (!project.sourcePath) {
    throw new Error('No video loaded.');
  }

  const snapshot = captureSnapshot();
  const plan = planPresetApplication(preset, project);

  for (const op of plan.operations) {
    if (op.type === 'resetTrim') {
      resetTrim({ recordHistory: false });
    } else if (op.type === 'setTrim') {
      setTrim(op.start, op.end, { recordHistory: false });
    } else if (op.type === 'splitAt') {
      splitAt(op.time, { recordHistory: false });
    } else if (op.type === 'setCrop') {
      setCrop(op.rect, { recordHistory: false });
      const aspect = preset.crop.aspect;
      if (['free', '9:16', '1:1', '4:5', '16:9'].includes(aspect)) {
        useEditorStore.setState({ cropAspect: aspect as AspectRatioOption });
      } else {
        useEditorStore.setState({ cropAspect: 'free' });
      }
    } else if (op.type === 'resetCrop') {
      resetCrop({ recordHistory: false });
    }
  }

  pushHistorySnapshot(snapshot);
  return {
    state: useEditorStore.getState().project,
    warnings: plan.warnings,
    plan,
  };
}

export async function restoreSession(
  savedProject: ProjectState,
  cropAspect: AspectRatioOption
): Promise<ProjectState> {
  if (!savedProject.sourcePath) {
    throw new Error('Saved session has no video source.');
  }
  const meta = await window.videoEditorAPI.probeVideo(savedProject.sourcePath);
  const restored: ProjectState = {
    ...savedProject,
    sourcePath: meta.sourcePath,
    duration: roundTime(meta.duration),
    width: meta.width,
    height: meta.height,
    fps: meta.fps,
  };
  useEditorStore.setState({
    project: restored,
    hasAudio: meta.hasAudio,
    cropAspect,
    playhead: restored.clips[0]?.start ?? 0,
    selectedClipId: restored.clips[0]?.id ?? null,
    historyPast: [],
    historyFuture: [],
  });
  return restored;
}

export const editEngine = {
  loadVideo,
  setTrim,
  splitAt,
  deleteClip,
  setCrop,
  setCropAspect,
  resetTrim,
  resetCrop,
  applyPreset,
  restoreSession,
  undo,
  redo,
  exportVideo,
};

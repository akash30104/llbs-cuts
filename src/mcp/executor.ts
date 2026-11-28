import {
  captureSnapshot,
  editEngine,
  getTrimRange,
  MIN_CLIP_DURATION,
  pushHistorySnapshot,
} from '../editEngine';
import { planPresetApplication } from '../presets/applyEngine';
import type { Preset } from '../presets/schema';
import {
  type AspectRatioOption,
  type CursorSpeed,
  type HistoryEntry,
  useEditorStore,
} from '../store/useEditorStore';
import { roundTime } from '../utils/time';
import type { CropRect, McpToolRequest, McpToolResponse, ProjectState } from '../vite-env';
import { type ActionStep, buildActionScript } from './actionScript';
import {
  animateCursorCurve,
  type ExecutionControl,
  getSpeedMultiplier,
  ScriptCancelledError,
  sleepWithControl,
  triggerClickRipple,
  useCursorStore,
} from './cursorBus';

function buildStateSnapshot() {
  const s = useEditorStore.getState();
  return {
    ...s.project,
    actionRunning: s.aiActionRunning,
    cursorSpeed: s.cursorSpeed,
  };
}

async function ensurePresetsLoaded(): Promise<Preset[]> {
  let presets = useEditorStore.getState().presets;
  if (presets.length === 0 && typeof window !== 'undefined' && window.videoEditorAPI?.loadPresets) {
    const loaded = await window.videoEditorAPI.loadPresets();
    useEditorStore.setState({ presets: loaded.presets, presetWarnings: loaded.warnings });
    presets = loaded.presets;
  }
  return presets;
}

function findPresetByIdOrName(presets: Preset[], idOrName: string): Preset {
  const needle = idOrName.trim();
  const byId = presets.find((p) => p.id === needle);
  if (byId) return byId;
  const byName = presets.find((p) => p.name.toLowerCase() === needle.toLowerCase());
  if (byName) return byName;
  throw new Error(`Preset "${idOrName}" not found.`);
}

function summarizePreset(p: Preset) {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    aspect: p.crop.aspect,
    anchor: p.crop.anchor,
    length: p.length,
    rhythm: {
      mode: p.rhythm.mode,
      cutCount: p.rhythm.shotLengths.length,
      shotLengths: p.rhythm.shotLengths,
    },
    tags: p.tags,
    builtIn: Boolean(p.builtIn),
    locked: Boolean(p.locked),
  };
}

function validateCropStrict(rect: CropRect, project: ProjectState): void {
  if (!project.sourcePath) {
    throw new Error('No video loaded. Call open_video(path) first.');
  }
  const { x, y, width, height } = rect;
  if (![x, y, width, height].every((n) => Number.isFinite(n) && Number.isInteger(n))) {
    throw new Error('Crop x, y, width, and height must all be integers in source video pixels.');
  }
  if (x < 0 || x >= project.width) {
    throw new Error(`Crop x (${x}) is out of bounds. Valid x range: 0..${project.width - 2}.`);
  }
  if (y < 0 || y >= project.height) {
    throw new Error(`Crop y (${y}) is out of bounds. Valid y range: 0..${project.height - 2}.`);
  }
  if (width < 2 || width % 2 !== 0) {
    throw new Error(
      `Crop width (${width}) must be an even integer >= 2. Valid width range: 2..${project.width - x}.`
    );
  }
  if (height < 2 || height % 2 !== 0) {
    throw new Error(
      `Crop height (${height}) must be an even integer >= 2. Valid height range: 2..${project.height - y}.`
    );
  }
  if (x + width > project.width) {
    throw new Error(
      `Crop exceeds video width: x (${x}) + width (${width}) = ${x + width} > ${project.width}. Valid width for x=${x}: 2..${project.width - x}.`
    );
  }
  if (y + height > project.height) {
    throw new Error(
      `Crop exceeds video height: y (${y}) + height (${height}) = ${y + height} > ${project.height}. Valid height for y=${y}: 2..${project.height - y}.`
    );
  }
}

function validateTrimStrict(start: number, end: number, project: ProjectState): void {
  if (!project.sourcePath) {
    throw new Error('No video loaded. Call open_video(path) first.');
  }
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    throw new Error('start and end must be finite numbers in seconds.');
  }
  const s = roundTime(start);
  const e = roundTime(end);
  if (s < 0 || s > project.duration) {
    throw new Error(`Invalid start time ${s}s. Valid range: 0..${project.duration}s.`);
  }
  if (e < 0 || e > project.duration) {
    throw new Error(`Invalid end time ${e}s. Valid range: 0..${project.duration}s.`);
  }
  if (e - s < MIN_CLIP_DURATION) {
    throw new Error(
      `Invalid range [${s}s, ${e}s]: end must be at least ${MIN_CLIP_DURATION}s greater than start.`
    );
  }
}

async function preValidateTool(req: McpToolRequest): Promise<void> {
  const { tool, args } = req;
  const state = useEditorStore.getState();
  const project = state.project;

  switch (tool) {
    case 'open_video':
      if (!String(args.path ?? '').trim()) throw new Error('path is required.');
      return;
    case 'set_trim':
      validateTrimStrict(Number(args.start), Number(args.end), project);
      return;
    case 'split_at': {
      if (!project.sourcePath) throw new Error('No video loaded. Call open_video(path) first.');
      const t = roundTime(Number(args.time));
      const ok = project.clips.some(
        (c) => t >= roundTime(c.start + MIN_CLIP_DURATION) && t <= roundTime(c.end - MIN_CLIP_DURATION)
      );
      if (!ok) {
        throw new Error(
          `Cannot split at ${t}s: must be at least ${MIN_CLIP_DURATION}s inside an existing clip.`
        );
      }
      return;
    }
    case 'delete_clip': {
      if (!project.sourcePath) throw new Error('No video loaded. Call open_video(path) first.');
      const clipId = String(args.clip_id ?? '');
      if (project.clips.length <= 1) throw new Error('Cannot delete the only remaining clip.');
      if (!project.clips.some((c) => c.id === clipId)) {
        throw new Error(
          `Clip "${clipId}" not found. Existing clips: ${project.clips.map((c) => c.id).join(', ')}.`
        );
      }
      return;
    }
    case 'set_crop':
      validateCropStrict(
        {
          x: Number(args.x),
          y: Number(args.y),
          width: Number(args.width),
          height: Number(args.height),
        },
        project
      );
      return;
    case 'set_crop_aspect': {
      if (!project.sourcePath) throw new Error('No video loaded. Call open_video(path) first.');
      const ratio = String(args.ratio ?? '');
      if (!['9:16', '1:1', '4:5', '16:9', 'free'].includes(ratio)) {
        throw new Error(
          `Invalid aspect ratio "${ratio}". Must be one of: "9:16", "1:1", "4:5", "16:9", "free".`
        );
      }
      return;
    }
    case 'reset_trim':
    case 'reset_crop':
      if (!project.sourcePath) throw new Error('No video loaded. Call open_video(path) first.');
      return;
    case 'undo':
      if (state.historyPast.length === 0) throw new Error('Nothing to undo.');
      return;
    case 'redo':
      if (state.historyFuture.length === 0) throw new Error('Nothing to redo.');
      return;
    case 'export_video':
      if (!project.sourcePath) throw new Error('No video loaded. Call open_video(path) first.');
      if (!String(args.output_path ?? '').trim()) throw new Error('output_path is required.');
      return;
    case 'set_cursor_speed': {
      const speed = String(args.speed ?? '');
      if (!['slow', 'normal', 'fast', 'instant'].includes(speed)) {
        throw new Error(
          `Invalid speed "${speed}". Must be one of: "slow", "normal", "fast", "instant".`
        );
      }
      return;
    }
    case 'list_presets':
      return;
    case 'get_preset': {
      const presets = await ensurePresetsLoaded();
      findPresetByIdOrName(presets, String(args.preset_id ?? ''));
      return;
    }
    case 'preview_preset': {
      const presets = await ensurePresetsLoaded();
      findPresetByIdOrName(presets, String(args.preset_id ?? ''));
      return;
    }
    case 'apply_preset': {
      if (!project.sourcePath) throw new Error('No video loaded. Call open_video(path) first.');
      const presets = await ensurePresetsLoaded();
      findPresetByIdOrName(presets, String(args.preset_id ?? ''));
      return;
    }
    case 'create_preset_from_reference': {
      if (!String(args.video_path ?? '').trim()) throw new Error('video_path is required.');
      return;
    }
    case 'delete_preset': {
      const presets = await ensurePresetsLoaded();
      const target = findPresetByIdOrName(presets, String(args.preset_id ?? ''));
      if (target.builtIn || target.locked) {
        throw new Error(`Preset "${target.name}" is locked and cannot be deleted.`);
      }
      return;
    }
    case 'list_skills':
    case 'list_reel_styles':
      return;
    case 'render_reel_style': {
      if (!project.sourcePath || project.clips.length === 0) {
        throw new Error('No video loaded. Call open_video(path) first.');
      }
      if (!String(args.style_id ?? '').trim()) {
        throw new Error('style_id is required.');
      }
      return;
    }
    default:
      throw new Error(`Unknown tool "${tool}".`);
  }
}

// Queue + Pause + Cancel coordination
interface QueuedJob {
  req: McpToolRequest;
  resolve: (res: McpToolResponse) => void;
}

const jobQueue: QueuedJob[] = [];
let isQueueRunning = false;
let cancelCurrentFlag = false;
let pausePromise: Promise<void> | null = null;
let pauseResolver: (() => void) | null = null;
let activePreEditSnapshot: HistoryEntry | null = null;

export function pauseAiExecution(reason = 'Paused due to user input'): void {
  if (!useEditorStore.getState().aiActionRunning || pausePromise) return;
  pausePromise = new Promise<void>((resolve) => {
    pauseResolver = resolve;
  });
  useEditorStore.setState({ aiPaused: true, aiPauseReason: reason });
}

export function continueAiExecution(): void {
  if (pauseResolver) {
    const r = pauseResolver;
    pauseResolver = null;
    pausePromise = null;
    useEditorStore.setState({ aiPaused: false, aiPauseReason: null });
    r();
  }
}

export function stopAiExecution(): void {
  cancelCurrentFlag = true;
  if (useEditorStore.getState().isExporting) {
    window.videoEditorAPI?.cancelExport().catch(() => {});
  }
  continueAiExecution();

  while (jobQueue.length > 0) {
    const waiting = jobQueue.shift()!;
    appendActivityLog(waiting.req.id, waiting.req.tool, waiting.req.args, 'error', 'Cancelled by user');
    waiting.resolve({ id: waiting.req.id, ok: false, error: 'Cancelled by user' });
  }
}

function getControl(): ExecutionControl {
  return {
    isCancelled: () => cancelCurrentFlag,
    waitIfPaused: async () => {
      if (pausePromise) {
        await pausePromise;
      }
    },
  };
}

function getVisibleRect(editId: string): DOMRect | null {
  if (typeof document === 'undefined') return null;
  const el = document.querySelector(`[data-edit-id="${editId}"]`);
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  return rect;
}

function getElementCenter(editId: string): { x: number; y: number } | null {
  const rect = getVisibleRect(editId);
  if (!rect) return null;
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

async function runAnimatedSteps(
  steps: ActionStep[],
  speed: CursorSpeed,
  ctrl: ExecutionControl
): Promise<void> {
  const mult = getSpeedMultiplier(speed);
  if (mult <= 0 || typeof document === 'undefined') {
    return;
  }

  for (const step of steps) {
    if (ctrl.isCancelled()) throw new ScriptCancelledError();
    await ctrl.waitIfPaused();

    if (step.type === 'move') {
      const pt = getElementCenter(step.target);
      if (pt) {
        await animateCursorCurve(pt.x, pt.y, Math.round(360 * mult), ctrl);
      }
    } else if (step.type === 'hover') {
      const pt = getElementCenter(step.target);
      if (pt) {
        await animateCursorCurve(pt.x, pt.y, Math.round(280 * mult), ctrl);
        await sleepWithControl(Math.round(step.durationMs * mult), ctrl);
      }
    } else if (step.type === 'click') {
      const pt = getElementCenter(step.target);
      if (pt) {
        await animateCursorCurve(pt.x, pt.y, Math.round(180 * mult), ctrl);
        await triggerClickRipple(ctrl, mult);
      }
    } else if (step.type === 'clickTimeline') {
      const trackRect = getVisibleRect('timeline-track');
      const duration = useEditorStore.getState().project.duration || 1;
      if (trackRect) {
        const ratio = Math.min(Math.max(step.time / duration, 0), 1);
        const targetX = trackRect.left + ratio * trackRect.width;
        const targetY = trackRect.top + trackRect.height / 2;
        await animateCursorCurve(targetX, targetY, Math.round(320 * mult), ctrl);
        await triggerClickRipple(ctrl, mult);
        useEditorStore.getState().setPlayhead(roundTime(step.time));
      }
    } else if (step.type === 'drag') {
      const trackRect = getVisibleRect('timeline-track');
      const handlePt = getElementCenter(step.target);
      const project = useEditorStore.getState().project;
      if (trackRect && handlePt && project.duration > 0) {
        await animateCursorCurve(handlePt.x, handlePt.y, Math.round(220 * mult), ctrl);
        await sleepWithControl(Math.round(90 * mult), ctrl);

        useCursorStore.setState({ dragging: true });
        const targetRatio = Math.min(Math.max(step.toTime / project.duration, 0), 1);
        const destX = trackRect.left + targetRatio * trackRect.width;
        const destY = handlePt.y;

        const initialRange = getTrimRange(project);
        const startTimeVal = step.target === 'start-handle' ? initialRange.start : initialRange.end;

        await animateCursorCurve(destX, destY, Math.round(420 * mult), ctrl, (_x, _y, progress) => {
          const currentRange = getTrimRange(useEditorStore.getState().project);
          const interp = roundTime(startTimeVal + (step.toTime - startTimeVal) * progress);
          try {
            if (step.target === 'start-handle') {
              editEngine.setTrim(interp, currentRange.end, { recordHistory: false });
            } else {
              editEngine.setTrim(currentRange.start, interp, { recordHistory: false });
            }
          } catch {
            // Final commit normalizes
          }
        });
        useCursorStore.setState({ dragging: false });
      }
    } else if (step.type === 'dragCrop') {
      const videoRect = getVisibleRect('video-preview');
      const project = useEditorStore.getState().project;
      if (videoRect && project.width > 0 && project.height > 0) {
        const scaleX = videoRect.width / project.width;
        const scaleY = videoRect.height / project.height;

        const fromScreenX = videoRect.left + step.from.x * scaleX;
        const fromScreenY = videoRect.top + step.from.y * scaleY;
        const toScreenX = videoRect.left + step.to.x * scaleX;
        const toScreenY = videoRect.top + step.to.y * scaleY;

        await animateCursorCurve(fromScreenX, fromScreenY, Math.round(340 * mult), ctrl);
        await sleepWithControl(Math.round(100 * mult), ctrl);

        useCursorStore.setState({ dragging: true });
        await animateCursorCurve(
          toScreenX,
          toScreenY,
          Math.round(480 * mult),
          ctrl,
          (_sx, _sy, progress) => {
            const curW = Math.max(4, Math.round((step.to.x - step.from.x) * progress));
            const curH = Math.max(4, Math.round((step.to.y - step.from.y) * progress));
            try {
              editEngine.setCrop(
                { x: step.from.x, y: step.from.y, width: curW, height: curH },
                { recordHistory: false }
              );
            } catch {
              // Final commit normalizes
            }
          }
        );
        useCursorStore.setState({ dragging: false });
      }
    }
  }
}

async function runApplyPresetAnimation(
  preset: Preset,
  speed: CursorSpeed,
  ctrl: ExecutionControl
): Promise<void> {
  const mult = getSpeedMultiplier(speed);
  if (mult <= 0 || typeof document === 'undefined') return;

  // 1. Open Presets tab if not already open
  if (useEditorStore.getState().inspectorTab !== 'presets') {
    await runAnimatedSteps(
      [{ type: 'move', target: 'presets-tab' }, { type: 'click', target: 'presets-tab' }],
      speed,
      ctrl
    );
    useEditorStore.getState().setInspectorTab('presets');
    await sleepWithControl(80, ctrl);
  }

  // 2. Move to preset card, hover briefly (so preview plays), click, then click Apply
  const cardId = `preset-${preset.id}`;
  const cardEl = document.querySelector(`[data-edit-id="${cardId}"]`);
  await runAnimatedSteps([{ type: 'hover', target: cardId, durationMs: 450 }], speed, ctrl);
  useEditorStore.getState().setSelectedPresetId(preset.id);
  if (cardEl) {
    cardEl.scrollIntoView({ block: 'nearest' });
  }
  await runAnimatedSteps([{ type: 'click', target: cardId }], speed, ctrl);
  await runAnimatedSteps(
    [
      { type: 'move', target: `preset-apply-${preset.id}` },
      { type: 'click', target: `preset-apply-${preset.id}` },
    ],
    speed,
    ctrl
  );

  // 3. Animate each planned operation (trim, split, crop)
  const plan = planPresetApplication(preset, useEditorStore.getState().project);
  for (const op of plan.operations) {
    if (op.type === 'setTrim') {
      const steps = buildActionScript(
        'set_trim',
        { start: op.start, end: op.end },
        useEditorStore.getState().project
      );
      await runAnimatedSteps(steps, speed, ctrl);
    } else if (op.type === 'splitAt') {
      const steps = buildActionScript(
        'split_at',
        { time: op.time },
        useEditorStore.getState().project
      );
      await runAnimatedSteps(steps, speed, ctrl);
      try {
        editEngine.splitAt(op.time, { recordHistory: false });
      } catch {
        // Ignore if preview step overlapped
      }
    } else if (op.type === 'setCrop') {
      const steps = buildActionScript('set_crop', { ...op.rect }, useEditorStore.getState().project);
      await runAnimatedSteps(steps, speed, ctrl);
    }
  }
}

function appendActivityLog(
  id: string,
  toolName: string,
  args: Record<string, unknown>,
  status: 'running' | 'success' | 'error',
  message?: string
): void {
  useEditorStore.setState((state) => {
    const existingIdx = state.activityLog.findIndex((item) => item.id === id);
    const entry = {
      id,
      timestamp: new Date().toLocaleTimeString(),
      toolName,
      args,
      status,
      message,
    };
    if (existingIdx >= 0) {
      const copy = [...state.activityLog];
      copy[existingIdx] = { ...copy[existingIdx], status, message };
      return { activityLog: copy };
    }
    return { activityLog: [entry, ...state.activityLog].slice(0, 100) };
  });
}

async function executeToolAndBuildResult(
  req: McpToolRequest,
  preSnapshot: HistoryEntry,
  speed: CursorSpeed,
  ctrl: ExecutionControl
): Promise<{ result: unknown; logNote?: string }> {
  const { tool, args } = req;

  switch (tool) {
    case 'open_video':
      await editEngine.loadVideo(String(args.path));
      return { result: buildStateSnapshot() };

    case 'set_trim': {
      useEditorStore.setState({
        project: preSnapshot.project,
        cropAspect: preSnapshot.cropAspect,
      });
      editEngine.setTrim(Number(args.start), Number(args.end), { recordHistory: false });
      pushHistorySnapshot(preSnapshot);
      return { result: buildStateSnapshot() };
    }

    case 'split_at':
      editEngine.splitAt(Number(args.time));
      return { result: buildStateSnapshot() };

    case 'delete_clip':
      editEngine.deleteClip(String(args.clip_id));
      return { result: buildStateSnapshot() };

    case 'set_crop': {
      useEditorStore.setState({
        project: preSnapshot.project,
        cropAspect: preSnapshot.cropAspect,
      });
      editEngine.setCrop(
        {
          x: Number(args.x),
          y: Number(args.y),
          width: Number(args.width),
          height: Number(args.height),
        },
        { recordHistory: false }
      );
      pushHistorySnapshot(preSnapshot);
      return { result: buildStateSnapshot() };
    }

    case 'set_crop_aspect':
      editEngine.setCropAspect(String(args.ratio) as AspectRatioOption);
      return { result: buildStateSnapshot() };

    case 'reset_trim':
      editEngine.resetTrim();
      return { result: buildStateSnapshot() };

    case 'reset_crop':
      editEngine.resetCrop();
      return { result: buildStateSnapshot() };

    case 'undo':
      editEngine.undo();
      return { result: buildStateSnapshot() };

    case 'redo':
      editEngine.redo();
      return { result: buildStateSnapshot() };

    case 'export_video': {
      const outputPath = String(args.output_path);
      await editEngine.exportVideo(outputPath);
      return {
        result: { ...buildStateSnapshot(), exportedTo: outputPath },
      };
    }

    case 'set_cursor_speed':
      useEditorStore.getState().setCursorSpeed(String(args.speed) as CursorSpeed);
      return { result: buildStateSnapshot() };

    case 'list_presets': {
      const presets = await ensurePresetsLoaded();
      const tagFilter = typeof args.tag === 'string' ? args.tag.trim().toLowerCase() : '';
      const filtered = tagFilter
        ? presets.filter((p) => p.tags.some((t) => t.toLowerCase() === tagFilter))
        : presets;
      return { result: filtered.map(summarizePreset) };
    }

    case 'get_preset': {
      const presets = await ensurePresetsLoaded();
      const preset = findPresetByIdOrName(presets, String(args.preset_id));
      return {
        result: preset,
        logNote: `Preset: ${preset.name}`,
      };
    }

    case 'preview_preset': {
      const presets = await ensurePresetsLoaded();
      const preset = findPresetByIdOrName(presets, String(args.preset_id));
      const plan = planPresetApplication(preset, useEditorStore.getState().project);
      return {
        result: {
          preset: summarizePreset(preset),
          plan,
        },
        logNote: `Preview "${preset.name}": ${plan.summary}`,
      };
    }

    case 'apply_preset': {
      const presets = await ensurePresetsLoaded();
      const preset = findPresetByIdOrName(presets, String(args.preset_id));

      if (speed !== 'instant') {
        await runApplyPresetAnimation(preset, speed, ctrl);
      }
      if (ctrl.isCancelled()) throw new ScriptCancelledError();

      // Restore pre-animation snapshot so the whole preset application is one single undo step
      useEditorStore.setState({
        project: preSnapshot.project,
        cropAspect: preSnapshot.cropAspect,
      });
      const { warnings, plan } = editEngine.applyPreset(preset);
      await window.videoEditorAPI?.touchPresetLastUsed(preset.id);
      const refreshed = await window.videoEditorAPI?.loadPresets();
      if (refreshed) {
        useEditorStore.setState({ presets: refreshed.presets, presetWarnings: refreshed.warnings });
      }

      const logParts = [`Preset: ${preset.name}`];
      if (warnings.length > 0) logParts.push(`Warnings: ${warnings.join('; ')}`);

      return {
        result: {
          ...buildStateSnapshot(),
          appliedPreset: { id: preset.id, name: preset.name },
          summary: plan.summary,
          warnings,
        },
        logNote: logParts.join(' · '),
      };
    }

    case 'create_preset_from_reference': {
      const videoPath = String(args.video_path);
      if (speed !== 'instant') {
        if (useEditorStore.getState().inspectorTab !== 'presets') {
          await runAnimatedSteps(
            [{ type: 'move', target: 'presets-tab' }, { type: 'click', target: 'presets-tab' }],
            speed,
            ctrl
          );
          useEditorStore.getState().setInspectorTab('presets');
          await sleepWithControl(80, ctrl);
        }
        await runAnimatedSteps(
          [
            { type: 'move', target: 'add-reference-button' },
            { type: 'click', target: 'add-reference-button' },
          ],
          speed,
          ctrl
        );
      }

      const analyzed = await window.videoEditorAPI.analyzeReference(videoPath);
      const baseName = videoPath.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, '') || 'Custom Preset';
      const customName = typeof args.name === 'string' && args.name.trim() ? args.name.trim() : baseName;

      const newPreset: Preset = {
        version: 1,
        id: analyzed.id,
        name: customName,
        description: `Analyzed from ${baseName} (${analyzed.width}x${analyzed.height})`,
        createdAt: new Date().toISOString(),
        builtIn: false,
        reference: {
          videoPath: analyzed.videoPath,
          thumbnailPath: analyzed.thumbnailPath,
          previewPath: analyzed.previewPath,
          duration: analyzed.duration,
          width: analyzed.width,
          height: analyzed.height,
        },
        crop: {
          aspect: analyzed.aspect,
          anchor: 'center',
        },
        length: {
          mode: 'exact',
          seconds: Math.round(analyzed.duration * 10) / 10,
        },
        rhythm: {
          mode: analyzed.rhythmMode,
          shotLengths: analyzed.shotLengths,
        },
        tags: analyzed.shotLengths.length > 0 ? ['custom', 'cuts'] : ['custom'],
      };

      const saved = await window.videoEditorAPI.savePreset(newPreset, false);
      const refreshed = await window.videoEditorAPI.loadPresets();
      useEditorStore.setState({
        presets: refreshed.presets,
        presetWarnings: refreshed.warnings,
        selectedPresetId: saved.id,
        highlightedPresetId: saved.id,
      });

      if (speed !== 'instant') {
        await sleepWithControl(2000, ctrl);
      }
      useEditorStore.setState({ highlightedPresetId: null });

      return {
        result: saved,
        logNote: `Created preset: ${saved.name}`,
      };
    }

    case 'delete_preset': {
      const presets = await ensurePresetsLoaded();
      const target = findPresetByIdOrName(presets, String(args.preset_id));
      await window.videoEditorAPI.deletePreset(target.id);
      const refreshed = await window.videoEditorAPI.loadPresets();
      useEditorStore.setState({ presets: refreshed.presets, presetWarnings: refreshed.warnings });
      return {
        result: { deleted: target.id, name: target.name },
        logNote: `Deleted preset: ${target.name}`,
      };
    }

    case 'list_skills': {
      const payload = await window.videoEditorAPI.getSkillsAndStyles();
      return {
        result: {
          skillsDir: payload.skillsDir,
          reelEditorDir: payload.reelEditorDir,
          skills: payload.skills.map((s) => ({
            id: s.id,
            name: s.name,
            category: s.category,
            description: s.description,
            path: s.path,
          })),
          luts: payload.luts,
        },
        logNote: `Listed ${payload.skills.length} skills`,
      };
    }

    case 'list_reel_styles': {
      const payload = await window.videoEditorAPI.getSkillsAndStyles();
      return {
        result: {
          styles: payload.styles,
        },
        logNote: `Listed ${payload.styles.length} reel styles`,
      };
    }

    case 'render_reel_style': {
      const project = useEditorStore.getState().project;
      if (!project.sourcePath || project.clips.length === 0) {
        throw new Error('No video loaded. Call open_video(path) first.');
      }
      const styleId = String(args.style_id ?? '').trim();
      if (!styleId) {
        throw new Error('style_id is required.');
      }
      const result = await window.videoEditorAPI.renderReelStyle({
        styleId,
        project,
        count: typeof args.count === 'number' ? args.count : undefined,
        outputPath: typeof args.output_path === 'string' ? args.output_path : undefined,
        title: typeof args.title === 'string' ? args.title : undefined,
        musicMode: typeof args.music_mode === 'string'
          ? (args.music_mode as 'auto' | 'none' | 'ref5' | 'flute' | 'epic' | 'bed')
          : undefined,
        includeTransitions:
          typeof args.include_transitions === 'boolean' ? args.include_transitions : undefined,
        personFocus: typeof args.person_focus === 'string'
          ? (args.person_focus as 'auto' | 'left' | 'right' | 'center')
          : undefined,
        colorLut: typeof args.color_lut === 'string' ? args.color_lut : undefined,
        cleanVocals: typeof args.clean_vocals === 'boolean' ? args.clean_vocals : undefined,
        whisperModel: typeof args.whisper_model === 'string' ? args.whisper_model : undefined,
      });
      return {
        result,
        logNote: `Rendered reel (${styleId}) -> ${result.outputPath}`,
      };
    }

    default:
      throw new Error(`Unknown tool "${tool}".`);
  }
}

async function processQueue(): Promise<void> {
  if (isQueueRunning) return;
  isQueueRunning = true;

  while (jobQueue.length > 0) {
    const job = jobQueue.shift()!;
    const { req, resolve } = job;

    cancelCurrentFlag = false;
    pausePromise = null;
    pauseResolver = null;
    const ctrl = getControl();

    appendActivityLog(req.id, req.tool, req.args, 'running');
    useEditorStore.setState({
      aiActionRunning: true,
      aiActionLabel: req.tool,
      aiPaused: false,
      aiPauseReason: null,
    });

    activePreEditSnapshot = captureSnapshot();

    try {
      await preValidateTool(req);

      const state = useEditorStore.getState();
      const effectiveSpeed: CursorSpeed = state.settings.showAiCursor ? state.cursorSpeed : 'instant';
      window.videoEditorAPI?.writeLog?.('INFO', `MCP tool call: ${req.tool}`).catch(() => {});

      const standardAnimatedTools = new Set([
        'open_video',
        'set_trim',
        'split_at',
        'delete_clip',
        'set_crop',
        'set_crop_aspect',
        'reset_trim',
        'reset_crop',
        'undo',
        'redo',
        'export_video',
      ]);

      if (effectiveSpeed !== 'instant' && standardAnimatedTools.has(req.tool)) {
        const steps = buildActionScript(req.tool, req.args, useEditorStore.getState().project);
        await runAnimatedSteps(steps, effectiveSpeed, ctrl);
      }

      if (ctrl.isCancelled()) {
        throw new ScriptCancelledError();
      }

      const { result, logNote } = await executeToolAndBuildResult(
        req,
        activePreEditSnapshot,
        effectiveSpeed,
        ctrl
      );

      if (ctrl.isCancelled()) {
        throw new ScriptCancelledError();
      }

      appendActivityLog(req.id, req.tool, req.args, 'success', logNote);
      resolve({ id: req.id, ok: true, result });
    } catch (err) {
      if (err instanceof ScriptCancelledError && activePreEditSnapshot) {
        useEditorStore.setState({
          project: activePreEditSnapshot.project,
          cropAspect: activePreEditSnapshot.cropAspect,
        });
      }
      const msg =
        err instanceof ScriptCancelledError
          ? 'Cancelled by user'
          : err instanceof Error
            ? err.message
            : 'Tool execution failed.';
      appendActivityLog(req.id, req.tool, req.args, 'error', msg);
      resolve({ id: req.id, ok: false, error: msg });
    } finally {
      activePreEditSnapshot = null;
      useCursorStore.setState({ dragging: false, clicking: false, visible: false });
      useEditorStore.setState({
        aiActionRunning: false,
        aiActionLabel: null,
        aiPaused: false,
        aiPauseReason: null,
        highlightedPresetId: null,
      });
    }
  }

  isQueueRunning = false;
}

export async function handleMcpToolRequest(req: McpToolRequest): Promise<McpToolResponse> {
  if (req.tool === 'get_state') {
    return {
      id: req.id,
      ok: true,
      result: buildStateSnapshot(),
    };
  }

  if (req.tool === 'list_presets' || req.tool === 'get_preset' || req.tool === 'preview_preset') {
    // Read-only preset inspection tools can also execute cleanly via queue or directly;
    // running through queue ensures consistent ordering after any pending create/delete.
  }

  return new Promise<McpToolResponse>((resolve) => {
    jobQueue.push({ req, resolve });
    void processQueue();
  });
}

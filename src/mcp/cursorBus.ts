import { create } from 'zustand';
import type { CursorSpeed } from '../store/useEditorStore';

export interface CursorVisualState {
  visible: boolean;
  x: number;
  y: number;
  clicking: boolean;
  clickId: number;
  dragging: boolean;
}

export const useCursorStore = create<CursorVisualState>(() => ({
  visible: false,
  x: 240,
  y: 180,
  clicking: false,
  clickId: 0,
  dragging: false,
}));

export function getSpeedMultiplier(speed: CursorSpeed): number {
  switch (speed) {
    case 'slow':
      return 1.9;
    case 'normal':
      return 1.0;
    case 'fast':
      return 0.4;
    case 'instant':
      return 0;
  }
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export class ScriptCancelledError extends Error {
  constructor() {
    super('Cancelled by user');
    this.name = 'ScriptCancelledError';
  }
}

export interface ExecutionControl {
  isCancelled: () => boolean;
  waitIfPaused: () => Promise<void>;
}

export async function sleepWithControl(ms: number, ctrl: ExecutionControl): Promise<void> {
  if (ms <= 0) {
    await ctrl.waitIfPaused();
    if (ctrl.isCancelled()) throw new ScriptCancelledError();
    return;
  }
  const step = 25;
  let elapsed = 0;
  while (elapsed < ms) {
    await ctrl.waitIfPaused();
    if (ctrl.isCancelled()) throw new ScriptCancelledError();
    const chunk = Math.min(step, ms - elapsed);
    await new Promise((r) => setTimeout(r, chunk));
    elapsed += chunk;
  }
  await ctrl.waitIfPaused();
  if (ctrl.isCancelled()) throw new ScriptCancelledError();
}

/**
 * Moves the AI cursor along a gentle quadratic Bezier arc with ease-in-out timing.
 */
export async function animateCursorCurve(
  toX: number,
  toY: number,
  durationMs: number,
  ctrl: ExecutionControl,
  onTick?: (x: number, y: number, progress: number) => void
): Promise<void> {
  const start = useCursorStore.getState();
  const fromX = start.visible ? start.x : toX;
  const fromY = start.visible ? start.y : toY;

  useCursorStore.setState({ visible: true });

  if (durationMs <= 0) {
    useCursorStore.setState({ x: toX, y: toY });
    onTick?.(toX, toY, 1);
    return;
  }

  const dx = toX - fromX;
  const dy = toY - fromY;
  const dist = Math.hypot(dx, dy);
  // Subtle perpendicular offset for a human-like curve
  const arcOffset = Math.min(55, Math.max(12, dist * 0.14)) * (dx >= 0 ? -1 : 1);
  const len = Math.max(dist, 1);
  const ctrlX = (fromX + toX) / 2 + (-dy / len) * arcOffset;
  const ctrlY = (fromY + toY) / 2 + (dx / len) * arcOffset;

  const startTime = performance.now();
  let pausedTotalMs = 0;

  await new Promise<void>((resolve, reject) => {
    const frame = async () => {
      if (ctrl.isCancelled()) {
        reject(new ScriptCancelledError());
        return;
      }

      const beforeWait = performance.now();
      await ctrl.waitIfPaused();
      const afterWait = performance.now();
      pausedTotalMs += Math.max(0, afterWait - beforeWait - 16);

      if (ctrl.isCancelled()) {
        reject(new ScriptCancelledError());
        return;
      }

      const rawT = Math.min(1, Math.max(0, (afterWait - startTime - pausedTotalMs) / durationMs));
      const t = easeInOutCubic(rawT);
      const inv = 1 - t;
      const x = inv * inv * fromX + 2 * inv * t * ctrlX + t * t * toX;
      const y = inv * inv * fromY + 2 * inv * t * ctrlY + t * t * toY;

      useCursorStore.setState({ x, y });
      onTick?.(x, y, t);

      if (rawT >= 1) {
        useCursorStore.setState({ x: toX, y: toY });
        onTick?.(toX, toY, 1);
        resolve();
        return;
      }
      setTimeout(() => {
        void frame();
      }, 16);
    };

    setTimeout(() => {
      void frame();
    }, 0);
  });
}

export async function triggerClickRipple(ctrl: ExecutionControl, speedMult: number): Promise<void> {
  await sleepWithControl(Math.round(130 * speedMult), ctrl);
  useCursorStore.setState((s) => ({ clicking: true, clickId: s.clickId + 1 }));
  await sleepWithControl(Math.round(220 * speedMult), ctrl);
  useCursorStore.setState({ clicking: false });
}

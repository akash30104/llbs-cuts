import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

interface TutorialStep {
  targetId: string;
  fallbackId?: string;
  title: string;
  description: string;
}

const STEPS: TutorialStep[] = [
  {
    targetId: 'open-button',
    title: '1. Open Video',
    description: 'Click Open video (or drag & drop into the center preview) to load MP4, MOV, MKV, or WebM footage.',
  },
  {
    targetId: 'timeline-track',
    title: '2. Timeline & Trim Handles',
    description: 'Drag the playhead to scrub, drag the amber Start/End handles to trim, or press I / O / S shortcuts.',
  },
  {
    targetId: 'crop-box',
    fallbackId: 'aspect-9:16',
    title: '3. Crop & Aspect Ratios',
    description: 'Drag the crop handles over the video preview or click an aspect preset (9:16, 1:1, 4:5, 16:9).',
  },
  {
    targetId: 'presets-tab',
    title: '4. Presets & References',
    description: 'Switch to Presets to apply one-click styles or analyze a reference video to match its cuts and framing.',
  },
  {
    targetId: 'export-button',
    title: '5. Export & AI Control',
    description: 'Click Export to render locally via FFmpeg, or click Connect AI to let Antigravity drive these controls.',
  },
];

interface TutorialOverlayProps {
  open: boolean;
  onFinish: () => void;
}

export function TutorialOverlay({ open, onFinish }: TutorialOverlayProps) {
  const [stepIdx, setStepIdx] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    if (!open) {
      setStepIdx(0);
      return;
    }
    const update = () => {
      const step = STEPS[stepIdx];
      let el = document.querySelector(`[data-edit-id="${step.targetId}"]`);
      if (!el && step.fallbackId) {
        el = document.querySelector(`[data-edit-id="${step.fallbackId}"]`);
      }
      if (el) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          setRect(r);
          return;
        }
      }
      setRect(null);
    };

    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [open, stepIdx]);

  if (!open) return null;

  const step = STEPS[stepIdx];
  const isLast = stepIdx === STEPS.length - 1;

  const tooltipTop = rect
    ? rect.bottom + 14 + 160 < window.innerHeight
      ? rect.bottom + 14
      : Math.max(16, rect.top - 170)
    : Math.max(80, window.innerHeight / 2 - 80);

  const tooltipLeft = rect
    ? Math.min(Math.max(16, rect.left), window.innerWidth - 340)
    : Math.max(16, window.innerWidth / 2 - 160);

  return (
    <div
      data-edit-id="tutorial-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Interactive Tutorial"
      className="fixed inset-0 z-[9992] bg-black/55"
    >
      {rect && (
        <div
          className="pointer-events-none fixed rounded-lg border-2 border-indigo-400 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)] transition-all duration-200"
          style={{
            left: rect.left - 4,
            top: rect.top - 4,
            width: rect.width + 8,
            height: rect.height + 8,
          }}
        />
      )}

      <div
        className="fixed w-80 rounded-2xl border border-indigo-500/40 bg-zinc-900 p-4 shadow-2xl"
        style={{ top: tooltipTop, left: tooltipLeft }}
      >
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-400">
            Step {stepIdx + 1} of {STEPS.length}
          </span>
          <button
            type="button"
            data-edit-id="tutorial-close"
            aria-label="Close tutorial"
            onClick={onFinish}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <h3 className="mt-1.5 text-sm font-semibold text-zinc-100">{step.title}</h3>
        <p className="mt-1 text-xs leading-relaxed text-zinc-300">{step.description}</p>

        <div className="mt-4 flex items-center justify-between">
          <button
            type="button"
            disabled={stepIdx === 0}
            onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
            className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>

          {isLast ? (
            <button
              type="button"
              data-edit-id="tutorial-done"
              onClick={onFinish}
              className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
            >
              Finish
            </button>
          ) : (
            <button
              type="button"
              data-edit-id="tutorial-next"
              onClick={() => setStepIdx((i) => Math.min(STEPS.length - 1, i + 1))}
              className="flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
            >
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

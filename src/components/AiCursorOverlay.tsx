import { AnimatePresence, motion } from 'framer-motion';
import { Bot, Pause, Play, Square } from 'lucide-react';
import { useCursorStore } from '../mcp/cursorBus';
import { continueAiExecution, stopAiExecution } from '../mcp/executor';
import { useEditorStore } from '../store/useEditorStore';

export function AiCursorOverlay() {
  const cursor = useCursorStore();
  const showAiCursor = useEditorStore((s) => s.settings.showAiCursor);
  const aiActionRunning = useEditorStore((s) => s.aiActionRunning);
  const aiActionLabel = useEditorStore((s) => s.aiActionLabel);
  const aiPaused = useEditorStore((s) => s.aiPaused);

  return (
    <>
      {/* Animated AI Cursor */}
      <AnimatePresence>
        {cursor.visible && showAiCursor && (
          <motion.div
            key="ai-cursor"
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{
              opacity: 1,
              scale: cursor.dragging ? 0.94 : 1,
              x: cursor.x,
              y: cursor.y,
            }}
            exit={{ opacity: 0, scale: 0.8 }}
            transition={{ duration: 0.04, ease: 'linear' }}
            data-edit-id="ai-cursor"
            className="pointer-events-none fixed left-0 top-0 z-[9999]"
            style={{ willChange: 'transform' }}
          >
            {/* Click ripple */}
            {cursor.clicking && (
              <motion.div
                key={cursor.clickId}
                initial={{ scale: 0.3, opacity: 0.85 }}
                animate={{ scale: 2.2, opacity: 0 }}
                transition={{ duration: 0.35, ease: 'easeOut' }}
                className="absolute -left-4 -top-4 h-8 w-8 rounded-full border-2 border-indigo-400 bg-indigo-400/25"
              />
            )}

            {/* Grabbing ring */}
            {cursor.dragging && (
              <div className="absolute -left-3 -top-3 h-6 w-6 animate-pulse rounded-full border-2 border-amber-400/90 bg-amber-400/15" />
            )}

            {/* Arrow SVG */}
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              className="drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)]"
            >
              <path
                d="M4 2L20 11.5L12.5 13.5L9.5 21L4 2Z"
                fill={cursor.dragging ? '#f59e0b' : '#6366f1'}
                stroke="#ffffff"
                strokeWidth="1.75"
                strokeLinejoin="round"
              />
            </svg>

            {/* AI badge */}
            <div
              className={`ml-4 -mt-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide text-white shadow-md ${
                cursor.dragging ? 'bg-amber-500' : 'bg-indigo-600'
              }`}
            >
              <span>{cursor.dragging ? 'AI · DRAG' : 'AI'}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* AI Status / Pause / Stop Chip */}
      {aiActionRunning && (
        <div
          data-edit-id="ai-status-chip"
          className="fixed bottom-4 right-4 z-[9998] flex items-center gap-3 rounded-xl border border-indigo-500/40 bg-zinc-900/95 px-3.5 py-2 text-xs text-zinc-100 shadow-2xl backdrop-blur"
        >
          {aiPaused ? (
            <>
              <Pause className="h-4 w-4 text-amber-400" />
              <span className="font-medium text-amber-200">
                Paused ({aiActionLabel})
              </span>
              <button
                type="button"
                data-edit-id="ai-continue-button"
                onClick={() => continueAiExecution()}
                className="flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 font-medium text-white transition hover:bg-emerald-500"
              >
                <Play className="h-3 w-3" />
                <span>Continue</span>
              </button>
              <button
                type="button"
                data-edit-id="ai-stop-button"
                onClick={() => stopAiExecution()}
                className="flex items-center gap-1 rounded-md bg-red-600 px-2.5 py-1 font-medium text-white transition hover:bg-red-500"
              >
                <Square className="h-3 w-3" />
                <span>Stop</span>
              </button>
            </>
          ) : (
            <>
              <Bot className="h-4 w-4 animate-pulse text-indigo-400" />
              <span className="font-medium">
                AI is editing{aiActionLabel ? ` (${aiActionLabel})` : ''}…
              </span>
              <button
                type="button"
                data-edit-id="ai-stop-button"
                onClick={() => stopAiExecution()}
                className="flex items-center gap-1 rounded-md border border-red-500/40 bg-red-950/70 px-2.5 py-1 font-medium text-red-200 transition hover:bg-red-900/80"
                title="Stop AI action (Esc)"
              >
                <Square className="h-3 w-3" />
                <span>Stop (Esc)</span>
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
}

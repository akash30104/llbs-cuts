import { Keyboard, X } from 'lucide-react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  { keys: 'Space', desc: 'Play / Pause video preview' },
  { keys: 'I', desc: 'Set trim Start to current playhead' },
  { keys: 'O', desc: 'Set trim End to current playhead' },
  { keys: 'S', desc: 'Split clip at current playhead' },
  { keys: 'Ctrl / Cmd + Z', desc: 'Undo last edit or preset' },
  { keys: 'Shift + Ctrl / Cmd + Z', desc: 'Redo' },
  { keys: 'Ctrl / Cmd + O', desc: 'Open video' },
  { keys: 'Ctrl / Cmd + E', desc: 'Export video' },
  { keys: 'Esc', desc: 'Stop active AI cursor action' },
  { keys: '?', desc: 'Open Keyboard Shortcuts' },
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-title"
      className="fixed inset-0 z-[9990] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    >
      <div
        data-edit-id="shortcuts-modal"
        className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-5 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-indigo-400" />
            <h2 id="shortcuts-title" className="text-sm font-semibold text-zinc-100">
              Keyboard Shortcuts
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close shortcuts"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 divide-y divide-zinc-800/80 text-xs">
          {SHORTCUTS.map((item) => (
            <div key={item.keys} className="flex items-center justify-between py-2">
              <span className="text-zinc-300">{item.desc}</span>
              <kbd className="rounded border border-zinc-700 bg-zinc-950 px-2 py-0.5 font-mono text-[11px] text-zinc-200">
                {item.keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

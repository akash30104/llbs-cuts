import { useState } from 'react';
import { Bot, CheckCircle2, ChevronDown, ChevronRight, Loader2, XCircle } from 'lucide-react';
import { useEditorStore } from '../store/useEditorStore';

export function AiActivityPanel() {
  const activityLog = useEditorStore((s) => s.activityLog);
  const [open, setOpen] = useState(false);

  return (
    <div className="border-t border-zinc-800 pt-4">
      <button
        type="button"
        data-edit-id="ai-activity-toggle"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between text-xs font-semibold uppercase tracking-wider text-zinc-400 hover:text-zinc-200"
      >
        <span className="flex items-center gap-1.5">
          <Bot className="h-3.5 w-3.5" />
          <span>AI Activity ({activityLog.length})</span>
        </span>
        {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
      </button>

      {open && (
        <div
          data-edit-id="ai-activity-list"
          className="mt-2.5 max-h-56 space-y-2 overflow-y-auto pr-1"
        >
          {activityLog.length === 0 ? (
            <p className="rounded-lg border border-zinc-800 bg-zinc-950/50 p-2.5 text-xs text-zinc-500">
              No AI tool calls yet.
            </p>
          ) : (
            activityLog.map((item) => (
              <div
                key={item.id}
                className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-mono font-medium text-zinc-200">
                    {item.status === 'running' && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
                    )}
                    {item.status === 'success' && (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    )}
                    {item.status === 'error' && <XCircle className="h-3.5 w-3.5 text-red-400" />}
                    <span>{item.toolName}</span>
                  </div>
                  <span className="text-[10px] text-zinc-500">{item.timestamp}</span>
                </div>
                {Object.keys(item.args).length > 0 && (
                  <pre className="mt-1 overflow-x-auto font-mono text-[10px] text-zinc-400">
                    {JSON.stringify(item.args)}
                  </pre>
                )}
                {item.message && (
                  <p
                    className={`mt-1 text-[11px] ${
                      item.status === 'error'
                        ? 'text-red-300'
                        : item.message.includes('Warnings:')
                          ? 'text-amber-300'
                          : 'text-zinc-300'
                    }`}
                  >
                    {item.message}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

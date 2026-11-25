import { useState } from 'react';
import { AlertTriangle, Check, Copy, MessageSquare, X } from 'lucide-react';
import { useEditorStore } from '../store/useEditorStore';

export interface AppErrorInfo {
  title: string;
  message: string;
  details?: string;
}

interface ErrorModalProps {
  error: AppErrorInfo | null;
  onClose: () => void;
}

export function ErrorModal({ error, onClose }: ErrorModalProps) {
  const [copied, setCopied] = useState(false);
  const openFeedback = useEditorStore((s) => s.openFeedback);

  if (!error) return null;

  const fullText = [error.title, error.message, error.details].filter(Boolean).join('\n\n');

  const handleCopy = async () => {
    await navigator.clipboard.writeText(fullText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleReport = () => {
    onClose();
    openFeedback(`${error.title}: ${error.message}`);
  };

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="error-modal-title"
      className="fixed inset-0 z-[9995] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div
        data-edit-id="error-modal"
        className="w-full max-w-md rounded-2xl border border-red-500/40 bg-zinc-900 p-5 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <div className="flex items-center gap-2 text-red-400">
            <AlertTriangle className="h-4 w-4" />
            <h3 id="error-modal-title" className="text-sm font-semibold text-zinc-100">
              {error.title}
            </h3>
          </div>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-zinc-200">{error.message}</p>

        {error.details && (
          <pre className="mt-3 max-h-36 overflow-auto rounded-lg border border-zinc-800 bg-zinc-950 p-2.5 font-mono text-[11px] text-zinc-400">
            {error.details}
          </pre>
        )}

        <div className="mt-4 flex flex-wrap justify-between gap-2">
          <button
            type="button"
            data-edit-id="error-report-problem"
            onClick={handleReport}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>Report a problem</span>
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              data-edit-id="error-copy-details"
              onClick={() => void handleCopy()}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied' : 'Copy details'}</span>
            </button>
            <button
              type="button"
              data-edit-id="error-dismiss"
              onClick={onClose}
              className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
            >
              OK
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

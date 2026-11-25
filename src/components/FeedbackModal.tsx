import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Mail, MessageSquare, X } from 'lucide-react';
import { useEditorStore } from '../store/useEditorStore';

type FeedbackType = 'Bug' | 'Idea' | 'Question';

const CONTACT_EMAIL = 'support@example.com';
const GITHUB_REPO = 'akash30104/llbs-cuts';

export function FeedbackModal() {
  const open = useEditorStore((s) => s.feedbackOpen);
  const initialMessage = useEditorStore((s) => s.feedbackInitialMessage);
  const closeFeedback = useEditorStore((s) => s.closeFeedback);
  const setToast = useEditorStore((s) => s.setToast);

  const [type, setType] = useState<FeedbackType>('Bug');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [includeDiagnostics, setIncludeDiagnostics] = useState(true);
  const [diagText, setDiagText] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    setType(initialMessage ? 'Bug' : 'Idea');
    setMessage(initialMessage || '');
    setCopied(false);

    Promise.all([
      window.videoEditorAPI?.getAppInfo?.().catch(() => null),
      window.videoEditorAPI?.getRecentLogs?.().catch(() => []),
    ]).then(([info, logs]) => {
      const header = [
        `App: ${info?.name ?? 'LLBS Cuts'} v${info?.version ?? '1.0.0'}`,
        `OS: ${info?.platform ?? 'unknown'} (${info?.arch ?? 'unknown'})`,
      ].join('\n');
      const logLines = Array.isArray(logs) ? logs.slice(-100).join('\n') : '';
      setDiagText(`${header}\n\nRecent logs (file names only):\n${logLines || '(none)'}`);
    });
  }, [open, initialMessage]);

  if (!open) return null;

  const buildBody = () => {
    const parts = [
      `Type: ${type}`,
      email.trim() ? `Reply email: ${email.trim()}` : null,
      '',
      message.trim() || '(no message entered)',
    ].filter((x) => x !== null);

    if (includeDiagnostics && diagText) {
      parts.push('', '--- Diagnostic Info ---', diagText);
    }
    return parts.join('\n');
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(buildBody());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleEmail = async () => {
    const subject = `[LLBS Cuts ${type}] Feedback`;
    const body = buildBody().slice(0, 1800);
    const url = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    try {
      await window.videoEditorAPI.openExternal(url);
    } catch {
      await handleCopy();
      setToast({ type: 'info', text: 'Email client unavailable — feedback copied to clipboard.' });
    }
  };

  const handleGitHubIssue = async () => {
    const title = `[${type}] ${(message.trim().split('\n')[0] || 'Feedback').slice(0, 70)}`;
    const body = buildBody().slice(0, 3500);
    const url = `https://github.com/${GITHUB_REPO}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
    try {
      await window.videoEditorAPI.openExternal(url);
    } catch {
      await handleCopy();
      setToast({ type: 'info', text: 'Could not open browser — feedback copied to clipboard.' });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="feedback-modal-title"
      className="fixed inset-0 z-[9996] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div
        data-edit-id="feedback-modal"
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-indigo-400" />
            <h2 id="feedback-modal-title" className="text-sm font-semibold text-zinc-100">
              Send Feedback
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close feedback modal"
            onClick={closeFeedback}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-5 text-xs">
          <p className="text-zinc-400">
            Nothing is uploaded automatically. Clicking Send opens your email app or GitHub Issues
            with your message pre-filled so you can review before sending.
          </p>

          <div>
            <label htmlFor="feedback-type" className="mb-1 block text-zinc-300">
              Feedback type
            </label>
            <select
              id="feedback-type"
              data-edit-id="feedback-type"
              value={type}
              onChange={(e) => setType(e.target.value as FeedbackType)}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-zinc-100"
            >
              <option value="Bug">Bug</option>
              <option value="Idea">Idea</option>
              <option value="Question">Question</option>
            </select>
          </div>

          <div>
            <label htmlFor="feedback-message" className="mb-1 block text-zinc-300">
              Message
            </label>
            <textarea
              id="feedback-message"
              data-edit-id="feedback-message"
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Describe what happened or what you'd like to see..."
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-3 text-zinc-100 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="feedback-email" className="mb-1 block text-zinc-300">
              Email (optional)
            </label>
            <input
              id="feedback-email"
              data-edit-id="feedback-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-zinc-100 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
            <input
              type="checkbox"
              data-edit-id="feedback-include-diagnostics"
              checked={includeDiagnostics}
              onChange={(e) => setIncludeDiagnostics(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-zinc-600 bg-zinc-900 text-indigo-500"
            />
            <div>
              <span className="block font-medium text-zinc-200">Include diagnostic info</span>
              <span className="text-[11px] text-zinc-400">
                App version, OS version, and last 100 log lines (file names only — no video paths or media).
              </span>
            </div>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 px-5 py-3">
          <button
            type="button"
            data-edit-id="feedback-copy"
            onClick={() => void handleCopy()}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? 'Copied' : 'Copy to clipboard'}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-edit-id="feedback-send-email"
              onClick={() => void handleEmail()}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
            >
              <Mail className="h-3.5 w-3.5" />
              <span>Email</span>
            </button>
            <button
              type="button"
              data-edit-id="feedback-send-github"
              onClick={() => void handleGitHubIssue()}
              className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-500"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>GitHub Issue</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

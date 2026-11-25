import { useEffect, useState } from 'react';
import { Check, CheckCircle2, Copy, Plug, Sparkles, X, XCircle } from 'lucide-react';
import { useEditorStore } from '../store/useEditorStore';
import type { McpConfigInfo } from '../vite-env';

interface ConnectAiModalProps {
  open: boolean;
  onClose: () => void;
}

const EXAMPLE_PROMPTS = [
  'Open /path/to/video.mp4, trim from 5 seconds to 12 seconds, crop to 9:16, and export to /path/to/out.mp4.',
  'Apply the Fast Reel preset to this video.',
  'Split the clip at 8.5 seconds and delete the second clip.',
  'List my presets tagged "reels" and preview Quick 15s Reel.',
  'Undo the last edit and export the current range.',
];

export function ConnectAiModal({ open, onClose }: ConnectAiModalProps) {
  const mcpConnected = useEditorStore((s) => s.mcpConnected);
  const [info, setInfo] = useState<McpConfigInfo | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedPromptIdx, setCopiedPromptIdx] = useState<number | null>(null);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTestResult(null);
    window.videoEditorAPI
      ?.getMcpConfigInfo()
      .then((res) => setInfo(res))
      .catch(() => {});
  }, [open]);

  if (!open) return null;

  const serverPath = info?.serverPath ?? '<absolute path to dist-mcp/server.js>';
  const configJson = JSON.stringify(
    {
      mcpServers: {
        'llbs-cuts': {
          command: 'node',
          args: [serverPath],
        },
      },
    },
    null,
    2
  );

  const handleCopy = async () => {
    await navigator.clipboard.writeText(configJson);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleTestConnection = async () => {
    setTesting(true);
    try {
      const res = await window.videoEditorAPI.testMcpConnection();
      setTestResult(res);
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Connection test failed.',
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="connect-ai-title"
      className="fixed inset-0 z-[9990] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    >
      <div
        data-edit-id="connect-ai-modal"
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Plug className="h-4 w-4 text-indigo-400" />
            <h3 id="connect-ai-title" className="text-sm font-semibold text-zinc-100">
              Connect Antigravity (MCP)
            </h3>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                mcpConnected
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-red-500/15 text-red-300'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${mcpConnected ? 'bg-emerald-400' : 'bg-red-400'}`}
              />
              {mcpConnected ? 'Connected' : 'Waiting for AI client'}
            </span>
          </div>
          <button
            type="button"
            data-edit-id="close-connect-ai-modal"
            aria-label="Close Connect AI modal"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-5">
          <div>
            <p className="text-xs text-zinc-400">
              Paste this configuration into Antigravity&apos;s MCP settings. Keep LLBS Cuts open while the AI edits.
            </p>

            <div className="relative mt-2.5">
              <pre className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-950 p-3.5 font-mono text-xs text-zinc-200">
                {configJson}
              </pre>
              <button
                type="button"
                data-edit-id="copy-mcp-config-button"
                onClick={() => void handleCopy()}
                className="absolute right-2.5 top-2.5 flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Test connection */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
            <div className="min-w-0 flex-1 text-xs">
              {testResult ? (
                <div
                  className={`flex items-center gap-1.5 ${
                    testResult.ok ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                >
                  {testResult.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  ) : (
                    <XCircle className="h-4 w-4 shrink-0 text-amber-400" />
                  )}
                  <span>{testResult.message}</span>
                </div>
              ) : (
                <span className="text-zinc-400">
                  Verify that Antigravity is linked and editor tools respond.
                </span>
              )}
            </div>
            <button
              type="button"
              data-edit-id="test-mcp-connection-button"
              disabled={testing}
              onClick={() => void handleTestConnection()}
              className="shrink-0 rounded-lg border border-indigo-500/40 bg-indigo-600/20 px-3 py-1.5 text-xs font-medium text-indigo-200 hover:bg-indigo-600/30 disabled:opacity-50"
            >
              {testing ? 'Testing…' : 'Test connection'}
            </button>
          </div>

          {/* AI Guide with 5 example prompts */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
              <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
              <span>AI Guide — 5 Example Prompts</span>
            </div>
            <div className="space-y-1.5">
              {EXAMPLE_PROMPTS.map((prompt, idx) => (
                <div
                  key={prompt}
                  className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800/80 bg-zinc-900/70 px-2.5 py-1.5 text-[11px] text-zinc-300"
                >
                  <span>
                    {idx + 1}. &ldquo;{prompt}&rdquo;
                  </span>
                  <button
                    type="button"
                    aria-label={`Copy prompt ${idx + 1}`}
                    onClick={() => {
                      void navigator.clipboard.writeText(prompt);
                      setCopiedPromptIdx(idx);
                      setTimeout(() => setCopiedPromptIdx(null), 1500);
                    }}
                    className="shrink-0 rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                  >
                    {copiedPromptIdx === idx ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3 text-[11px] text-zinc-400">
            <p className="font-medium text-zinc-300">Path notes:</p>
            <p className="mt-1">
              • macOS: forward slashes (e.g. <code>/Applications/LLBS Cuts.app/Contents/Resources/dist-mcp/server.js</code> when installed)
            </p>
            <p>
              • Windows: escape backslashes in JSON (e.g. <code>C:\\Program Files\\LLBS Cuts\\resources\\dist-mcp\\server.js</code> when installed)
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { Check, Copy, Sparkles } from 'lucide-react';
import { GUIDE_CONTENT } from '../content';

export function GuidePage() {
  const [osTab, setOsTab] = useState<'mac' | 'win'>('mac');
  const [copiedConfig, setCopiedConfig] = useState(false);

  const serverPath = osTab === 'mac' ? GUIDE_CONTENT.macPathExample : GUIDE_CONTENT.winPathExample;
  const snippet = `{
  "mcpServers": {
    "llbs-cuts": {
      "command": "node",
      "args": ["${serverPath}"]
    }
  }
}`;

  return (
    <div className="mx-auto max-w-3xl space-y-8 py-10">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
          {GUIDE_CONTENT.title}
        </h1>
        <p className="mt-2 text-base text-zinc-600 dark:text-zinc-400">{GUIDE_CONTENT.subtitle}</p>
      </div>

      <div className="space-y-4">
        {GUIDE_CONTENT.steps.map((s) => (
          <div
            key={s.title}
            className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900/70"
          >
            <h2 className="text-base font-bold text-zinc-900 dark:text-white">{s.title}</h2>
            <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">{s.detail}</p>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setOsTab('mac')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                osTab === 'mac'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
              }`}
            >
              macOS
            </button>
            <button
              type="button"
              onClick={() => setOsTab('win')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                osTab === 'win'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
              }`}
            >
              Windows
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(snippet);
              setCopiedConfig(true);
              setTimeout(() => setCopiedConfig(false), 2000);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            {copiedConfig ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copiedConfig ? 'Copied' : 'Copy JSON'}</span>
          </button>
        </div>
        <pre className="overflow-x-auto rounded-xl bg-zinc-950 p-4 font-mono text-xs text-zinc-100">
          {snippet}
        </pre>
      </div>

      <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="mb-3 flex items-center gap-2 text-sm font-bold text-zinc-900 dark:text-white">
          <Sparkles className="h-4 w-4 text-indigo-500" />
          <span>5 Example Prompts</span>
        </div>
        <ol className="space-y-2 text-sm text-zinc-700 dark:text-zinc-300">
          {GUIDE_CONTENT.prompts.map((p, i) => (
            <li key={p} className="rounded-lg bg-zinc-100 px-3.5 py-2.5 dark:bg-zinc-950">
              {i + 1}. &ldquo;{p}&rdquo;
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  FolderGit2,
  GitCommitHorizontal,
  Hammer,
  Loader2,
  Play,
  RotateCcw,
  RefreshCw,
  Settings,
  Square,
  Terminal,
  XCircle,
} from 'lucide-react';
import type { SwarmProvider } from '../../electron/settingsSchema';
import { useEditorStore } from '../store/useEditorStore';
import type { SwarmStage, SwarmStatus } from '../vite-env';

interface SwarmRebuildPanelProps {
  disabled?: boolean;
}

const STAGE_ORDER: Array<{ key: SwarmStage; label: string }> = [
  { key: 'architect', label: 'Architect' },
  { key: 'editing', label: 'Edit AI' },
  { key: 'verifying', label: 'Verify' },
  { key: 'rebuilding', label: 'Build' },
  { key: 'git', label: 'Git Push' },
];

const QUICK_PROMPTS = [
  { label: 'Run Tests & Rebuild App', text: 'Run verification tests and rebuild app bundle' },
  { label: 'Disable Backseat Transitions', text: 'disable transitions on ref-backseat-qa' },
  { label: 'Rich LUT Color Pop', text: 'set color LUT default contrast 1.22 saturation 1.18' },
];

export function SwarmRebuildPanel({ disabled = false }: SwarmRebuildPanelProps) {
  const settings = useEditorStore((s) => s.settings);
  const setToast = useEditorStore((s) => s.setToast);
  const setSettingsOpen = useEditorStore((s) => s.setSettingsOpen);

  const swarmBusy = useEditorStore((s) => s.swarmBusy);
  const setSwarmBusy = useEditorStore((s) => s.setSwarmBusy);
  const swarmProgress = useEditorStore((s) => s.swarmProgress);
  const setSwarmProgress = useEditorStore((s) => s.setSwarmProgress);
  const swarmLogs = useEditorStore((s) => s.swarmLogs);
  const appendSwarmLog = useEditorStore((s) => s.appendSwarmLog);
  const clearSwarmLogs = useEditorStore((s) => s.clearSwarmLogs);
  const swarmLastResult = useEditorStore((s) => s.swarmLastResult);
  const setSwarmLastResult = useEditorStore((s) => s.setSwarmLastResult);
  const swarmPendingPrompt = useEditorStore((s) => s.swarmPendingPrompt);
  const setSwarmPendingPrompt = useEditorStore((s) => s.setSwarmPendingPrompt);

  const [status, setStatus] = useState<SwarmStatus | null>(null);
  const [prompt, setPrompt] = useState('');
  const [provider, setProvider] = useState<SwarmProvider>(settings.swarm?.provider ?? 'auto');
  const [runTests, setRunTests] = useState(settings.swarm?.autoRunTests ?? true);
  const [rebuildApp, setRebuildApp] = useState(settings.swarm?.autoRebuildApp ?? true);
  const [gitPush, setGitPush] = useState(settings.swarm?.autoGitPush ?? false);
  const logEndRef = useRef<HTMLDivElement>(null);

  const refreshStatus = async () => {
    try {
      const st = await window.videoEditorAPI.getSwarmStatus(settings.swarm?.repoPath);
      setStatus(st);
    } catch {
      // ignore initial status fetch errors
    }
  };

  useEffect(() => {
    void refreshStatus();
  }, [settings.swarm?.repoPath]);

  useEffect(() => {
    setProvider(settings.swarm?.provider ?? 'auto');
    setRunTests(settings.swarm?.autoRunTests ?? true);
    setRebuildApp(settings.swarm?.autoRebuildApp ?? true);
    setGitPush(settings.swarm?.autoGitPush ?? false);
  }, [
    settings.swarm?.provider,
    settings.swarm?.autoRunTests,
    settings.swarm?.autoRebuildApp,
    settings.swarm?.autoGitPush,
  ]);

  useEffect(() => {
    const offProg = window.videoEditorAPI.onSwarmProgress((ev) => setSwarmProgress(ev));
    const offLog = window.videoEditorAPI.onSwarmLog((ev) => appendSwarmLog(ev));
    return () => {
      offProg();
      offLog();
    };
  }, [setSwarmProgress, appendSwarmLog]);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [swarmLogs.length]);

  useEffect(() => {
    if (swarmPendingPrompt && !swarmBusy) {
      const pending = swarmPendingPrompt;
      setSwarmPendingPrompt('');
      setPrompt(pending);
      void handleRun(pending);
    }
  }, [swarmPendingPrompt, swarmBusy]);

  const handleChooseRepo = async () => {
    try {
      const chosen = await window.videoEditorAPI.chooseSwarmRepo();
      if (chosen) {
        await refreshStatus();
        setToast({ type: 'success', text: `Swarm repo linked: ${chosen}` });
      }
    } catch (err) {
      setToast({ type: 'error', text: err instanceof Error ? err.message : 'Invalid repo folder.' });
    }
  };

  const handleRun = async (overridePrompt?: string) => {
    const text = (overridePrompt ?? prompt).trim();
    if (!text || swarmBusy || disabled) return;

    clearSwarmLogs();
    setSwarmLastResult(null);
    setSwarmBusy(true);
    try {
      const res = await window.videoEditorAPI.runSwarmRebuild({
        instruction: text,
        provider,
        runTests,
        rebuildApp,
        gitPush,
      });
      setSwarmLastResult(res);
      await refreshStatus();
      if (res.ok) {
        setToast({ type: 'success', text: res.summary });
      } else if (!res.cancelled) {
        setToast({ type: 'error', text: res.summary });
      }
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Swarm Rebuild failed.',
      });
    } finally {
      setSwarmBusy(false);
    }
  };

  const handleRollback = async () => {
    if (swarmBusy) return;
    try {
      const res = await window.videoEditorAPI.rollbackSwarmRebuild();
      await refreshStatus();
      setToast({ type: 'info', text: res.summary });
    } catch (err) {
      setToast({ type: 'error', text: err instanceof Error ? err.message : 'Rollback failed.' });
    }
  };

  const handleCommitPush = async () => {
    if (swarmBusy) return;
    setSwarmBusy(true);
    try {
      const msg = prompt.trim() ? `swarm: ${prompt.trim().slice(0, 60)}` : 'swarm: rebuild & sync';
      const res = await window.videoEditorAPI.commitAndPushSwarm(msg);
      await refreshStatus();
      setToast({
        type: 'success',
        text: `Pushed commit ${res.commitHash || ''} to GitHub.`,
      });
    } catch (err) {
      setToast({ type: 'error', text: err instanceof Error ? err.message : 'Git push failed.' });
    } finally {
      setSwarmBusy(false);
    }
  };

  const activeKeyReady = Boolean(
    settings.swarm?.apiKey?.trim() ||
      status?.hasEnvGeminiKey ||
      status?.hasEnvOpenAiKey ||
      status?.hasEnvAnthropicKey ||
      (status?.detectedClis.length ?? 0) > 0
  );

  const curStageIdx = STAGE_ORDER.findIndex((s) => s.key === swarmProgress?.stage);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5 text-xs">
      {/* Header & Repo Status */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-semibold text-zinc-100">
            <Hammer className="h-3.5 w-3.5 text-amber-400" />
            <span>Swarm Rebuild Agent</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void handleChooseRepo()}
              disabled={swarmBusy}
              className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
              title="Link llbs-cuts repository folder"
            >
              <FolderGit2 className="h-3 w-3 text-sky-400" />
              <span>Repo</span>
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-200 hover:bg-zinc-700"
              title="Configure Swarm API Key & Model"
            >
              <Settings className="h-3 w-3 text-zinc-300" />
              <span>Keys</span>
            </button>
          </div>
        </div>

        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
          <span
            className={`rounded px-1.5 py-0.5 font-medium ${
              status?.validRepo
                ? 'bg-emerald-950/70 text-emerald-300'
                : 'bg-red-950/70 text-red-300'
            }`}
          >
            {status?.validRepo ? `${status.branch || 'main'} · ${status.dirtyCount} modified` : 'Repo not linked'}
          </span>
          <span
            className={`rounded px-1.5 py-0.5 font-medium ${
              activeKeyReady
                ? 'bg-indigo-950/70 text-indigo-300'
                : 'bg-amber-950/60 text-amber-300'
            }`}
          >
            {status?.detectedClis.length
              ? `CLI: ${status.detectedClis[0]}`
              : settings.swarm?.apiKey
                ? 'API Key Ready'
                : 'Local + Build Mode'}
          </span>
        </div>

        {status?.repoPath && (
          <p className="mt-1 truncate font-mono text-[10px] text-zinc-500" title={status.repoPath}>
            {status.repoPath}
          </p>
        )}
      </div>

      {/* Quick Prompts */}
      <div className="flex flex-wrap gap-1">
        {QUICK_PROMPTS.map((qp) => (
          <button
            key={qp.label}
            type="button"
            disabled={swarmBusy || disabled}
            onClick={() => setPrompt(qp.text)}
            className="rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-[10px] text-zinc-300 hover:border-amber-500/50 hover:text-amber-200 disabled:opacity-40"
          >
            {qp.label}
          </button>
        ))}
      </div>

      {/* Instruction Box */}
      <div className="flex flex-col gap-2 rounded-xl border border-zinc-800 bg-zinc-950/60 p-2.5">
        <textarea
          rows={3}
          data-edit-id="swarm-instruction-input"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              void handleRun();
            }
          }}
          placeholder="Describe any edit to LLBS Cuts (e.g. 'Make Hook Title bigger, remove transitions on Backseat QA, test, rebuild & push')..."
          className="w-full resize-none rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-300">
          <select
            value={provider}
            onChange={(e) => setProvider(e.target.value as SwarmProvider)}
            disabled={swarmBusy}
            className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200"
            aria-label="Swarm provider"
          >
            <option value="auto">Provider: Auto</option>
            <option value="gemini">Gemini API</option>
            <option value="openai">OpenAI API</option>
            <option value="anthropic">Claude API</option>
            <option value="cli">Local CLI (claude/gemini/codex)</option>
            <option value="local">Offline Rules Only</option>
          </select>

          <div className="flex items-center gap-2.5">
            <label className="flex cursor-pointer items-center gap-1">
              <input
                type="checkbox"
                checked={runTests}
                onChange={(e) => setRunTests(e.target.checked)}
                disabled={swarmBusy}
                className="h-3 w-3 accent-amber-500"
              />
              <span>Tests</span>
            </label>
            <label className="flex cursor-pointer items-center gap-1">
              <input
                type="checkbox"
                checked={rebuildApp}
                onChange={(e) => setRebuildApp(e.target.checked)}
                disabled={swarmBusy}
                className="h-3 w-3 accent-amber-500"
              />
              <span>Rebuild</span>
            </label>
            <label className="flex cursor-pointer items-center gap-1">
              <input
                type="checkbox"
                checked={gitPush}
                onChange={(e) => setGitPush(e.target.checked)}
                disabled={swarmBusy}
                className="h-3 w-3 accent-amber-500"
              />
              <span>Push</span>
            </label>
          </div>
        </div>

        <div className="flex gap-1.5">
          {swarmBusy ? (
            <button
              type="button"
              onClick={() => void window.videoEditorAPI.cancelSwarmRebuild()}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-red-600 py-2 font-semibold text-white hover:bg-red-500"
            >
              <Square className="h-3.5 w-3.5" />
              <span>Stop Swarm</span>
            </button>
          ) : (
            <button
              type="button"
              data-edit-id="run-swarm-rebuild-button"
              disabled={!prompt.trim() || !status?.validRepo || disabled}
              onClick={() => void handleRun()}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-amber-500 py-2 font-semibold text-zinc-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Play className="h-3.5 w-3.5" />
              <span>Run Swarm Rebuild</span>
            </button>
          )}

          <button
            type="button"
            disabled={swarmBusy || !status?.isGitRepo}
            onClick={() => void handleCommitPush()}
            className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-2 font-medium text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
            title="Commit & push changes to GitHub"
          >
            <GitCommitHorizontal className="h-3.5 w-3.5 text-emerald-400" />
            <span>Push</span>
          </button>
        </div>
      </div>

      {/* Multi-Agent Stage Pipeline Indicator */}
      {(swarmBusy || swarmProgress) && (
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-2">
          <div className="flex items-center justify-between gap-1 text-[10px]">
            {STAGE_ORDER.map((st, idx) => {
              const isDone =
                swarmProgress?.stage === 'done' || (curStageIdx >= 0 && idx < curStageIdx);
              const isActive = swarmProgress?.stage === st.key && swarmBusy;
              return (
                <div
                  key={st.key}
                  className={`flex flex-1 items-center justify-center gap-1 rounded py-1 font-medium ${
                    isActive
                      ? 'bg-amber-500/20 text-amber-300'
                      : isDone
                        ? 'bg-emerald-950/60 text-emerald-300'
                        : 'bg-zinc-900 text-zinc-500'
                  }`}
                >
                  {isActive && <Loader2 className="h-2.5 w-2.5 animate-spin" />}
                  {isDone && !isActive && <CheckCircle2 className="h-2.5 w-2.5" />}
                  <span>{st.label}</span>
                </div>
              );
            })}
          </div>
          {swarmProgress?.statusText && (
            <p className="mt-1.5 truncate text-[10px] text-zinc-400">{swarmProgress.statusText}</p>
          )}
        </div>
      )}

      {/* Live Output Logs */}
      <div className="flex min-h-0 flex-1 flex-col rounded-xl border border-zinc-800 bg-black/50 p-2">
        <div className="mb-1 flex items-center justify-between text-[10px] text-zinc-400">
          <span className="flex items-center gap-1 font-medium">
            <Terminal className="h-3 w-3 text-emerald-400" />
            Agent Build Console
          </span>
          {swarmLogs.length > 0 && (
            <button
              type="button"
              onClick={clearSwarmLogs}
              className="text-zinc-500 hover:text-zinc-300"
            >
              Clear
            </button>
          )}
        </div>
        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto font-mono text-[10px] leading-relaxed">
          {swarmLogs.length === 0 ? (
            <div className="flex h-full items-center justify-center text-center text-zinc-600">
              <div className="max-w-[230px] space-y-1">
                <Bot className="mx-auto h-5 w-5 text-zinc-500" />
                <p>Cursor Agent Mode inside LLBS Cuts: edit code, run checks, rebuild, push to git, or relaunch.</p>
              </div>
            </div>
          ) : (
            swarmLogs.map((entry, idx) => (
              <div
                key={`${entry.timestamp}-${idx}`}
                className={`break-words ${
                  entry.level === 'error'
                    ? 'text-red-400'
                    : entry.level === 'warn'
                      ? 'text-amber-300'
                      : entry.level === 'success'
                        ? 'text-emerald-400'
                        : 'text-zinc-300'
                }`}
              >
                <span className="text-zinc-500">[{entry.agent}] </span>
                <span>{entry.line}</span>
              </div>
            ))
          )}
          <div ref={logEndRef} />
        </div>
      </div>

      {/* Post-Run Summary & Rollback / Relaunch Actions */}
      {(swarmLastResult || status?.hasRollbackBackup) && (
        <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950/70 p-2">
          <div className="flex items-center gap-1.5 text-[11px]">
            {swarmLastResult?.ok ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            ) : swarmLastResult ? (
              <XCircle className="h-3.5 w-3.5 text-red-400" />
            ) : null}
            <span className="max-w-[160px] truncate text-zinc-300">
              {swarmLastResult?.summary || status?.lastBackupSummary || 'Backup ready'}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {status?.hasRollbackBackup && (
              <button
                type="button"
                disabled={swarmBusy}
                onClick={() => void handleRollback()}
                className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[10px] text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
              >
                <RotateCcw className="h-3 w-3 text-amber-300" />
                <span>Rollback</span>
              </button>
            )}
            {swarmLastResult?.needsRelaunch && (
              <button
                type="button"
                onClick={() => void window.videoEditorAPI.relaunchSwarmApp()}
                className="flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-emerald-500"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Relaunch App</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

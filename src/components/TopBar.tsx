import { useState } from 'react';
import { Download, Film, FolderOpen, Gauge, Plug, Redo2, Settings, Undo2 } from 'lucide-react';
import { editEngine } from '../editEngine';
import { type CursorSpeed, useEditorStore } from '../store/useEditorStore';
import { ConnectAiModal } from './ConnectAiModal';
import { SettingsModal } from './SettingsModal';

interface TopBarProps {
  disabled?: boolean;
}

export function TopBar({ disabled = false }: TopBarProps) {
  const sourcePath = useEditorStore((s) => s.project.sourcePath);
  const isLoading = useEditorStore((s) => s.isLoadingVideo);
  const isExporting = useEditorStore((s) => s.isExporting);
  const canUndo = useEditorStore((s) => s.historyPast.length > 0);
  const canRedo = useEditorStore((s) => s.historyFuture.length > 0);
  const cursorSpeed = useEditorStore((s) => s.cursorSpeed);
  const setCursorSpeed = useEditorStore((s) => s.setCursorSpeed);
  const setSettings = useEditorStore((s) => s.setSettings);
  const mcpConnected = useEditorStore((s) => s.mcpConnected);
  const settingsOpen = useEditorStore((s) => s.settingsOpen);
  const setSettingsOpen = useEditorStore((s) => s.setSettingsOpen);

  const [connectOpen, setConnectOpen] = useState(false);

  const handleOpen = async () => {
    if (disabled || isLoading || isExporting) return;
    try {
      const selected = await window.videoEditorAPI.openVideoDialog();
      if (selected) {
        await editEngine.loadVideo(selected);
      }
    } catch (err) {
      useEditorStore.getState().setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to open video.',
      });
    }
  };

  const handleExport = async () => {
    if (disabled || !sourcePath || isExporting) return;
    try {
      const baseName = sourcePath.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, '') || 'edited';
      const outputPath = await window.videoEditorAPI.saveVideoDialog(`${baseName}-edited.mp4`);
      if (outputPath) {
        await editEngine.exportVideo(outputPath);
      }
    } catch {
      // Toast already handled by editEngine.exportVideo
    }
  };

  return (
    <>
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-zinc-800 bg-zinc-900/90 px-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <Film className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-sm font-semibold tracking-tight text-zinc-100">LLBS Cuts</h1>
            {sourcePath && (
              <p className="max-w-[280px] truncate text-[11px] text-zinc-400" title={sourcePath}>
                {sourcePath.split(/[\\/]/).pop()}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Cursor Speed Setting */}
          <div
            className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/80 px-2.5 py-1.5 text-xs text-zinc-300"
            title="AI Cursor Speed"
          >
            <Gauge className="h-3.5 w-3.5 text-indigo-400" />
            <select
              data-edit-id="cursor-speed-select"
              aria-label="AI cursor speed"
              value={cursorSpeed}
              onChange={(e) => {
                const next = e.target.value as CursorSpeed;
                setCursorSpeed(next);
                window.videoEditorAPI?.updateSettings?.({ cursorSpeed: next }).then(setSettings).catch(() => {});
              }}
              className="bg-transparent text-xs font-medium text-zinc-100 focus:outline-none"
            >
              <option value="slow" className="bg-zinc-900">Slow</option>
              <option value="normal" className="bg-zinc-900">Normal</option>
              <option value="fast" className="bg-zinc-900">Fast</option>
              <option value="instant" className="bg-zinc-900">Instant</option>
            </select>
          </div>

          {/* Connect AI button */}
          <button
            type="button"
            data-edit-id="connect-ai-button"
            onClick={() => setConnectOpen(true)}
            className="flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-100 transition hover:bg-zinc-700"
          >
            <span
              data-edit-id="mcp-status-dot"
              className={`h-2 w-2 rounded-full ${
                mcpConnected ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]' : 'bg-red-400'
              }`}
            />
            <Plug className="h-3.5 w-3.5" />
            <span>Connect AI</span>
          </button>

          <button
            type="button"
            data-edit-id="settings-button"
            aria-label="Open settings"
            onClick={() => setSettingsOpen(true)}
            title="Settings"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-200 transition hover:bg-zinc-700"
          >
            <Settings className="h-4 w-4" />
          </button>

          <button
            type="button"
            data-edit-id="undo-button"
            disabled={disabled || !canUndo || isExporting}
            onClick={() => editEngine.undo()}
            title="Undo (Ctrl/Cmd+Z)"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-200 transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Undo2 className="h-4 w-4" />
          </button>

          <button
            type="button"
            data-edit-id="redo-button"
            disabled={disabled || !canRedo || isExporting}
            onClick={() => editEngine.redo()}
            title="Redo (Shift+Ctrl/Cmd+Z)"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-200 transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Redo2 className="h-4 w-4" />
          </button>

          <button
            type="button"
            data-edit-id="open-button"
            disabled={disabled || isLoading || isExporting}
            onClick={handleOpen}
            className="flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-800 px-3.5 py-2 text-sm font-medium text-zinc-100 transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <FolderOpen className="h-4 w-4" />
            <span>{isLoading ? 'Loading...' : 'Open video'}</span>
          </button>

          <button
            type="button"
            data-edit-id="export-button"
            disabled={disabled || !sourcePath || isExporting}
            onClick={handleExport}
            className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            <span>{isExporting ? 'Exporting...' : 'Export'}</span>
          </button>
        </div>
      </header>

      <ConnectAiModal open={connectOpen} onClose={() => setConnectOpen(false)} />
      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </>
  );
}

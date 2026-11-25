import { FolderOpen, RotateCcw, Settings, X } from 'lucide-react';
import type { AiProvider, CursorSpeed, ExportQuality, ThemeMode } from '../../electron/settingsSchema';
import { useEditorStore } from '../store/useEditorStore';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

export function SettingsModal({ open, onClose }: SettingsModalProps) {
  const settings = useEditorStore((s) => s.settings);
  const setSettings = useEditorStore((s) => s.setSettings);
  const setToast = useEditorStore((s) => s.setToast);

  if (!open) return null;

  const update = async (patch: Partial<typeof settings>) => {
    try {
      const next = await window.videoEditorAPI.updateSettings(patch);
      setSettings(next);
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save settings.',
      });
    }
  };

  const handleChooseFolder = async () => {
    const folder = await window.videoEditorAPI.chooseExportFolder();
    if (folder) {
      await update({ defaultExportFolder: folder });
    }
  };

  const handleReset = async () => {
    const next = await window.videoEditorAPI.resetSettings();
    setSettings(next);
    setToast({ type: 'info', text: 'All settings reset to defaults.' });
  };

  return (
    <div
      className="fixed inset-0 z-[9990] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div
        data-edit-id="settings-modal"
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Settings className="h-4 w-4 text-indigo-400" />
            <h2 id="settings-modal-title" className="text-sm font-semibold text-zinc-100">
              Settings
            </h2>
          </div>
          <button
            type="button"
            data-edit-id="close-settings-button"
            aria-label="Close settings"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-5 text-xs">
          {/* AI Cursor */}
          <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5">
            <h3 className="font-semibold uppercase tracking-wider text-zinc-400">AI Cursor</h3>

            <div className="flex items-center justify-between gap-3">
              <label htmlFor="settings-cursor-speed" className="text-zinc-200">
                Cursor speed
              </label>
              <select
                id="settings-cursor-speed"
                data-edit-id="settings-cursor-speed"
                value={settings.cursorSpeed}
                onChange={(e) => void update({ cursorSpeed: e.target.value as CursorSpeed })}
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-zinc-100"
              >
                <option value="slow">Slow</option>
                <option value="normal">Normal</option>
                <option value="fast">Fast</option>
                <option value="instant">Instant</option>
              </select>
            </div>

            <label className="flex cursor-pointer items-center justify-between">
              <span className="text-zinc-200">Show AI cursor overlay</span>
              <input
                type="checkbox"
                data-edit-id="settings-show-ai-cursor"
                aria-label="Show AI cursor overlay"
                checked={settings.showAiCursor}
                onChange={(e) => void update({ showAiCursor: e.target.checked })}
                className="h-4 w-4 rounded border-zinc-600 bg-zinc-900 text-indigo-500"
              />
            </label>
          </div>

          {/* Export */}
          <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5">
            <h3 className="font-semibold uppercase tracking-wider text-zinc-400">Export</h3>

            <div>
              <label className="mb-1 block text-zinc-300">Default export folder</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  readOnly
                  aria-label="Default export folder"
                  value={settings.defaultExportFolder}
                  className="flex-1 truncate rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-[11px] text-zinc-300"
                />
                <button
                  type="button"
                  data-edit-id="settings-choose-export-folder"
                  onClick={() => void handleChooseFolder()}
                  className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-zinc-200 hover:bg-zinc-700"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>Browse</span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <label htmlFor="settings-default-format" className="text-zinc-200">
                Default format
              </label>
              <select
                id="settings-default-format"
                data-edit-id="settings-default-format"
                value={settings.defaultFormat}
                disabled
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-zinc-300 opacity-80"
              >
                <option value="mp4">MP4 (H.264 + AAC)</option>
              </select>
            </div>

            <div className="flex items-center justify-between gap-3">
              <label htmlFor="settings-export-quality" className="text-zinc-200">
                Export quality
              </label>
              <select
                id="settings-export-quality"
                data-edit-id="settings-export-quality"
                value={settings.exportQuality}
                onChange={(e) => void update({ exportQuality: e.target.value as ExportQuality })}
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-zinc-100"
              >
                <option value="high">High (CRF 18)</option>
                <option value="balanced">Balanced (CRF 23)</option>
                <option value="small">Small file (CRF 28)</option>
              </select>
            </div>

            <label className="flex cursor-pointer items-center justify-between">
              <div>
                <span className="block text-zinc-200">Hardware acceleration</span>
                <span className="text-[11px] text-zinc-500">
                  VideoToolbox (macOS) / NVENC-QSV-AMF (Windows), auto-fallback to software
                </span>
              </div>
              <input
                type="checkbox"
                data-edit-id="settings-hw-accel"
                aria-label="Hardware acceleration"
                checked={settings.hardwareAcceleration}
                onChange={(e) => void update({ hardwareAcceleration: e.target.checked })}
                className="h-4 w-4 rounded border-zinc-600 bg-zinc-900 text-indigo-500"
              />
            </label>
          </div>

          {/* AI Chat Engine */}
          <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5">
            <h3 className="font-semibold uppercase tracking-wider text-zinc-400">
              In-App AI Chat Engine
            </h3>

            <div className="flex items-center justify-between gap-3">
              <label htmlFor="settings-ai-provider" className="text-zinc-200">
                Provider
              </label>
              <select
                id="settings-ai-provider"
                data-edit-id="settings-ai-provider"
                value={settings.aiProvider}
                onChange={(e) => void update({ aiProvider: e.target.value as AiProvider })}
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-zinc-100"
              >
                <option value="builtin">Built-in Offline (No key needed)</option>
                <option value="gemini">Google Gemini API</option>
                <option value="openai">OpenAI API</option>
                <option value="ollama">Local Ollama</option>
              </select>
            </div>

            {(settings.aiProvider === 'gemini' || settings.aiProvider === 'openai') && (
              <div>
                <label htmlFor="settings-ai-key" className="mb-1 block text-zinc-300">
                  {settings.aiProvider === 'gemini' ? 'Gemini API Key' : 'OpenAI API Key'}
                </label>
                <input
                  id="settings-ai-key"
                  type="password"
                  data-edit-id="settings-ai-key"
                  value={settings.aiApiKey}
                  onChange={(e) => void update({ aiApiKey: e.target.value })}
                  placeholder={settings.aiProvider === 'gemini' ? 'AIza...' : 'sk-...'}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                />
              </div>
            )}

            {settings.aiProvider === 'ollama' && (
              <div>
                <label htmlFor="settings-ollama-url" className="mb-1 block text-zinc-300">
                  Ollama URL
                </label>
                <input
                  id="settings-ollama-url"
                  type="text"
                  data-edit-id="settings-ollama-url"
                  value={settings.ollamaBaseUrl}
                  onChange={(e) => void update({ ollamaBaseUrl: e.target.value })}
                  placeholder="http://127.0.0.1:11434"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                />
              </div>
            )}

            {settings.aiProvider !== 'builtin' && (
              <div>
                <label htmlFor="settings-ai-model" className="mb-1 block text-zinc-300">
                  Model (optional override)
                </label>
                <input
                  id="settings-ai-model"
                  type="text"
                  data-edit-id="settings-ai-model"
                  value={settings.aiModel}
                  onChange={(e) => void update({ aiModel: e.target.value })}
                  placeholder={
                    settings.aiProvider === 'gemini'
                      ? 'gemini-2.5-flash'
                      : settings.aiProvider === 'openai'
                        ? 'gpt-4o-mini'
                        : 'qwen2.5'
                  }
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                />
              </div>
            )}
          </div>

          {/* Appearance */}
          <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5">
            <h3 className="font-semibold uppercase tracking-wider text-zinc-400">Appearance</h3>
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="settings-theme" className="text-zinc-200">
                Theme
              </label>
              <select
                id="settings-theme"
                data-edit-id="settings-theme"
                value={settings.theme}
                onChange={(e) => void update({ theme: e.target.value as ThemeMode })}
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-zinc-100"
              >
                <option value="dark">Dark</option>
                <option value="light">Light</option>
                <option value="system">System</option>
              </select>
            </div>
          </div>

          {/* Maintenance */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              data-edit-id="settings-open-logs"
              onClick={() => void window.videoEditorAPI.openLogsFolder()}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 font-medium text-zinc-200 hover:bg-zinc-700"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>Open logs folder</span>
            </button>

            <button
              type="button"
              data-edit-id="settings-reset-all"
              onClick={() => void handleReset()}
              className="flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-950/50 px-3 py-2 font-medium text-red-200 hover:bg-red-900/60"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset all settings</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

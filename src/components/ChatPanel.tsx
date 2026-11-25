import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AtSign,
  BookOpen,
  Bot,
  CheckCircle2,
  Film,
  Loader2,
  MessageSquare,
  Play,
  Plus,
  Send,
  Settings,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { Preset } from '../presets/schema';
import { editEngine } from '../editEngine';
import { type ChatAction, parseChatCommand } from '../mcp/chatCommandEngine';
import { handleMcpToolRequest } from '../mcp/executor';
import { useEditorStore } from '../store/useEditorStore';
import type { SkillInfo } from '../vite-env';

interface ChatPanelProps {
  disabled?: boolean;
}

function formatPresetBadge(p: Preset): string {
  const len =
    p.length.mode === 'keep'
      ? 'Keep'
      : `${p.length.mode === 'max' ? '≤' : ''}${p.length.seconds}s`;
  const cuts =
    p.rhythm.mode === 'none'
      ? ''
      : p.rhythm.mode === 'even'
        ? ' · Even'
        : ` · ${p.rhythm.shotLengths.length} cuts`;
  return `${p.crop.aspect} · ${len}${cuts}`;
}

function formatToolResultSummary(
  tool: string,
  result: unknown,
  presets: Preset[]
): string | null {
  if (tool === 'list_presets' && Array.isArray(result)) {
    const names = result
      .map((r) => {
        const item = r as { name?: string; aspect?: string; builtIn?: boolean };
        return `• ${item.name ?? 'Style'} (${item.aspect ?? ''})`;
      })
      .join('\n');
    return `Reel Style References (${result.length}):\n${names}`;
  }
  if (tool === 'preview_preset' && result && typeof result === 'object') {
    const r = result as {
      preset?: { name?: string };
      plan?: { summary?: string; warnings?: string[] };
    };
    const warn = r.plan?.warnings?.length ? `\nWarnings: ${r.plan.warnings.join('; ')}` : '';
    return `Preview "${r.preset?.name ?? 'Style'}": ${r.plan?.summary ?? 'Ready'}${warn}`;
  }
  if (tool === 'apply_preset' && result && typeof result === 'object') {
    const r = result as {
      appliedPreset?: { name?: string };
      summary?: string;
      warnings?: string[];
    };
    const warn = r.warnings?.length ? ` (${r.warnings.join('; ')})` : '';
    return `Applied "${r.appliedPreset?.name ?? 'Style'}": ${r.summary ?? 'Done'}${warn}`;
  }
  if (tool === 'get_state' && result && typeof result === 'object') {
    const r = result as {
      sourcePath?: string | null;
      duration?: number;
      width?: number;
      height?: number;
      clips?: unknown[];
      crop?: { width: number; height: number } | null;
    };
    if (!r.sourcePath) {
      return `No video loaded yet. ${presets.length} Reel style reference(s) ready.`;
    }
    const name = r.sourcePath.split(/[\\/]/).pop();
    const cropStr = r.crop ? `${r.crop.width}×${r.crop.height}` : 'Full frame';
    return `${name} · ${r.width}×${r.height} · ${Math.round((r.duration ?? 0) * 10) / 10}s · ${r.clips?.length ?? 0} clip(s) · Crop: ${cropStr}`;
  }
  if (tool === 'export_video' && result && typeof result === 'object') {
    const r = result as { exportedTo?: string };
    return r.exportedTo ? `Exported to ${r.exportedTo}` : 'Export complete.';
  }
  if (tool === 'create_preset_from_reference' && result && typeof result === 'object') {
    const r = result as { name?: string };
    return `Saved new reference "${r.name ?? 'Custom Reference'}".`;
  }
  return null;
}

type MentionOption =
  | { kind: 'preset'; id: string; name: string; badge: string; preset: Preset }
  | { kind: 'skill'; id: string; name: string; badge: string; skill: SkillInfo };

export function ChatPanel({ disabled = false }: ChatPanelProps) {
  const presets = useEditorStore((s) => s.presets);
  const skills = useEditorStore((s) => s.skills);
  const reelStyles = useEditorStore((s) => s.reelStyles);
  const project = useEditorStore((s) => s.project);
  const settings = useEditorStore((s) => s.settings);
  const chatMessages = useEditorStore((s) => s.chatMessages);
  const addChatMessage = useEditorStore((s) => s.addChatMessage);
  const clearChatMessages = useEditorStore((s) => s.clearChatMessages);
  const setInspectorTab = useEditorStore((s) => s.setInspectorTab);
  const setSelectedPresetId = useEditorStore((s) => s.setSelectedPresetId);
  const setSettingsOpen = useEditorStore((s) => s.setSettingsOpen);

  const [libraryMode, setLibraryMode] = useState<'styles' | 'skills'>('styles');
  const [input, setInput] = useState('');
  const [running, setRunning] = useState(false);
  const [mentionIdx, setMentionIdx] = useState(0);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const styleById = useMemo(
    () => new Map(reelStyles.map((st) => [st.id, st])),
    [reelStyles]
  );

  const orderedPresets = useMemo(() => {
    return [...presets].sort((a, b) => {
      if (Boolean(a.builtIn) !== Boolean(b.builtIn)) {
        return a.builtIn ? 1 : -1;
      }
      return a.name.localeCompare(b.name);
    });
  }, [presets]);

  // Detect active "@query" at end of input for inline autocomplete
  const mentionQuery = useMemo(() => {
    const match = input.match(/(?:^|\s)@([^@"\n]*)$/);
    return match ? match[1] : null;
  }, [input]);

  const mentionCandidates = useMemo<MentionOption[]>(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.trim().toLowerCase();

    const styleOpts: MentionOption[] = orderedPresets
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.tags.some((t) => t.toLowerCase().includes(q))
      )
      .map((preset) => ({
        kind: 'preset',
        id: preset.id,
        name: preset.name,
        badge: formatPresetBadge(preset),
        preset,
      }));

    const skillOpts: MentionOption[] = skills
      .filter((s) => !q || s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q))
      .map((skill) => ({
        kind: 'skill',
        id: skill.id,
        name: skill.name,
        badge: 'Skill',
        skill,
      }));

    return [...styleOpts, ...skillOpts];
  }, [mentionQuery, orderedPresets, skills]);

  useEffect(() => {
    setMentionIdx(0);
  }, [mentionQuery]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [chatMessages.length, running]);

  const insertMentionToken = (opt: MentionOption) => {
    const token = opt.name.includes(' ') ? `@"${opt.name}" ` : `@${opt.name} `;
    setInput((prev) => {
      if (mentionQuery !== null) {
        return prev.replace(/(?:^|\s)@[^@"\n]*$/, (full) => {
          const leadingSpace = full.startsWith(' ') ? ' ' : '';
          return `${leadingSpace}${token}`;
        });
      }
      const sep = prev && !prev.endsWith(' ') ? ' ' : '';
      return `${prev}${sep}${token}`;
    });
    if (opt.kind === 'preset') {
      setSelectedPresetId(opt.preset.id);
    }
    inputRef.current?.focus();
  };

  const executePrompt = async (rawText: string) => {
    const prompt = rawText.trim();
    if (!prompt || running || disabled) return;

    addChatMessage({ role: 'user', text: prompt });
    setInput('');

    const current = useEditorStore.getState();
    let actionsToRun: ChatAction[] = [];
    let aiIntroText = '';

    // If user configured Gemini / OpenAI / Ollama in Settings, use the LLM tool-calling agent first
    if (
      current.settings.aiProvider !== 'builtin' &&
      !prompt.startsWith('@') &&
      window.videoEditorAPI?.runAiChatTurn
    ) {
      setRunning(true);
      try {
        const aiRes = await window.videoEditorAPI.runAiChatTurn({
          prompt,
          history: current.chatMessages
            .filter((m) => m.id !== 'chat-welcome')
            .map((m) => ({ role: m.role, text: m.text })),
          project: current.project,
          presets: current.presets,
        });

        if (aiRes.usedProvider !== 'fallback') {
          if (aiRes.toolCalls.length === 0) {
            addChatMessage({
              role: 'assistant',
              text: aiRes.reply || 'No edits planned.',
              status: 'info',
            });
            setRunning(false);
            return;
          }
          aiIntroText = aiRes.reply;
          actionsToRun = aiRes.toolCalls.map((tc): ChatAction => {
            if (tc.tool === 'render_style') {
              const sid = String(tc.args.style_id ?? 'ref-5-viral');
              const st = current.reelStyles.find((r) => r.id === sid);
              return {
                type: 'render_style',
                styleId: sid,
                styleName: st?.name ?? sid,
                title: typeof tc.args.title === 'string' ? tc.args.title : undefined,
                label: tc.label,
              };
            }
            if (tc.tool === 'export_video' && !tc.args.output_path) {
              return { type: 'pick_export', label: tc.label };
            }
            return { type: 'tool', tool: tc.tool, args: tc.args, label: tc.label };
          });
        }
      } catch (err) {
        addChatMessage({
          role: 'assistant',
          text: err instanceof Error ? err.message : 'AI provider error.',
          status: 'error',
        });
        setRunning(false);
        return;
      }
    }

    if (actionsToRun.length === 0) {
      const parsed = parseChatCommand(prompt, {
        presets: current.presets,
        project: current.project,
        playhead: current.playhead,
        skills: current.skills,
        reelStyles: current.reelStyles,
      });

      if (parsed.kind === 'reply') {
        addChatMessage({ role: 'assistant', text: parsed.text, status: 'info' });
        setRunning(false);
        return;
      }

      if (parsed.kind === 'unknown') {
        addChatMessage({ role: 'assistant', text: parsed.text, status: 'error' });
        setRunning(false);
        return;
      }

      actionsToRun = parsed.actions;
    }

    setRunning(true);
    const stepResults: Array<{ label: string; ok: boolean; detail?: string }> = [];
    const notes: string[] = aiIntroText ? [aiIntroText] : [];

    try {
      for (const action of actionsToRun) {
        if (action.type === 'render_style') {
          const curProject = useEditorStore.getState().project;
          if (!curProject.sourcePath) {
            stepResults.push({ label: action.label, ok: false, detail: 'Open a video first' });
            addChatMessage({
              role: 'assistant',
              text: 'Open a raw video first, then click or chat any style reference.',
              status: 'error',
              steps: stepResults,
            });
            return;
          }
          useEditorStore.setState({
            isRenderingStyle: true,
            styleRenderProgress: 3,
            styleRenderStage: `Analyzing video in ${action.styleName}...`,
          });
          try {
            const res = await window.videoEditorAPI.renderReelStyle({
              styleId: action.styleId,
              project: curProject,
              title: action.title,
              includeBgm: true,
            });
            await editEngine.loadVideo(res.outputPath);
            stepResults.push({ label: action.label, ok: true });
            const stats = [
              res.usedWhisper ? `${res.wordCount ?? 0} Whisper words subtitled` : 'Visual cuts applied',
              res.brollCount ? `${res.brollCount} B-roll cutaways` : null,
              res.usedBgm ? '-14 LUFS + BGM' : '-14 LUFS audio',
            ]
              .filter(Boolean)
              .join(' · ');
            notes.push(
              `Full edit complete in ${res.styleName} (${stats}).\nLoaded preview: ${res.outputPath}`
            );
          } finally {
            useEditorStore.setState({
              isRenderingStyle: false,
              styleRenderProgress: 0,
              styleRenderStage: '',
            });
          }
          continue;
        }

        let resolvedAction: ChatAction = action;

        if (action.type === 'pick_video') {
          const picked = await window.videoEditorAPI.openVideoDialog();
          if (!picked) {
            stepResults.push({ label: action.label, ok: false, detail: 'Cancelled' });
            break;
          }
          resolvedAction = {
            type: 'tool',
            tool: 'open_video',
            args: { path: picked },
            label: `Open ${picked.split(/[\\/]/).pop()}`,
          };
        } else if (action.type === 'pick_reference') {
          const picked = await window.videoEditorAPI.openVideoDialog();
          if (!picked) {
            stepResults.push({ label: action.label, ok: false, detail: 'Cancelled' });
            break;
          }
          resolvedAction = {
            type: 'tool',
            tool: 'create_preset_from_reference',
            args: { video_path: picked },
            label: `Add reference ${picked.split(/[\\/]/).pop()}`,
          };
        } else if (action.type === 'pick_export') {
          const base =
            useEditorStore.getState().project.sourcePath?.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, '') ||
            'export';
          const outPath = await window.videoEditorAPI.saveVideoDialog(`${base}-edited.mp4`);
          if (!outPath) {
            stepResults.push({ label: action.label, ok: false, detail: 'Cancelled' });
            break;
          }
          resolvedAction = {
            type: 'tool',
            tool: 'export_video',
            args: { output_path: outPath },
            label: `Export to ${outPath.split(/[\\/]/).pop()}`,
          };
        }

        if (resolvedAction.type !== 'tool') continue;

        const res = await handleMcpToolRequest({
          id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          tool: resolvedAction.tool,
          args: resolvedAction.args,
        });

        if (!res.ok) {
          stepResults.push({
            label: resolvedAction.label,
            ok: false,
            detail: res.error ?? 'Failed',
          });
          addChatMessage({
            role: 'assistant',
            text: res.error ?? `${resolvedAction.label} failed.`,
            status: 'error',
            steps: stepResults,
          });
          return;
        }

        const summary = formatToolResultSummary(
          resolvedAction.tool,
          res.result,
          useEditorStore.getState().presets
        );
        if (summary) notes.push(summary);
        stepResults.push({
          label: resolvedAction.label,
          ok: true,
        });
      }

      const finalText =
        notes.length > 0
          ? notes.join('\n\n')
          : stepResults.every((s) => s.ok)
            ? `Done (${stepResults.map((s) => s.label).join(' → ')}).`
            : 'Stopped before completing all steps.';

      addChatMessage({
        role: 'assistant',
        text: finalText,
        status: stepResults.some((s) => !s.ok) ? 'error' : 'ok',
        steps: stepResults,
      });
    } catch (err) {
      addChatMessage({
        role: 'assistant',
        text: err instanceof Error ? err.message : 'Could not run chat command.',
        status: 'error',
        steps: stepResults,
      });
    } finally {
      setRunning(false);
      setInspectorTab('chat');
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* Reel Editor Style References & Installed Skills */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-2.5">
        <div className="mb-2 flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1 rounded-lg bg-zinc-900 p-0.5">
            <button
              type="button"
              data-edit-id="chat-mode-styles"
              onClick={() => setLibraryMode('styles')}
              className={`flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                libraryMode === 'styles'
                  ? 'bg-indigo-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Film className="h-3 w-3" />
              <span>Reel Styles ({orderedPresets.length})</span>
            </button>
            <button
              type="button"
              data-edit-id="chat-mode-skills"
              onClick={() => setLibraryMode('skills')}
              className={`flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                libraryMode === 'skills'
                  ? 'bg-indigo-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <BookOpen className="h-3 w-3" />
              <span>My Skills ({skills.length})</span>
            </button>
          </div>

          <button
            type="button"
            data-edit-id="chat-add-reference-button"
            disabled={disabled || running}
            onClick={() => void executePrompt('add reference')}
            className="flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
          >
            <Plus className="h-3 w-3" />
            <span>Add ref</span>
          </button>
        </div>

        <div
          data-edit-id="chat-prerefs-list"
          className="max-h-36 space-y-1 overflow-y-auto pr-0.5"
        >
          {libraryMode === 'styles' ? (
            orderedPresets.length === 0 ? (
              <p className="text-[11px] text-zinc-500">
                No style references found. Click &ldquo;Add ref&rdquo; to analyze one.
              </p>
            ) : (
              orderedPresets.map((preset) => {
                const styleInfo = styleById.get(preset.id);
                return (
                  <div
                    key={preset.id}
                    data-edit-id={`chat-pref-${preset.id}`}
                    className="flex items-center justify-between gap-1 rounded-lg border border-zinc-800/90 bg-zinc-900/70 px-2 py-1.5 text-xs hover:border-zinc-700"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        insertMentionToken({
                          kind: 'preset',
                          id: preset.id,
                          name: preset.name,
                          badge: formatPresetBadge(preset),
                          preset,
                        })
                      }
                      title={`Mention "${preset.name}" in chat`}
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                    >
                      {styleInfo ? (
                        <span className="flex shrink-0 items-center gap-0.5">
                          {styleInfo.palette.slice(0, 2).map((hex) => (
                            <span
                              key={hex}
                              className="h-2.5 w-2.5 rounded-full border border-zinc-700"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </span>
                      ) : (
                        <span className="shrink-0 rounded bg-emerald-500/20 px-1 py-0.5 text-[9px] font-semibold uppercase text-emerald-300">
                          Ref
                        </span>
                      )}
                      <span className="truncate font-medium text-zinc-100">{preset.name}</span>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        data-edit-id={`chat-apply-pref-${preset.id}`}
                        disabled={disabled || running || !project.sourcePath}
                        onClick={() => void executePrompt(`apply @"${preset.name}"`)}
                        title={
                          project.sourcePath
                            ? `Apply cuts for "${preset.name}"`
                            : 'Open a video first'
                        }
                        className="rounded bg-zinc-800 p-1 text-zinc-200 hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <Play className="h-3 w-3" />
                      </button>
                      {styleInfo && (
                        <button
                          type="button"
                          data-edit-id={`chat-render-style-${preset.id}`}
                          disabled={disabled || running || !project.sourcePath}
                          onClick={() => void executePrompt(`render @"${preset.name}"`)}
                          title={
                            project.sourcePath
                              ? `Render MP4 in "${preset.name}"`
                              : 'Open a video first'
                          }
                          className="rounded bg-indigo-600/90 p-1 text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <Sparkles className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )
          ) : skills.length === 0 ? (
            <p className="text-[11px] text-zinc-500">
              No skills found in ~/.gemini/config/skills/.
            </p>
          ) : (
            skills.map((skill) => (
              <div
                key={skill.id}
                data-edit-id={`chat-skill-${skill.id}`}
                className="flex items-center justify-between gap-1.5 rounded-lg border border-zinc-800/90 bg-zinc-900/70 px-2 py-1.5 text-xs hover:border-zinc-700"
              >
                <button
                  type="button"
                  onClick={() => void executePrompt(`@${skill.id}`)}
                  title={skill.description || skill.name}
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                >
                  <span className="shrink-0 rounded bg-indigo-500/20 px-1 py-0.5 text-[9px] font-semibold uppercase text-indigo-300">
                    Skill
                  </span>
                  <span className="truncate font-medium text-zinc-100">{skill.name}</span>
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Chat Header + Engine Badge + Clear */}
      <div className="flex items-center justify-between gap-1 px-0.5">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          <MessageSquare className="h-3.5 w-3.5 text-indigo-400" />
          <span>Edit Chat</span>
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            data-edit-id="chat-engine-settings"
            onClick={() => setSettingsOpen(true)}
            title="Configure Gemini / OpenAI / Local Ollama AI model for free-form chat"
            className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300 hover:border-zinc-700 hover:text-white"
          >
            <Settings className="h-2.5 w-2.5 text-indigo-400" />
            <span>
              {settings.aiProvider === 'builtin'
                ? 'Offline AI'
                : settings.aiProvider === 'gemini'
                  ? 'Gemini'
                  : settings.aiProvider === 'openai'
                    ? 'OpenAI'
                    : 'Ollama'}
            </span>
          </button>
          {chatMessages.length > 1 && (
            <button
              type="button"
              data-edit-id="chat-clear-button"
              disabled={running}
              onClick={clearChatMessages}
              title="Clear chat history"
              className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
            >
              <Trash2 className="h-3 w-3" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* Messages Feed */}
      <div
        data-edit-id="chat-messages"
        className="min-h-0 flex-1 space-y-2.5 overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-950/50 p-2.5"
      >
        {chatMessages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[92%] rounded-xl px-3 py-2 text-xs leading-relaxed ${
                msg.role === 'user'
                  ? 'bg-indigo-600 text-white'
                  : msg.status === 'error'
                    ? 'border border-red-500/40 bg-red-950/60 text-red-100'
                    : 'border border-zinc-800 bg-zinc-900 text-zinc-200'
              }`}
            >
              {msg.role === 'assistant' && (
                <div className="mb-1 flex items-center gap-1.5 text-[10px] font-medium text-zinc-400">
                  <Bot className="h-3 w-3 text-indigo-400" />
                  <span>LLBS Cuts</span>
                  {msg.timestamp && <span className="text-zinc-500">· {msg.timestamp}</span>}
                </div>
              )}
              <p className="whitespace-pre-wrap break-words">{msg.text}</p>

              {msg.steps && msg.steps.length > 0 && (
                <div className="mt-2 space-y-1 border-t border-zinc-800/80 pt-1.5">
                  {msg.steps.map((st, idx) => (
                    <div key={`${msg.id}-step-${idx}`} className="flex items-center gap-1.5 text-[11px]">
                      {st.ok ? (
                        <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />
                      ) : (
                        <XCircle className="h-3 w-3 shrink-0 text-red-400" />
                      )}
                      <span className={st.ok ? 'text-zinc-300' : 'text-red-200'}>
                        {st.label}
                        {st.detail ? ` — ${st.detail}` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}

        {running && (
          <div className="flex items-center gap-2 text-xs text-indigo-300">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>Running…</span>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Composer + @ Mention Autocomplete */}
      <div className="relative">
        {mentionCandidates.length > 0 && (
          <div
            data-edit-id="chat-mention-menu"
            className="absolute bottom-full left-0 right-0 z-30 mb-1.5 max-h-48 overflow-y-auto rounded-xl border border-zinc-700 bg-zinc-900 p-1 shadow-2xl"
          >
            <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Reel Style References &amp; Skills
            </div>
            {mentionCandidates.map((opt, idx) => (
              <button
                key={`${opt.kind}-${opt.id}`}
                type="button"
                onClick={() => insertMentionToken(opt)}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs ${
                  idx === mentionIdx
                    ? 'bg-indigo-600 text-white'
                    : 'text-zinc-200 hover:bg-zinc-800'
                }`}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <AtSign className="h-3 w-3 shrink-0 opacity-75" />
                  <span className="truncate font-medium">{opt.name}</span>
                </span>
                <span className="shrink-0 font-mono text-[10px] opacity-80">{opt.badge}</span>
              </button>
            ))}
          </div>
        )}

        <div className="flex items-end gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 p-1.5 focus-within:border-indigo-500">
          <textarea
            ref={inputRef}
            data-edit-id="chat-input"
            rows={2}
            disabled={disabled || running}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (mentionCandidates.length > 0) {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setMentionIdx((i) => (i + 1) % mentionCandidates.length);
                  return;
                }
                if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setMentionIdx((i) => (i - 1 + mentionCandidates.length) % mentionCandidates.length);
                  return;
                }
                if (e.key === 'Enter' || e.key === 'Tab') {
                  e.preventDefault();
                  insertMentionToken(mentionCandidates[mentionIdx] ?? mentionCandidates[0]);
                  return;
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setInput((prev) => prev.replace(/@[^@"\n]*$/, ''));
                  return;
                }
              }
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void executePrompt(input);
              }
            }}
            placeholder='Try "render ref 5", "apply ref 11", or @skill...'
            className="min-h-[42px] flex-1 resize-none bg-transparent px-2 py-1 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none disabled:opacity-50"
          />
          <button
            type="button"
            data-edit-id="chat-send-button"
            disabled={disabled || running || !input.trim()}
            onClick={() => void executePrompt(input)}
            aria-label="Send chat command"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

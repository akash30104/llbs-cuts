import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Copy,
  Download,
  Edit3,
  Film,
  FolderInput,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { editEngine } from '../editEngine';
import { planPresetApplication } from '../presets/applyEngine';
import type { Preset } from '../presets/schema';
import { type ReelGenerationOptions, useEditorStore } from '../store/useEditorStore';
import { GenerateReelsModal } from './GenerateReelsModal';
import { ReviewPresetModal } from './ReviewPresetModal';

interface PresetsPanelProps {
  disabled?: boolean;
}

type SortMode = 'recent' | 'name' | 'newest';

export function PresetsPanel({ disabled = false }: PresetsPanelProps) {
  const project = useEditorStore((s) => s.project);
  const presets = useEditorStore((s) => s.presets);
  const skills = useEditorStore((s) => s.skills);
  const reelStyles = useEditorStore((s) => s.reelStyles);
  const colorLuts = useEditorStore((s) => s.colorLuts);
  const presetWarnings = useEditorStore((s) => s.presetWarnings);
  const selectedPresetId = useEditorStore((s) => s.selectedPresetId);
  const highlightedPresetId = useEditorStore((s) => s.highlightedPresetId);
  const generatedReels = useEditorStore((s) => s.generatedReels);
  const rawSourcePath = useEditorStore((s) => s.rawSourcePath);
  const reelOptions = useEditorStore((s) => s.reelOptions);
  const setReelOptions = useEditorStore((s) => s.setReelOptions);
  const clearGeneratedReels = useEditorStore((s) => s.clearGeneratedReels);
  const setSelectedPresetId = useEditorStore((s) => s.setSelectedPresetId);
  const setToast = useEditorStore((s) => s.setToast);

  const [subTab, setSubTab] = useState<'refs' | 'skills'>('refs');
  const [expandedSkillId, setExpandedSkillId] = useState<string | null>(null);
  const [renderTitle, setRenderTitle] = useState('');
  const [pendingStyleId, setPendingStyleId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<SortMode>('newest');
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [isDraggingRef, setIsDraggingRef] = useState(false);

  const [analyzing, setAnalyzing] = useState<{ percent: number; stage: string } | null>(null);
  const [reviewState, setReviewState] = useState<{
    preset: Preset;
    isNewReference: boolean;
  } | null>(null);

  useEffect(() => {
    if (!window.videoEditorAPI?.onAnalyzeProgress) return;
    return window.videoEditorAPI.onAnalyzeProgress((p) => {
      setAnalyzing(p);
    });
  }, []);

  const refreshPresets = async () => {
    const res = await window.videoEditorAPI.loadPresets();
    useEditorStore.setState({ presets: res.presets, presetWarnings: res.warnings });
  };

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const p of presets) {
      for (const t of p.tags) set.add(t);
    }
    return Array.from(set).sort();
  }, [presets]);

  const filteredPresets = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = presets.filter((p) => {
      if (activeTag && !p.tags.includes(activeTag)) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q))
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'recent') {
        const ta = a.lastUsedAt ?? '';
        const tb = b.lastUsedAt ?? '';
        return tb.localeCompare(ta) || b.createdAt.localeCompare(a.createdAt);
      }
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [presets, search, activeTag, sortBy]);

  const selectedPreset = useMemo(
    () => presets.find((p) => p.id === selectedPresetId) ?? filteredPresets[0] ?? null,
    [presets, filteredPresets, selectedPresetId]
  );

  const previewPlan = useMemo(() => {
    if (!selectedPreset) return null;
    return planPresetApplication(selectedPreset, project);
  }, [selectedPreset, project]);

  const styleById = useMemo(
    () => new Map(reelStyles.map((st) => [st.id, st])),
    [reelStyles]
  );

  const selectedStyle = selectedPreset ? styleById.get(selectedPreset.id) ?? null : null;
  const pendingStyle = pendingStyleId ? styleById.get(pendingStyleId) ?? null : null;

  const filteredSkills = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return skills;
    return skills.filter(
      (sk) =>
        sk.name.toLowerCase().includes(q) ||
        sk.description.toLowerCase().includes(q) ||
        sk.id.toLowerCase().includes(q)
    );
  }, [skills, search]);

  const requestGenerateReels = (styleId: string) => {
    if (disabled || !project.sourcePath) return;
    setSelectedPresetId(styleId);
    setPendingStyleId(styleId);
  };

  const handleRenderStyle = async (
    styleId: string,
    count: number,
    customTitle: string,
    options: ReelGenerationOptions
  ) => {
    if (disabled || !project.sourcePath) return;
    const styleObj = styleById.get(styleId);
    setPendingStyleId(null);
    setReelOptions(options);

    if (rawSourcePath && project.sourcePath !== rawSourcePath) {
      await editEngine.loadVideo(rawSourcePath);
    }
    const targetProject = useEditorStore.getState().project;
    if (!targetProject.sourcePath) return;

    clearGeneratedReels();
    useEditorStore.getState().setActiveRenderContext({
      styleId,
      title: customTitle.trim(),
      count,
    });
    useEditorStore.setState({
      isRenderingStyle: true,
      styleRenderProgress: 3,
      styleRenderStage: `Analyzing raw video for ${count} ${styleObj?.shortLabel ?? styleId} reel${count > 1 ? 's' : ''}...`,
    });
    try {
      const res = await window.videoEditorAPI.renderReelStyle({
        styleId,
        project: targetProject,
        count,
        title: customTitle.trim() || undefined,
        includeBgm: options.includeBgm,
        musicMode: options.includeBgm ? options.musicMode : 'none',
        includeTransitions: options.includeTransitions,
        personFocus: options.personFocus,
        colorLut: options.colorLut,
        cleanVocals: options.cleanVocals,
      });
      await window.videoEditorAPI.touchPresetLastUsed(styleId);
      await refreshPresets();
      const firstOutput = res.reels?.[0]?.outputPath || res.outputPath;
      if (firstOutput) {
        await editEngine.loadVideo(firstOutput);
      }
      const totalGenerated = res.reels?.length ?? 1;
      const summaryParts = [
        `${totalGenerated} reel${totalGenerated > 1 ? 's' : ''} ready`,
        res.usedWhisper ? `${res.wordCount ?? 0} words` : null,
        res.brollCount ? `${res.brollCount} B-rolls` : null,
        res.usedBgm ? 'Ducked BGM' : 'No Music',
        res.usedTransitions ? 'Transitions' : null,
        res.usedPersonTracking ? 'Face-tracked' : null,
      ].filter(Boolean);
      setToast({
        type: 'success',
        text: `${res.styleName} complete (${summaryParts.join(' · ')})`,
      });
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Full style edit failed.',
      });
    } finally {
      useEditorStore.setState({
        isRenderingStyle: false,
        styleRenderProgress: 0,
        styleRenderStage: '',
      });
    }
  };

  const handleDownloadReel = async (outputPath: string, fileName: string) => {
    try {
      const savedPath = await window.videoEditorAPI.downloadGeneratedReel(outputPath, fileName);
      if (savedPath) {
        setToast({ type: 'success', text: `Downloaded reel -> ${savedPath}` });
      }
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to download reel.',
      });
    }
  };

  const analyzeFile = async (videoPath: string) => {
    setAnalyzing({ percent: 5, stage: 'Starting analysis…' });
    try {
      const analyzed = await window.videoEditorAPI.analyzeReference(videoPath);
      const baseName = videoPath.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, '') || 'Custom Preset';
      const draft: Preset = {
        version: 1,
        id: analyzed.id,
        name: baseName,
        description: `Analyzed from ${baseName} (${analyzed.width}x${analyzed.height})`,
        createdAt: new Date().toISOString(),
        builtIn: false,
        reference: {
          videoPath: analyzed.videoPath,
          thumbnailPath: analyzed.thumbnailPath,
          previewPath: analyzed.previewPath,
          duration: analyzed.duration,
          width: analyzed.width,
          height: analyzed.height,
        },
        crop: {
          aspect: analyzed.aspect,
          anchor: 'center',
        },
        length: {
          mode: 'exact',
          seconds: Math.round(analyzed.duration * 10) / 10,
        },
        rhythm: {
          mode: analyzed.rhythmMode,
          shotLengths: analyzed.shotLengths,
        },
        tags: analyzed.shotLengths.length > 0 ? ['custom', 'cuts'] : ['custom'],
      };
      setReviewState({ preset: draft, isNewReference: true });
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to analyze reference video.',
      });
    } finally {
      setAnalyzing(null);
    }
  };

  const handleAddReference = async () => {
    if (disabled || analyzing) return;
    const picked = await window.videoEditorAPI.openVideoDialog();
    if (picked) {
      await analyzeFile(picked);
    }
  };

  const handleImport = async () => {
    if (disabled) return;
    try {
      const res = await window.videoEditorAPI.importPresetsDialog();
      if (res.imported.length > 0) {
        await refreshPresets();
        setToast({
          type: 'success',
          text: `Imported ${res.imported.length} preset(s).`,
        });
      }
      if (res.warnings.length > 0) {
        setToast({ type: 'error', text: res.warnings[0] });
      }
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Import failed.',
      });
    }
  };

  const handleApply = async (preset: Preset) => {
    if (disabled || !project.sourcePath) return;
    try {
      const { warnings } = editEngine.applyPreset(preset);
      await window.videoEditorAPI.touchPresetLastUsed(preset.id);
      await refreshPresets();
      if (warnings.length > 0) {
        setToast({ type: 'info', text: warnings.join(' ') });
      } else {
        setToast({ type: 'success', text: `Applied "${preset.name}"` });
      }
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to apply preset.',
      });
    }
  };

  const handleDuplicate = async (preset: Preset) => {
    if (disabled) return;
    try {
      const copy = await window.videoEditorAPI.duplicatePreset(preset.id);
      await refreshPresets();
      setSelectedPresetId(copy.id);
      setToast({ type: 'success', text: `Duplicated "${preset.name}"` });
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to duplicate preset.',
      });
    }
  };

  const handleDelete = async (preset: Preset) => {
    if (disabled) return;
    try {
      await window.videoEditorAPI.deletePreset(preset.id);
      await refreshPresets();
      setToast({ type: 'info', text: `Deleted "${preset.name}"` });
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete preset.',
      });
    }
  };

  const handleExportPreset = async (preset: Preset) => {
    if (disabled) return;
    try {
      const saved = await window.videoEditorAPI.exportPresetDialog(preset);
      if (saved) {
        setToast({ type: 'success', text: `Exported preset to ${saved}` });
      }
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to export preset.',
      });
    }
  };

  const handleDropReference = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingRef(false);
    if (disabled || analyzing) return;
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const filePath = window.videoEditorAPI.getPathForFile(file);
    if (filePath) {
      await analyzeFile(filePath);
    }
  };

  return (
    <div
      className="flex min-h-0 flex-1 flex-col gap-3"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingRef(true);
      }}
      onDragLeave={() => setIsDraggingRef(false)}
      onDrop={handleDropReference}
    >
      {/* Style Refs / My Skills switcher */}
      <div className="grid grid-cols-2 gap-1 rounded-lg border border-zinc-800 bg-zinc-950 p-1">
        <button
          type="button"
          data-edit-id="presets-subtab-refs"
          onClick={() => setSubTab('refs')}
          className={`flex items-center justify-center gap-1.5 rounded-md py-1 text-xs font-medium transition ${
            subTab === 'refs'
              ? 'bg-zinc-800 text-zinc-100'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Film className="h-3.5 w-3.5 text-indigo-400" />
          <span>Style Refs ({presets.length})</span>
        </button>
        <button
          type="button"
          data-edit-id="presets-subtab-skills"
          onClick={() => setSubTab('skills')}
          className={`flex items-center justify-center gap-1.5 rounded-md py-1 text-xs font-medium transition ${
            subTab === 'skills'
              ? 'bg-zinc-800 text-zinc-100'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <BookOpen className="h-3.5 w-3.5 text-indigo-400" />
          <span>My Skills ({skills.length})</span>
        </button>
      </div>

      {/* Top actions */}
      {subTab === 'refs' && (
      <div className="flex items-center gap-2">
        <button
          type="button"
          data-edit-id="add-reference-button"
          disabled={disabled || Boolean(analyzing)}
          onClick={handleAddReference}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white transition hover:bg-indigo-500 disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add reference</span>
        </button>
        <button
          type="button"
          data-edit-id="import-presets-button"
          disabled={disabled}
          onClick={handleImport}
          title="Import preset JSON or preset pack"
          className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-700 disabled:opacity-50"
        >
          <FolderInput className="h-3.5 w-3.5" />
          <span>Import</span>
        </button>
      </div>
      )}

      {/* Reference Analysis Progress */}
      {analyzing && (
        <div className="rounded-lg border border-indigo-500/40 bg-indigo-950/50 p-2.5 text-xs">
          <div className="mb-1 flex justify-between text-indigo-200">
            <span>{analyzing.stage}</span>
            <span className="font-mono">{analyzing.percent}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-zinc-800">
            <div
              className="h-full bg-indigo-500 transition-all"
              style={{ width: `${analyzing.percent}%` }}
            />
          </div>
        </div>
      )}

      {/* Corrupt/Invalid preset warning */}
      {presetWarnings.length > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-950/50 p-2 text-[11px] text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
          <span>{presetWarnings[0]}</span>
        </div>
      )}

      {/* Search + Sort */}
      <div className="flex gap-1.5">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-500" />
          <input
            type="text"
            data-edit-id="preset-search-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search presets..."
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 py-1.5 pl-8 pr-2.5 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
          />
        </div>
        <select
          data-edit-id="preset-sort-select"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortMode)}
          className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-200 focus:border-indigo-500 focus:outline-none"
        >
          <option value="newest">Newest</option>
          <option value="recent">Recent</option>
          <option value="name">Name</option>
        </select>
      </div>

      {/* Tag filter chips (Style Refs only) */}
      {subTab === 'refs' && allTags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => setActiveTag(null)}
            className={`rounded-full px-2 py-0.5 text-[10px] font-medium transition ${
              activeTag === null
                ? 'bg-indigo-600 text-white'
                : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            All
          </button>
          {allTags.map((tag) => (
            <button
              key={tag}
              type="button"
              data-edit-id={`preset-tag-${tag}`}
              onClick={() => setActiveTag(activeTag === tag ? null : tag)}
              className={`rounded-full px-2 py-0.5 text-[10px] font-medium transition ${
                activeTag === tag
                  ? 'bg-indigo-600 text-white'
                  : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              #{tag}
            </button>
          ))}
        </div>
      )}

      {subTab === 'skills' ? (
        <div data-edit-id="skills-list" className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
          {filteredSkills.length === 0 ? (
            <p className="rounded-xl border border-dashed border-zinc-700 p-4 text-center text-xs text-zinc-400">
              No matching skills found in ~/.gemini/config/skills/.
            </p>
          ) : (
            filteredSkills.map((skill) => {
              const expanded = expandedSkillId === skill.id;
              return (
                <div
                  key={skill.id}
                  data-edit-id={`skill-card-${skill.id}`}
                  className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-indigo-300">
                          {skill.category}
                        </span>
                        <h4 className="truncate font-semibold text-zinc-100">{skill.name}</h4>
                      </div>
                      {skill.description && (
                        <p className="mt-1 line-clamp-2 text-[11px] text-zinc-400">
                          {skill.description}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-1.5 border-t border-zinc-800/70 pt-2">
                    <button
                      type="button"
                      onClick={() => setExpandedSkillId(expanded ? null : skill.id)}
                      className="text-[11px] font-medium text-zinc-400 hover:text-zinc-200"
                    >
                      {expanded ? 'Hide rules' : 'View rules'}
                    </button>
                    <span className="flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                      <Sparkles className="h-2.5 w-2.5" />
                      <span>Active in Pipeline</span>
                    </span>
                  </div>

                  {expanded && (
                    <pre className="mt-2 max-h-48 overflow-y-auto whitespace-pre-wrap rounded-lg border border-zinc-800 bg-zinc-900 p-2 font-mono text-[10px] leading-relaxed text-zinc-300">
                      {skill.content}
                    </pre>
                  )}
                </div>
              );
            })
          )}
        </div>
      ) : (
      <>
      {/* Cards Grid */}
      <div
        className={`min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-1 ${
          isDraggingRef ? 'rounded-xl ring-2 ring-indigo-400 ring-offset-2 ring-offset-zinc-900' : ''
        }`}
      >
        {generatedReels.length > 0 && (
          <div
            data-edit-id="generated-reels-list"
            className="space-y-2 rounded-xl border border-emerald-500/40 bg-emerald-950/20 p-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
                <span className="text-xs font-semibold text-emerald-200">
                  Generated Reels ({generatedReels.length})
                </span>
              </div>
              {rawSourcePath && project.sourcePath !== rawSourcePath && (
                <button
                  type="button"
                  data-edit-id="back-to-raw-video-button"
                  disabled={disabled}
                  onClick={() => void editEngine.loadVideo(rawSourcePath)}
                  className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                >
                  Back to Raw Video
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              {generatedReels.map((reel) => {
                const isActive = project.sourcePath === reel.outputPath;
                return (
                  <div
                    key={reel.id}
                    data-edit-id={`generated-reel-card-${reel.index}`}
                    className={`rounded-lg border p-2 text-xs transition ${
                      isActive
                        ? 'border-emerald-400 bg-emerald-950/50'
                        : 'border-zinc-800 bg-zinc-950/80'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                            Reel {reel.index}/{reel.total}
                          </span>
                          <span className="truncate font-medium text-zinc-100">
                            {reel.title || reel.styleName}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[10px] text-zinc-400">
                          {[
                            reel.duration ? `${reel.duration.toFixed(1)}s` : null,
                            reel.wordCount ? `${reel.wordCount} words` : null,
                            reel.brollCount ? `${reel.brollCount} B-rolls` : null,
                            reel.usedBgm === false ? 'No Music' : reel.usedBgm ? 'Ducked BGM' : null,
                            reel.usedTransitions ? 'Transitions' : null,
                            reel.usedPersonTracking ? 'Face-tracked' : null,
                          ]
                            .filter(Boolean)
                            .join(' · ') || reel.fileName}
                        </p>
                        {reel.brollFiles && reel.brollFiles.length > 0 && (
                          <p className="mt-0.5 truncate text-[9px] text-emerald-300/80">
                            B-rolls: {reel.brollFiles.join(', ')}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          data-edit-id={`play-generated-reel-${reel.index}`}
                          disabled={disabled}
                          onClick={() => void editEngine.loadVideo(reel.outputPath)}
                          className="flex items-center gap-1 rounded bg-indigo-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-indigo-500 disabled:opacity-40"
                          title="Preview reel in player"
                        >
                          <Play className="h-3 w-3" />
                          <span>{isActive ? 'Playing' : 'Play'}</span>
                        </button>
                        <button
                          type="button"
                          data-edit-id={`download-generated-reel-${reel.index}`}
                          disabled={disabled}
                          onClick={() => void handleDownloadReel(reel.outputPath, reel.fileName)}
                          className="flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/20 px-2 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-40"
                          title="Save reel .mp4 to your computer"
                        >
                          <Download className="h-3 w-3" />
                          <span>Download</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {filteredPresets.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-700 bg-zinc-950/50 p-6 text-center">
            <Film className="mb-2 h-7 w-7 text-zinc-500" />
            <p className="text-xs text-zinc-400">No matching presets.</p>
            <button
              type="button"
              onClick={handleAddReference}
              className="mt-3 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
            >
              Add reference
            </button>
          </div>
        ) : (
          filteredPresets.map((preset) => {
            const isSelected = selectedPreset?.id === preset.id;
            const isHighlighted = highlightedPresetId === preset.id;
            const isHovering = hoveredId === preset.id;
            const thumbUrl = preset.reference.thumbnailPath
              ? `media://video/stream?path=${encodeURIComponent(preset.reference.thumbnailPath)}`
              : undefined;
            const previewUrl = preset.reference.previewPath
              ? `media://video/stream?path=${encodeURIComponent(preset.reference.previewPath)}`
              : undefined;

            const lengthBadge =
              preset.length.mode === 'keep'
                ? 'Keep'
                : `${preset.length.mode === 'max' ? '≤' : ''}${preset.length.seconds}s`;
            const rhythmBadge =
              preset.rhythm.mode === 'none'
                ? 'No cuts'
                : preset.rhythm.mode === 'even'
                  ? 'Even cuts'
                  : `${preset.rhythm.shotLengths.length} cuts`;

            return (
              <div
                key={preset.id}
                data-edit-id={`preset-${preset.id}`}
                onClick={() => {
                  setSelectedPresetId(preset.id);
                  if (project.sourcePath && styleById.has(preset.id) && !disabled) {
                    requestGenerateReels(preset.id);
                  }
                }}
                onMouseEnter={() => setHoveredId(preset.id)}
                onMouseLeave={() => setHoveredId(null)}
                className={`cursor-pointer overflow-hidden rounded-xl border transition ${
                  isHighlighted
                    ? 'border-emerald-400 bg-emerald-950/30 ring-2 ring-emerald-400/70'
                    : isSelected
                      ? 'border-indigo-500 bg-zinc-900'
                      : 'border-zinc-800 bg-zinc-950/80 hover:border-zinc-700'
                }`}
              >
                {/* Thumbnail / Hover preview */}
                <div className="relative aspect-video w-full overflow-hidden bg-zinc-900">
                  {isHovering && previewUrl ? (
                    <video
                      src={previewUrl}
                      autoPlay
                      loop
                      muted
                      playsInline
                      className="h-full w-full object-cover"
                    />
                  ) : thumbUrl ? (
                    <img
                      src={thumbUrl}
                      alt={preset.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-xs text-zinc-500">
                      {preset.crop.aspect}
                    </div>
                  )}

                  <div className="absolute left-2 top-2 flex flex-wrap gap-1">
                    <span className="rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                      {preset.crop.aspect}
                    </span>
                    <span className="rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] text-zinc-200">
                      {lengthBadge}
                    </span>
                    <span className="rounded bg-black/75 px-1.5 py-0.5 text-[10px] text-zinc-300">
                      {rhythmBadge}
                    </span>
                  </div>
                </div>

                <div className="p-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <h4 className="truncate text-xs font-semibold text-zinc-100">
                          {preset.name}
                        </h4>
                        {styleById.get(preset.id)?.palette.map((hex) => (
                          <span
                            key={hex}
                            title={hex}
                            className="h-2.5 w-2.5 shrink-0 rounded-full border border-zinc-700"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                      {preset.reference.videoPath && (
                        <p className="mt-0.5 truncate font-mono text-[10px] text-emerald-300">
                          Ref: {preset.reference.videoPath.split(/[\\/]/).pop()}
                        </p>
                      )}
                      {preset.description && (
                        <p className="mt-0.5 truncate text-[11px] text-zinc-400">
                          {preset.description}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Card actions */}
                  <div className="mt-2 flex items-center justify-between gap-1 border-t border-zinc-800/80 pt-2">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        data-edit-id={`preset-apply-${preset.id}`}
                        disabled={disabled || !project.sourcePath}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedPresetId(preset.id);
                          void handleApply(preset);
                        }}
                        className="flex items-center gap-1 rounded-md bg-indigo-600/90 px-2 py-1 text-[11px] font-medium text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Play className="h-3 w-3" />
                        <span>Apply</span>
                      </button>
                      {styleById.has(preset.id) && (
                        <button
                          type="button"
                          data-edit-id={`preset-render-${preset.id}`}
                          disabled={disabled || !project.sourcePath}
                          onClick={(e) => {
                            e.stopPropagation();
                            requestGenerateReels(preset.id);
                          }}
                          title="Choose how many reels to analyze & generate in this style"
                          className="flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-1 text-[11px] font-medium text-amber-200 hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Sparkles className="h-3 w-3" />
                          <span>Generate Reels</span>
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        data-edit-id={`preset-edit-${preset.id}`}
                        disabled={disabled}
                        onClick={(e) => {
                          e.stopPropagation();
                          setReviewState({ preset, isNewReference: false });
                        }}
                        title="Edit preset"
                        className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-40"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        data-edit-id={`preset-duplicate-${preset.id}`}
                        disabled={disabled}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDuplicate(preset);
                        }}
                        title="Duplicate preset"
                        className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-40"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        data-edit-id={`preset-export-${preset.id}`}
                        disabled={disabled}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleExportPreset(preset);
                        }}
                        title="Export preset JSON"
                        className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-40"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      {!preset.builtIn && (
                        <button
                          type="button"
                          data-edit-id={`preset-delete-${preset.id}`}
                          disabled={disabled}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDelete(preset);
                          }}
                          title="Delete preset"
                          className="rounded p-1 text-zinc-400 hover:bg-red-950 hover:text-red-300 disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Bottom plan preview line + Apply / Render buttons */}
      {selectedPreset && previewPlan && (
        <div
          data-edit-id="preset-preview-bar"
          className="space-y-1.5 rounded-xl border border-zinc-800 bg-zinc-950/90 p-2.5 text-[11px]"
        >
          <p className="font-medium text-zinc-200">{previewPlan.summary}</p>
          {selectedStyle && (
            <div className="space-y-0.5 text-[10px] text-zinc-400">
              <p>{selectedStyle.framingRule}</p>
              <p>{selectedStyle.subtitleRule}</p>
              <p>{selectedStyle.audioRule}</p>
              <input
                type="text"
                data-edit-id="style-render-title-input"
                disabled={disabled}
                value={renderTitle}
                onChange={(e) => setRenderTitle(e.target.value)}
                placeholder="Optional hook/banner title for Render..."
                className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          )}
          {previewPlan.warnings.length > 0 && (
            <p className="text-amber-300">{previewPlan.warnings[0]}</p>
          )}
          <div className="flex gap-1.5 pt-0.5">
            <button
              type="button"
              data-edit-id="apply-selected-preset-button"
              disabled={disabled || !project.sourcePath}
              onClick={() => void handleApply(selectedPreset)}
              className="flex-1 rounded-lg bg-indigo-600 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {project.sourcePath ? `Apply Cuts` : 'Open a video first'}
            </button>
            {selectedStyle && (
              <button
                type="button"
                data-edit-id="render-selected-style-button"
                disabled={disabled || !project.sourcePath}
                onClick={() => requestGenerateReels(selectedStyle.id)}
                className="flex-1 rounded-lg border border-amber-500/40 bg-amber-500/20 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/30 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {`Generate Reels (${selectedStyle.shortLabel})`}
              </button>
            )}
          </div>
        </div>
      )}
      </>
      )}

      <GenerateReelsModal
        open={Boolean(pendingStyle)}
        style={pendingStyle}
        initialTitle={renderTitle}
        initialOptions={reelOptions}
        luts={colorLuts}
        onCancel={() => setPendingStyleId(null)}
        onConfirm={(count, title, options) => {
          setRenderTitle(title);
          if (pendingStyle) {
            void handleRenderStyle(pendingStyle.id, count, title, options);
          }
        }}
      />

      <ReviewPresetModal
        open={Boolean(reviewState)}
        initialPreset={reviewState?.preset ?? null}
        isNewReference={reviewState?.isNewReference}
        onCancel={() => setReviewState(null)}
        onSave={async (savedPreset, keepCopy) => {
          const saved = await window.videoEditorAPI.savePreset(savedPreset, keepCopy);
          await refreshPresets();
          setSelectedPresetId(saved.id);
          setReviewState(null);
          setToast({ type: 'success', text: `Saved preset "${saved.name}"` });
        }}
      />
    </div>
  );
}

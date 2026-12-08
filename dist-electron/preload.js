"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
const api = {
    ping: () => electron_1.ipcRenderer.invoke('app:ping'),
    getAppInfo: () => electron_1.ipcRenderer.invoke('app:get-info'),
    openExternal: (url) => electron_1.ipcRenderer.invoke('app:open-external', url),
    onMenuAction: (cb) => {
        const listener = (_event, data) => cb(data);
        electron_1.ipcRenderer.on('menu:action', listener);
        return () => electron_1.ipcRenderer.removeListener('menu:action', listener);
    },
    openVideoDialog: () => electron_1.ipcRenderer.invoke('dialog:open-video'),
    saveVideoDialog: (defaultName) => electron_1.ipcRenderer.invoke('dialog:save-video', defaultName),
    probeVideo: (filePath) => electron_1.ipcRenderer.invoke('video:probe', filePath),
    getPathForFile: (file) => electron_1.webUtils.getPathForFile(file),
    exportVideo: (state, outputPath, extraAudioTracks) => electron_1.ipcRenderer.invoke('video:export', state, outputPath, extraAudioTracks),
    cancelExport: () => electron_1.ipcRenderer.invoke('video:export-cancel'),
    onExportProgress: (cb) => {
        const listener = (_event, progress) => cb(progress);
        electron_1.ipcRenderer.on('video:export-progress', listener);
        return () => electron_1.ipcRenderer.removeListener('video:export-progress', listener);
    },
    getMcpConfigInfo: () => electron_1.ipcRenderer.invoke('mcp:get-config-info'),
    testMcpConnection: () => electron_1.ipcRenderer.invoke('mcp:test-connection'),
    onMcpExecuteTool: (cb) => {
        const listener = (_event, req) => cb(req);
        electron_1.ipcRenderer.on('mcp:execute-tool', listener);
        return () => electron_1.ipcRenderer.removeListener('mcp:execute-tool', listener);
    },
    sendMcpToolResult: (res) => {
        electron_1.ipcRenderer.send('mcp:tool-result', res);
    },
    onMcpConnectionStatus: (cb) => {
        const listener = (_event, status) => cb(status);
        electron_1.ipcRenderer.on('mcp:connection-status', listener);
        return () => electron_1.ipcRenderer.removeListener('mcp:connection-status', listener);
    },
    // Presets
    loadPresets: () => electron_1.ipcRenderer.invoke('presets:load-all'),
    savePreset: (preset, keepReferenceCopy) => electron_1.ipcRenderer.invoke('presets:save', preset, keepReferenceCopy),
    touchPresetLastUsed: (presetId) => electron_1.ipcRenderer.invoke('presets:touch-used', presetId),
    duplicatePreset: (presetId) => electron_1.ipcRenderer.invoke('presets:duplicate', presetId),
    deletePreset: (presetId) => electron_1.ipcRenderer.invoke('presets:delete', presetId),
    exportPresetDialog: (preset) => electron_1.ipcRenderer.invoke('presets:export-dialog', preset),
    importPresetsDialog: () => electron_1.ipcRenderer.invoke('presets:import-dialog'),
    analyzeReference: (videoPath) => electron_1.ipcRenderer.invoke('presets:analyze-reference', videoPath),
    onAnalyzeProgress: (cb) => {
        const listener = (_event, progress) => cb(progress);
        electron_1.ipcRenderer.on('presets:analyze-progress', listener);
        return () => electron_1.ipcRenderer.removeListener('presets:analyze-progress', listener);
    },
    // Skills & Reel Editor Style References
    getSkillsAndStyles: () => electron_1.ipcRenderer.invoke('skills:load-all'),
    renderReelStyle: (req) => electron_1.ipcRenderer.invoke('skills:render-style', req),
    cancelReelStyleRender: () => electron_1.ipcRenderer.invoke('skills:render-cancel'),
    onReelStyleProgress: (cb) => {
        const listener = (_event, progress) => cb(progress);
        electron_1.ipcRenderer.on('skills:render-progress', listener);
        return () => electron_1.ipcRenderer.removeListener('skills:render-progress', listener);
    },
    onReelStyleGenerated: (cb) => {
        const listener = (_event, reel) => cb(reel);
        electron_1.ipcRenderer.on('skills:reel-generated', listener);
        return () => electron_1.ipcRenderer.removeListener('skills:reel-generated', listener);
    },
    downloadGeneratedReel: (sourcePath, suggestedName) => electron_1.ipcRenderer.invoke('skills:download-reel', sourcePath, suggestedName),
    // Settings & Logs
    getSettings: () => electron_1.ipcRenderer.invoke('settings:get'),
    updateSettings: (patch) => electron_1.ipcRenderer.invoke('settings:update', patch),
    resetSettings: () => electron_1.ipcRenderer.invoke('settings:reset'),
    chooseExportFolder: () => electron_1.ipcRenderer.invoke('settings:choose-export-folder'),
    openLogsFolder: () => electron_1.ipcRenderer.invoke('logs:open-folder'),
    writeLog: (level, message) => electron_1.ipcRenderer.invoke('logs:write', level, message),
    getRecentLogs: () => electron_1.ipcRenderer.invoke('logs:recent'),
    checkFileExists: (filePath) => electron_1.ipcRenderer.invoke('video:check-exists', filePath),
    generateThumbnails: (filePath, duration) => electron_1.ipcRenderer.invoke('video:thumbnails-start', filePath, duration),
    cancelThumbnails: () => electron_1.ipcRenderer.invoke('video:thumbnails-cancel'),
    writeAutosave: (project, cropAspect) => electron_1.ipcRenderer.invoke('autosave:write', project, cropAspect),
    clearAutosave: () => electron_1.ipcRenderer.invoke('autosave:clear'),
    readRestorableAutosave: () => electron_1.ipcRenderer.invoke('autosave:read-restorable'),
    onAppError: (cb) => {
        const listener = (_event, err) => cb(err);
        electron_1.ipcRenderer.on('app:error', listener);
        return () => electron_1.ipcRenderer.removeListener('app:error', listener);
    },
    // Video to Audio Extract
    checkAudioTools: () => electron_1.ipcRenderer.invoke('audio-extract:check-tools'),
    pickAudioSourceFiles: () => electron_1.ipcRenderer.invoke('audio-extract:pick-files'),
    pickAudioSourceFolder: () => electron_1.ipcRenderer.invoke('audio-extract:pick-folder'),
    scanAudioSourcePaths: (paths) => electron_1.ipcRenderer.invoke('audio-extract:scan-paths', paths),
    chooseAudioOutputFolder: () => electron_1.ipcRenderer.invoke('audio-extract:choose-output-folder'),
    startAudioExtract: (items, options) => electron_1.ipcRenderer.invoke('audio-extract:start', items, options),
    cancelAudioExtract: (itemId) => electron_1.ipcRenderer.invoke('audio-extract:cancel', itemId),
    resolveAudioConflict: (payload) => electron_1.ipcRenderer.invoke('audio-extract:resolve-conflict', payload),
    showAudioInFolder: (filePath) => electron_1.ipcRenderer.invoke('audio-extract:show-in-folder', filePath),
    transcribeExtractedAudio: (payload) => electron_1.ipcRenderer.invoke('audio-extract:transcribe', payload),
    saveAudioSrt: (payload) => electron_1.ipcRenderer.invoke('audio-extract:save-srt', payload),
    cleanExtractedAudio: (payload) => electron_1.ipcRenderer.invoke('audio-extract:clean-audio', payload),
    onAudioExtractProgress: (cb) => {
        const listener = (_event, data) => cb(data);
        electron_1.ipcRenderer.on('audio-extract:progress', listener);
        return () => electron_1.ipcRenderer.removeListener('audio-extract:progress', listener);
    },
    onAudioExtractDone: (cb) => {
        const listener = (_event, data) => cb(data);
        electron_1.ipcRenderer.on('audio-extract:item-done', listener);
        return () => electron_1.ipcRenderer.removeListener('audio-extract:item-done', listener);
    },
    onAudioExtractError: (cb) => {
        const listener = (_event, data) => cb(data);
        electron_1.ipcRenderer.on('audio-extract:item-error', listener);
        return () => electron_1.ipcRenderer.removeListener('audio-extract:item-error', listener);
    },
    onAudioExtractConflict: (cb) => {
        const listener = (_event, data) => cb(data);
        electron_1.ipcRenderer.on('audio-extract:conflict', listener);
        return () => electron_1.ipcRenderer.removeListener('audio-extract:conflict', listener);
    },
    onAudioExtractQueueDone: (cb) => {
        const listener = (_event, data) => cb(data);
        electron_1.ipcRenderer.on('audio-extract:queue-done', listener);
        return () => electron_1.ipcRenderer.removeListener('audio-extract:queue-done', listener);
    },
    getSwarmStatus: (repoOverride) => electron_1.ipcRenderer.invoke('swarm:get-status', repoOverride),
    chooseSwarmRepo: () => electron_1.ipcRenderer.invoke('swarm:choose-repo'),
    runSwarmRebuild: (req) => electron_1.ipcRenderer.invoke('swarm:run', req),
    cancelSwarmRebuild: () => electron_1.ipcRenderer.invoke('swarm:cancel'),
    rollbackSwarmRebuild: () => electron_1.ipcRenderer.invoke('swarm:rollback'),
    commitAndPushSwarm: (commitMessage) => electron_1.ipcRenderer.invoke('swarm:commit-push', commitMessage),
    relaunchSwarmApp: () => electron_1.ipcRenderer.invoke('swarm:relaunch'),
    onSwarmProgress: (cb) => {
        const listener = (_event, data) => cb(data);
        electron_1.ipcRenderer.on('swarm:progress', listener);
        return () => electron_1.ipcRenderer.removeListener('swarm:progress', listener);
    },
    onSwarmLog: (cb) => {
        const listener = (_event, data) => cb(data);
        electron_1.ipcRenderer.on('swarm:log', listener);
        return () => electron_1.ipcRenderer.removeListener('swarm:log', listener);
    },
};
electron_1.contextBridge.exposeInMainWorld('videoEditorAPI', api);
//# sourceMappingURL=preload.js.map
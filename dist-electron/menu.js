"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildAppMenu = buildAppMenu;
const node_fs_1 = __importDefault(require("node:fs"));
const electron_1 = require("electron");
const logger_1 = require("./logger");
const settings_1 = require("./settings");
function buildAppMenu(getWindow, onCheckForUpdates) {
    const sendAction = (action, payload) => {
        const win = getWindow();
        if (win && !win.isDestroyed()) {
            win.webContents.send('menu:action', { action, payload });
        }
    };
    const setTheme = (theme) => {
        const updated = (0, settings_1.saveSettings)({ theme });
        sendAction('settings-updated', updated);
    };
    const { settings } = (0, settings_1.loadSettings)();
    const isMac = process.platform === 'darwin';
    const template = [
        ...(isMac
            ? [
                {
                    label: electron_1.app.name,
                    submenu: [
                        { label: 'About LLBS Cuts', click: () => sendAction('open-about') },
                        { type: 'separator' },
                        {
                            label: 'Settings…',
                            accelerator: 'CmdOrCtrl+,',
                            click: () => sendAction('open-settings'),
                        },
                        { type: 'separator' },
                        { role: 'services' },
                        { type: 'separator' },
                        { role: 'hide' },
                        { role: 'hideOthers' },
                        { role: 'unhide' },
                        { type: 'separator' },
                        { role: 'quit' },
                    ],
                },
            ]
            : []),
        {
            label: 'File',
            submenu: [
                {
                    label: 'Open Video…',
                    accelerator: 'CmdOrCtrl+O',
                    click: () => sendAction('open-video'),
                },
                {
                    label: 'Extract Audio from Video…',
                    accelerator: 'CmdOrCtrl+Shift+A',
                    click: () => sendAction('open-audio-extract'),
                },
                {
                    label: 'Export Video…',
                    accelerator: 'CmdOrCtrl+E',
                    click: () => sendAction('export-video'),
                },
                ...(isMac
                    ? []
                    : [
                        { type: 'separator' },
                        {
                            label: 'Settings…',
                            accelerator: 'CmdOrCtrl+,',
                            click: () => sendAction('open-settings'),
                        },
                    ]),
                { type: 'separator' },
                isMac ? { role: 'close' } : { role: 'quit', label: 'Quit' },
            ],
        },
        {
            label: 'Edit',
            submenu: [
                {
                    label: 'Undo',
                    accelerator: 'CmdOrCtrl+Z',
                    click: () => sendAction('undo'),
                },
                {
                    label: 'Redo',
                    accelerator: isMac ? 'Shift+Cmd+Z' : 'Ctrl+Shift+Z',
                    click: () => sendAction('redo'),
                },
                { type: 'separator' },
                { role: 'cut' },
                { role: 'copy' },
                { role: 'paste' },
                { role: 'selectAll' },
            ],
        },
        {
            label: 'View',
            submenu: [
                {
                    label: 'Theme',
                    submenu: [
                        {
                            label: 'Dark',
                            type: 'radio',
                            checked: settings.theme === 'dark',
                            click: () => setTheme('dark'),
                        },
                        {
                            label: 'Light',
                            type: 'radio',
                            checked: settings.theme === 'light',
                            click: () => setTheme('light'),
                        },
                        {
                            label: 'System',
                            type: 'radio',
                            checked: settings.theme === 'system',
                            click: () => setTheme('system'),
                        },
                    ],
                },
                { type: 'separator' },
                { role: 'togglefullscreen' },
            ],
        },
        {
            label: 'Help',
            submenu: [
                {
                    label: 'Interactive Tutorial',
                    click: () => sendAction('open-tutorial'),
                },
                {
                    label: 'Keyboard Shortcuts',
                    accelerator: 'Shift+/',
                    click: () => sendAction('open-shortcuts'),
                },
                {
                    label: 'Open Logs Folder',
                    click: () => {
                        const dir = logger_1.logger.getLogsDir();
                        node_fs_1.default.mkdirSync(dir, { recursive: true });
                        void electron_1.shell.openPath(dir);
                    },
                },
                {
                    label: 'Send Feedback…',
                    click: () => sendAction('open-feedback'),
                },
                { type: 'separator' },
                {
                    label: 'Check for Updates…',
                    click: () => {
                        if (onCheckForUpdates)
                            onCheckForUpdates();
                        else
                            sendAction('check-updates');
                    },
                },
                ...(isMac
                    ? []
                    : [
                        { type: 'separator' },
                        { label: 'About LLBS Cuts', click: () => sendAction('open-about') },
                    ]),
            ],
        },
    ];
    const menu = electron_1.Menu.buildFromTemplate(template);
    electron_1.Menu.setApplicationMenu(menu);
}
//# sourceMappingURL=menu.js.map
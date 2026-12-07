import fs from 'node:fs';
import { app, type BrowserWindow, Menu, shell } from 'electron';
import { logger } from './logger';
import { loadSettings, saveSettings } from './settings';
import type { ThemeMode } from './settingsSchema';

export function buildAppMenu(
  getWindow: () => BrowserWindow | null,
  onCheckForUpdates?: () => void
): void {
  const sendAction = (action: string, payload?: unknown) => {
    const win = getWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send('menu:action', { action, payload });
    }
  };

  const setTheme = (theme: ThemeMode) => {
    const updated = saveSettings({ theme });
    sendAction('settings-updated', updated);
  };

  const { settings } = loadSettings();
  const isMac = process.platform === 'darwin';

  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { label: 'About LLBS Cuts', click: () => sendAction('open-about') },
              { type: 'separator' as const },
              {
                label: 'Settings…',
                accelerator: 'CmdOrCtrl+,',
                click: () => sendAction('open-settings'),
              },
              { type: 'separator' as const },
              { role: 'services' as const },
              { type: 'separator' as const },
              { role: 'hide' as const },
              { role: 'hideOthers' as const },
              { role: 'unhide' as const },
              { type: 'separator' as const },
              { role: 'quit' as const },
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
              { type: 'separator' as const },
              {
                label: 'Settings…',
                accelerator: 'CmdOrCtrl+,',
                click: () => sendAction('open-settings'),
              },
            ]),
        { type: 'separator' as const },
        isMac ? { role: 'close' as const } : { role: 'quit' as const, label: 'Quit' },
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
        { type: 'separator' as const },
        { role: 'cut' as const },
        { role: 'copy' as const },
        { role: 'paste' as const },
        { role: 'selectAll' as const },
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
              type: 'radio' as const,
              checked: settings.theme === 'dark',
              click: () => setTheme('dark'),
            },
            {
              label: 'Light',
              type: 'radio' as const,
              checked: settings.theme === 'light',
              click: () => setTheme('light'),
            },
            {
              label: 'System',
              type: 'radio' as const,
              checked: settings.theme === 'system',
              click: () => setTheme('system'),
            },
          ],
        },
        { type: 'separator' as const },
        { role: 'togglefullscreen' as const },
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
            const dir = logger.getLogsDir();
            fs.mkdirSync(dir, { recursive: true });
            void shell.openPath(dir);
          },
        },
        {
          label: 'Send Feedback…',
          click: () => sendAction('open-feedback'),
        },
        { type: 'separator' as const },
        {
          label: 'Check for Updates…',
          click: () => {
            if (onCheckForUpdates) onCheckForUpdates();
            else sendAction('check-updates');
          },
        },
        ...(isMac
          ? []
          : [
              { type: 'separator' as const },
              { label: 'About LLBS Cuts', click: () => sendAction('open-about') },
            ]),
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

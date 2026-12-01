// Mera Teleprompter — main process
const { app, BrowserWindow, ipcMain, dialog, screen, globalShortcut, Menu, session, shell } = require('electron');
const path = require('path');
const fs = require('fs');

let control = null;
let prompter = null;
let shortcutsEnabled = true;

const WEB_PREFS = {
  preload: path.join(__dirname, 'preload.js'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: false,
  backgroundThrottling: false
};

const ICON = path.join(__dirname, 'assets', 'icon.png');

function createControl() {
  control = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 980,
    minHeight: 620,
    title: 'Mera Teleprompter',
    backgroundColor: '#0d0d0f',
    icon: fs.existsSync(ICON) ? ICON : undefined,
    autoHideMenuBar: true,
    webPreferences: WEB_PREFS
  });
  control.loadFile(path.join(__dirname, 'renderer', 'control.html'));
  control.on('closed', () => {
    control = null;
    if (prompter && !prompter.isDestroyed()) prompter.destroy();
    app.quit();
  });
}

function getDisplays() {
  const primary = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((d, i) => ({
    id: d.id,
    label: `Display ${i + 1}${d.id === primary ? ' (Primary)' : ''} — ${d.size.width}×${d.size.height}`,
    primary: d.id === primary
  }));
}

function openPrompter(opts = {}) {
  if (prompter && !prompter.isDestroyed()) {
    prompter.removeAllListeners('closed');
    prompter.destroy();
    prompter = null;
  }
  const displays = screen.getAllDisplays();
  const d = displays.find(x => x.id === Number(opts.displayId)) || screen.getPrimaryDisplay();
  const wa = d.workArea;
  const w = Math.round(wa.width * 0.7);
  const h = Math.round(wa.height * 0.75);

  prompter = new BrowserWindow({
    x: opts.fullscreen ? d.bounds.x : wa.x + Math.round((wa.width - w) / 2),
    y: opts.fullscreen ? d.bounds.y : wa.y + Math.round((wa.height - h) / 2),
    width: opts.fullscreen ? d.bounds.width : w,
    height: opts.fullscreen ? d.bounds.height : h,
    minWidth: 320,
    minHeight: 200,
    title: 'Mera Teleprompter — Prompter',
    backgroundColor: '#000000',
    frame: !opts.frameless,
    autoHideMenuBar: true,
    alwaysOnTop: !!opts.alwaysOnTop,
    icon: fs.existsSync(ICON) ? ICON : undefined,
    webPreferences: WEB_PREFS
  });
  if (opts.alwaysOnTop) prompter.setAlwaysOnTop(true, 'screen-saver');
  if (typeof opts.opacity === 'number') prompter.setOpacity(Math.max(0.2, Math.min(1, opts.opacity)));
  prompter.loadFile(path.join(__dirname, 'renderer', 'prompter.html'));
  prompter.once('ready-to-show', () => {
    if (opts.fullscreen) prompter.setFullScreen(true);
  });
  prompter.webContents.on('did-finish-load', () => {
    if (opts.fullscreen) prompter.setFullScreen(true);
  });
  prompter.on('enter-full-screen', () => sendControl('prompter-fullscreen', true));
  prompter.on('leave-full-screen', () => sendControl('prompter-fullscreen', false));
  prompter.on('closed', () => {
    prompter = null;
    sendControl('prompter-closed');
  });
}

function sendControl(channel, data) {
  if (control && !control.isDestroyed()) control.webContents.send(channel, data);
}
function sendPrompter(channel, data) {
  if (prompter && !prompter.isDestroyed()) prompter.webContents.send(channel, data);
}

// ---------- Global shortcuts (work while recording in OBS / camera apps) ----------
const GLOBAL_KEYS = {
  'CommandOrControl+Alt+Space': 'toggle',
  'CommandOrControl+Alt+Up': 'faster',
  'CommandOrControl+Alt+Down': 'slower',
  'CommandOrControl+Alt+Left': 'back',
  'CommandOrControl+Alt+Right': 'forward',
  'CommandOrControl+Alt+Home': 'restart',
  'CommandOrControl+Alt+PageDown': 'nextSection',
  'CommandOrControl+Alt+PageUp': 'prevSection'
};
function registerShortcuts() {
  globalShortcut.unregisterAll();
  if (!shortcutsEnabled) return;
  for (const [acc, cmd] of Object.entries(GLOBAL_KEYS)) {
    try { globalShortcut.register(acc, () => sendControl('command', cmd)); } catch (e) { /* ignore */ }
  }
}

// ---------- IPC ----------
ipcMain.handle('displays', () => getDisplays());
ipcMain.on('prompter:open', (_e, opts) => openPrompter(opts));
ipcMain.on('prompter:close', () => { if (prompter && !prompter.isDestroyed()) prompter.close(); });
ipcMain.on('prompter:window', (_e, p = {}) => {
  if (!prompter || prompter.isDestroyed()) return;
  if ('alwaysOnTop' in p) prompter.setAlwaysOnTop(!!p.alwaysOnTop, 'screen-saver');
  if ('opacity' in p) prompter.setOpacity(Math.max(0.2, Math.min(1, Number(p.opacity) || 1)));
  if ('fullscreen' in p) prompter.setFullScreen(!!p.fullscreen);
  if (p.toggleFullscreen) prompter.setFullScreen(!prompter.isFullScreen());
  if (p.focus) prompter.focus();
});
ipcMain.on('to-prompter', (_e, { channel, data }) => sendPrompter(channel, data));
ipcMain.on('to-control', (e, { channel, data }) => {
  // Esc in prompter window exits fullscreen
  if (channel === 'command' && data === 'exitFullscreen') {
    if (prompter && !prompter.isDestroyed() && prompter.isFullScreen()) prompter.setFullScreen(false);
    return;
  }
  if (channel === 'command' && data === 'toggleFullscreen') {
    if (prompter && !prompter.isDestroyed()) prompter.setFullScreen(!prompter.isFullScreen());
    return;
  }
  sendControl(channel, data);
});
ipcMain.on('shortcuts:set', (_e, enabled) => { shortcutsEnabled = !!enabled; registerShortcuts(); });
ipcMain.handle('prompter:isOpen', () => !!(prompter && !prompter.isDestroyed()));

ipcMain.handle('file:open', async () => {
  const r = await dialog.showOpenDialog(control, {
    title: 'Open script',
    properties: ['openFile'],
    filters: [
      { name: 'Scripts', extensions: ['txt', 'md', 'docx', 'rtf', 'srt', 'text'] },
      { name: 'All files', extensions: ['*'] }
    ]
  });
  if (r.canceled || !r.filePaths[0]) return null;
  return readScriptFile(r.filePaths[0]);
});
ipcMain.handle('file:read', async (_e, p) => readScriptFile(p));

async function readScriptFile(p) {
  const ext = path.extname(p).toLowerCase();
  let text = '';
  if (ext === '.docx') {
    const mammoth = require('mammoth');
    const res = await mammoth.extractRawText({ path: p });
    text = res.value.replace(/\n{3,}/g, '\n\n');
  } else if (ext === '.rtf') {
    text = rtfToText(fs.readFileSync(p, 'utf8'));
  } else if (ext === '.srt') {
    text = fs.readFileSync(p, 'utf8')
      .replace(/\r/g, '')
      .split(/\n\n+/)
      .map(b => b.split('\n').filter(l => !/^\d+$/.test(l.trim()) && !/-->/.test(l)).join(' '))
      .filter(Boolean).join('\n\n');
  } else {
    text = fs.readFileSync(p, 'utf8').replace(/^﻿/, '');
  }
  return { name: path.basename(p), path: p, text: text.replace(/\r\n/g, '\n') };
}

function rtfToText(rtf) {
  return rtf
    .replace(/\\par[d]?/g, '\n')
    .replace(/\{\*?\\[^{}]+}|[{}]|\\\n?[A-Za-z]+\n?(?:-?\d+)?[ ]?/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

ipcMain.handle('file:save', async (_e, { text, name, path: existing, saveAs }) => {
  let target = existing;
  if (!target || saveAs || target.toLowerCase().endsWith('.docx') || target.toLowerCase().endsWith('.rtf') || target.toLowerCase().endsWith('.srt')) {
    const r = await dialog.showSaveDialog(control, {
      title: 'Save script',
      defaultPath: (name || 'script').replace(/\.(docx|rtf|srt)$/i, '') .replace(/\.txt$/i, '') + '.txt',
      filters: [{ name: 'Text', extensions: ['txt'] }, { name: 'Markdown', extensions: ['md'] }]
    });
    if (r.canceled || !r.filePath) return null;
    target = r.filePath;
  }
  fs.writeFileSync(target, text, 'utf8');
  return { name: path.basename(target), path: target };
});

ipcMain.on('open-external', (_e, url) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); });

// ---------- App lifecycle ----------
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    if (control) { if (control.isMinimized()) control.restore(); control.focus(); }
    const f = argv.slice(1).find(a => /\.(txt|md|docx|rtf|srt)$/i.test(a) && fs.existsSync(a));
    if (f) readScriptFile(f).then(r => sendControl('file-loaded', r)).catch(() => {});
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    // Allow microphone for voice-activated scrolling (local app only)
    session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'media'));
    session.defaultSession.setPermissionCheckHandler((_wc, permission) => permission === 'media');
    createControl();
    registerShortcuts();
    screen.on('display-added', () => sendControl('displays-changed'));
    screen.on('display-removed', () => sendControl('displays-changed'));

    // Open a file passed on the command line / "Open with"
    const f = process.argv.slice(1).find(a => /\.(txt|md|docx|rtf|srt)$/i.test(a) && fs.existsSync(a));
    if (f) control.webContents.once('did-finish-load', () => {
      readScriptFile(f).then(r => sendControl('file-loaded', r)).catch(() => {});
    });
  });
}

app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => app.quit());

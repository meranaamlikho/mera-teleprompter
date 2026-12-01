const { contextBridge, ipcRenderer, webUtils } = require('electron');

const LISTEN = ['command', 'state', 'script', 'prompter-closed', 'prompter-ready', 'prompter-status',
  'prompter-fullscreen', 'file-loaded', 'displays-changed', 'mic-level', 'transport', 'setting-request'];

contextBridge.exposeInMainWorld('tp', {
  displays: () => ipcRenderer.invoke('displays'),
  openPrompter: (opts) => ipcRenderer.send('prompter:open', opts),
  closePrompter: () => ipcRenderer.send('prompter:close'),
  prompterWindow: (p) => ipcRenderer.send('prompter:window', p),
  isPrompterOpen: () => ipcRenderer.invoke('prompter:isOpen'),
  toPrompter: (channel, data) => ipcRenderer.send('to-prompter', { channel, data }),
  toControl: (channel, data) => ipcRenderer.send('to-control', { channel, data }),
  setShortcuts: (on) => ipcRenderer.send('shortcuts:set', on),
  openFile: () => ipcRenderer.invoke('file:open'),
  readFile: (p) => ipcRenderer.invoke('file:read', p),
  pathForFile: (file) => { try { return webUtils.getPathForFile(file); } catch (e) { return file.path || ''; } },
  saveFile: (args) => ipcRenderer.invoke('file:save', args),
  openExternal: (url) => ipcRenderer.send('open-external', url),
  on: (channel, cb) => {
    if (!LISTEN.includes(channel)) return;
    ipcRenderer.on(channel, (_e, data) => cb(data));
  }
});

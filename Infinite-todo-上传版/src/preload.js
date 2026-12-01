'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('moon', {
  getState: () => ipcRenderer.invoke('state:get'),
  saveTodos: (todos) => ipcRenderer.invoke('todos:save', todos),
  saveSettings: (patch) => ipcRenderer.invoke('settings:save', patch),
  windowAction: (action) => ipcRenderer.invoke('window:action', action),
  toggleNoteMode: () => ipcRenderer.invoke('note:toggle'),
  calendarConnect: (url) => ipcRenderer.invoke('calendar:connect', url),
  calendarRefresh: () => ipcRenderer.invoke('calendar:refresh'),
  calendarDisconnect: () => ipcRenderer.invoke('calendar:disconnect'),
  aiGetConfig: () => ipcRenderer.invoke('ai:get-config'),
  aiSaveConfig: (patch) => ipcRenderer.invoke('ai:save-config', patch),
  aiTestConfig: () => ipcRenderer.invoke('ai:test'),
  aiRunTool: (payload) => ipcRenderer.invoke('ai:run', payload),
  backdropPick: () => ipcRenderer.invoke('backdrop:pick'),
  backdropUpdate: (patch) => ipcRenderer.invoke('backdrop:update', patch),
  backdropClear: () => ipcRenderer.invoke('backdrop:clear'),
  backdropImport: (filePath) => ipcRenderer.invoke('backdrop:import', filePath),
  getPathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return '';
    }
  },
  onState: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('state:update', listener);
    return () => ipcRenderer.removeListener('state:update', listener);
  },
  onWindowChrome: (callback) => {
    const listener = (_event, info) => callback(info || {});
    ipcRenderer.on('window:chrome', listener);
    return () => ipcRenderer.removeListener('window:chrome', listener);
  },
  onOpenSettings: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('open-settings', listener);
    return () => ipcRenderer.removeListener('open-settings', listener);
  },
});
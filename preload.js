const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  allow: () => ipcRenderer.send('user-allowed'),
  minimize: () => ipcRenderer.send('minimize-window'),
  close: () => ipcRenderer.send('close-window'),
  playBeep: () => ipcRenderer.send('play-beep'),
  focusDiscord: () => ipcRenderer.send('focus-discord'),
  claimReward: (questId) => ipcRenderer.send('claim-reward', questId),
  onQuestUpdate: (callback) => ipcRenderer.on('quest-update', (event, data) => callback(data)),

  onInjectStatus: (cb) => ipcRenderer.on('inject-status', (_, data) => cb(data)),
  onQuestsInit: (cb) => ipcRenderer.on('quests-init', (_, data) => cb(data)),
  onQuestStart: (cb) => ipcRenderer.on('quest-start', (_, data) => cb(data)),
  onQuestProgress: (cb) => ipcRenderer.on('quest-progress', (_, data) => cb(data)),
  onQuestComplete: (cb) => ipcRenderer.on('quest-complete', (_, data) => cb(data)),
  onQuestError: (cb) => ipcRenderer.on('quest-error', (_, data) => cb(data)),
  onNoQuests: (cb) => ipcRenderer.on('no-quests', (_, data) => cb(data)),
  onAllDone: (cb) => ipcRenderer.on('all-done', (_, data) => cb(data)),
});

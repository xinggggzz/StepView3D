const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  openFile: () => ipcRenderer.invoke('dialog:openFile'),
  readFile: (filePath) => ipcRenderer.invoke('file:readBuffer', filePath),
  saveScreenshot: (dataUrl) => ipcRenderer.invoke('dialog:saveScreenshot', dataUrl),
  minimize: () => ipcRenderer.invoke('window:minimize'),
  maximize: () => ipcRenderer.invoke('window:maximize'),
  close: () => ipcRenderer.invoke('window:close'),
  onOpenFileFromPath: (callback) => {
    ipcRenderer.on('open-file-path', (event, filePath) => callback(filePath));
  }
});

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  getPlatform: () => process.platform,
  
  // Local Backup & Storage APIs
  saveLocalBackup: (backupData) => ipcRenderer.invoke('save-local-backup', backupData),
  readLocalBackup: () => ipcRenderer.invoke('read-local-backup'),
  getStoragePath: () => ipcRenderer.invoke('get-storage-path'),
  openStorageFolder: () => ipcRenderer.invoke('open-storage-folder'),
  
  // Direct Native Printing
  printPage: (options) => ipcRenderer.invoke('print-page', options),
  
  // System Info
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
});

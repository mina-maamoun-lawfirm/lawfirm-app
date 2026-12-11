const { contextBridge, ipcRenderer } = require('electron');
const inv = (c) => (a) => ipcRenderer.invoke(c, a);
contextBridge.exposeInMainWorld('lawfirm', {
  version: ipcRenderer.sendSync('appVersion'), // sandboxed preload: no require() of files
  openExternal: inv('openExternal'), reveal: inv('reveal'), saveFile: inv('saveFile'), pdf: inv('pdf'),
  backupFolders: inv('backupFolders'), setBackupFolders: inv('setBackupFolders'), pickFolder: inv('pickFolder'),
  lastBackup: inv('lastBackup'), writeBackup: inv('writeBackup'),
  saveLogin: inv('saveLogin'), loadLogin: inv('loadLogin'), clearLogin: inv('clearLogin'),
  bioAvailable: inv('bioAvailable'), bioVerify: inv('bioVerify'),
  checkUpdate: inv('checkUpdate'), installUpdate: inv('installUpdate'),
  onUpdateStatus: (cb) => ipcRenderer.on('updateStatus', (_e, s) => cb(s)),
  onUpdateVersion: (cb) => ipcRenderer.on('updateVersion', (_e, v) => cb(v)),
  updateState: inv('updateState'),
  focusMe: inv('focusMe'),
});

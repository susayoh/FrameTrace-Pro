const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('frametraceDesktop', {
  isDesktop: true,
  pickMediaFolder: () => ipcRenderer.invoke('frametrace:pick-media-folder'),
  trashFiles: (paths) => ipcRenderer.invoke('frametrace:trash-files', paths),
  getPathForFile: (file) => {
    try {
      return webUtils && typeof webUtils.getPathForFile === 'function'
        ? webUtils.getPathForFile(file) || ''
        : '';
    } catch {
      return '';
    }
  },
});

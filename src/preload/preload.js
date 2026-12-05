'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const APP_INFO_CHANNEL = 'app:get-info';

contextBridge.exposeInMainWorld(
  'pilote',
  Object.freeze({
    app: Object.freeze({
      getInfo: () => ipcRenderer.invoke(APP_INFO_CHANNEL),
    }),
    runtime: Object.freeze({
      electron: process.versions.electron,
      chrome: process.versions.chrome,
    }),
  }),
);

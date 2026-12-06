'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const APP_INFO_CHANNEL = 'app:get-info';
const ACADEMIC_GET_LEVELS_CHANNEL = 'academic:get-levels';
const ACADEMIC_GET_STREAMS_CHANNEL = 'academic:get-streams';
const ACADEMIC_GET_STREAMS_BY_LEVEL_CHANNEL =
  'academic:get-streams-by-level';

contextBridge.exposeInMainWorld(
  'pilote',
  Object.freeze({
    app: Object.freeze({
      getInfo: () => ipcRenderer.invoke(APP_INFO_CHANNEL),
    }),
    academic: Object.freeze({
      getLevels: () => ipcRenderer.invoke(ACADEMIC_GET_LEVELS_CHANNEL),
      getStreams: () => ipcRenderer.invoke(ACADEMIC_GET_STREAMS_CHANNEL),
      getStreamsByLevel: (levelId) =>
        ipcRenderer.invoke(ACADEMIC_GET_STREAMS_BY_LEVEL_CHANNEL, levelId),
    }),
    runtime: Object.freeze({
      electron: process.versions.electron,
      chrome: process.versions.chrome,
    }),
  }),
);

'use strict';

const { contextBridge } = require('electron');

function readArgument(prefix) {
  const argument = process.argv.find((value) => value.startsWith(prefix));
  return argument ? argument.slice(prefix.length) : null;
}

const environmentName = readArgument('--pilote-env=') || 'staging';
const appVersion = readArgument('--pilote-version=') || '0.0.0';

contextBridge.exposeInMainWorld(
  'pilote',
  Object.freeze({
    app: Object.freeze({
      version: appVersion,
    }),
    environment: Object.freeze({
      name: environmentName,
      isLocal: environmentName === 'local',
    }),
    runtime: Object.freeze({
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
    }),
  }),
);

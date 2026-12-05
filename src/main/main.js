'use strict';

const path = require('node:path');
const { app, BrowserWindow, dialog } = require('electron');
const { loadConfig } = require('./config');

const singleInstanceLock = app.requestSingleInstanceLock();

let mainWindow = null;
let appConfig = null;

if (!singleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) {
      return;
    }

    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }

    mainWindow.show();
    mainWindow.focus();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.whenReady().then(() => {
    try {
      appConfig = loadConfig();
    } catch (error) {
      dialog.showErrorBox('Pilote Desktop configuration error', error.message);
      app.quit();
      return;
    }

    app.setAppUserModelId('tn.pilote.desktop');
    createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: 'Pilote Desktop',
    backgroundColor: '#0b1220',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      additionalArguments: [
        `--pilote-env=${appConfig.environment}`,
        `--pilote-version=${app.getVersion()}`,
      ],
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      spellcheck: false,
      devTools: !app.isPackaged,
    },
  });

  mainWindow.setContentProtection(true);

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadFile(
    path.join(__dirname, '..', 'renderer', 'index.html'),
  );
}

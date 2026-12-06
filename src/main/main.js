'use strict';

const path = require('node:path');
const {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  protocol,
  session,
} = require('electron');
const { loadConfig } = require('./config');
const { registerAcademicIpc } = require('./ipc/academic');
const { registerAppInfoIpc } = require('./ipc/app-info');
const { createAcademicService } = require('./services/academic-service');
const { createApiClient } = require('./services/api-client');
const {
  APP_ENTRY_URL,
  registerAppProtocol,
  registerAppSchemePrivileges,
} = require('./security/app-protocol');
const {
  createIpcRegistrar,
  createIpcSenderValidator,
} = require('./security/ipc');
const { configureSessionSecurity } = require('./security/session');
const {
  createSecureWebPreferences,
  enableContentProtection,
  registerWebContentsSecurity,
} = require('./security/window-security');

const RENDERER_ROOT = path.join(__dirname, '..', 'renderer');
const PRELOAD_PATH = path.join(__dirname, '..', 'preload', 'preload.js');

registerAppSchemePrivileges(protocol);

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
      appConfig = loadConfig(undefined, { isPackaged: app.isPackaged });
    } catch (error) {
      dialog.showErrorBox('Pilote Desktop configuration error', error.message);
      app.quit();
      return;
    }

    app.setAppUserModelId('tn.pilote.desktop');
    configureSessionSecurity(session.defaultSession);
    registerAppProtocol({ protocol, rendererRoot: RENDERER_ROOT });
    registerWebContentsSecurity(app);
    createMainWindow();
    registerIpcHandlers();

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
    webPreferences: createSecureWebPreferences({
      preloadPath: PRELOAD_PATH,
      isPackaged: app.isPackaged,
    }),
  });

  try {
    enableContentProtection(mainWindow, appConfig.contentProtection);
  } catch {
    mainWindow.destroy();
    mainWindow = null;
    dialog.showErrorBox(
      'Pilote Desktop security error',
      'Screen capture protection could not be enabled.',
    );
    app.quit();
    return;
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadURL(APP_ENTRY_URL);
}

function registerIpcHandlers() {
  const validateSender = createIpcSenderValidator(() => mainWindow);
  const registerHandler = createIpcRegistrar({ ipcMain, validateSender });
  const apiClient = createApiClient({
    baseUrl: appConfig.apiBaseUrl,
    timeoutMs: appConfig.apiRequestTimeoutMs,
  });
  const academicService = createAcademicService({ apiClient });

  registerAppInfoIpc({
    registerHandler,
    app,
    config: appConfig,
  });

  registerAcademicIpc({
    registerHandler,
    academicService,
  });
}

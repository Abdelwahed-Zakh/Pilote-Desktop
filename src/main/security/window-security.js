'use strict';

const { isTrustedAppUrl } = require('./app-protocol');

function createSecureWebPreferences({ preloadPath, isPackaged }) {
  return Object.freeze({
    preload: preloadPath,
    nodeIntegration: false,
    nodeIntegrationInSubFrames: false,
    contextIsolation: true,
    sandbox: true,
    webSecurity: true,
    allowRunningInsecureContent: false,
    webviewTag: false,
    spellcheck: false,
    devTools: !isPackaged,
  });
}

function enableContentProtection(targetWindow, enabled = true) {
  if (!targetWindow || typeof targetWindow.setContentProtection !== 'function') {
    throw new TypeError('A BrowserWindow is required.');
  }

  if (typeof enabled !== 'boolean') {
    throw new TypeError('Content protection must be a boolean.');
  }

  targetWindow.setContentProtection(enabled);

  if (
    enabled &&
    typeof targetWindow.isContentProtected === 'function' &&
    targetWindow.isContentProtected() === false
  ) {
    throw new Error('Screen capture protection could not be enabled.');
  }
}

function applyWebContentsSecurity(contents, { trustUrl = isTrustedAppUrl } = {}) {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));

  contents.on('will-navigate', (event) => {
    if (!trustUrl(event.url)) {
      event.preventDefault();
    }
  });

  contents.on('will-frame-navigate', (event) => {
    if (!trustUrl(event.url)) {
      event.preventDefault();
    }
  });

  contents.on('will-redirect', (event) => {
    if (!trustUrl(event.url)) {
      event.preventDefault();
    }
  });

  contents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });
}

function registerWebContentsSecurity(app, options = {}) {
  app.on('web-contents-created', (_event, contents) => {
    if (contents.getType() === 'remote') {
      return;
    }

    applyWebContentsSecurity(contents, options);
  });
}

module.exports = {
  applyWebContentsSecurity,
  createSecureWebPreferences,
  enableContentProtection,
  registerWebContentsSecurity,
};
'use strict';

const {
  APP_ENTRY_PATH,
  APP_ORIGIN,
} = require('./app-protocol');

const IPC_REJECTED_MESSAGE = 'IPC request rejected.';

function reject() {
  return Object.freeze({ ok: false });
}

function accept() {
  return Object.freeze({ ok: true });
}

function parseUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.length === 0) {
    return null;
  }

  try {
    return new URL(rawUrl);
  } catch {
    return null;
  }
}

function createIpcSenderValidator(getMainWindow) {
  if (typeof getMainWindow !== 'function') {
    throw new TypeError('A main window accessor is required.');
  }

  return function validateIpcSender(event) {
    const sender = event && event.sender;

    if (
      !sender ||
      typeof sender.isDestroyed !== 'function' ||
      sender.isDestroyed()
    ) {
      return reject();
    }

    const mainWindow = getMainWindow();

    if (
      !mainWindow ||
      (typeof mainWindow.isDestroyed === 'function' &&
        mainWindow.isDestroyed())
    ) {
      return reject();
    }

    if (!mainWindow.webContents || mainWindow.webContents !== sender) {
      return reject();
    }

    const senderFrame = event.senderFrame;

    if (!senderFrame) {
      return reject();
    }

    if (
      typeof senderFrame.detached === 'boolean' &&
      senderFrame.detached
    ) {
      return reject();
    }

    if (sender.mainFrame && senderFrame !== sender.mainFrame) {
      return reject();
    }

    if (senderFrame.parent) {
      return reject();
    }

    const parsed = parseUrl(senderFrame.url);

    if (!parsed) {
      return reject();
    }

    const parsedOrigin = `${parsed.protocol}//${parsed.host.toLowerCase()}`;

    if (parsedOrigin !== APP_ORIGIN) {
      return reject();
    }

    if (parsed.pathname !== APP_ENTRY_PATH) {
      return reject();
    }

    if (parsed.username || parsed.password || parsed.port) {
      return reject();
    }

    return accept();
  };
}

function createIpcRegistrar({ ipcMain, validateSender }) {
  if (!ipcMain || typeof ipcMain.handle !== 'function') {
    throw new TypeError('An Electron ipcMain instance is required.');
  }

  if (typeof validateSender !== 'function') {
    throw new TypeError('An IPC sender validator is required.');
  }

  const registeredChannels = new Set();

  return function registerValidatedHandler(
    channel,
    { handler, validateArguments } = {},
  ) {
    if (typeof channel !== 'string' || channel.length === 0) {
      throw new TypeError('A valid IPC channel name is required.');
    }

    if (registeredChannels.has(channel)) {
      throw new Error(`IPC channel already registered: ${channel}`);
    }

    if (typeof handler !== 'function') {
      throw new TypeError('An IPC handler function is required.');
    }

    const argumentValidator =
      typeof validateArguments === 'function'
        ? validateArguments
        : () => true;

    registeredChannels.add(channel);

    ipcMain.handle(channel, async (event, ...args) => {
      let senderValidation;

      try {
        senderValidation = validateSender(event);
      } catch {
        senderValidation = reject();
      }

      if (!senderValidation || !senderValidation.ok) {
        throw new Error(IPC_REJECTED_MESSAGE);
      }

      let argumentsValid;

      try {
        argumentsValid = argumentValidator(args) === true;
      } catch {
        argumentsValid = false;
      }

      if (!argumentsValid) {
        throw new Error(IPC_REJECTED_MESSAGE);
      }

      return handler(...args);
    });
  };
}

module.exports = {
  IPC_REJECTED_MESSAGE,
  createIpcRegistrar,
  createIpcSenderValidator,
};

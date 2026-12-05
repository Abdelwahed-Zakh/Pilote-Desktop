'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');

const {
  IPC_REJECTED_MESSAGE,
  createIpcRegistrar,
  createIpcSenderValidator,
} = require('../../src/main/security/ipc');

const APP_URL = 'app://pilote/index.html';

function createContext({
  url = APP_URL,
  subframe = false,
  destroyed = false,
  unknownWindow = false,
  detached = false,
} = {}) {
  const mainFrame = { url, parent: null };
  const senderFrame = subframe
    ? { url, parent: {}, detached }
    : Object.assign(mainFrame, { detached });
  const sender = {
    id: 7,
    mainFrame,
    isDestroyed: () => destroyed,
  };
  const event = { sender, senderFrame };
  const mainWindow = {
    isDestroyed: () => false,
    webContents: unknownWindow ? { id: 99 } : sender,
  };

  return { event, mainWindow };
}

function validate(context) {
  return createIpcSenderValidator(() => context.mainWindow)(context.event);
}

test('a trusted main-frame sender is accepted', () => {
  assert.equal(validate(createContext()).ok, true);
});

test('unknown WebContents are rejected', () => {
  assert.equal(validate(createContext({ unknownWindow: true })).ok, false);
});

test('a missing main window is rejected', () => {
  const validator = createIpcSenderValidator(() => null);

  assert.equal(validator(createContext().event).ok, false);
});

test('destroyed senders are rejected', () => {
  assert.equal(validate(createContext({ destroyed: true })).ok, false);
});

test('detached frames are rejected', () => {
  assert.equal(validate(createContext({ detached: true })).ok, false);
});

test('untrusted sender URLs are rejected', () => {
  for (const url of [
    'https://evil.example/index.html',
    'file:///index.html',
    'app://evil/index.html',
    'app://pilote.example/index.html',
    'app://pilote/other.html',
    'not a url',
  ]) {
    assert.equal(validate(createContext({ url })).ok, false, url);
  }
});

test('subframe senders are rejected', () => {
  assert.equal(validate(createContext({ subframe: true })).ok, false);
});

function createFakeIpcMain() {
  const handlers = new Map();

  return {
    handlers,
    handle: (channel, handler) => handlers.set(channel, handler),
  };
}

test('validated handlers accept valid calls', async () => {
  const ipcMain = createFakeIpcMain();
  const context = createContext();
  const registerHandler = createIpcRegistrar({
    ipcMain,
    validateSender: createIpcSenderValidator(() => context.mainWindow),
  });

  registerHandler('app:test', {
    validateArguments: (args) => args.length === 0,
    handler: () => ({ success: true }),
  });

  const result = await ipcMain.handlers.get('app:test')(context.event);

  assert.deepEqual(result, { success: true });
});

test('validated handlers reject malformed arguments', async () => {
  const ipcMain = createFakeIpcMain();
  const context = createContext();
  const registerHandler = createIpcRegistrar({
    ipcMain,
    validateSender: createIpcSenderValidator(() => context.mainWindow),
  });

  registerHandler('app:test', {
    validateArguments: (args) => args.length === 0,
    handler: () => ({ success: true }),
  });

  await assert.rejects(
    ipcMain.handlers.get('app:test')(context.event, 'unexpected'),
    new RegExp(IPC_REJECTED_MESSAGE),
  );
});

test('validated handlers reject untrusted senders', async () => {
  const ipcMain = createFakeIpcMain();
  const context = createContext({ url: 'https://evil.example/index.html' });
  const registerHandler = createIpcRegistrar({
    ipcMain,
    validateSender: createIpcSenderValidator(() => context.mainWindow),
  });

  registerHandler('app:test', {
    handler: () => ({ success: true }),
  });

  await assert.rejects(
    ipcMain.handlers.get('app:test')(context.event),
    new RegExp(IPC_REJECTED_MESSAGE),
  );
});

test('duplicate channel registration is rejected', () => {
  const ipcMain = createFakeIpcMain();
  const registerHandler = createIpcRegistrar({
    ipcMain,
    validateSender: () => ({ ok: true }),
  });

  registerHandler('app:test', { handler: () => null });

  assert.throws(
    () => registerHandler('app:test', { handler: () => null }),
    /already registered/,
  );
});

'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');

const { registerAppInfoIpc } = require('../../src/main/ipc/app-info');
const {
  ACADEMIC_CHANNELS,
  registerAcademicIpc,
} = require('../../src/main/ipc/academic');
const { ApiError } = require('../../src/main/services/api-client');
const {
  IPC_REJECTED_MESSAGE,
  createIpcRegistrar,
  createIpcSenderValidator,
} = require('../../src/main/security/ipc');

const APP_URL = 'app://pilote/index.html';

function createContext({ url = APP_URL, unknownWindow = false } = {}) {
  const mainFrame = { url, parent: null };
  const sender = {
    id: 7,
    mainFrame,
    isDestroyed: () => false,
  };
  const event = { sender, senderFrame: mainFrame };
  const mainWindow = {
    isDestroyed: () => false,
    webContents: unknownWindow ? { id: 99 } : sender,
  };

  return { event, mainWindow };
}

function createFakeIpcMain() {
  const handlers = new Map();

  return {
    handlers,
    handle: (channel, handler) => handlers.set(channel, handler),
  };
}

function createAcademicService(overrides = {}) {
  const calls = [];

  return {
    calls,
    async getLevels() {
      calls.push(['getLevels']);
      return [{ id: 1, name: 'Baccalauréat' }];
    },
    async getStreams() {
      calls.push(['getStreams']);
      return [{ id: 2, name: 'Mathématiques' }];
    },
    async getStreamsByLevel(levelId) {
      calls.push(['getStreamsByLevel', levelId]);
      return [{ id: 2, name: 'Mathématiques' }];
    },
    ...overrides,
  };
}

function setup({ academicService = createAcademicService(), context = createContext() } = {}) {
  const ipcMain = createFakeIpcMain();
  const registerHandler = createIpcRegistrar({
    ipcMain,
    validateSender: createIpcSenderValidator(() => context.mainWindow),
  });

  registerAcademicIpc({ registerHandler, academicService });

  return { ipcMain, context, academicService };
}

test('valid academic level requests are accepted', async () => {
  const { ipcMain, context } = setup();

  const result = await ipcMain.handlers.get(
    ACADEMIC_CHANNELS.getLevels,
  )(context.event);

  assert.deepEqual(result, {
    ok: true,
    data: [{ id: 1, name: 'Baccalauréat' }],
  });
});

test('valid academic stream requests are accepted', async () => {
  const { ipcMain, context } = setup();

  const result = await ipcMain.handlers.get(
    ACADEMIC_CHANNELS.getStreams,
  )(context.event);

  assert.deepEqual(result, {
    ok: true,
    data: [{ id: 2, name: 'Mathématiques' }],
  });
});

test('valid streams-by-level requests are accepted', async () => {
  const { ipcMain, context, academicService } = setup();

  const result = await ipcMain.handlers.get(
    ACADEMIC_CHANNELS.getStreamsByLevel,
  )(context.event, 5);

  assert.equal(result.ok, true);
  assert.deepEqual(academicService.calls, [['getStreamsByLevel', 5]]);
});

test('invalid academic arguments are rejected', async () => {
  const { ipcMain, context } = setup();
  const handler = ipcMain.handlers.get(ACADEMIC_CHANNELS.getStreamsByLevel);

  for (const args of [[0], [-2], [1.5], ['5'], [], [5, 6], [null]]) {
    await assert.rejects(
      handler(context.event, ...args),
      new RegExp(IPC_REJECTED_MESSAGE),
    );
  }

  await assert.rejects(
    ipcMain.handlers.get(ACADEMIC_CHANNELS.getLevels)(
      context.event,
      'unexpected',
    ),
    new RegExp(IPC_REJECTED_MESSAGE),
  );

  await assert.rejects(
    ipcMain.handlers.get(ACADEMIC_CHANNELS.getStreams)(
      context.event,
      'unexpected',
    ),
    new RegExp(IPC_REJECTED_MESSAGE),
  );
});

test('unauthorized academic senders are rejected', async () => {
  const context = createContext({ url: 'https://evil.example/index.html' });
  const { ipcMain } = setup({ context });

  await assert.rejects(
    ipcMain.handlers.get(ACADEMIC_CHANNELS.getLevels)(context.event),
    new RegExp(IPC_REJECTED_MESSAGE),
  );
});

test('unknown academic senders are rejected', async () => {
  const context = createContext({ unknownWindow: true });
  const { ipcMain } = setup({ context });

  await assert.rejects(
    ipcMain.handlers.get(ACADEMIC_CHANNELS.getStreams)(context.event),
    new RegExp(IPC_REJECTED_MESSAGE),
  );
});

test('academic errors are serialized without internals', async () => {
  const failure = new ApiError({
    kind: 'network',
    userMessage:
      'Impossible de contacter le serveur. Vérifiez votre connexion réseau.',
  });
  const academicService = createAcademicService({
    async getLevels() {
      throw failure;
    },
  });
  const { ipcMain, context } = setup({ academicService });

  const result = await ipcMain.handlers.get(
    ACADEMIC_CHANNELS.getLevels,
  )(context.event);

  assert.deepEqual(result, {
    ok: false,
    error: {
      kind: 'network',
      status: null,
      code: null,
      message:
        'Impossible de contacter le serveur. Vérifiez votre connexion réseau.',
      errors: null,
    },
  });
});

test('existing app info IPC remains functional', () => {
  let registration = null;

  registerAppInfoIpc({
    registerHandler: (channel, definition) => {
      registration = { channel, ...definition };
    },
    app: {
      getName: () => 'Pilote Desktop',
      getVersion: () => '1.0.0',
    },
    config: { environment: 'staging' },
  });

  assert.equal(registration.channel, 'app:get-info');
  assert.equal(registration.validateArguments([]), true);
  assert.equal(registration.validateArguments(['unexpected']), false);

  const info = registration.handler();

  assert.equal(info.name, 'Pilote Desktop');
  assert.equal(info.version, '1.0.0');
  assert.equal(info.environment, 'staging');
});

'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');

const { ApiError } = require('../../src/main/services/api-client');
const {
  createAcademicService,
} = require('../../src/main/services/academic-service');

function createFakeClient(handler) {
  const calls = [];

  return {
    calls,
    get: async (path, options) => {
      calls.push({ path, options });
      return handler(path, options);
    },
  };
}

test('getLevels uses the documented levels endpoint', async () => {
  const levels = [
    {
      id: 1,
      name: 'Baccalauréat',
      code: 'BAC',
      requires_stream: true,
      streams: [{ id: 2, name: 'Mathématiques', code: 'MATH' }],
    },
  ];
  const client = createFakeClient(() => ({
    status: 200,
    body: { success: true, data: levels },
  }));
  const service = createAcademicService({ apiClient: client });

  const result = await service.getLevels();

  assert.deepEqual(result, levels);
  assert.equal(client.calls.length, 1);
  assert.equal(client.calls[0].path, 'levels');
});

test('getStreams uses the documented streams endpoint', async () => {
  const streams = [{ id: 2, name: 'Mathématiques', code: 'MATH' }];
  const client = createFakeClient(() => ({
    status: 200,
    body: { success: true, data: streams },
  }));
  const service = createAcademicService({ apiClient: client });

  const result = await service.getStreams();

  assert.deepEqual(result, streams);
  assert.equal(client.calls[0].path, 'streams');
});

test('getStreamsByLevel uses the level streams endpoint', async () => {
  const streams = [{ id: 4, name: 'Sciences', code: 'SCI' }];
  const client = createFakeClient(() => ({
    status: 200,
    body: { success: true, data: streams },
  }));
  const service = createAcademicService({ apiClient: client });

  const result = await service.getStreamsByLevel(12);

  assert.deepEqual(result, streams);
  assert.equal(client.calls[0].path, 'levels/12/streams');
});

test('invalid level identifiers are rejected before requesting', async () => {
  const client = createFakeClient(() => ({
    status: 200,
    body: { success: true, data: [] },
  }));
  const service = createAcademicService({ apiClient: client });

  for (const levelId of [
    0,
    -1,
    1.5,
    '3',
    null,
    undefined,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    await assert.rejects(
      service.getStreamsByLevel(levelId),
      (error) =>
        error instanceof ApiError && error.kind === 'invalid-request',
    );
  }

  assert.equal(client.calls.length, 0);
});

test('response structures are preserved without reshaping', async () => {
  const levels = [
    {
      id: 7,
      name: 'Niveau',
      code: 'N',
      requires_stream: false,
      streams: [],
      extra: { nested: true },
    },
  ];
  const client = createFakeClient(() => ({
    status: 200,
    body: { success: true, data: levels, meta: { page: 1 } },
  }));
  const service = createAcademicService({ apiClient: client });

  const result = await service.getLevels();

  assert.equal(result, levels);
});

test('client errors are propagated unchanged', async () => {
  const failure = new ApiError({
    kind: 'network',
    userMessage:
      'Impossible de contacter le serveur. Vérifiez votre connexion réseau.',
  });
  const client = createFakeClient(() => {
    throw failure;
  });
  const service = createAcademicService({ apiClient: client });

  await assert.rejects(service.getLevels(), (error) => error === failure);
});

test('unexpected response envelopes are rejected', async () => {
  const invalidBodies = [
    null,
    {},
    { success: true },
    { success: true, data: 'not-an-array' },
    { success: true, data: {} },
  ];

  for (const body of invalidBodies) {
    const client = createFakeClient(() => ({ status: 200, body }));
    const service = createAcademicService({ apiClient: client });

    await assert.rejects(
      service.getLevels(),
      (error) =>
        error instanceof ApiError && error.kind === 'invalid-response',
    );
  }
});

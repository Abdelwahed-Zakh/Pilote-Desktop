'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');

const {
  ApiError,
  createApiClient,
  toSafeApiError,
} = require('../../src/main/services/api-client');

const BASE_URL = 'https://api.example.test/api/v1';

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      ...extraHeaders,
    },
  });
}

function createFetchMock(handler) {
  const calls = [];

  return {
    calls,
    fetchImpl: (url, options) => {
      calls.push({ url: String(url), options });

      return Promise.resolve(handler(String(url), options));
    },
  };
}

function createClient(fetchImpl, timeoutMs = 1000) {
  return createApiClient({ baseUrl: BASE_URL, timeoutMs, fetchImpl });
}

function createAbortableFetch() {
  return (url, options) =>
    new Promise((resolve, reject) => {
      options.signal.addEventListener('abort', () => {
        const error = new Error('aborted');
        error.name = 'AbortError';
        reject(error);
      });
    });
}

test('a successful GET request returns the parsed body', async () => {
  const mock = createFetchMock(() =>
    jsonResponse({ success: true, data: [{ id: 1 }] }),
  );
  const client = createClient(mock.fetchImpl);

  const result = await client.get('levels');

  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { success: true, data: [{ id: 1 }] });

  const call = mock.calls[0];

  assert.equal(call.url, `${BASE_URL}/levels`);
  assert.equal(call.options.method, 'GET');
  assert.equal(call.options.body, undefined);
  assert.equal(call.options.headers.get('accept'), 'application/json');
  assert.equal(call.options.redirect, 'manual');
});

test('a JSON POST request sends the expected headers and body', async () => {
  const mock = createFetchMock(() =>
    jsonResponse({ success: true, data: { token: 'value' } }),
  );
  const client = createClient(mock.fetchImpl);

  await client.post('auth/login', {
    body: { email: 'student@example.test', password: 'secret' },
    token: 'internal-token',
  });

  const call = mock.calls[0];

  assert.equal(call.options.method, 'POST');
  assert.equal(call.options.headers.get('accept'), 'application/json');
  assert.equal(call.options.headers.get('content-type'), 'application/json');
  assert.equal(call.options.headers.get('authorization'), 'Bearer internal-token');
  assert.deepEqual(JSON.parse(call.options.body), {
    email: 'student@example.test',
    password: 'secret',
  });
  assert.ok(!call.url.includes('internal-token'));
});

test('query parameters are encoded safely', async () => {
  const mock = createFetchMock(() => jsonResponse({ success: true, data: [] }));
  const client = createClient(mock.fetchImpl);

  await client.get('streams', {
    query: { level_id: 3, search: 'a b&c', skipped: null },
  });

  assert.equal(
    mock.calls[0].url,
    `${BASE_URL}/streams?level_id=3&search=a+b%26c`,
  );
});

test('arbitrary absolute URLs are rejected', async () => {
  const mock = createFetchMock(() => jsonResponse({}));
  const client = createClient(mock.fetchImpl);

  for (const path of [
    'https://evil.example/levels',
    'http://127.0.0.1/levels',
    '//evil.example/levels',
  ]) {
    await assert.rejects(
      client.get(path),
      (error) => error instanceof ApiError && error.kind === 'invalid-request',
    );
  }

  assert.equal(mock.calls.length, 0);
});

test('path traversal and encoded traversal are rejected', async () => {
  const mock = createFetchMock(() => jsonResponse({}));
  const client = createClient(mock.fetchImpl);

  for (const path of [
    'levels/../auth/login',
    'levels/%2e%2e/auth/login',
    'levels/..%2fauth',
    'levels\\..\\auth',
  ]) {
    await assert.rejects(
      client.get(path),
      (error) => error instanceof ApiError && error.kind === 'invalid-request',
    );
  }

  assert.equal(mock.calls.length, 0);
});

test('request timeouts are reported', async () => {
  const client = createClient(createAbortableFetch(), 20);

  await assert.rejects(
    client.get('levels'),
    (error) => error instanceof ApiError && error.kind === 'timeout',
  );
});

test('caller cancellation is reported', async () => {
  const client = createClient(createAbortableFetch(), 5000);
  const controller = new AbortController();

  const promise = client.get('levels', { signal: controller.signal });
  setTimeout(() => controller.abort(), 10);

  await assert.rejects(
    promise,
    (error) => error instanceof ApiError && error.kind === 'cancelled',
  );
});

test('network failures are reported', async () => {
  const mock = createFetchMock(() => {
    throw new TypeError('fetch failed');
  });
  const client = createClient(mock.fetchImpl);

  await assert.rejects(
    client.get('levels'),
    (error) => error instanceof ApiError && error.kind === 'network',
  );
});

test('invalid JSON responses are rejected', async () => {
  const mock = createFetchMock(
    () =>
      new Response('{not json', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
  );
  const client = createClient(mock.fetchImpl);

  await assert.rejects(
    client.get('levels'),
    (error) => error instanceof ApiError && error.kind === 'invalid-response',
  );
});

test('unexpected HTML responses are rejected', async () => {
  const mock = createFetchMock(
    () =>
      new Response('<html>error</html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      }),
  );
  const client = createClient(mock.fetchImpl);

  await assert.rejects(
    client.get('levels'),
    (error) => error instanceof ApiError && error.kind === 'invalid-response',
  );
});

test('HTTP error statuses are mapped to safe messages', async () => {
  const cases = [
    [401, 'UNAUTHENTICATED', 'http', 'Authentification requise.'],
    [403, 'ACCESS_DENIED', 'http', 'Accès refusé.'],
    [
      404,
      'RESOURCE_NOT_FOUND',
      'http',
      'La ressource demandée est introuvable.',
    ],
    [422, 'VALIDATION_ERROR', 'http', 'Les données fournies sont invalides.'],
    [
      429,
      'TOO_MANY_REQUESTS',
      'http',
      'Trop de requêtes. Veuillez patienter avant de réessayer.',
    ],
    [
      500,
      'SERVER_ERROR',
      'server',
      'Le serveur a rencontré une erreur. Veuillez réessayer plus tard.',
    ],
  ];

  for (const [status, code, kind, message] of cases) {
    const mock = createFetchMock(() =>
      jsonResponse({ success: false, code, message: 'internal detail' }, status),
    );
    const client = createClient(mock.fetchImpl);

    await assert.rejects(client.get('levels'), (error) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.kind, kind);
      assert.equal(error.status, status);
      assert.equal(error.code, code);
      assert.equal(error.userMessage, message);

      return true;
    });
  }
});

test('validation errors are preserved safely', async () => {
  const mock = createFetchMock(() =>
    jsonResponse(
      {
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'internal detail',
        errors: {
          email: ['Cette adresse e-mail est déjà utilisée.'],
          'bad field': ['Ignoré'],
          ignored: 12,
        },
      },
      422,
    ),
  );
  const client = createClient(mock.fetchImpl);

  await assert.rejects(client.get('levels'), (error) => {
    assert.equal(error.code, 'VALIDATION_ERROR');
    assert.deepEqual(error.fieldErrors, {
      email: ['Cette adresse e-mail est déjà utilisée.'],
    });

    return true;
  });
});

test('HTML error responses do not become invalid responses', async () => {
  const mock = createFetchMock(
    () =>
      new Response('<html>server error</html>', {
        status: 500,
        headers: { 'content-type': 'text/html' },
      }),
  );
  const client = createClient(mock.fetchImpl);

  await assert.rejects(client.get('levels'), (error) => {
    assert.equal(error.kind, 'server');
    assert.equal(error.status, 500);

    return true;
  });
});

test('redirects are rejected without following them', async () => {
  const mock = createFetchMock(
    () =>
      new Response(null, {
        status: 302,
        headers: { location: 'https://evil.example/' },
      }),
  );
  const client = createClient(mock.fetchImpl);

  await assert.rejects(
    client.get('levels'),
    (error) =>
      error instanceof ApiError &&
      error.kind === 'redirect' &&
      error.status === 302,
  );

  assert.equal(mock.calls[0].options.redirect, 'manual');
});

test('POST requests are not retried automatically', async () => {
  const mock = createFetchMock(() =>
    jsonResponse({ success: false, code: 'SERVER_ERROR' }, 500),
  );
  const client = createClient(mock.fetchImpl);

  await assert.rejects(client.post('auth/login', { body: {} }));
  assert.equal(mock.calls.length, 1);
});

test('GET requests are not retried automatically', async () => {
  const mock = createFetchMock(() =>
    jsonResponse({ success: false, code: 'SERVER_ERROR' }, 500),
  );
  const client = createClient(mock.fetchImpl);

  await assert.rejects(client.get('levels'));
  assert.equal(mock.calls.length, 1);
});

test('empty successful responses return a null body', async () => {
  const mock = createFetchMock(() => new Response(null, { status: 204 }));
  const client = createClient(mock.fetchImpl);

  const result = await client.get('levels');

  assert.equal(result.status, 204);
  assert.equal(result.body, null);
});

test('safe error serialization does not leak internals', () => {
  const safe = toSafeApiError(
    new Error('failure at C:\\secret\\path with stack details'),
  );

  assert.equal(safe.kind, 'unexpected');
  assert.equal(safe.message, 'Une erreur inattendue est survenue.');
  assert.ok(!JSON.stringify(safe).includes('secret'));
});

test('ApiError serialization preserves safe fields only', () => {
  const safe = toSafeApiError(
    new ApiError({
      kind: 'http',
      status: 422,
      code: 'VALIDATION_ERROR',
      userMessage: 'Les données fournies sont invalides.',
      fieldErrors: { email: ['Invalide.'] },
    }),
  );

  assert.deepEqual(safe, {
    kind: 'http',
    status: 422,
    code: 'VALIDATION_ERROR',
    message: 'Les données fournies sont invalides.',
    errors: { email: ['Invalide.'] },
  });
});

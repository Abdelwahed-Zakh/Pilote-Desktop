'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');

const {
  DEFAULT_ENVIRONMENT,
  DEFAULT_REQUEST_TIMEOUT_MS,
  ENVIRONMENTS,
  loadConfig,
  resolveEnvironment,
} = require('../src/main/config');

test('staging is the default environment', () => {
  assert.equal(DEFAULT_ENVIRONMENT, 'staging');
  assert.equal(resolveEnvironment(undefined), 'staging');
  assert.equal(resolveEnvironment(''), 'staging');
});

test('environment names are trimmed and case-insensitive', () => {
  assert.equal(resolveEnvironment('  LOCAL '), 'local');
  assert.equal(resolveEnvironment('Staging'), 'staging');
});

test('unknown environments are rejected', () => {
  assert.throws(
    () => resolveEnvironment('production'),
    /Unknown PILOTE_ENV "production"/,
  );
});

test('local configuration uses the local HTTP API', () => {
  const config = loadConfig('local');

  assert.equal(config.environment, 'local');
  assert.equal(config.apiBaseUrl, ENVIRONMENTS.local.apiBaseUrl);
  assert.equal(config.isLocal, true);
  assert.ok(Object.isFrozen(config));
});

test('staging configuration uses HTTPS', () => {
  const config = loadConfig('staging');

  assert.equal(config.environment, 'staging');
  assert.equal(config.isLocal, false);
  assert.ok(config.apiBaseUrl.startsWith('https://'));
});

test('distributed configurations must use HTTPS', () => {
  for (const [name, environment] of Object.entries(ENVIRONMENTS)) {
    if (name === 'local') {
      continue;
    }

    assert.ok(environment.apiBaseUrl.startsWith('https://'));
  }
});

test('the local HTTP environment is allowed only for development', () => {
  assert.equal(loadConfig('local').environment, 'local');
  assert.equal(loadConfig('local', { isPackaged: false }).isLocal, true);
});

test('packaged applications cannot select the local HTTP environment', () => {
  assert.throws(
    () => loadConfig('local', { isPackaged: true }),
    /local HTTP environment is not permitted in packaged applications/,
  );
});

test('packaged applications can use secure environments', () => {
  const config = loadConfig('staging', { isPackaged: true });

  assert.equal(config.environment, 'staging');
  assert.ok(config.apiBaseUrl.startsWith('https://'));
});

test('the default API request timeout is 15000 ms', () => {
  const original = process.env.PILOTE_API_TIMEOUT_MS;

  delete process.env.PILOTE_API_TIMEOUT_MS;

  try {
    assert.equal(DEFAULT_REQUEST_TIMEOUT_MS, 15000);
    assert.equal(
      loadConfig('staging').apiRequestTimeoutMs,
      DEFAULT_REQUEST_TIMEOUT_MS,
    );
  } finally {
    if (original !== undefined) {
      process.env.PILOTE_API_TIMEOUT_MS = original;
    }
  }
});

test('the API request timeout is configurable', () => {
  assert.equal(
    loadConfig('staging', { requestTimeoutMs: 30000 }).apiRequestTimeoutMs,
    30000,
  );
  assert.equal(
    loadConfig('staging', { requestTimeoutMs: '25000' }).apiRequestTimeoutMs,
    25000,
  );
});

test('the API request timeout can come from the environment', () => {
  const original = process.env.PILOTE_API_TIMEOUT_MS;

  process.env.PILOTE_API_TIMEOUT_MS = '20000';

  try {
    assert.equal(loadConfig('staging').apiRequestTimeoutMs, 20000);
  } finally {
    if (original === undefined) {
      delete process.env.PILOTE_API_TIMEOUT_MS;
    } else {
      process.env.PILOTE_API_TIMEOUT_MS = original;
    }
  }
});

test('invalid API request timeouts are rejected', () => {
  for (const value of [0, 999, -1, 1.5, 120001, 'abc', {}]) {
    assert.throws(
      () => loadConfig('staging', { requestTimeoutMs: value }),
      /Invalid API request timeout/,
    );
  }
});

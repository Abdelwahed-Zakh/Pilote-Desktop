'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');

const {
  DEFAULT_ENVIRONMENT,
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

'use strict';

const ENVIRONMENTS = Object.freeze({
  local: Object.freeze({
    name: 'local',
    apiBaseUrl: 'http://127.0.0.1:8085/api/v1',
  }),
  staging: Object.freeze({
    name: 'staging',
    apiBaseUrl: 'https://lyceepiloteplatform.alwaysdata.net/api/v1',
  }),
});

const DEFAULT_ENVIRONMENT = 'staging';
const DEFAULT_REQUEST_TIMEOUT_MS = 15000;
const MIN_REQUEST_TIMEOUT_MS = 1000;
const MAX_REQUEST_TIMEOUT_MS = 120000;

function resolveRequestTimeout(value) {
  if (value === undefined || value === null || value === '') {
    return DEFAULT_REQUEST_TIMEOUT_MS;
  }

  const parsed = Number(value);

  if (
    !Number.isInteger(parsed) ||
    parsed < MIN_REQUEST_TIMEOUT_MS ||
    parsed > MAX_REQUEST_TIMEOUT_MS
  ) {
    throw new Error(
      `Invalid API request timeout. Expected an integer between ${MIN_REQUEST_TIMEOUT_MS} and ${MAX_REQUEST_TIMEOUT_MS} milliseconds.`,
    );
  }

  return parsed;
}

function resolveEnvironment(value) {
  const requested = String(value ?? '').trim().toLowerCase();

  if (requested === '') {
    return DEFAULT_ENVIRONMENT;
  }

  if (!Object.prototype.hasOwnProperty.call(ENVIRONMENTS, requested)) {
    const allowed = Object.keys(ENVIRONMENTS).join(', ');

    throw new Error(
      `Unknown PILOTE_ENV "${value}". Expected one of: ${allowed}.`,
    );
  }

  return requested;
}

function loadConfig(value = process.env.PILOTE_ENV, options = {}) {
  const {
    isPackaged = false,
    allowCapture = process.env.PILOTE_ALLOW_CAPTURE === 'true',
    requestTimeoutMs = process.env.PILOTE_API_TIMEOUT_MS,
  } = options;

  const environmentName = resolveEnvironment(value);
  const environment = ENVIRONMENTS[environmentName];

  if (
    environmentName !== 'local' &&
    !environment.apiBaseUrl.startsWith('https://')
  ) {
    throw new Error('Distributed environments must use HTTPS.');
  }

  if (isPackaged && environmentName === 'local') {
    throw new Error(
      'The local HTTP environment is not permitted in packaged applications.',
    );
  }

  const contentProtection = isPackaged || allowCapture !== true;
  const apiRequestTimeoutMs = resolveRequestTimeout(requestTimeoutMs);

  return Object.freeze({
    environment: environment.name,
    apiBaseUrl: environment.apiBaseUrl,
    isLocal: environment.name === 'local',
    contentProtection,
    apiRequestTimeoutMs,
  });
}

module.exports = {
  DEFAULT_ENVIRONMENT,
  DEFAULT_REQUEST_TIMEOUT_MS,
  ENVIRONMENTS,
  MAX_REQUEST_TIMEOUT_MS,
  MIN_REQUEST_TIMEOUT_MS,
  resolveEnvironment,
  resolveRequestTimeout,
  loadConfig,
};
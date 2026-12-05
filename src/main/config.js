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

  return Object.freeze({
    environment: environment.name,
    apiBaseUrl: environment.apiBaseUrl,
    isLocal: environment.name === 'local',
    contentProtection,
  });
}

module.exports = {
  DEFAULT_ENVIRONMENT,
  ENVIRONMENTS,
  resolveEnvironment,
  loadConfig,
};
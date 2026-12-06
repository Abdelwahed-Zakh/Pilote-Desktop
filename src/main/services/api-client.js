'use strict';

const DEFAULT_REQUEST_TIMEOUT_MS = 15000;
const MIN_REQUEST_TIMEOUT_MS = 1;
const MAX_REQUEST_TIMEOUT_MS = 120000;

const STATUS_MESSAGES = Object.freeze({
  401: 'Authentification requise.',
  403: 'Accès refusé.',
  404: 'La ressource demandée est introuvable.',
  422: 'Les données fournies sont invalides.',
  429: 'Trop de requêtes. Veuillez patienter avant de réessayer.',
});

const CODE_MESSAGES = Object.freeze({
  INVALID_CREDENTIALS: 'Identifiants invalides.',
  UNAUTHENTICATED: 'Authentification requise.',
  ACCESS_DENIED: 'Accès refusé.',
  ACCOUNT_INACTIVE: "Le compte n'est pas actif.",
  ACCOUNT_EXPIRED: 'Le compte a expiré.',
  INVALID_ACADEMIC_CONFIGURATION: 'La configuration académique est invalide.',
  RESOURCE_NOT_FOUND: 'La ressource demandée est introuvable.',
  VALIDATION_ERROR: 'Les données fournies sont invalides.',
  TOO_MANY_REQUESTS: 'Trop de requêtes. Veuillez patienter avant de réessayer.',
  SERVER_ERROR: 'Le serveur a rencontré une erreur. Veuillez réessayer plus tard.',
});

class ApiError extends Error {
  constructor({
    kind,
    status = null,
    code = null,
    userMessage,
    fieldErrors = null,
    cause,
  }) {
    super(userMessage, cause === undefined ? undefined : { cause });
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status;
    this.code = code;
    this.userMessage = userMessage;
    this.fieldErrors = fieldErrors;
  }
}

function createInvalidRequest(message = 'Requête API invalide.') {
  return new ApiError({ kind: 'invalid-request', userMessage: message });
}

function createInvalidResponse(status = null) {
  return new ApiError({
    kind: 'invalid-response',
    status,
    userMessage: 'La réponse du serveur est invalide.',
  });
}

function normalizeBaseUrl(baseUrl) {
  if (typeof baseUrl !== 'string' || baseUrl.length === 0) {
    throw new TypeError('An API base URL is required.');
  }

  let parsed;

  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new TypeError('The API base URL is invalid.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new TypeError('The API base URL must use HTTP or HTTPS.');
  }

  if (
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash
  ) {
    throw new TypeError('The API base URL must not contain credentials, query or hash.');
  }

  const pathname = parsed.pathname.endsWith('/')
    ? parsed.pathname
    : `${parsed.pathname}/`;

  return Object.freeze({
    origin: parsed.origin,
    baseUrl: `${parsed.origin}${pathname}`,
    pathPrefix: pathname,
  });
}

function validateApiPath(apiPath) {
  if (
    typeof apiPath !== 'string' ||
    apiPath.length === 0 ||
    apiPath.length > 512
  ) {
    throw createInvalidRequest();
  }

  if (!/^[A-Za-z0-9._~/-]+$/.test(apiPath)) {
    throw createInvalidRequest();
  }

  const segments = apiPath.split('/');

  if (
    segments.some(
      (segment) => segment === '' || segment === '.' || segment === '..',
    )
  ) {
    throw createInvalidRequest();
  }

  return apiPath;
}

function appendQuery(url, query) {
  if (query === undefined || query === null) {
    return;
  }

  if (typeof query !== 'object' || Array.isArray(query)) {
    throw createInvalidRequest('Paramètres de requête invalides.');
  }

  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null) {
      continue;
    }

    if (!/^[A-Za-z0-9_]{1,64}$/.test(key)) {
      throw createInvalidRequest('Paramètres de requête invalides.');
    }

    let serialized;

    if (typeof value === 'string') {
      serialized = value;
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      serialized = String(value);
    } else if (typeof value === 'boolean') {
      serialized = value ? '1' : '0';
    } else {
      throw createInvalidRequest('Paramètres de requête invalides.');
    }

    if (serialized.length > 256) {
      throw createInvalidRequest('Paramètres de requête invalides.');
    }

    url.searchParams.append(key, serialized);
  }
}

function buildRequestUrl(base, apiPath, query) {
  const safePath = validateApiPath(apiPath);
  const url = new URL(safePath, base.baseUrl);

  if (
    url.origin !== base.origin ||
    !url.pathname.startsWith(base.pathPrefix) ||
    url.username ||
    url.password
  ) {
    throw createInvalidRequest();
  }

  appendQuery(url, query);

  return url.toString();
}

function applyToken(headers, token) {
  if (token === undefined || token === null) {
    return;
  }

  if (
    typeof token !== 'string' ||
    token.length === 0 ||
    token.length > 4096 ||
    /[\r\n]/.test(token)
  ) {
    throw createInvalidRequest('Jeton interne invalide.');
  }

  headers.set('Authorization', `Bearer ${token}`);
}

function parseResponseBody(text, contentType) {
  if (text.length === 0) {
    return { ok: true, value: null };
  }

  const looksLikeJson = text.startsWith('{') || text.startsWith('[');
  const isJsonContentType =
    contentType.includes('application/json') ||
    contentType.includes('+json');

  if (!looksLikeJson && !isJsonContentType) {
    return { ok: false, value: null };
  }

  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false, value: null };
  }
}

function sanitizeErrorCode(value) {
  if (typeof value !== 'string' || !/^[A-Z][A-Z0-9_]{0,63}$/.test(value)) {
    return null;
  }

  return value;
}

function sanitizeFieldErrors(rawErrors) {
  if (
    !rawErrors ||
    typeof rawErrors !== 'object' ||
    Array.isArray(rawErrors)
  ) {
    return null;
  }

  const result = {};
  let fieldCount = 0;

  for (const [field, value] of Object.entries(rawErrors)) {
    if (fieldCount >= 50) {
      break;
    }

    if (!/^[A-Za-z0-9_]{1,64}$/.test(field)) {
      continue;
    }

    const rawMessages = Array.isArray(value) ? value : [value];
    const messages = rawMessages
      .filter((message) => typeof message === 'string')
      .map((message) => message.trim())
      .filter((message) => message.length > 0)
      .slice(0, 20)
      .map((message) => message.slice(0, 500));

    if (messages.length === 0) {
      continue;
    }

    result[field] = Object.freeze(messages);
    fieldCount += 1;
  }

  return fieldCount > 0 ? Object.freeze(result) : null;
}

function messageForStatus(status, code) {
  if (code && Object.prototype.hasOwnProperty.call(CODE_MESSAGES, code)) {
    return CODE_MESSAGES[code];
  }

  if (Object.prototype.hasOwnProperty.call(STATUS_MESSAGES, status)) {
    return STATUS_MESSAGES[status];
  }

  if (status >= 500) {
    return 'Le serveur a rencontré une erreur. Veuillez réessayer plus tard.';
  }

  return 'La requête a échoué.';
}

function createHttpError(status, body) {
  const code =
    body && typeof body === 'object'
      ? sanitizeErrorCode(body.code)
      : null;
  const fieldErrors =
    body && typeof body === 'object'
      ? sanitizeFieldErrors(body.errors)
      : null;

  return new ApiError({
    kind: status >= 500 ? 'server' : 'http',
    status,
    code,
    userMessage: messageForStatus(status, code),
    fieldErrors,
  });
}

function createTimeoutError(cause) {
  return new ApiError({
    kind: 'timeout',
    userMessage:
      'Le serveur met trop de temps à répondre. Veuillez réessayer.',
    cause,
  });
}

function createCancelledError(cause) {
  return new ApiError({
    kind: 'cancelled',
    userMessage: 'La requête a été annulée.',
    cause,
  });
}

function createNetworkError(cause) {
  return new ApiError({
    kind: 'network',
    userMessage:
      'Impossible de contacter le serveur. Vérifiez votre connexion réseau.',
    cause,
  });
}

async function handleResponse(response) {
  if (!response || typeof response.status !== 'number') {
    throw createInvalidResponse();
  }

  let text;

  try {
    text = await response.text();
  } catch (error) {
    throw createNetworkError(error);
  }

  const status = response.status;

  if (status >= 300 && status < 400) {
    throw new ApiError({
      kind: 'redirect',
      status,
      userMessage: 'Le serveur a renvoyé une redirection inattendue.',
    });
  }

  const contentType = String(
    response.headers && typeof response.headers.get === 'function'
      ? response.headers.get('content-type') || ''
      : '',
  ).toLowerCase();

  if (status >= 200 && status < 300) {
    const parsed = parseResponseBody(text, contentType);

    if (!parsed.ok) {
      throw createInvalidResponse(status);
    }

    return Object.freeze({ status, body: parsed.value });
  }

  const parsed = text.length > 0 ? parseResponseBody(text, contentType) : null;

  throw createHttpError(status, parsed && parsed.ok ? parsed.value : null);
}

function toSafeApiError(error) {
  if (error instanceof ApiError) {
    return {
      kind: error.kind,
      status: error.status,
      code: error.code,
      message: error.userMessage,
      errors: error.fieldErrors,
    };
  }

  return {
    kind: 'unexpected',
    status: null,
    code: null,
    message: 'Une erreur inattendue est survenue.',
    errors: null,
  };
}

function createApiClient({
  baseUrl,
  timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (typeof fetchImpl !== 'function') {
    throw new TypeError('A fetch implementation is required.');
  }

  if (
    !Number.isInteger(timeoutMs) ||
    timeoutMs < MIN_REQUEST_TIMEOUT_MS ||
    timeoutMs > MAX_REQUEST_TIMEOUT_MS
  ) {
    throw new TypeError('The request timeout is invalid.');
  }

  const base = normalizeBaseUrl(baseUrl);

  async function request(method, apiPath, options = {}) {
    if (method !== 'GET' && method !== 'POST') {
      throw createInvalidRequest();
    }

    const { query, body, token, signal } = options;
    const url = buildRequestUrl(base, apiPath, query);
    const headers = new Headers();
    headers.set('Accept', 'application/json');
    applyToken(headers, token);

    let serializedBody;

    if (body !== undefined) {
      headers.set('Content-Type', 'application/json');

      try {
        serializedBody = JSON.stringify(body);
      } catch {
        throw createInvalidRequest('Corps de requête invalide.');
      }
    }

    if (
      signal !== undefined &&
      signal !== null &&
      (typeof signal !== 'object' ||
        typeof signal.aborted !== 'boolean' ||
        typeof signal.addEventListener !== 'function')
    ) {
      throw createInvalidRequest('Signal d’annulation invalide.');
    }

    const controller = new AbortController();
    let timedOut = false;
    let cancelled = false;

    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    const abortFromCaller = () => {
      cancelled = true;
      controller.abort();
    };

    if (signal) {
      if (signal.aborted) {
        abortFromCaller();
      } else {
        signal.addEventListener('abort', abortFromCaller, { once: true });
      }
    }

    let response;

    try {
      response = await fetchImpl(url, {
        method,
        headers,
        body: serializedBody,
        redirect: 'manual',
        cache: 'no-store',
        signal: controller.signal,
      });
    } catch (error) {
      if (timedOut) {
        throw createTimeoutError(error);
      }

      if (cancelled) {
        throw createCancelledError(error);
      }

      throw createNetworkError(error);
    } finally {
      clearTimeout(timeout);

      if (signal) {
        signal.removeEventListener('abort', abortFromCaller);
      }
    }

    return handleResponse(response);
  }

  return Object.freeze({
    request,
    get: (apiPath, options = {}) => request('GET', apiPath, options),
    post: (apiPath, options = {}) => request('POST', apiPath, options),
  });
}

module.exports = {
  ApiError,
  DEFAULT_REQUEST_TIMEOUT_MS,
  MAX_REQUEST_TIMEOUT_MS,
  MIN_REQUEST_TIMEOUT_MS,
  createApiClient,
  toSafeApiError,
};

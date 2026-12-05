'use strict';

const path = require('node:path');
const defaultFs = require('node:fs/promises');

const APP_SCHEME = 'app';
const APP_HOST = 'pilote';
const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;
const APP_ENTRY_PATH = '/index.html';
const APP_ENTRY_URL = `${APP_ORIGIN}${APP_ENTRY_PATH}`;

const ALLOWED_METHODS = Object.freeze(['GET', 'HEAD']);

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
});

const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "font-src 'self'",
  "connect-src 'none'",
  "media-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-src 'none'",
  "frame-ancestors 'none'",
].join('; ');

const STATIC_RESPONSE_HEADERS = Object.freeze({
  'Content-Security-Policy': CONTENT_SECURITY_POLICY,
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
});

function rawPathFromUrl(rawUrl) {
  const schemeIndex = rawUrl.indexOf('://');

  if (schemeIndex === -1) {
    return null;
  }

  const remainder = rawUrl.slice(schemeIndex + 3);
  const slashIndex = remainder.indexOf('/');

  if (slashIndex === -1) {
    return '/';
  }

  const pathAndMore = remainder.slice(slashIndex);
  const boundary = pathAndMore.search(/[?#]/);

  return boundary === -1 ? pathAndMore : pathAndMore.slice(0, boundary);
}

function containsTraversal(rawUrl) {
  if (/%(?:2e|2f|5c|00)/i.test(rawUrl)) {
    return true;
  }

  const rawPath = rawPathFromUrl(rawUrl);

  if (rawPath === null || rawPath.includes('\\')) {
    return true;
  }

  return rawPath
    .split('/')
    .some((segment) => segment === '..' || segment === '.');
}

function inspectRequestUrl(rawUrl) {
  if (
    typeof rawUrl !== 'string' ||
    rawUrl.length === 0 ||
    rawUrl.length > 2048
  ) {
    return { ok: false, status: 400 };
  }

  if (containsTraversal(rawUrl)) {
    return { ok: false, status: 403 };
  }

  let parsed;

  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, status: 400 };
  }

  if (
    parsed.protocol !== `${APP_SCHEME}:` ||
    parsed.hostname.toLowerCase() !== APP_HOST ||
    parsed.port !== '' ||
    parsed.username !== '' ||
    parsed.password !== ''
  ) {
    return { ok: false, status: 403 };
  }

  let pathname;

  try {
    pathname = decodeURIComponent(parsed.pathname);
  } catch {
    return { ok: false, status: 400 };
  }

  if (pathname === '' || pathname === '/') {
    pathname = APP_ENTRY_PATH;
  }

  if (!pathname.startsWith('/')) {
    return { ok: false, status: 400 };
  }

  if (
    pathname.includes('\0') ||
    pathname.includes('\\') ||
    /%(?:2e|2f|5c|00)/i.test(pathname)
  ) {
    return { ok: false, status: 403 };
  }

  if (
    pathname
      .split('/')
      .some((segment) => segment === '..' || segment === '.')
  ) {
    return { ok: false, status: 403 };
  }

  return { ok: true, pathname };
}

function isPathInside(rootPath, targetPath) {
  const normalizedRoot = path.resolve(rootPath);
  const normalizedTarget = path.resolve(targetPath);
  const rootWithSeparator = normalizedRoot.endsWith(path.sep)
    ? normalizedRoot
    : `${normalizedRoot}${path.sep}`;

  if (process.platform === 'win32') {
    return normalizedTarget
      .toLowerCase()
      .startsWith(rootWithSeparator.toLowerCase());
  }

  return normalizedTarget.startsWith(rootWithSeparator);
}

function resolveRendererPath(rendererRoot, pathname) {
  const root = path.resolve(rendererRoot);
  const candidate = path.resolve(root, `.${pathname}`);

  if (!isPathInside(root, candidate)) {
    return { ok: false, status: 403 };
  }

  const extension = path.extname(candidate).toLowerCase();

  if (!Object.prototype.hasOwnProperty.call(MIME_TYPES, extension)) {
    return { ok: false, status: 404 };
  }

  return {
    ok: true,
    filePath: candidate,
    mimeType: MIME_TYPES[extension],
  };
}

async function resolveStaticRequest({
  url,
  method,
  rendererRoot,
  fs = defaultFs,
}) {
  const requestInfo = inspectRequestUrl(url);

  if (!requestInfo.ok) {
    return requestInfo;
  }

  const normalizedMethod = String(method ?? '').toUpperCase();

  if (!ALLOWED_METHODS.includes(normalizedMethod)) {
    return { ok: false, status: 405 };
  }

  const pathInfo = resolveRendererPath(rendererRoot, requestInfo.pathname);

  if (!pathInfo.ok) {
    return pathInfo;
  }

  let realRoot;

  try {
    realRoot = await fs.realpath(path.resolve(rendererRoot));
  } catch {
    return { ok: false, status: 404 };
  }

  let realFile;

  try {
    realFile = await fs.realpath(pathInfo.filePath);
  } catch {
    return { ok: false, status: 404 };
  }

  if (!isPathInside(realRoot, realFile)) {
    return { ok: false, status: 403 };
  }

  let stats;

  try {
    stats = await fs.stat(realFile);
  } catch {
    return { ok: false, status: 404 };
  }

  if (!stats.isFile()) {
    return { ok: false, status: 404 };
  }

  const extension = path.extname(realFile).toLowerCase();
  const mimeType = MIME_TYPES[extension];

  if (!mimeType) {
    return { ok: false, status: 404 };
  }

  return {
    ok: true,
    status: 200,
    method: normalizedMethod,
    filePath: realFile,
    mimeType,
  };
}

function isTrustedAppUrl(rawUrl) {
  const requestInfo = inspectRequestUrl(rawUrl);
  return requestInfo.ok && requestInfo.pathname === APP_ENTRY_PATH;
}

function createErrorResponse(status) {
  const headers = {
    ...STATIC_RESPONSE_HEADERS,
    'Cache-Control': 'no-store',
    'Content-Type': 'text/plain; charset=utf-8',
  };

  if (status === 405) {
    headers.Allow = ALLOWED_METHODS.join(', ');
  }

  const messages = {
    400: 'Bad request.',
    403: 'Forbidden.',
    404: 'Not found.',
    405: 'Method not allowed.',
  };

  return new Response(messages[status] || 'Not found.', {
    status,
    headers,
  });
}

function createAppProtocolHandler({ rendererRoot, fs = defaultFs }) {
  if (typeof rendererRoot !== 'string' || rendererRoot.length === 0) {
    throw new TypeError('A renderer root directory is required.');
  }

  return async function handleAppRequest(request) {
    const result = await resolveStaticRequest({
      url: request.url,
      method: request.method,
      rendererRoot,
      fs,
    });

    if (!result.ok) {
      return createErrorResponse(result.status);
    }

    let body = null;

    if (result.method !== 'HEAD') {
      try {
        body = await fs.readFile(result.filePath);
      } catch {
        return createErrorResponse(404);
      }
    }

    return new Response(body, {
      status: 200,
      headers: {
        ...STATIC_RESPONSE_HEADERS,
        'Cache-Control': 'no-cache',
        'Content-Type': result.mimeType,
      },
    });
  };
}

function registerAppSchemePrivileges(protocolModule) {
  protocolModule.registerSchemesAsPrivileged([
    {
      scheme: APP_SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: false,
        stream: true,
        bypassCSP: false,
        allowServiceWorkers: false,
      },
    },
  ]);
}

function registerAppProtocol({
  protocol: protocolModule,
  rendererRoot,
  fs = defaultFs,
}) {
  protocolModule.handle(
    APP_SCHEME,
    createAppProtocolHandler({ rendererRoot, fs }),
  );
}

module.exports = {
  ALLOWED_METHODS,
  APP_ENTRY_PATH,
  APP_ENTRY_URL,
  APP_HOST,
  APP_ORIGIN,
  APP_SCHEME,
  CONTENT_SECURITY_POLICY,
  MIME_TYPES,
  createAppProtocolHandler,
  createErrorResponse,
  inspectRequestUrl,
  isPathInside,
  isTrustedAppUrl,
  registerAppProtocol,
  registerAppSchemePrivileges,
  resolveRendererPath,
  resolveStaticRequest,
};

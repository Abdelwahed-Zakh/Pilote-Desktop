'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { after, before, test } = require('node:test');

const {
  createAppProtocolHandler,
  inspectRequestUrl,
  isTrustedAppUrl,
  resolveStaticRequest,
} = require('../../src/main/security/app-protocol');

let rendererRoot;
let outsideRoot;

before(async () => {
  rendererRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'pilote-renderer-'));
  outsideRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'pilote-outside-'));

  await fs.mkdir(path.join(rendererRoot, 'css'));
  await fs.mkdir(path.join(rendererRoot, 'js'));

  await fs.writeFile(
    path.join(rendererRoot, 'index.html'),
    '<!DOCTYPE html><title>Pilote</title>',
  );
  await fs.writeFile(path.join(rendererRoot, 'css', 'styles.css'), 'body{}');
  await fs.writeFile(path.join(rendererRoot, 'js', 'app.js'), 'export {};');
  await fs.writeFile(path.join(rendererRoot, 'notes.txt'), 'not allowed');
  await fs.writeFile(path.join(outsideRoot, 'secret.txt'), 'secret');
});

after(async () => {
  await fs.rm(rendererRoot, { recursive: true, force: true });
  await fs.rm(outsideRoot, { recursive: true, force: true });
});

function resolve(url, method = 'GET', options = {}) {
  return resolveStaticRequest({
    url,
    method,
    rendererRoot,
    ...options,
  });
}

test('valid HTML is accepted with the expected MIME type', async () => {
  const result = await resolve('app://pilote/index.html');

  assert.equal(result.ok, true);
  assert.equal(result.status, 200);
  assert.equal(result.mimeType, 'text/html; charset=utf-8');
});

test('valid CSS and JavaScript are accepted', async () => {
  const css = await resolve('app://pilote/css/styles.css');
  const script = await resolve('app://pilote/js/app.js');

  assert.equal(css.ok, true);
  assert.equal(css.mimeType, 'text/css; charset=utf-8');
  assert.equal(script.ok, true);
  assert.equal(script.mimeType, 'text/javascript; charset=utf-8');
});

test('the renderer root resolves to index.html', async () => {
  const result = await resolve('app://pilote/');

  assert.equal(result.ok, true);
  assert.equal(result.mimeType, 'text/html; charset=utf-8');
});

test('invalid protocols are rejected', async () => {
  const https = await resolve('https://pilote/index.html');
  const file = await resolve('file:///index.html');

  assert.equal(https.status, 403);
  assert.equal(file.status, 403);
});

test('invalid hostnames are rejected', async () => {
  const otherHost = await resolve('app://evil/index.html');
  const lookalike = await resolve('app://pilote.evil.example/index.html');

  assert.equal(otherHost.status, 403);
  assert.equal(lookalike.status, 403);
});

test('credentials and explicit ports are rejected', async () => {
  const credentials = await resolve('app://user:pass@pilote/index.html');
  const port = await resolve('app://pilote:1234/index.html');

  assert.equal(credentials.status, 403);
  assert.equal(port.status, 403);
});

test('directory traversal is rejected', async () => {
  const result = await resolve('app://pilote/../package.json');

  assert.equal(result.status, 403);
});

test('encoded traversal is rejected', async () => {
  const encodedDots = await resolve('app://pilote/%2e%2e/package.json');
  const encodedSlash = await resolve(
    'app://pilote/%2e%2e%2fpackage.json',
  );
  const encodedBackslash = await resolve(
    'app://pilote/..%5cpackage.json',
  );

  assert.equal(encodedDots.status, 403);
  assert.equal(encodedSlash.status, 403);
  assert.equal(encodedBackslash.status, 403);
});

test('symbolic links resolving outside the renderer root are rejected', async () => {
  const fakeFs = {
    realpath: async (targetPath) => {
      if (targetPath.endsWith('link.html')) {
        return path.join(outsideRoot, 'secret.txt');
      }

      return targetPath;
    },
    stat: async () => ({ isFile: () => true }),
    readFile: async () => Buffer.from('secret'),
  };

  const result = await resolve('app://pilote/link.html', 'GET', { fs: fakeFs });

  assert.equal(result.ok, false);
  assert.equal(result.status, 403);
});

test('missing resources return 404', async () => {
  const result = await resolve('app://pilote/missing.css');

  assert.equal(result.status, 404);
});

test('unsupported file extensions are rejected', async () => {
  const result = await resolve('app://pilote/notes.txt');

  assert.equal(result.status, 404);
});

test('unsupported methods return 405', async () => {
  const result = await resolve('app://pilote/index.html', 'POST');

  assert.equal(result.status, 405);
});

test('HEAD requests are accepted without a body', async () => {
  const handler = createAppProtocolHandler({ rendererRoot });
  const response = await handler({
    url: 'app://pilote/index.html',
    method: 'HEAD',
  });

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(await response.text(), '');
});

test('served responses include restrictive security headers', async () => {
  const handler = createAppProtocolHandler({ rendererRoot });
  const response = await handler({
    url: 'app://pilote/index.html',
    method: 'GET',
  });

  const policy = response.headers.get('content-security-policy');

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(policy.includes("default-src 'none'"));
  assert.ok(policy.includes("script-src 'self'"));
  assert.ok(!policy.includes('unsafe-eval'));
  assert.ok(!policy.includes('unsafe-inline'));
});

test('error responses do not disclose filesystem locations', async () => {
  const handler = createAppProtocolHandler({ rendererRoot });
  const response = await handler({
    url: 'app://pilote/missing.html',
    method: 'GET',
  });

  const body = await response.text();

  assert.equal(response.status, 404);
  assert.ok(!body.includes(rendererRoot));
  assert.equal(body, 'Not found.');
});

test('trusted URL checks accept only the application entry page', () => {
  assert.equal(isTrustedAppUrl('app://pilote/index.html'), true);
  assert.equal(isTrustedAppUrl('app://pilote/'), true);
  assert.equal(isTrustedAppUrl('app://pilote/other.html'), false);
  assert.equal(isTrustedAppUrl('https://pilote/index.html'), false);
  assert.equal(isTrustedAppUrl('app://evil/index.html'), false);
});

test('malformed request URLs are rejected', () => {
  assert.equal(inspectRequestUrl('not a url').ok, false);
  assert.equal(inspectRequestUrl('app://pilote/%zz').ok, false);
  assert.equal(inspectRequestUrl('').ok, false);
});

# Pilote Desktop — AI Agent Instructions

## Project overview

Pilote Desktop is a secure educational Windows desktop application for Tunisian pilot high school students.

The backend is an existing Laravel 12 REST API using MariaDB and Laravel Sanctum.

The backend administration and API implementation are complete. Backend validation baseline: 280 passing tests, 1,252 assertions and 19 validated Postman checkpoints.

This repository contains the Electron desktop application only.

## Technology stack

- Electron 45.6.1 at project initialization.
- Node.js 24.
- npm 11.
- JavaScript.
- CommonJS for the main process and preload.
- HTML5, CSS3 and JavaScript ES modules for the renderer.
- PDF.js for future PDF viewers.
- HTML5 Video for future video playback.
- Electron safeStorage for future secure token persistence.
- Electron Builder with NSIS for future Windows packaging.

Do not introduce React, Angular, Vue, TypeScript or unnecessary frameworks without explicit approval.

## Backend reference

Backend repository: Pilote-Admin.

Local backend path:

`C:\xampp\htdocs\pilote-backend`

API documentation:

`docs/student-api.md`

Read this documentation before implementing API integrations.

Use actual documented endpoints and response structures rather than inventing API contracts.

Environments:

- Local: `http://127.0.0.1:8085/api/v1`
- Staging: `https://lyceepiloteplatform.alwaysdata.net/api/v1`

Use staging by default.

Distributed applications must use HTTPS.

## Academic business rules

Students belong to exactly one academic level and optionally one academic stream.

The requires_stream attribute determines whether a stream is mandatory.

Students are not assigned to a particular high school.

Educational navigation:

1. Eligible high schools.
2. Subjects.
3. Directories.
4. Chapters.
5. Chapter files.
6. PDF, PDF2 and video assets.

Academic eligibility is enforced by the backend.

Never use client-supplied academic identifiers as a replacement for backend authorization.

Do not introduce academic years.

## Authentication rules

New student accounts are inactive by default.

Students do not choose their passwords.

Passwords are generated automatically by the backend.

Administrators activate accounts and configure expiration dates.

After successful login, the backend automatically rotates the password and issues a Sanctum token.

The previously used password becomes invalid.

Only one active student token is allowed.

The application must restore the session using its securely stored token.

Never persist the login password.

Closing the application must preserve the authenticated session.

Explicit logout revokes the current token.

If the token is lost or revoked, the student must contact the administrator for a new login password.

Authentication implementation must follow the actual API documentation.

## Session expiration

The backend is the authoritative source of account status and expiration.

Implement periodic session verification in the main process during the dedicated session checkpoint.

Use server timestamps when available and handle account expiration consistently.

The future application must immediately block educational access when a known account expiration is reached.

When a session is expired or revoked:

- Stop video playback.
- Close PDF and video viewers.
- Clear temporary educational content.
- Cancel relevant requests.
- Clear persisted session credentials.
- Redirect to login.

Do not treat a temporary network failure as definitive token revocation.

However, do not allow indefinite educational access without successful session validation.

Offline educational access is not supported.

Account expiration timestamps returned by the backend are UTC.

Display timestamps in the user's local timezone.

## Electron security

Maintain:

- nodeIntegration: false.
- contextIsolation: true.
- sandbox: true.
- webSecurity: true.
- allowRunningInsecureContent: false.
- webviewTag: false.
- Content protection enabled.
- Restrictive Content Security Policy.
- Denied external navigation.
- Denied unauthorized windows.
- Denied unnecessary permissions.
- Single application instance.

Never disable security protections as a workaround for development issues.

Capture protection is best effort and must not be described as complete DRM.

Use narrow, explicitly defined IPC channels.

Validate IPC senders and input arguments.

Never expose raw ipcRenderer, arbitrary filesystem access, arbitrary shell commands or generic authenticated HTTP proxy functions to the renderer.

Keep Bearer tokens in the main process.

Persist tokens using Electron safeStorage only when secure storage is available.

Do not fall back to plaintext credential storage.

Do not expose tokens through URLs, logs, localStorage or sessionStorage.

## Architecture

src/main:

- Application lifecycle.
- Configuration.
- API client.
- Authentication.
- Session management.
- Security.
- Educational media delivery.
- IPC handlers.

src/preload:

- Restricted contextBridge interface.
- No general privileged API exposure.

src/renderer:

- HTML and CSS.
- UI components.
- Page navigation.
- PDF viewers.
- Video player.
- User interaction.

Keep business logic separate from presentation.

Do not accumulate unrelated functionality in main.js or a single renderer.js.

## Security foundation (CP10.02)

Implemented in `src/main/security` and `src/main/ipc`:

- `window-security.js`: secure BrowserWindow preferences and denial of window
  creation, external navigation, frame navigation, redirects and webview
  attachment.
- `session.js`: centralized permission request/check denial, device permission
  denial, display-media denial and download prevention.
- `app-protocol.js`: `app://` scheme registration and restricted static renderer
  delivery.
- `ipc.js`: reusable sender validation and validated handler registration.
- `ipc/app-info.js`: the single read-only `app:get-info` endpoint.

### Custom application protocol

The renderer is loaded from `app://pilote/index.html`, not `file://`. The scheme
is registered as standard and secure before `app.whenReady()`.

The protocol:

- Only serves `app://pilote` URLs using GET or HEAD.
- Restricts paths to the renderer root.
- Allows only known static extensions (HTML, CSS, JavaScript, JSON, images and
  fonts).
- Rejects credentials, explicit ports, unknown hosts, directory traversal,
  encoded traversal (including encoded separators and null bytes) and symbolic
  links resolving outside the renderer root.
- Resolves files with `realpath` before reading them.
- Returns generic 400, 403, 404 or 405 responses without filesystem paths.
- Sends CSP, `X-Content-Type-Options: nosniff`, `Cross-Origin-Opener-Policy`,
  `Cross-Origin-Resource-Policy` and `Referrer-Policy` response headers.

Future authenticated educational media must use a separate delivery mechanism.
It must not be added to this static application protocol.

### Content Security Policy

The effective CSP is delivered as an `app://` response header. A matching meta
tag remains as defense in depth. It uses `default-src 'none'`, local scripts and
styles only, no `unsafe-eval`, no `unsafe-inline`, no remote sources, no frames,
no plugins and no renderer network access. Permissions for PDF.js and video will
be reviewed in their own checkpoints.

### IPC validation

Every privileged IPC handler is registered through
`createIpcRegistrar({ ipcMain, validateSender })`. A request is accepted only
when:

- The sender is not destroyed and belongs to the current main BrowserWindow.
- The sender frame is the main frame and is not detached.
- The sender frame URL has the exact `app://pilote` origin and `/index.html`
  path.
- Arguments satisfy the channel-specific validator.

Rejected requests receive a generic `IPC request rejected.` error. No raw
`ipcRenderer`, generic invoke function, filesystem API or arbitrary channel name
is exposed to the renderer.

### Preload interface

The renderer exposes only:

```js
window.pilote.app.getInfo();
window.pilote.runtime.electron;
window.pilote.runtime.chrome;
```

`getInfo()` resolves to the application name, version, current environment,
platform and architecture. It never returns `process.env`, configuration objects
or filesystem paths.

### Screen capture protection

`BrowserWindow.setContentProtection(true)` is applied before the window is shown
and the resulting state is checked with `BrowserWindow.isContentProtected()`. If
protection cannot be enabled, the window is destroyed and the application quits.
No renderer API can disable content protection.

Windows capture protection is best effort. It does not guarantee that every
screenshot, screen recorder, capture card, virtual display, remote-support tool
or physical camera can be blocked. It is not DRM.

### Automated tests (CP10.02)

`npm test` runs the Node.js test runner. 37 tests pass: 9 configuration tests, 17
static protocol tests and 11 IPC validation tests. `npm audit` reports zero
vulnerabilities. All JavaScript files pass `node --check`.

Manual Windows checks still required: screenshot and recording behavior, second
instance focus, DevTools access in development and packaged-build hardening
(deferred to CP10.19).

## API client (CP10.03)

Implemented in `src/main/services` and `src/main/ipc`:

- `api-client.js`: centralized native-fetch HTTP client.
- `academic-service.js`: public academic metadata service.
- `ipc/academic.js`: validated academic IPC handlers.

### API client architecture

`createApiClient({ baseUrl, timeoutMs, fetchImpl })` is created in the main
process from `loadConfig` and is never exposed to the renderer. It supports GET
and POST, JSON bodies and responses, query parameters, cancellation through
`AbortSignal`, optional internal Bearer tokens, `Accept: application/json` and
`Content-Type: application/json` for JSON bodies. Requests use
`redirect: 'manual'` and are never retried automatically. Tokens are sent only
through the `Authorization` header and never in URLs.

Request paths must be relative. Absolute URLs, schemes, backslashes, query or
hash fragments in the path, encoded traversal, empty or dot segments and paths
resolving outside the configured `apiBaseUrl` prefix are rejected. The final URL
must keep the configured API origin and path prefix.

### Request timeout

`loadConfig` exposes `apiRequestTimeoutMs`, defaulting to 15000 ms. It can be
configured with `PILOTE_API_TIMEOUT_MS` or the `requestTimeoutMs` option and must
be an integer between 1000 and 120000 ms. Timeouts abort the request with
`AbortController`.

### Error handling

`ApiError` exposes a stable `kind` (`network`, `timeout`, `cancelled`,
`invalid-request`, `invalid-response`, `redirect`, `http`, `server`), an optional
HTTP `status`, a safe Laravel `code`, a French `userMessage` and sanitized
`fieldErrors`. HTML, malformed JSON and empty responses are handled without
forwarding raw content. IPC serializes errors with `toSafeApiError`; raw bodies,
stack traces, filesystem paths and credentials never cross to the renderer.

### Academic service and IPC

`createAcademicService({ apiClient })` exposes `getLevels()`, `getStreams()` and
`getStreamsByLevel(levelId)`. It uses `GET /levels`, `GET /streams` and
`GET /levels/{level}/streams`, validates positive integer level IDs and returns
the Laravel `data` array without reshaping nested streams or `requires_stream`.

Validated IPC channels:

- `academic:get-levels` (no arguments).
- `academic:get-streams` (no arguments).
- `academic:get-streams-by-level` (exactly one positive safe integer).

Handlers resolve to `{ ok: true, data }` or `{ ok: false, error }`, where `error`
is the sanitized API error. The preload bridge exposes
`window.pilote.academic.getLevels()`, `getStreams()` and
`getStreamsByLevel(levelId)`.

The temporary welcome screen includes a connectivity panel that calls these IPC
methods, renders server-provided values with `textContent` and never performs
renderer-side networking. The existing CSP remains unchanged.

### Automated tests (CP10.03)

`npm test` runs the Node.js test runner. 75 tests pass: 13 configuration tests,
17 static protocol tests, 11 IPC validation tests, 8 academic IPC tests, 7
academic service tests and 19 API client tests. `npm audit` reports zero
vulnerabilities. All JavaScript files pass `node --check`.

## Educational media

Chapter files may contain PDF, PDF2, video or a combination of these assets.

Use available_assets and assets from the backend response.

All educational files must be displayed inside the application.

Never open protected resources in an external browser.

Do not expose private storage paths or Bearer tokens.

Implement authenticated media delivery with bounded resource access.

Support HTTP Range requests for video playback and seeking.

Revoke temporary object URLs and discard viewer state when changing documents, logging out or losing authorization.

Future split view requirements:

- PDF and PDF2.
- PDF and video.
- Previous and next document navigation.
- Correct cancellation and cleanup when changing documents.

## Development workflow

Work checkpoint by checkpoint.

Implement only the currently requested checkpoint.

Inspect relevant existing code before making changes.

Preserve existing working functionality.

Do not perform unrelated refactoring.

Do not modify the Laravel backend without explicit authorization.

Do not commit, push, merge or release automatically.

Use the package lock file and reproducible dependency installation.

Never commit real tokens, passwords, device data or local encrypted session files.

Update this document when architectural decisions or implemented checkpoints change.

## Task 10 roadmap

- CP10.01 — Project initialization.
- CP10.02 — Electron security.
- CP10.03 — API client.
- CP10.04 — Login interface.
- CP10.05 — Registration.
- CP10.06 — Secure session persistence and restoration.
- CP10.07 — Account expiration and token revocation.
- CP10.08 — Main application layout.
- CP10.09 — High schools.
- CP10.10 — Subjects.
- CP10.11 — Directories.
- CP10.12 — Chapters.
- CP10.13 — Chapter files.
- CP10.14 — PDF viewer.
- CP10.15 — Video player.
- CP10.16 — Split view.
- CP10.17 — Previous and next document navigation.
- CP10.18 — UI and UX improvements.
- CP10.19 — Windows packaging.
- CP10.20 — Final testing and CI.

## Current project status

CP10.01 — Project initialization completed.

CP10.02 — Electron security foundation completed.

CP10.03 — API client completed.

Implemented: Electron dependency and lock file, repository structure, environment
configuration, single-instance main process, secure BrowserWindow defaults,
custom `app://` static protocol, centralized session permission denial, validated
IPC registration, restricted preload bridge, the temporary welcome screen,
centralized native-fetch API client, public academic service and the temporary
API connectivity panel. Automated tests cover environment configuration, static
protocol restrictions, IPC sender and argument validation, API client behavior,
academic service behavior and academic IPC.

Authentication, session management and educational viewers are not implemented
yet.

The final client design has not been provided.

Next checkpoint: CP10.04 — Login interface.

## Out of scope

- Payments.
- Subscriptions.
- Favorites.
- Progress tracking.
- Notifications.
- Offline content.
- Automatic updates.
- Academic years.

Do not implement these features without explicit approval.

## Checkpoint delivery report

After completing each checkpoint, provide:

1. Created and modified files.
2. Implemented functionality.
3. Architectural and security decisions.
4. Actual test results.
5. Manual validation steps.
6. Remaining limitations.
7. Suggested next checkpoint.

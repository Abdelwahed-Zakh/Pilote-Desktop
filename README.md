# Pilote Desktop

Secure educational desktop application for Tunisian pilot high schools.

## Technology stack

- Electron
- JavaScript
- HTML5 and CSS3
- Laravel REST API
- Laravel Sanctum

## Installation

```bash
npm ci
```

## Start application

```bash
npm start
```

## Local development environment

PowerShell:

```powershell
$env:PILOTE_ENV = "local"
npm start
```

## Staging environment

PowerShell:

```powershell
$env:PILOTE_ENV = "staging"
npm start
```

Staging is the default environment.

## Tests

```bash
npm test
```

## Project structure

```text
src/main      Main process: lifecycle, configuration, API, authentication,
              session management, security and IPC handlers.
src/preload   Restricted contextBridge interface.
src/renderer  HTML, CSS, UI, navigation and media viewers.
docs          Student API reference.
tests         Automated tests.
```

## API documentation

See `docs/student-api.md`.

## Development instructions

See `AGENTS.md`.

## Project status

Task 10 — Electron Desktop development.

CP10.01 — Project initialization completed.

CP10.02 — Electron security foundation completed.

## License

Private project. All rights reserved.

# Student API v1

Base URL: `/api/v1`

The student API uses Laravel Sanctum Bearer tokens only. Administrator web sessions are not accepted by `auth:sanctum` because `config/sanctum.php` uses `'guard' => []`.

## Authentication flow

1. The student registers with name, email, phone, level and optional stream.
2. The account is created inactive and must be activated by an administrator.
3. The administrator supplies the first password through the existing one-time credential flow.
4. The first login rotates that password, revokes previous tokens and returns one Bearer token.
5. The client stores the token securely and sends `Authorization: Bearer <token>`.
6. The token expires with the student profile. Losing the token requires administrator password regeneration.

Login rotates the password on every successful authentication. The password returned by the administrator is therefore not reusable after the first login.

### Public endpoints

| Method | Path | Description |
|---|---|---|
| POST | `/auth/register` | Create an inactive student account |
| POST | `/auth/login` | Authenticate and issue a token |
| GET | `/levels` | Active levels with their active streams |
| GET | `/levels/{level}/streams` | Active streams associated with an active level |
| GET | `/streams?level_id={id}` | Active streams, optionally filtered by level |

### Protected endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/auth/session` | Current student and academic profile |
| POST | `/auth/logout` | Revoke the current Bearer token |
| GET | `/profile` | Current student and academic profile |
| GET | `/lycees` | Active high schools eligible for the student |
| GET | `/lycees/{lycee}/subjects` | Active subjects for that school and configuration |
| GET | `/subjects/{subject}/directories` | Active directories |
| GET | `/directories/{directory}/chapters` | Active chapters |
| GET | `/chapters/{chapter}/files` | Active educational files and asset URLs |
| GET | `/chapter-files/{file}/assets/{asset}` | Private PDF or video asset |

`asset` is one of `pdf`, `pdf2`, or `video`.

## Request examples

Registration:

```json
{
  "name": "Amine Ben Ali",
  "email": "amine@example.com",
  "phone": "+216 20 000 000",
  "level_id": 3,
  "stream_id": 2
}
```

The registration response never includes a token or password. Client-supplied `password`, `role`, `is_active`, `expires_at`, and token fields are ignored.

Login:

```json
{
  "email": "amine@example.com",
  "password": "administrator-provided-password",
  "device_id": "desktop-device-id"
}
```

Login response:

```json
{
  "success": true,
  "message": "Connexion réussie.",
  "data": {
    "token": "<bearer-token>",
    "token_type": "Bearer",
    "expires_at": "2027-06-30T22:00:00+00:00",
    "student": {
      "id": 12,
      "name": "Amine Ben Ali",
      "email": "amine@example.com",
      "status": "active",
      "level": {"id": 3, "name": "Baccalauréat", "code": "BAC"},
      "stream": {"id": 2, "name": "Mathématiques", "code": "MATH"}
    }
  }
}
```

`device_id` is optional and is appended to the token name for diagnostics. It is not a security credential. When omitted, the token name uses `desktop:unknown`.

## Response contract

Success:

```json
{
  "success": true,
  "message": "Optional message",
  "data": {},
  "meta": {}
}
```

Failure:

```json
{
  "success": false,
  "code": "VALIDATION_ERROR",
  "message": "Les données fournies sont invalides.",
  "errors": {
    "email": ["Cette adresse e-mail est déjà utilisée."]
  }
}
```

Stable error codes include `INVALID_CREDENTIALS`, `UNAUTHENTICATED`, `ACCESS_DENIED`, `ACCOUNT_INACTIVE`, `ACCOUNT_EXPIRED`, `INVALID_ACADEMIC_CONFIGURATION`, `RESOURCE_NOT_FOUND`, `VALIDATION_ERROR`, `TOO_MANY_REQUESTS`, and `SERVER_ERROR`.

Authentication, session, profile, login, and registration responses use no-store caching headers.

## Academic access rules

The authenticated profile determines the level and stream. A resource is returned only when all of the following are true:

- The student profile is active and not expired.
- The student level is active.
- A stream is required and active for levels that require one, and is globally associated with the level.
- No stream is stored for levels that do not require one.
- The high school is active and configured for the student's level and stream.
- The subject is active and belongs to the student's level, stream, and an eligible school.
- The directory, chapter, and file are active and belong to the accessible subject hierarchy.

Inactive or ineligible resources return `404 RESOURCE_NOT_FOUND` rather than exposing their existence.

## Educational assets

Files are stored on the private `local` disk under `chapter-files/{chapter_id}`. The API never exposes storage paths or public URLs. Asset requests require a valid student token, revalidate the whole hierarchy, check the stored path stays inside the configured private root, and return the file with:

- `Content-Type` from `config/chapter_files.php`
- `X-Content-Type-Options: nosniff`
- `Cache-Control: private, no-store, max-age=0`
- `Content-Disposition: inline`
- HTTP Range support for PDF and MP4 requests

## Rate limits

Configured in `config/student_api.php`:

- Public metadata: 120 requests/minute per IP.
- Registration: 10 requests/minute per IP.
- Login: 5 requests/minute per account email and IP.

Rate-limit failures return `429 TOO_MANY_REQUESTS`.

## Token lifecycle

- Successful login deletes all previous tokens before issuing one new token.
- Deactivation, password regeneration, deletion, account expiration, and successful login revoke tokens.
- Renewing or shortening a profile expiration updates only still-valid tokens.
- Expired or revoked tokens are never restored.
- Logout deletes only the current token.

## Timezones

The application, database, scheduler, Sanctum token expiration, and API timestamps remain in UTC. API datetimes use ISO 8601 with a `+00:00` offset. Administrator student forms interpret expiration input in `ADMIN_TIMEZONE` (default `Africa/Tunis`) and the admin screens display activation, expiration, creation, and modification dates in that timezone. The setting only affects administrator input and display; it does not change stored values or API output.

Existing expiration timestamps are not migrated. If a date was previously entered with the wrong local-time assumption, an administrator should review and correct it.

## Configuration

`config/student_api.php` controls the token ability, token name prefix, pagination limits, and rate limits. `config/admin.php` controls `ADMIN_TIMEZONE`. `config/sanctum.php` must keep the empty guard list unless stateful SPA authentication is deliberately introduced.

## Tests

API coverage lives in:

- `tests/Feature/Api/StudentAuthenticationApiTest.php`
- `tests/Feature/Api/EducationalNavigationApiTest.php`
- `tests/Feature/Api/StudentAccountLifecycleApiTest.php`

Administrator timezone regressions live in `tests/Feature/Admin/StudentManagementTest.php`. Tests use real Bearer tokens and frozen UTC clocks. SQLite tests verify application behavior but do not prove MariaDB row-lock concurrency.

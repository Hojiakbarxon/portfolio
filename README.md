# Portfolio Website Backend

REST API for Hojiakbar's personal portfolio website: blog posts, events, projects,
a downloadable CV and email subscriptions. Backend only; the frontend is a separate project.

**Stack:** Node.js · TypeScript (native ESM) · NestJS 12 · Prisma ORM 7 · PostgreSQL ·
class-validator / class-transformer · JWT · bcrypt (cost 10) · Cloudflare R2 (S3 API) ·
Mailtrap Email Sending API (native `fetch`) · sanitize-html · Vitest

---

## 1. Setup

### Requirements

- Node.js 20.19+ / 22.12+ / 24+ (developed on Node 26)
- PostgreSQL with two databases: one for development (e.g. `Portfolio`) and one for
  tests whose name **must end in `_test`** (e.g. `Portfolio_test`)

### Steps

```bash
npm install                 # also runs `prisma generate`
cp .env.example .env        # fill in real values
cp .env.example .env.test   # same keys, DATABASE_URL -> the *_test database

npm run db:deploy           # apply migrations to the database in .env
npm run seed                # create the admin from ADMIN_EMAIL / ADMIN_PASSWORD
npm run start:dev           # http://localhost:3000/api/v1 (watch mode)
```

Production: `npm run build && npm start`.

> With npm 11+, packages with install scripts (Prisma, bcrypt, SWC, esbuild) must be approved
> once; they are already listed under `allowScripts` in `package.json`.

### Scripts

| Script | Purpose |
| --- | --- |
| `npm run start:dev` | Run with watch mode (Nest CLI) |
| `npm run build` / `npm start` | Compile to `dist/` / run compiled app |
| `npm run typecheck` | Type-check app, tests, seed and configs |
| `npm run format` / `format:check` | Prettier |
| `npm run prisma:validate` / `prisma:generate` | Validate schema / generate client |
| `npm run db:migrate` | Create + apply a migration in development (`prisma migrate dev`) |
| `npm run db:deploy` | Apply existing migrations (`prisma migrate deploy`) |
| `npm run seed` | Create the admin, or update its password if it exists |
| `npm test` | All tests (unit + integration) |
| `npm run test:unit` / `test:integration` | One Vitest project only |

To run Prisma commands or the seed against another env file, set `ENV_FILE`
(e.g. `ENV_FILE=.env.test npm run seed`).

---

## 2. Environment variables

Validated at startup (`src/config/env.validation.ts`); the app refuses to start and lists the
invalid **names** (never values) if something is wrong. `.env` and `.env.test` are git-ignored.

| Variable | Required | Description |
| --- | --- | --- |
| `NODE_ENV` | no | `development` (default), `production` or `test` |
| `PORT` | no | HTTP port, default `3000` |
| `FRONTEND_URL` | yes | Frontend base URL. Used for CORS and for every link in emails |
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `JWT_SECRET` | yes | Admin JWT signing secret, ≥ 32 characters |
| `JWT_EXPIRES_IN` | no | Token lifetime: `30m`, `12h`, `1d`… (default `1d`) |
| `R2_ACCOUNT_ID` | yes | Cloudflare account id (endpoint `https://<id>.r2.cloudflarestorage.com`) |
| `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` | yes | R2 API token credentials |
| `R2_BUCKET_NAME` | yes | Bucket for images, audio and CVs |
| `R2_PUBLIC_BASE_URL` | no | Public/custom domain of the bucket. If empty, upload responses return `url: null` and only the object key |
| `MAX_IMAGE_SIZE_BYTES` | no | Default 5 MB |
| `MAX_AUDIO_SIZE_BYTES` | no | Default 20 MB |
| `MAX_CV_SIZE_BYTES` | no | Default 10 MB |
| `MAILTRAP_TOKEN` | yes | Mailtrap Email Sending API token (Bearer) |
| `MAIL_FROM_EMAIL` / `MAIL_FROM_NAME` | yes | Sender. The name is also used in subjects ("New blog post from Hojiakbar!") |
| `SUBSCRIPTION_TOKEN_SECRET` | yes | HMAC secret for unsubscribe links, ≥ 32 characters. Rotating it invalidates old unsubscribe links |
| `SUBSCRIPTION_TOKEN_EXPIRES_IN` | no | Confirmation link lifetime (default `24h`) |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | seed only | Read by `npm run seed`, not by the app. Password ≥ 8 characters |

---

## 3. Architecture

```text
src/
  main.ts, app.module.ts, app.setup.ts   bootstrap; global prefix, ValidationPipe, error filter
  config/          env validation
  database/        DatabaseService (PrismaClient + @prisma/adapter-pg)
  common/          error filter, admin JWT guard, decorators, pagination, helpers
  auth/, admins/   login, /me, password hashing
  content-blocks/  block DTOs (per-type validation), HTML sanitizer, YouTube URL check
  posts/, events/, projects/   public + admin controllers, services, DTOs
  subscribers/     subscribe / confirm / unsubscribe, admin subscriber list, token helpers
  notifications/   manual "notify subscribers"
  mail/            MailService (only Mailtrap integration) + HTML templates
  storage/         R2Service (S3-compatible client)
  uploads/, cv/    file validation, upload endpoints, CV versioning
  generated/       Prisma client (generated, git-ignored)
prisma/            schema.prisma, migrations/, seed.ts     prisma.config.ts (Prisma 7 config)
test/              integration tests (*.int-spec.ts), setup, helpers
```

**Prisma 7:** the datasource URL lives in `prisma.config.ts`; the `prisma-client` generator
writes an ESM client to `src/generated/prisma`; the app connects through the `pg` driver
adapter. The `partialIndexes` preview feature is enabled for the "single active CV" index.

---

## 4. API

Base URL: `/api/v1`. JSON everywhere except uploads (`multipart/form-data`).

### Conventions

- **Validation:** every body/query is validated by DTOs with `whitelist`,
  `forbidNonWhitelisted` and `transform`. Unknown fields (e.g. `id`, `status`, `createdAt`
  in a PATCH) are rejected with 400. `:id` params must be UUIDs (400 otherwise).
- **Lists:** `?page=1&limit=10` (`limit` ≤ 50) →
  `{ "data": [...], "meta": { "page", "limit", "total", "totalPages" } }`
- **Single resources** are returned as plain objects. `DELETE` returns `204 No Content`.
- **Errors** always look like:

  ```json
  { "statusCode": 400, "error": "Bad Request", "message": ["slug must be ..."],
    "path": "/api/v1/admin/posts", "timestamp": "2026-12-19T10:00:00.000Z" }
  ```

  `message` is a string or an array of validation messages. Raw Prisma errors and stack traces
  are never returned. Used codes: 400, 401, 404, 409 (duplicate slug), 413 (file too large),
  502 (email/storage provider failed), 503 (confirmation email could not be sent), 500.

### Authentication

| Method | Endpoint | Auth |
| --- | --- | --- |
| POST | `/admin/auth/login` | public |
| GET | `/admin/auth/me` | admin |

```json
POST /api/v1/admin/auth/login
{ "email": "admin@example.com", "password": "..." }
→ 200 { "accessToken": "eyJ...", "tokenType": "Bearer", "expiresIn": 86400 }
```

Send `Authorization: Bearer <accessToken>` to every `/admin/**` route. A global guard
(`src/common/guards/admin-jwt.guard.ts`) protects **all** routes under `/api/v1/admin`
except login, so new admin endpoints are protected automatically. There is no registration
or password reset; there is exactly one admin (created by the seed).

### Posts and events

| Method | Endpoint | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/posts` | public | ACTIVE posts, newest `publishedAt` first |
| GET | `/posts/:slug` | public | One ACTIVE post with ordered descriptions |
| POST | `/admin/posts` | admin | Create (status `INACTIVE`) |
| GET | `/admin/posts` | admin | All posts, newest created first |
| GET | `/admin/posts/:id` | admin | One post with descriptions |
| PATCH | `/admin/posts/:id` | admin | Update fields and/or descriptions |
| PATCH | `/admin/posts/:id/status` | admin | `{ "status": "ACTIVE" \| "INACTIVE" }` |
| DELETE | `/admin/posts/:id` | admin | Delete (blocks cascade) |

Events have the same endpoints under `/events` and `/admin/events`. Public events are ordered by
`startDate`, newest first. Event bodies also take `startDate` (ISO 8601, required),
`endDate` (optional, must not be earlier than `startDate`, also checked against stored values on
update) and `coverImage` (http(s) URL). `endDate`/`coverImage` can be cleared with `null`.

Create a post:

```json
{
  "title": "Understanding JWT Authentication",
  "slug": "understanding-jwt-authentication",
  "about": "An introduction to JSON Web Tokens.",
  "descriptions": [
    { "type": "TEXT", "data": { "content": "<h2>Introduction</h2><p>JWT ...</p>" } },
    { "type": "IMAGE", "data": { "url": "https://.../diagram.png", "alt": "JWT diagram", "caption": "Parts" } },
    { "type": "CODE", "data": { "language": "typescript", "code": "const t = jwt.sign(p, s);" } }
  ]
}
```

`slug` must be lower-case kebab-case and unique (409 otherwise).

#### Content blocks

The array order defines `position` (1, 2, 3…); clients cannot send `position`. Each block's
`data` is validated against its `type`, and unknown properties are rejected.

| Type | `data` |
| --- | --- |
| `TEXT` | `content` (HTML, required). **Sanitized on the backend** before saving |
| `IMAGE` | `url` (http(s), required), `alt` (required), `caption?` |
| `IMAGE_GALLERY` | `layout: "HORIZONTAL"`, `images`: 1–50 × `{ url, alt, caption? }` |
| `VIDEO` | `provider: "YOUTUBE"`, `url` (https YouTube watch / youtu.be / embed / shorts link), `caption?`. No embed HTML |
| `AUDIO` | `url` (required), `title?`, `mimeType?` (`audio/*`) |
| `CODE` | `language`, `code` (stored exactly, whitespace preserved), `caption?` |

**HTML sanitization** (`src/content-blocks/sanitize-html.ts`) happens on create/update of TEXT
blocks and project descriptions, so the stored HTML and the public API output are already safe.
Allowed: headings, paragraphs, lists,
links (http/https/mailto; `target="_blank"` gets `rel="noopener noreferrer"`), emphasis,
`blockquote`, `pre`, `code`. Removed: scripts, event handlers, inline styles, iframes, images,
`javascript:` URLs. A TEXT block that is empty after sanitizing is rejected (400).

**Update strategy:** `PATCH` updates only the fields sent. If `descriptions` is present, it
**replaces all blocks** (delete + insert with positions 1..n) in the same transaction as the
field update. If omitted, blocks are unchanged. A failure at any step rolls everything back.
Create uses one nested write, so a post is never created without its blocks.

**Media URLs:** blocks and `coverImage` store the absolute public URL returned by the upload
endpoints. If the bucket's public domain ever changes, stored URLs need updating. CVs store the
R2 object key instead.

#### Status and `publishedAt`

- New content is always `INACTIVE`. Status changes only through `PATCH /:id/status`.
- `publishedAt` is set the **first** time content becomes `ACTIVE`. It is not changed by edits,
  deactivation or re-activation, so the original publication date is preserved.
- Public endpoints filter `status = ACTIVE` in the database query. Inactive content returns 404.
- Activating content **never sends email**. Use the notifications endpoint.

### Projects

| Method | Endpoint | Auth |
| --- | --- | --- |
| GET | `/projects`, `/projects/:slug` | public (ACTIVE only) |
| POST, GET | `/admin/projects` | admin |
| GET, PATCH, DELETE | `/admin/projects/:id` | admin |
| PATCH | `/admin/projects/:id/status` | admin |

Fields: `title`, `slug`, `about`, `description?`, `coverImage?`, `githubUrl?`,
`productionUrl?` (URLs must be http(s); nullable fields can be cleared with `null`).
`description` is rich text (HTML) and is sanitized with the same allow-list as TEXT blocks
(see **HTML sanitization** above). `slug` must be unique (409 otherwise).

### Uploads (admin)

`multipart/form-data` with one `file` field.

| Endpoint | Allowed | R2 key |
| --- | --- | --- |
| `POST /admin/uploads/images` | JPEG, PNG, GIF, WebP, AVIF | `images/<yyyy>/<mm>/<uuid>.<ext>` |
| `POST /admin/uploads/audios` | MP3, WAV, OGG, M4A | `audios/<yyyy>/<mm>/<uuid>.<ext>` |
| `POST /admin/uploads/cv` | PDF | `cv/<yyyy>/<mm>/<uuid>.pdf` |

- MIME type, file extension **and** the file's leading bytes must agree (renamed or spoofed
  files are rejected). SVG is not accepted (it can contain scripts).
- Too large → 413. Original filenames are never used in keys.
- Image/audio response: `{ "key", "url", "contentType", "size" }`. Put `url` into block data or
  `coverImage`. The file is not uploaded again when the post is saved.
- R2 "folders" are just key prefixes and appear automatically. Nothing to create in the bucket.
- Video files are not uploaded: VIDEO blocks are YouTube links.

### CV

- `POST /admin/uploads/cv` uploads the PDF, then in one transaction deactivates the current CV and
  stores the new one as `ACTIVE` with the next `version`. A partial unique index
  (`cv_documents_single_active_key`) guarantees at most one active CV. If saving the metadata fails,
  the uploaded object is deleted again.
- `GET /cv` (public) → `{ id, version, status, fileKey, url, createdAt }`, or 404 if no CV exists.

### Subscriptions (public)

| Method | Endpoint | Purpose |
| --- | --- | --- |
| POST | `/subscribers` | `{ "email": "..." }`. Subscribe or resend confirmation |
| GET | `/subscribers/confirm?token=...` | Confirm |
| GET | `/subscribers/unsubscribe?token=...` | Unsubscribe |

`POST /subscribers` always returns **202**. An address that is already `ACTIVE` gets
`{ "message": "You are already subscribed, Thank You!" }`; every other state gets the generic
"If this email address can be subscribed, a confirmation email has been sent." message. This
reveals whether an address is an active subscriber (a deliberate trade-off for clearer UX).
Emails are trimmed and lower-cased.

| Current state | Effect |
| --- | --- |
| unknown | create `PENDING`, send confirmation email |
| `PENDING` | **new token + new expiry, send a new email** (use this for a "Didn't get the email? Send again" button). Old links stop working. Skipped if the previous email was sent < 60 s ago |
| `UNSUBSCRIBED` | back to `PENDING`, send confirmation email |
| `ACTIVE` | nothing (already-subscribed message) |

If Mailtrap fails, the response is 503 and the unsent token is discarded so an immediate retry works.

- **Confirmation token:** 32 random bytes. Only its SHA-256 hash is stored. Expires after
  `SUBSCRIPTION_TOKEN_EXPIRES_IN`. Confirming sets `ACTIVE` and `subscribedAt`.
- **Unsubscribe token:** `<subscriberId>.<HMAC-SHA256>` signed with `SUBSCRIPTION_TOKEN_SECRET`
  (no extra column). Unsubscribing is idempotent and sends a short confirmation email.
- **Links in emails point to the frontend**, which should call the API with the token:
  - `{FRONTEND_URL}/subscription/confirm?token=…` → `GET /api/v1/subscribers/confirm?token=…`
  - `{FRONTEND_URL}/subscription/unsubscribe?token=…` → `GET /api/v1/subscribers/unsubscribe?token=…`
- No public endpoint lists subscribers or returns email addresses; only the admin endpoint below does.

### Subscribers (admin)

| Method | Endpoint | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/admin/subscribers/active?page=1&limit=10` | admin | `ACTIVE` subscribers, oldest first |

```json
GET /api/v1/admin/subscribers/active?page=1&limit=10
→ 200 { "data": [ { "id": "<uuid>", "email": "visitor@example.com" } ],
        "meta": { "page": 1, "limit": 10, "total": 1, "totalPages": 1 } }
```

- `PENDING` and `UNSUBSCRIBED` addresses are not included. Only `id` and `email` are returned.
- Paginated like every other list (`limit` ≤ 50, 400 for invalid values). `total` counts all `ACTIVE` subscribers.
- 401 without a valid admin token.

### Notify subscribers (admin)

```json
POST /api/v1/admin/notifications
{ "type": "POST", "resourceId": "<uuid>" }        // POST | EVENT | PROJECT
→ 200 { "type": "POST", "resourceId": "...", "title": "...",
        "url": "http://localhost:5173/blog/my-slug", "recipients": 12, "sent": 12 }
```

- 404 if the resource does not exist, 400 if it is not `ACTIVE`.
- The link is built from `FRONTEND_URL` and the stored slug (`/blog/{slug}`, `/events/{slug}`,
  `/projects/{slug}`). Client-supplied URLs are rejected.
- One email per `ACTIVE` subscriber (5 in parallel), each with its own unsubscribe link.
- If **any** email fails → 502 with counts (`"Email delivery failed for 1 of 12 subscribers (11 sent)"`).
  There is no send history (by design), so retrying re-sends to everyone.
- Emails are sent during the request (no queue, by design), which is fine for a personal site's list.

### Email

All email goes through `MailService` (`src/mail/mail.service.ts`): `POST
https://send.api.mailtrap.io/api/send` with `Authorization: Bearer $MAILTRAP_TOKEN`, native `fetch`
and a 10 s timeout. HTTP errors, `success: false` and network failures raise `MailDeliveryError`.
Templates (`src/mail/templates.ts`): subscription confirmation, new blog post, new event, new project,
unsubscribe confirmation. All have HTML and plain-text versions with escaped values.

---

## 5. Tests

```bash
npm test                    # everything
npm run test:unit           # src/**/*.spec.ts, no database
npm run test:integration    # test/**/*.int-spec.ts, uses .env.test
```

- **Unit tests** mock the database, `fetch` (Mailtrap) and the S3 client.
- **Integration tests** boot the full app with the real database from `.env.test`. Global setup
  applies migrations, every test truncates the tables, and the run **aborts unless the database
  name ends in `_test`**. `MailService` and `R2Service` are replaced with mocks, so no real email
  is sent and nothing is uploaded.
- Test APIs (`describe`, `it`, `expect`, `vi`, hooks) are imported from `vitest` explicitly.

---

## 6. Security notes

- Admin passwords: bcrypt, cost 10, never returned. Login gives the same error and similar timing
  for an unknown email and a wrong password.
- JWT: HS256 only, secret and lifetime from the environment.
- Every request is validated by DTOs. UUID params, emails, URLs, enums, dates and nested blocks
  are all checked.
- Public endpoints return only ACTIVE content and never subscriber data.
- R2 and Mailtrap credentials stay on the server and never appear in responses or logs.
- **Known audit findings:** `npm audit` reports a ReDoS advisory (GHSA-7589-6fvf-x4pw) in `effect`,
  used by Prisma 7's config loader (`prisma`/`@prisma/config`). It is used by Prisma tooling, never
  with request data. The only suggested fix is downgrading to Prisma 6, which this project
  deliberately avoids. Low-severity findings are in the Nest CLI (dev tooling). Re-check after
  Prisma 7.x updates.

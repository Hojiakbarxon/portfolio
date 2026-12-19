# Personal Website Backend

## 1. Project Overview

Build the **backend only** for a personal portfolio and content website
for Hojiakbar.

The public website will contain:

- **Blog posts** --- articles with rich, ordered content blocks.
- **Events** --- conferences, hackathons, workshops, career-related
  events, and similar activities.
- **Projects** --- personal and professional projects.
- **CV** --- a downloadable PDF document.
- **Email subscriptions** --- visitors can subscribe to receive
  manually triggered email notifications when a post, event, or
  project is announced.

There is exactly **one administrator**: the website owner. There is no
public user account system, no public registration/login, and no
role-management system.

The administrator creates and edits content through a future frontend
dashboard. Public visitors can read published content and subscribe by
email.

The goal of this task is to complete a maintainable, tested **NestJS
REST API backend**. Do not build the frontend.

---

## 2. Important Instructions and Scope Boundaries

### 2.1 Use only this technology stack

Stay within the following stack:

- **Node.js**
- **TypeScript**
- **ESMODULE** not **COMMONJS**
- **NestJS**
- **Prisma ORM 7.x**
- **PostgreSQL**
- **class-validator**
- **class-transformer**
- **JWT** for administrator authentication
- **bcrypt** for password hashing, with cost factor **10**
- **Vitest** for unit and integration tests
- **Cloudflare R2** for image and CV file storage
- - Mailtrap Email Sending API using a Bearer API token
- Native Node.js fetch API for sending HTTP requests to Mailtrap

### 2.2 Do not change or extend the stack

- Use **Prisma ORM 7.x**, not a newer major version. Pin compatible
  Prisma packages to the 7.x major and do not upgrade to another major
  version.
- Do not replace Prisma with TypeORM or Sequelize.
- Do not introduce GraphQL; build a REST API.
- Do not add Redis, BullMQ, Kafka, microservices, or another queue
  system.
- Do not add Docker unless it is strictly required to run the
  application; it is not part of the requested scope.
- Do not add another validation library. Use `class-validator` and
  `class-transformer`.
- Use **Vitest** for tests. Do not switch to Jest. Keep the NestJS
  test setup compatible with Vitest.
- Do not add public user authentication, multiple admin accounts,
  roles, permissions, or a complex authorization system.
- Do not add notification history, email-send logs,
  notification-delivery tables, or a notification management
  subsystem. For now, sending the email is enough.
- Do not add features that are not described in this document. If
  something appears necessary but is outside the scope, explain why
  and ask before introducing it.
- Do not silently change the database design or API contract. Explain
  any necessary deviation first.

Use clear, conventional NestJS modules, controllers, services, DTOs,
guards, and tests. Keep the implementation understandable for a
developer learning the codebase. Avoid unnecessary abstractions and
overengineering.

### 2.3 Work process

This is an AI-assisted development task, not permission to make
unexplained architectural decisions.

1.  First inspect the repository and its existing configuration.
2.  Preserve useful existing files and conventions where possible.
3.  Before making major architectural changes, summarize the intended
    approach.
4.  Implement the backend in small, coherent steps.
5.  Run formatting, linting (if configured), Prisma
    validation/generation, and tests.
6.  Fix errors rather than leaving TODOs or claiming that untested code
    works.
7.  Do not overwrite `.env` or expose secrets. Use `.env.example` with
    placeholder values.
8.  At the end, provide setup instructions, environment-variable
    documentation, implemented endpoint summary, and test results.

---

## 3. Main Application Behaviour

### 3.1 Content lifecycle

Posts, events, and projects have a status:

- `INACTIVE` --- draft or hidden from the public API.
- `ACTIVE` --- published and visible through the public API.

The default status when creating a post, event, or project must be
`INACTIVE`.

The administrator can:

- Create content.
- Read content in the admin area, including inactive content.
- Update content and its descriptions.
- Delete content.
- Change status from `INACTIVE` to `ACTIVE`.
- Change status from `ACTIVE` to `INACTIVE`.

Changing status must be supported through a dedicated status endpoint or
a clearly defined status update operation. Do not make status changes
possible only by recreating the content.

Only `ACTIVE` content may be returned by public endpoints. Enforce this
filtering in the backend service/database query, not only in the
frontend.

When content is first made active, set `publishedAt`. Do not overwrite
the original publication timestamp on ordinary edits. If content is made
inactive and later active again, preserve the original `publishedAt`
unless there is a clear reason to define a different policy; document
that policy.

### 3.2 Publishing and notifying subscribers are separate actions

Activating content makes it visible on the website. It **must not
automatically send an email**.

The administrator will have a separate **Notify Subscribers** action in
the future dashboard.

When that action is triggered:

1.  The frontend sends the content type and content ID.
2.  The backend finds the corresponding post, event, or project.
3.  The backend verifies that the content exists and is `ACTIVE`.
4.  The backend obtains the title and slug from the database.
5.  The backend constructs the public URL using a configured frontend
    base URL.
6.  The backend sends an appropriate email to active subscribers.

Do not accept an arbitrary destination URL from the frontend. Construct
the link on the backend to avoid trusting client-provided URLs.

Do not create email notification/log tables. A straightforward
email-sending implementation is sufficient for this version.

---

## 4. Database Design

Use PostgreSQL with Prisma. Use UUID primary keys unless there is a
strong technical reason not to.

The following is the intended logical schema. Implement it using valid
Prisma 7.x syntax and appropriate relations, indexes, enums, and
constraints.

### 4.1 `admins`

Stores the single administrator account.

Column Type Rules

---

`id` UUID Primary key
`email` VARCHAR Unique, required
`password` VARCHAR Required; bcrypt hash only
`created_at` TIMESTAMP Required, default current time
`updated_at` TIMESTAMP Required, updated automatically

There is no public admin registration endpoint. Create the initial admin
through a safe seed script or documented manual setup. Never store a
plaintext password.

### 4.2 `subscribers`

Stores email addresses submitted by public visitors.

---

Column Type Rules

---

`id` UUID Primary key

`email` VARCHAR Unique, required

`status` ENUM `SubscriberStatus` Required

`verification_token` VARCHAR Nullable; store a
secure token or its
hash

`verification_token_expires_at` TIMESTAMP Nullable

`subscribed_at` TIMESTAMP Nullable

`unsubscribed_at` TIMESTAMP Nullable

`created_at` TIMESTAMP Required, default
current time

`updated_at` TIMESTAMP Required, updated
automatically

---

`SubscriberStatus`:

- `PENDING`
- `ACTIVE`
- `UNSUBSCRIBED`

Subscription flow:

1.  A visitor submits an email address.
2.  Create a `PENDING` subscriber (or handle an existing record safely).
3.  Send a confirmation email containing a verification link.
4.  On successful confirmation, set status to `ACTIVE` and set
    `subscribedAt`.
5.  Only `ACTIVE` subscribers receive content notification emails.
6.  Include an unsubscribe link in notification emails. Unsubscribing
    sets status to `UNSUBSCRIBED`.

Do not expose subscriber email addresses through public endpoints. Do
not create a public endpoint that lists all subscribers.

### 4.3 `posts`

Column Type Rules

---

`id` UUID Primary key
`title` VARCHAR Required
`slug` VARCHAR Unique, required
`about` TEXT Required; short summary/excerpt
`status` ENUM `ContentStatus` Required, default `INACTIVE`
`published_at` TIMESTAMP Nullable
`created_at` TIMESTAMP Required, default current time
`updated_at` TIMESTAMP Required, updated automatically

A post has multiple ordered description blocks.

### 4.4 `post_descriptions`

Stores the rich content blocks belonging to a post.

Column Type Rules

---

`id` UUID Primary key
`post_id` UUID Required foreign key to `posts.id`
`type` ENUM `ContentBlockType` Required
`data` JSONB Required; block-specific payload
`position` INTEGER Required; defines display order
`created_at` TIMESTAMP Required, default current time
`updated_at` TIMESTAMP Required, updated automatically

Constraints:

- Add a unique constraint on `(post_id, position)`.
- Add an index on `post_id`.
- Deleting a post should delete its description blocks through an
  appropriate cascading relation.
- Use `position`, not `order`, because `ORDER` is a SQL keyword.

### 4.5 `events`

Column Type Rules

---

`id` UUID Primary key
`title` VARCHAR Required
`slug` VARCHAR Unique, required
`about` TEXT Required; short summary
`cover_image` VARCHAR Nullable; R2 object key or public URL
`start_date` TIMESTAMP Required
`end_date` TIMESTAMP Nullable
`status` ENUM `ContentStatus` Required, default `INACTIVE`
`published_at` TIMESTAMP Nullable
`created_at` TIMESTAMP Required, default current time
`updated_at` TIMESTAMP Required, updated automatically

An event has multiple ordered description blocks.

### 4.6 `event_descriptions`

Same structure as `post_descriptions`, but the foreign key is `event_id`
and references `events.id`.

Column Type Rules

---

`id` UUID Primary key
`event_id` UUID Required foreign key to `events.id`
`type` ENUM `ContentBlockType` Required
`data` JSONB Required; block-specific payload
`position` INTEGER Required; defines display order
`created_at` TIMESTAMP Required, default current time
`updated_at` TIMESTAMP Required, updated automatically

Add a unique constraint on `(event_id, position)` and an index on
`event_id`. Deleting an event should cascade to its description blocks.

### 4.7 `projects`

Column Type Rules

---

`id` UUID Primary key
`title` VARCHAR Required
`slug` VARCHAR Unique, required
`about` TEXT Required; short summary
`description` TEXT Nullable; longer description
`cover_image` VARCHAR Nullable; R2 object key or public URL
`github_url` VARCHAR Nullable
`production_url` VARCHAR Nullable
`status` ENUM `ContentStatus` Required, default `INACTIVE`
`published_at` TIMESTAMP Nullable
`created_at` TIMESTAMP Required, default current time
`updated_at` TIMESTAMP Required, updated automatically

Projects do not need the rich description-block tables for the initial
version.

### 4.8 `cv_documents`

Stores metadata for the CV PDF uploaded to R2.

Column Type Rules

---

`id` UUID Primary key
`file_key` VARCHAR Required; Cloudflare R2 object key
`version` INTEGER Required
`status` ENUM `DocumentStatus` Required
`created_at` TIMESTAMP Required, default current time

`DocumentStatus`:

- `ACTIVE`
- `INACTIVE`

Only one CV document should be active at a time. Enforce this safely in
the service (using a transaction) and, if practical, with a database
constraint/index.

If a simpler implementation is needed, keep the table and make the admin
CV upload operation deactivate the previous active document before
activating the new one.

### 4.9 Enums

Use Prisma enums for these finite, stable values:

```prisma
enum ContentStatus {
  INACTIVE
  ACTIVE
}

enum SubscriberStatus {
  PENDING
  ACTIVE
  UNSUBSCRIBED
}

enum DocumentStatus {
  ACTIVE
  INACTIVE
}

enum ContentBlockType {
  TEXT
  IMAGE
  IMAGE_GALLERY
  VIDEO
  AUDIO
  CODE
}
```

Do not create lookup tables for these enum values.

---

## 5. Rich Content Block Data Contracts

Both `post_descriptions` and `event_descriptions` use the same
`ContentBlockType` enum and JSONB `data` column.

Each block has:

- `type`
- `data`
- `position`

The frontend editor will submit an ordered array of blocks. The backend
must validate the structure of each block according to its `type`. Do
not ask the administrator to manually choose arbitrary positions if the
array order already defines the order; the backend may assign `position`
based on the array index (starting at 1).

### 5.1 TEXT

Use HTML content generated by the future rich text editor, or an
equivalent clearly documented editor representation. For the initial API
contract, use an HTML string.

```json
{
  "type": "TEXT",
  "data": {
    "content": "<h2>Introduction</h2><p>JWT is a compact token format.</p>"
  }
}
```

Sanitize HTML before it is rendered by a browser or document clearly
where sanitization is performed. Do not blindly trust arbitrary HTML.

### 5.2 IMAGE

```json
{
  "type": "IMAGE",
  "data": {
    "url": "https://cdn.example.com/posts/example/diagram.png",
    "alt": "Diagram explaining the authentication flow",
    "caption": "An overview of the authentication flow"
  }
}
```

`caption` may be nullable or optional. `url` (or the stored R2 object
key, according to the chosen storage convention) and `alt` are required.

### 5.3 IMAGE_GALLERY

A gallery is **one block** containing an array of images. Do not create
several IMAGE blocks with the same position to represent a gallery.

```json
{
  "type": "IMAGE_GALLERY",
  "data": {
    "layout": "HORIZONTAL",
    "images": [
      {
        "url": "https://cdn.example.com/gallery/image-1.png",
        "alt": "First event photograph",
        "caption": "Opening session"
      },
      {
        "url": "https://cdn.example.com/gallery/image-2.png",
        "alt": "Second event photograph",
        "caption": "Participants during the workshop"
      }
    ]
  }
}
```

For the initial implementation, support `HORIZONTAL` layout. Keep the
data shape extensible, but do not build a complex gallery-layout system.

### 5.4 VIDEO

Support YouTube video links initially.

```json
{
  "type": "VIDEO",
  "data": {
    "provider": "YOUTUBE",
    "url": "https://www.youtube.com/watch?v=VIDEO_ID",
    "caption": "A short explanation of the topic"
  }
}
```

Validate that the URL is a valid URL and is from the supported provider.
Do not accept arbitrary embed HTML.

### 5.5 AUDIO

```json
{
  "type": "AUDIO",
  "data": {
    "url": "https://cdn.example.com/audio/explanation.mp3",
    "title": "Listen to the explanation",
    "mimeType": "audio/mpeg"
  }
}
```

`url` is required. `title` and `mimeType` may be optional if
appropriate.

### 5.6 CODE

```json
{
  "type": "CODE",
  "data": {
    "language": "typescript",
    "code": "const token = jwt.sign(payload, secret);",
    "caption": "Creating a JWT"
  }
}
```

`language` and `code` are required. `caption` is optional. Preserve
newlines and whitespace exactly.

### 5.7 Complete example: create a post

The following is the expected shape of a request. Adapt property naming
consistently to the DTOs and API conventions.

```json
{
  "title": "Understanding JWT Authentication",
  "slug": "understanding-jwt-authentication",
  "about": "An introduction to JSON Web Tokens and their structure.",
  "descriptions": [
    {
      "type": "TEXT",
      "data": {
        "content": "<h2>Introduction</h2><p>JWT stands for JSON Web Token.</p>"
      }
    },
    {
      "type": "IMAGE",
      "data": {
        "url": "https://cdn.example.com/posts/jwt/diagram.png",
        "alt": "JWT structure diagram",
        "caption": "The three parts of a JWT"
      }
    },
    {
      "type": "CODE",
      "data": {
        "language": "typescript",
        "code": "const token = jwt.sign({ userId: 1 }, secret);",
        "caption": "Signing a token"
      }
    },
    {
      "type": "IMAGE_GALLERY",
      "data": {
        "layout": "HORIZONTAL",
        "images": [
          {
            "url": "https://cdn.example.com/posts/jwt/header.png",
            "alt": "JWT header"
          },
          {
            "url": "https://cdn.example.com/posts/jwt/payload.png",
            "alt": "JWT payload"
          }
        ]
      }
    },
    {
      "type": "VIDEO",
      "data": {
        "provider": "YOUTUBE",
        "url": "https://www.youtube.com/watch?v=VIDEO_ID",
        "caption": "JWT explained"
      }
    },
    {
      "type": "AUDIO",
      "data": {
        "url": "https://cdn.example.com/audio/jwt.mp3",
        "title": "JWT audio explanation",
        "mimeType": "audio/mpeg"
      }
    }
  ]
}
```

The backend creates the post and all description blocks in one Prisma
nested write or transaction. If a description block fails validation or
persistence, do not leave a partially created post.

For updates, support updating the post fields and replacing/reconciling
its description blocks in a transaction. Choose a straightforward,
documented strategy. The operation must not leave duplicate positions or
partially updated content.

---

## 6. API Design

Use a consistent REST API prefix, preferably `/api/v1`.

Use DTOs for request validation. Enable NestJS global validation with:

- `whitelist: true`
- `forbidNonWhitelisted: true`
- `transform: true`

Use `class-validator` and `class-transformer`. Validate UUIDs, emails,
URLs, enums, dates, required fields, and nested arrays/objects where
applicable.

The endpoint list below is the required API scope. You may choose
conventional response wrappers, but keep them consistent and document
them.

### 6.1 Administrator authentication

All admin endpoints must be protected by JWT authentication.

---

Method Endpoint Purpose Auth

---

`POST` `/api/v1/admin/auth/login` Admin login with Public
email and  
 password

`GET` `/api/v1/admin/auth/me` Return the Admin JWT
authenticated  
 admin's basic  
 information

---

Login request:

```json
{
  "email": "admin@example.com",
  "password": "your-password"
}
```

Requirements:

- Compare the submitted password with the stored bcrypt hash.
- Use bcrypt cost factor 10 when creating/updating the admin password.
- Sign a JWT after successful authentication.
- Use environment configuration for the JWT secret and expiration.
- Do not return the password hash.
- Do not implement admin registration or password-reset flows unless
  explicitly requested later.

Use the standard `Authorization: Bearer <token>` header for protected
routes.

### 6.2 Public posts

---

Method Endpoint Purpose

---

`GET` `/api/v1/posts` List active posts

`GET` `/api/v1/posts/:slug` Get one active post
with ordered
descriptions

---

Public list endpoints should support basic pagination (`page`, `limit`)
and predictable sorting (newest first). Do not return inactive posts.

### 6.3 Admin posts

All routes in this section require admin JWT authentication.

---

Method Endpoint Purpose

---

`POST` `/api/v1/admin/posts` Create a post; default
status is `INACTIVE`

`GET` `/api/v1/admin/posts` List all posts,
including inactive ones

`GET` `/api/v1/admin/posts/:id` Get one post by ID with
descriptions

`PATCH` `/api/v1/admin/posts/:id` Update post fields
and/or descriptions

`PATCH` `/api/v1/admin/posts/:id/status` Activate or deactivate
a post

`DELETE` `/api/v1/admin/posts/:id` Delete a post and its
description blocks

---

Status request:

```json
{
  "status": "ACTIVE"
}
```

To hide a published post:

```json
{
  "status": "INACTIVE"
}
```

Use a partial update DTO for `PATCH`. The client must not be able to
change protected/internal fields such as `id`, `createdAt`, or
`updatedAt`.

### 6.4 Public events

---

Method Endpoint Purpose

---

`GET` `/api/v1/events` List active events

`GET` `/api/v1/events/:slug` Get one active event
with ordered
descriptions

---

Only active events may be returned publicly.

### 6.5 Admin events

All routes in this section require admin JWT authentication.

---

Method Endpoint Purpose

---

`POST` `/api/v1/admin/events` Create an event;
default status is
`INACTIVE`

`GET` `/api/v1/admin/events` List all events

`GET` `/api/v1/admin/events/:id` Get one event with
descriptions

`PATCH` `/api/v1/admin/events/:id` Update event fields
and/or descriptions

`PATCH` `/api/v1/admin/events/:id/status` Activate or deactivate
an event

`DELETE` `/api/v1/admin/events/:id` Delete an event and its
description blocks

---

Status request:

```json
{
  "status": "ACTIVE"
}
```

Validate `startDate` and `endDate` and reject an end date earlier than
the start date.

### 6.6 Public projects

Method Endpoint Purpose

---

`GET` `/api/v1/projects` List active projects
`GET` `/api/v1/projects/:slug` Get one active project

Only active projects may be returned publicly.

### 6.7 Admin projects

All routes in this section require admin JWT authentication.

---

Method Endpoint Purpose

---

`POST` `/api/v1/admin/projects` Create a project;
default status is
`INACTIVE`

`GET` `/api/v1/admin/projects` List all projects

`GET` `/api/v1/admin/projects/:id` Get one project

`PATCH` `/api/v1/admin/projects/:id` Update project fields

`PATCH` `/api/v1/admin/projects/:id/status` Activate or deactivate
a project

`DELETE` `/api/v1/admin/projects/:id` Delete a project

---

### 6.8 Image and file uploads

All upload endpoints require admin JWT authentication.

---

Method Endpoint Purpose

---

`POST` `/api/v1/admin/uploads/images` Upload an image to
Cloudflare R2

`POST` `/api/v1/admin/uploads/cv` Upload a CV PDF to
Cloudflare R2

---

Use `multipart/form-data` with a `file` field.

Image upload requirements:

- Validate allowed image MIME types and file extensions.
- Set a reasonable configurable maximum file size.
- Generate safe, unique object keys; do not trust the original
  filename as the storage key.
- Upload the file to the configured R2 bucket.
- Return the object key and a usable public URL (if a public/custom
  domain is configured).
- The frontend will place the returned key or URL into the content
  block data when saving a post/event/project.
- Do not upload the same image again when the article itself is
  submitted.

CV upload requirements:

- Accept PDF only.
- Upload the PDF to R2.
- Save its metadata in `cv_documents`.
- Make the new document active and deactivate the previous active CV
  safely.

Do not add file-management features beyond these upload needs.

### 6.9 Public CV

---

Method Endpoint Purpose

---

`GET` `/api/v1/cv` Return the currently
active CV
metadata/download URL

---

If no active CV exists, return an appropriate `404` response.

### 6.10 Email subscription

---

Method Endpoint Purpose

---

`POST` `/api/v1/subscribers` Submit an email address
to subscribe

`GET` `/api/v1/subscribers/confirm` Confirm subscription
using a token

`GET` `/api/v1/subscribers/unsubscribe` Unsubscribe using a
secure token

---

Subscribe request:

```json
{
  "email": "visitor@example.com"
}
```

Requirements:

- Validate and normalize email addresses.
- Use a secure, hard-to-guess confirmation token with an expiry.
- Do not reveal whether an arbitrary email address is already
  subscribed in a way that enables email enumeration.
- Handle duplicate subscriptions safely.
- Only confirmed `ACTIVE` subscribers receive notifications.
- An unsubscribe link must be included in notification emails.
- Do not expose subscriber records or email addresses through public
  read endpoints.
  Use Mailtrap Email Sending API to send subscription confirmation emails.
  Do not use SMTP, Nodemailer, or another email transport.

### 6.11 Manually notify subscribers

This is a separate admin action. It must not run automatically when
content is created or activated.

Use Mailtrap Email Sending API for all subscriber notification emails.

Implement a reusable MailService that:
- Sends emails through https://send.api.mailtrap.io/api/send.
- Authenticates using MAILTRAP_TOKEN as a Bearer token.
- Uses native Node.js fetch.
- Accepts recipient, subject, HTML content, and optionally sender information.
- Handles unsuccessful HTTP responses and Mailtrap API errors.
- Throws meaningful errors when email delivery requests fail.

Create separate HTML email templates for:
- Subscription confirmation.
- New blog post notification.
- New event notification.
- New project notification.
- Unsubscribe confirmation (if needed).

Do not duplicate the Mailtrap HTTP request implementation across services.
All email sending must go through MailService.

---

Method Endpoint Purpose

---

`POST` `/api/v1/admin/notifications` Send a new-content
email to active
subscribers

---

Requires admin JWT authentication.

Request body:

```json
{
  "type": "POST",
  "resourceId": "POST_UUID"
}
```

Supported `type` values:

- `POST`
- `EVENT`
- `PROJECT`

Examples:

```json
{
  "type": "EVENT",
  "resourceId": "EVENT_UUID"
}
```

```json
{
  "type": "PROJECT",
  "resourceId": "PROJECT_UUID"
}
```

Backend behaviour:

1.  Validate the type and UUID.
2.  Find the resource in the corresponding table.
3.  Return `404` if it does not exist.
4.  Reject notification if its status is not `ACTIVE`.
5.  Get its title and slug from the database.
6.  Construct its public URL using the configured frontend base URL and
    the appropriate route.
7.  Fetch active subscribers.
8.  Send the appropriate email template to those subscribers.
9.  Return a concise result, such as the number of recipients accepted
    for sending.

Example link construction (adjust route names to the final frontend
contract):

- Post: `{FRONTEND_URL}/blog/{slug}`
- Event: `{FRONTEND_URL}/events/{slug}`
- Project: `{FRONTEND_URL}/projects/{slug}`

Email subject examples:

- `New blog post from Hojiakbar!`
- `New event from Hojiakbar!`
- `New project from Hojiakbar!`

The email body should include the content title, a short message, a link
to view it, and an unsubscribe link.

For this version, send the emails directly using the configured email
service. Do not introduce a queue, notification log, or delivery-history
database table. Handle provider errors clearly and avoid reporting
success if sending failed.

---

## 7. Cloudflare R2 Configuration

The administrator will provide Cloudflare R2 credentials in `.env`.

Use an S3-compatible SDK/client that supports Cloudflare R2. Keep R2
access on the backend; never expose secret keys to the frontend.

Expected environment configuration (use these names unless the existing
project has an established convention):

```env
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_NAME=
R2_PUBLIC_BASE_URL=
```

`R2_PUBLIC_BASE_URL` may be a custom public domain. If it is not
configured, do not invent a public URL; return the object key and
document how the file can be accessed.

Store object keys in the database where appropriate rather than coupling
records permanently to a particular public domain.

---

## 8. Environment Variables

Create `.env.example` with placeholders only. Never commit real
credentials.

At minimum, document and validate:

```env
# Application
NODE_ENV=development
PORT=3000
FRONTEND_URL=http://localhost:5173

# PostgreSQL
DATABASE_URL=

# Admin JWT
JWT_SECRET=
JWT_EXPIRES_IN=1d

# Cloudflare R2
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_NAME=
R2_PUBLIC_BASE_URL=

# Mailtrap Email Sending API
MAILTRAP_TOKEN=
MAIL_FROM_EMAIL=noreply@reelhouse.space
MAIL_FROM_NAME=Hojiakbar

# Subscription confirmation
SUBSCRIPTION_TOKEN_SECRET=
SUBSCRIPTION_TOKEN_EXPIRES_IN=24h
```

Use the actual Prisma 7.x configuration pattern. Prisma 7 has
configuration and client setup requirements that differ from older
Prisma versions. Do not copy Prisma 6 examples blindly. Check the
installed Prisma 7.x package documentation and use the correct
`prisma.config.ts`, generated client, and PostgreSQL driver adapter
setup required by that version.

Validate required environment variables at application startup. Do not
print secrets in logs.

---

## 9. NestJS Structure

Use a modular structure similar to:

```text
src/
  app.module.ts
  main.ts

  config/
    ...

  database/
    database.module.ts
    database.service.ts

  common/
    decorators/
    filters/
    guards/
    interceptors/
    pipes/

  auth/
    auth.module.ts
    auth.controller.ts
    auth.service.ts
    dto/

  admins/
    admins.module.ts
    admins.service.ts

  posts/
    posts.module.ts
    posts.controller.ts
    posts.service.ts
    dto/

  events/
    events.module.ts
    events.controller.ts
    events.service.ts
    dto/

  projects/
    projects.module.ts
    projects.controller.ts
    projects.service.ts
    dto/

  subscribers/
    subscribers.module.ts
    subscribers.controller.ts
    subscribers.service.ts
    dto/

  notifications/
    notifications.module.ts
    notifications.controller.ts
    notifications.service.ts

  uploads/
    uploads.module.ts
    uploads.controller.ts
    uploads.service.ts

  cv/
    cv.module.ts
    cv.controller.ts
    cv.service.ts
```

This is a suggested organization, not a reason to create unnecessary
abstractions. Keep modules focused and avoid circular dependencies.

---

## 10. Security and Validation Requirements

- Protect every `/admin/**` endpoint with a JWT guard, except the
  admin login endpoint.
- Never return an admin password hash.
- Hash admin passwords with bcrypt cost factor 10.
- Keep JWT and R2 secrets in environment variables.
- Validate every incoming request with DTOs.
- Use `class-validator` and `class-transformer`, including nested
  validation where needed.
- Validate UUID path parameters.
- Validate email addresses and URLs.
- Validate uploaded file type and size on the backend.
- Never trust a client-supplied notification URL; construct it from
  the resource in the database.
- Public endpoints must return only active content.
- Do not expose subscriber email addresses.
- Use secure, expiring subscription confirmation tokens and secure
  unsubscribe tokens.
- Sanitize rich-text HTML before it is rendered in a browser.
- Use appropriate HTTP status codes and a consistent error response
  format.
- Do not leak stack traces, secrets, password hashes, or internal
  provider credentials in API responses.

---

## 11. Testing Requirements --- Vitest

Use **Vitest** for all tests. Keep the project configured for Vitest
rather than switching to Jest.

Write meaningful tests for:

### Unit tests

- Admin login success and invalid credentials.
- Password hashing/verification behaviour.
- Post creation, update, deletion, and status changes.
- Event creation, update, deletion, and status changes.
- Project creation, update, deletion, and status changes.
- Public services never return inactive content.
- Description block validation and ordering.
- Subscriber creation, confirmation, duplicate handling, and
  unsubscribe.
- Notification type/resource resolution and rejection of inactive
  resources.
- Upload validation and R2 service error handling.

### Integration tests

- Admin login and JWT-protected routes.
- Unauthorized requests cannot access admin endpoints.
- Public content endpoints return active records only.
- Admin CRUD endpoints work against a test database.
- Post/event nested description creation and updates are atomic.
- Subscriber confirmation and unsubscribe flows.
- Notification endpoint validates the resource and invokes the email
  service.

Use a separate test database or another safe isolated test setup. Tests
must not modify production data or send real emails. Mock the email
provider and R2 client in tests.

Do not claim tests pass unless they have actually been run.

###
Mock the Mailtrap HTTP requests in Vitest tests.
Never send real emails during automated tests.
Test successful responses, unsuccessful HTTP responses, and network errors.

---

## 12. Expected Error Handling

Use appropriate HTTP status codes, including:

- `400 Bad Request` --- invalid DTO, invalid status
  transition/request, invalid file.
- `401 Unauthorized` --- missing or invalid admin JWT, invalid admin
  credentials.
- `403 Forbidden` --- authenticated admin lacks access (only if
  applicable; there is currently one admin).
- `404 Not Found` --- requested content or active CV does not exist.
- `409 Conflict` --- duplicate unique values such as an existing slug
  or email where appropriate.
- `413 Payload Too Large` --- uploaded file exceeds the configured
  limit.
- `500 Internal Server Error` --- unexpected server-side failure.

Use NestJS exceptions and a consistent response structure. Do not return
raw Prisma errors to clients.

---

## 13. Implementation Checklist

The backend is complete when the following are implemented and tested:

- [ ] NestJS application configured with the required stack.
- [ ] Prisma ORM 7.x configured correctly with PostgreSQL.
- [ ] Database schema, migrations, and generated Prisma client.
- [ ] Safe initial admin seed/setup.
- [ ] Admin JWT login and protected admin routes.
- [ ] Posts CRUD, descriptions, and status activation/deactivation.
- [ ] Events CRUD, descriptions, and status activation/deactivation.
- [ ] Projects CRUD and status activation/deactivation.
- [ ] Public active-only post, event, and project endpoints.
- [ ] Cloudflare R2 image upload.
- [ ] Cloudflare R2 CV PDF upload and active CV endpoint.
- [ ] Subscriber confirmation and unsubscribe flow.
- [ ] Manual notify-subscribers endpoint for POST, EVENT, and PROJECT.
- [ ] Email templates and SMTP integration.
- [ ] DTO validation and consistent error handling.
- [ ] Vitest unit and integration tests.
- [ ] `.env.example` and setup documentation.
- [ ] No secrets committed.
- [ ] No frontend implementation.
- [ ] No unrequested technology or feature expansion.

## 14. Final Instructions

Build **only the backend** described here. The frontend will be planned
separately later.

Prioritize correctness, understandable code, maintainability, and tests
over adding features. If a requirement is ambiguous, ask a focused
question instead of inventing a new feature or expanding the scope.

The result should be a backend that the developer can read, understand,
run locally, and extend later.


## 15. VSC
Use git initialize git, commit your changes but do not push to origin, I myself will create new repository and push the codebase.

## 16 Final
I have filled the .env and .env.test files I have school bucket in Cloudflare R2 and it has 3 folder images, audios, videos the file uploaded should go for correseponding one.
Database is for now local postgresql connection string Portfolio for project, Portfolio_test for testing, I want testing and main work should be in different database.
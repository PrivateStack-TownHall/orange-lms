# Orange LMS Server

Orange LMS Server is an Express API for role-based learning management. It uses
Sequelize with PostgreSQL, JWT authentication, permission-based authorization,
and Cloudinary-backed uploads.

## Product-version scope

| Version | Server delivery |
| --- | --- |
| V1 | Authentication, role-aware authorization, user/profile management, and application foundation. |
| V2 | Classes, class membership, meetings, tasks, notes, and materials. |
| V3 | Task submissions, attendance, rubrics, assessment results, criterion scores, and class history. |
| V4 | Cloudinary upload processing, certificate generation, calendar event aggregation, notifications, audit and activity records, reports, response-contract normalization, and Jest/Supertest coverage. |
| V5 | Reviewer, scoped analytics, Course Blueprint, batch generation, mentor substitutions, grading matrix, automatic reminders, and AI assistance. |

## Architecture

```txt
Routes -> Controllers -> Services -> Models -> PostgreSQL
```

| Layer | Responsibility |
| --- | --- |
| `routes/` | API endpoints, authentication, and authorization middleware. |
| `controllers/` | HTTP request and response orchestration. |
| `services/` | Role-aware business rules and data operations. |
| `models/` and `migrations/` | Sequelize mappings and versioned PostgreSQL schema. |
| `middlewares/` | Request metadata, error handling, and Cloudinary upload processing. |

## Modules

| Area | Version | Modules |
| --- | --- | --- |
| Foundation | V1 | Auth, users, profiles, mentors, mentees, role permissions, and shared middleware. |
| Learning | V2 | Classes, class users, meetings, tasks, notes, and materials. |
| Assessment | V3 | Task submissions, attendance, criteria, assessment results, submission scores, and class history. |
| Delivery and operations | V4 | Cloudinary upload middleware, certificate generation, calendar event aggregation, notifications, audit logs, user activities, reports, and API tests. |
| Academic operations | V5 | Curriculum templates, scoped assignments, grading matrix, reminders and AI drafts. |

## Local setup

```bash
npm install
npm run db:setup
npm run dev
```

Create `.env` from `.env.example` and supply your local database, JWT, and
Cloudinary values. The local PostgreSQL host is `localhost:1000`; the API keeps
using `PORT=5000` and exposes endpoints below `/api`.

Production uses `DATABASE_URL` with PostgreSQL SSL, suitable for Supabase.

## V5 automatic reminders

Apply the migration before enabling reminders. They use the existing notification
API, so no new endpoint or frontend integration is required.

| Environment variable | Default | Purpose |
| --- | --- | --- |
| `REMINDER_ENABLED` | `false` | Enable the in-process scheduler. |
| `REMINDER_INTERVAL_MINUTES` | `15` | Polling interval (1-1440 minutes). |
| `REMINDER_UTC_OFFSET_MINUTES` | `420` | Meeting wall-clock offset from UTC (WIB/UTC+7). |

Active classes receive reminders 24 hours before meetings and published task
deadlines. Deadline reminders go only to active mentees without submissions.
Pending published-task submissions older than 48 hours notify the assigned
mentor, active scoped substitute mentors, and active reviewers.
Delivery is recorded separately from notifications in the same database
transaction; repeated runs and notification deletion do not resend the same
event to the same user. Rescheduled meetings or deadlines have new event keys.

For an always-on API, enable the scheduler. For a sleeping API, configure an
external scheduled worker with the same database credentials and run
`npm run reminders:run` (set `NODE_ENV=production` for production).
The one-shot command runs independently of `REMINDER_ENABLED`.
Meeting dates are interpreted as UTC calendar dates plus local startHour;
task dueDate values are interpreted as stored timestamps.

## Environment selection

| Command | Environment files (highest priority first) |
| --- | --- |
| `npm run dev` / `npm run start:dev` | `.env.development`, `.env` |
| `npm run dev:local` | `.env.local`, `.env.development`, `.env` |
| `npm test` | `.env.test` |
| `npm start` | `.env.production` |

Environment variables supplied by the shell or hosting provider override files.
Development inherits missing keys from the existing `.env`; test and production
never fall back to development credentials. Set AI credentials in the selected
environment file or in the hosting environment. Empty values take precedence
over fallback values. Keep all actual environment files private.

Database scripts use development by default. Use `db:create:test`,
`db:migrate:test`, and `db:seed:test` for the test database;
`db:migrate:local` for local overrides or `db:migrate:prod` for production.

## V5 AI assistance

AI task and rubric drafts use the OpenAI Responses API. Set
`AI_ENABLED=true`, `AI_MODEL` to a model available in your project, and
`OPENAI_API_KEY` on the server only. It is disabled by default.

The two generation endpoints require a public topic (maximum 500 characters)
and explicit confirmation of external processing. Never include student data,
private course material or credentials. No stored LMS data is sent to the provider.
Feedback drafts and performance/recommendations use local templates and rules,
not an external model. Results are advisory and never persisted automatically.

All routes require a bearer token and resource-level authorization. See
`/api/docs` for request and response schemas. Provider calls have a 30-second
timeout, 2,000 output-token limit and per-process limits of five requests per
user and 30 total per minute. Configure provider-side spending limits as well.
Disabled/unconfigured generation returns 503, failures return 502, and rate
limits return 429. No database migration is required.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Run the API in development mode with Nodemon. |
| `npm start` | Run the production API. |
| `npm test` | Run API integration tests with Jest and Supertest. |
| `npm run test:watch` | Run Jest in watch mode during server development. |
| `npm run test:coverage` | Generate a terminal and LCOV coverage report. |
| `npm run db:create` | Create the active environment database. |
| `npm run db:migrate` | Apply pending migrations. |
| `npm run db:seed` | Load seed data. |
| `npm run db:seed:undo` | Undo the most recent seed. |
| `npm run db:setup` | Create, migrate, and seed the database. |
| `npm run db:migrate:prod` | Apply migrations with production configuration. |

## Uploads

Task, note, and material create/update endpoints accept either `fileUrl` or a
single `file` multipart field. Uploaded files go directly to Cloudinary; the
database stores only the resulting URL. The allowed extensions are JPG, JPEG,
PNG, PDF, DOC, DOCX, PPT, PPTX, and Markdown, with a 5 MB limit.

## Response contract

Every endpoint returns `{ success, message, data }`. Failed responses use
`success: false` and `data: null`; validation failures include `errors`.

## API documentation

Start the server, then open `http://localhost:5000/api/docs` for Swagger UI.
The raw OpenAPI document is available at `/api/openapi.json`. Protected
operations require a token from `/api/auth/login`; in Swagger, click
**Authorize** and enter `Bearer <access_token>`.

## Testing

The Jest/Supertest suite checks the response contract, route registration,
authorization, grading matrix, reminders, AI output validation and environment
selection without requiring a running PostgreSQL instance. Run `npm test`
or `npm run test:coverage`.

See the [server documentation index](docs/README.md) for the API contract,
RBAC matrix, business flow, and schema reference.

See also [changelog](docs/CHANGELOG.md) and [schema reference](docs/schema-reference.md).

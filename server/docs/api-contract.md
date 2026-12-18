# API Contract

> V5 reference. The response contract applies to every V1–V5 API route.

Base URL: `/api`

Registration and login are public. Current-user and logout operations require a bearer token, as do the learning and operational routes.

## Response contract

Every endpoint returns the same top-level structure.

```json
{
  "success": true,
  "message": "Request successful",
  "data": {}
}
```

Failed requests return `success: false` and `data: null`. Validation failures
also include an `errors` array. The frontend Axios client unwraps successful
`data` automatically, preserving the existing service and page APIs. This
contract was standardized in V4 and applies to V1–V5 routes.

## Interactive reference

Swagger UI is served at `/api/docs`; the raw OpenAPI 3.0 document is available
at `/api/openapi.json`. Authenticate protected operations with the JWT returned
by `/api/auth/login`, using the `Authorization: Bearer <access_token>` header.
The Swagger request schemas show both JSON URL fields and multipart upload
fields where the endpoint accepts a Cloudinary-backed file.

| Route group | Version | Primary purpose |
| --- | --- | --- |
| `/auth` | V1 | Registration, login, and current user. |
| `/users`, `/mentors`, `/mentees` | V1 | User and role-specific management. |
| `/classes` | V2 | Class CRUD, mentor assignment, enrollment, and class users. |
| `/classes/:classId/meetings`, `/meetings` | V2 | Nested and flat meeting access. |
| `/meetings/:meetingId/tasks`, `/tasks` | V2 | Task CRUD, submission, review, and submission details. |
| `/meetings/:meetingId/notes`, `/notes` | V2 | Notes CRUD. |
| `/meetings/:meetingId/materials`, `/materials` | V2 | Materials CRUD. |
| `/attendances` | V3 | Attendance records and meeting summaries. |
| `/task-criteria`, `/assessment-results`, `/submission-scores` | V3 | Assessment and rubric workflow. |
| `/history-classes` | V3 | Archiving and restoring completed classes. |
| `/history-classes/:id/certificate` | V4 | Generate and store a completion certificate. |
| `/notifications`, `/audit-logs`, `/user-activities`, `/reports` | V4 | Operational monitoring and communication. |
| `/calendar/events` | V4 | Calendar event aggregation. |
| `/reports/dashboard` | V5 | Scoped dashboard analytics and filters. |
| `/course-blueprints`, `/classes/from-blueprint` | V5 | Curriculum templates and batch generation. |
| `/classes/:id/mentor-substitutions`, `/classes/:id/assign-reviewer` | V5 | Scoped academic assignments. |
| `/classes/:id/grading-matrix` | V5 | Submission and grade overview. |
| `/ai/meetings/:id/task-draft`, `/ai/tasks/:id/rubric-draft` | V5 | Confirmed public-topic AI drafts. |
| `/ai/submissions/:id/feedback-draft`, `/ai/classes/:id/performance`, `/ai/classes/:id/recommendations` | V5 | Local feedback and learning insights. |

Automatic reminders use the existing notification endpoints. AI generation
can return 429 (rate limit), 502 (provider failure) or 503 (disabled/unconfigured).

## Upload requests

Task, note, and material create/update endpoints accept either JSON with a
`fileUrl` or `multipart/form-data` with a single `file` field. The latter is
uploaded to Cloudinary. File uploads are limited to 5 MB.

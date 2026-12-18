# Orange LMS UI V5 Summary

The frontend includes Owner, Admin, Mentor, Mentee and Reviewer role definitions. It consumes
the REST API in `../../server` and uses shared components, route guards, and API
services to keep modules consistent.

## Version ownership

| Version | Product stage | UI scope |
| --- | --- | --- |
| V1 | Core system | Authentication, role-aware dashboard layout, people management, profile, settings, and access states. |
| V2 | Learning management | Classes, meetings, tasks, notes, and materials. |
| V3 | Assessment engine | Task submission, attendance, criteria, assessment results, scores, and history classes. |
| V4 | Delivery and operations | Cloudinary upload flows, certificates, assessment completion screens, calendar, notifications, audit/activity screens, reports, contract alignment, and performance improvements. |
| V5 | Academic operations | Dashboard Analytics and Reviewer access configuration; remaining feature screens and redesign are pending. |

| Layer | Location | Purpose |
| --- | --- | --- |
| Application | `src/app/` | Router, guards, Redux store, and popup provider. |
| Features | `src/pages/` | Role-aware learning and operational pages. |
| API | `src/services/` | Axios instance, endpoints, and module services. |
| Shared UI | `src/components/` | Reusable forms, inputs, tables, feedback, navigation, and layout. |
| Shared behavior | `src/hooks/`, `src/helpers/`, `src/constants/`, `src/schemas/` | Reusable application logic. |

## Environment

| Mode | UI URL | API URL |
| --- | --- | --- |
| Development | `http://localhost:5250` | `http://localhost:5000/api` |
| Production | Configured by `VITE_FRONTEND_URL` | Configured by `VITE_API_URL` |

`DB_PORT=1000` is a backend PostgreSQL setting only. It does not change the
frontend API URL or Vite development port.

## Quality checks

```bash
npm run build
npm run lint
```

Run these checks from the UI directory before a release.

## Performance

The initial bundle is split into cacheable React, UI, and chart vendor chunks.
Dashboards load by role, while reports plus classes, meetings, tasks, notes,
materials, profile, and settings load only when their route is opened. `useMemo` and `useCallback`
are used for stable derived layout values and callbacks, not as a blanket
optimization.

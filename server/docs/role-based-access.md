# Role-Based Access Control

The V5 permission model extends the V1 authorization foundation.

| Role | Main access |
| --- | --- |
| Owner | System administration, sensitive deletion, operational data and reports. |
| Admin | User and class administration, meetings, monitoring and assessment. |
| Mentor | Assigned learning content, attendance, grading and analytics. |
| Mentee | Enrolled learning resources, submissions and personal outcomes. |
| Reviewer | Assigned-class submission review, assessment, grading matrix and own notifications. |

Primary mentors retain their Class assignment. Active substitute mentors
receive access only to the assigned Class or Meeting and within the assignment
period. Class-wide analytics and AI performance insights require class-wide
access. AI drafts require the appropriate content or review permission;
personal recommendations require active Mentee enrollment.

## Guard sequence

```text
Bearer token -> authentication -> req.user -> authorization(resource, action) -> controller -> service scope check
```

The canonical role matrix is [permission.js](../src/config/permission.js).
Service-level resource checks are required in addition to route permissions.
Frontend guards are navigation controls, not the security boundary.

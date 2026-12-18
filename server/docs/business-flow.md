# Business Flow

> V5 reference covering the cumulative academic lifecycle.

## Learning lifecycle

1. An Owner or Admin creates users and classes.
2. An Owner or Admin assigns a Mentor and enrolls Mentees through `ClassUser`.
3. An Owner or Admin creates meetings; a Mentor provides notes, materials, and tasks.
4. A Mentee accesses class resources and submits a task as a link or uploaded file.
5. A Mentor or assigned Reviewer reviews submissions and records feedback, grades and rubric scores.
6. Attendance is recorded per meeting.
7. Completed classes can be archived to `HistoryClass`.
8. An authorized user can generate a certificate; its Cloudinary URL is stored
   on the corresponding history record.

## Operational lifecycle

| Event | Supporting module |
| --- | --- |
| Learning or administrative action | Audit log and user activity tracking. |
| User-facing alert | Notification module. |
| Owner-level oversight | Reports module. |
| Upcoming Meeting, unsubmitted Task deadline or pending assessment | Reminder scheduler and Notification module. |

## V5 academic workflows

- Publish a Course Blueprint containing BlueprintMeetings, materials and tasks.
- Generate a Class with recurring Meeting dates, cloned Tasks and Materials.
- Assign a substitute Mentor for the Class or an individual Meeting without replacing the primary Mentor.
- Review submissions through the grading matrix and existing grading endpoints.
- Generate task/rubric drafts using confirmed public topics; approve and save manually. Local feedback and learning insights do not send academic data to the provider.

## Version context

The learning lifecycle was delivered in V1–V3. V4 completes its delivery
workflow with Cloudinary uploads, generated certificates, notifications, audit
records, activity tracking, and reports.

## File workflow

The client can send a direct URL or `multipart/form-data` with one `file` field.
For file uploads, Multer passes the file to Cloudinary and the returned URL is
stored as `fileUrl` or a submission URL. The server never relies on Render's
ephemeral filesystem.

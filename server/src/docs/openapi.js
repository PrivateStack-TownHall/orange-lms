const json = (schema) => ({
  content: { "application/json": { schema } },
});

const schema = (name) => ({ $ref: `#/components/schemas/${name}` });
const arrayOf = (name) => ({ type: "array", items: schema(name) });

const responseEnvelope = (description, dataSchema, dataExample) => ({
  type: "object",
  required: ["success", "message", "data"],
  properties: {
    success: { type: "boolean", example: true },
    message: { type: "string", example: description },
    data: dataSchema,
  },
  ...(dataExample === undefined ? {} : {
    example: { success: true, message: description, data: dataExample },
  }),
});

const success = (description = "Request successful", dataSchema = { type: "object", additionalProperties: true }, dataExample) => ({
  description,
  ...json(responseEnvelope(description, dataSchema, dataExample)),
});

const created = (description = "Resource created", dataSchema, dataExample) => ({
  description,
  ...json(responseEnvelope(description, dataSchema, dataExample)),
});

const errors = {
  401: { description: "Missing, malformed, or invalid bearer token", ...json({ $ref: "#/components/schemas/ErrorResponse" }) },
  403: { description: "Authenticated user does not have permission", ...json({ $ref: "#/components/schemas/ErrorResponse" }) },
  404: { description: "Resource not found", ...json({ $ref: "#/components/schemas/ErrorResponse" }) },
  422: { description: "Validation failed", ...json({ $ref: "#/components/schemas/ErrorResponse" }) },
  500: { description: "Unexpected server error", ...json({ $ref: "#/components/schemas/ErrorResponse" }) },
};

const body = (schema, contentType = "application/json") => ({
  required: true,
  content: { [contentType]: { schema: { $ref: `#/components/schemas/${schema}` } } },
});

const uploadBody = (schema) => ({
  required: true,
  content: {
    "application/json": { schema: { $ref: `#/components/schemas/${schema}` } },
    "multipart/form-data": { schema: { $ref: `#/components/schemas/${schema}` } },
  },
});

const id = (name = "id", description = "Resource identifier") => ({
  name,
  in: "path",
  required: true,
  description,
  schema: { type: "integer", minimum: 1 },
});

const protectedOperation = ({
  summary,
  description,
  requestBody,
  parameters = [],
  status = 200,
  responseSchema,
  responseExample,
  responseMessage = "Request successful",
}) => ({
  summary,
  description,
  security: [{ bearerAuth: [] }],
  parameters,
  ...(requestBody ? { requestBody } : {}),
  responses: {
    [status]: status === 201
      ? created(responseMessage, responseSchema, responseExample)
      : success(responseMessage, responseSchema, responseExample),
    ...errors,
  },
});

const publicOperation = ({ summary, description, requestBody, status = 200, responseSchema, responseExample, responseMessage = "Request successful" }) => ({
  summary,
  description,
  ...(requestBody ? { requestBody } : {}),
  responses: {
    [status]: status === 201
      ? created(responseMessage, responseSchema, responseExample)
      : success(responseMessage, responseSchema, responseExample),
    422: errors[422],
    500: errors[500],
  },
});

const crud = (requestSchema, label, itemSchema, listSchema) => ({
  get: protectedOperation({ summary: `List ${label}`, description: `Returns ${label} available to the authenticated user.`, responseSchema: listSchema ? schema(listSchema) : arrayOf(itemSchema) }),
  post: protectedOperation({ summary: `Create ${label === "task criteria" ? "task criterion" : label.slice(0, -1)}`, description: `Creates a ${label === "task criteria" ? "task criterion" : label.slice(0, -1)}.`, requestBody: body(requestSchema), status: 201, responseSchema: schema(itemSchema) }),
});

const crudById = (requestSchema, label, itemSchema = "GenericPayload", updateRequestBody = body(requestSchema)) => ({
  get: protectedOperation({ summary: `Get ${label}`, description: `Returns one ${label} by identifier.`, parameters: [id()], responseSchema: schema(itemSchema) }),
  put: protectedOperation({ summary: `Update ${label}`, description: `Updates one ${label} by identifier.`, parameters: [id()], requestBody: updateRequestBody, responseSchema: schema(itemSchema) }),
  delete: protectedOperation({ summary: `Delete ${label}`, description: `Deletes one ${label} by identifier.`, parameters: [id()], responseSchema: schema("DeleteResult"), responseExample: { deleted: true } }),
});

const paths = {
  "/": {
    get: publicOperation({ summary: "Health check", description: "Confirms that the Orange LMS API is running.", responseSchema: schema("HealthResponse"), responseExample: { server: "Orange LMS", status: "running" } }),
  },
  "/auth": {
    get: publicOperation({ summary: "Auth API check", description: "Confirms that the authentication route group is available.", responseSchema: schema("ActionResult"), responseExample: { message: "Auth API Works!!!" }, responseMessage: "Auth API Works!!!" }),
  },
  "/auth/register": {
    post: publicOperation({ summary: "Register user", description: "Creates a user account and profile.", requestBody: body("RegisterRequest"), status: 201, responseSchema: schema("User"), responseExample: { id: 7, name: "Jane Doe", email: "jane@example.com", role: "Mentee" }, responseMessage: "Register success" }),
  },
  "/auth/login": {
    post: publicOperation({ summary: "Login", description: "Validates credentials and returns an access token. Use this token as `Bearer <access_token>` for protected endpoints.", requestBody: body("LoginRequest"), responseSchema: schema("AuthToken"), responseExample: { access_token: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.demo.signature" }, responseMessage: "Login success" }),
  },
  "/auth/me": {
    get: protectedOperation({ summary: "Get current user", description: "Returns the authenticated user and profile.", responseSchema: schema("User") }),
  },
  "/auth/logout": {
    post: protectedOperation({ summary: "Logout", description: "Records a logout audit and activity event.", responseSchema: schema("ActionResult"), responseExample: null, responseMessage: "Logout success" }),
  },
  "/users": crud("UserRequest", "users", "User", "UserList"),
  "/users/{id}": crudById("UserRequest", "user", "User"),
  "/users/{id}/profile": {
    get: protectedOperation({ summary: "Get user profile", description: "Returns the profile associated with a user.", parameters: [id()], responseSchema: schema("Profile") }),
    put: protectedOperation({ summary: "Update user profile", description: "Updates profile fields for a user.", parameters: [id()], requestBody: body("ProfileRequest"), responseSchema: schema("Profile") }),
  },
  "/mentors": crud("UserRequest", "mentors", "User", "UserList"),
  "/mentors/{id}": crudById("UserRequest", "mentor", "User"),
  "/mentors/{id}/profile": {
    get: protectedOperation({ summary: "Get mentor profile", description: "Returns a mentor profile.", parameters: [id()], responseSchema: schema("Profile") }),
    put: protectedOperation({ summary: "Update mentor profile", description: "Updates a mentor profile.", parameters: [id()], requestBody: body("ProfileRequest"), responseSchema: schema("Profile") }),
  },
  "/mentees": crud("UserRequest", "mentees", "User", "UserList"),
  "/mentees/{id}": crudById("UserRequest", "mentee", "User"),
  "/mentees/{id}/profile": {
    get: protectedOperation({ summary: "Get mentee profile", description: "Returns a mentee profile.", parameters: [id()], responseSchema: schema("Profile") }),
    put: protectedOperation({ summary: "Update mentee profile", description: "Updates a mentee profile.", parameters: [id()], requestBody: body("ProfileRequest"), responseSchema: schema("Profile") }),
  },
  "/classes": crud("ClassRequest", "classes", "Class", "ClassList"),
  "/ai/meetings/{id}/task-draft": {
    post: protectedOperation({ summary: "Generate task draft", description: "Owner, Admin, scoped Mentor. Sends only the explicitly confirmed public topic to OpenAI. Does not create a task.", parameters: [id()], requestBody: body("AiPublicTopic"), responseSchema: schema("AiTaskDraft") }),
  },
  "/ai/tasks/{id}/rubric-draft": {
    post: protectedOperation({ summary: "Generate rubric draft", description: "Owner, Admin, scoped Mentor. Returns criteria totaling 100 percent; no records are saved.", parameters: [id()], requestBody: body("AiPublicTopic"), responseSchema: schema("AiRubricDraft") }),
  },
  "/ai/submissions/{id}/feedback-draft": {
    post: protectedOperation({ summary: "Draft feedback locally", description: "Owner, Admin, scoped Mentor or active assigned Reviewer. Uses recorded score locally; does not inspect files or call the external provider.", parameters: [id()], responseSchema: schema("AiFeedbackDraft") }),
  },
  "/ai/classes/{id}/performance": {
    get: protectedOperation({ summary: "Class performance insights", description: "Owner, Admin or class-wide scoped Mentor. Local metrics and rule-based recommendations.", parameters: [id()], responseSchema: schema("AiInsights") }),
  },
  "/ai/classes/{id}/recommendations": {
    get: protectedOperation({ summary: "Personal learning recommendations", description: "Active enrolled Mentee only. Local metrics for the authenticated user.", parameters: [id()], responseSchema: schema("AiInsights") }),
  },
  "/classes/from-blueprint": {
    post: protectedOperation({ summary: "Create batch from course blueprint", description: "Creates a Class batch from a published Course Blueprint, generates its Meetings on selected weekdays, and clones the blueprint Materials and Tasks. Owner and Admin only.", requestBody: body("BlueprintBatchRequest"), status: 201, responseSchema: schema("Class") }),
  },
  "/classes/{id}": crudById("ClassRequest", "class", "Class"),
  "/classes/{id}/grading-matrix": {
    get: protectedOperation({ summary: "Get class grading matrix", description: "Returns one row per enrolled mentee with task columns ordered by Meeting number. Owner, Admin, assigned Mentor and active Reviewer only; meeting-specific substitute mentors see only assigned meetings. Latest submission by ID is used; draft and missing grades return null. Existing assessment endpoints handle grading.", parameters: [id()], responseSchema: schema("GradingMatrix") }),
  },
  "/classes/{id}/enrollMentee": {
    post: protectedOperation({ summary: "Enroll one mentee", description: "Enrolls one mentee in a class.", parameters: [id()], requestBody: body("EnrollmentRequest") }),
  },
  "/classes/{id}/enrollMentees": {
    post: protectedOperation({ summary: "Enroll mentees in bulk", description: "Enrolls multiple mentees in a class.", parameters: [id()], requestBody: body("BulkEnrollmentRequest") }),
  },
  "/classes/{classId}/mentees/{userId}": {
    delete: protectedOperation({ summary: "Remove mentee", description: "Removes an enrolled mentee from a class.", parameters: [id("classId", "Class identifier"), id("userId", "Mentee user identifier")] }),
  },
  "/classes/{id}/assign-mentor": {
    post: protectedOperation({ summary: "Assign mentor", description: "Assigns the class mentor.", parameters: [id()], requestBody: body("MentorAssignmentRequest") }),
  },
  "/classes/{id}/assign-reviewer": {
    post: protectedOperation({ summary: "Assign reviewer", description: "Assigns a Reviewer user to assess submissions for one class. Owner and Admin only.", parameters: [id()], requestBody: body("ReviewerAssignmentRequest"), status: 201, responseSchema: schema("ClassUser") }),
  },
  "/classes/{id}/mentor-substitutions": {
    get: protectedOperation({ summary: "List mentor substitutions", description: "Returns the substitute-mentor assignment history for one class. Owner, Admin, the primary mentor, and an assigned substitute mentor may read it.", parameters: [id()], responseSchema: arrayOf("MentorSubstitution") }),
    post: protectedOperation({ summary: "Assign substitute mentor", description: "Assigns an active Mentor as a substitute without changing Class.MentorId. Omit MeetingId for class-wide access; provide MeetingId to limit access to one meeting. Owner and Admin only.", parameters: [id()], requestBody: body("MentorSubstitutionRequest"), status: 201, responseSchema: schema("MentorSubstitution") }),
  },
  "/classes/{id}/mentor-substitutions/{assignmentId}": {
    put: protectedOperation({ summary: "Update substitute mentor assignment", description: "Updates the reason, active period, or status of a substitute-mentor assignment. Class, meeting, and substitute mentor cannot be changed after creation. Owner and Admin only.", parameters: [id(), id("assignmentId", "Mentor substitution assignment identifier")], requestBody: body("MentorSubstitutionUpdateRequest"), responseSchema: schema("MentorSubstitution") }),
    delete: protectedOperation({ summary: "Cancel substitute mentor assignment", description: "Cancels an active substitute-mentor assignment without deleting its audit history. Owner and Admin only.", parameters: [id(), id("assignmentId", "Mentor substitution assignment identifier")], responseSchema: schema("MentorSubstitution") }),
  },
  "/classes/{classId}/reviewers/{userId}": {
    delete: protectedOperation({ summary: "Remove reviewer", description: "Removes a Reviewer's class-scoped assessment access. Owner and Admin only.", parameters: [id("classId", "Class identifier"), id("userId", "Reviewer user identifier")], responseSchema: schema("ActionResult"), responseExample: { message: "Reviewer removed successfully" } }),
  },
  "/classes/{id}/users": {
    get: protectedOperation({ summary: "List class users", description: "Returns users enrolled or assigned to a class.", parameters: [id()] }),
  },
  "/classes/{id}/mentees": {
    get: protectedOperation({ summary: "List class mentees", description: "Returns mentees enrolled in a class.", parameters: [id()] }),
  },
  "/classes/{id}/mentor": {
    get: protectedOperation({ summary: "Get class mentor", description: "Returns the mentor assigned to a class.", parameters: [id()] }),
  },
  "/classes/{id}/reviewers": {
    get: protectedOperation({ summary: "List class reviewers", description: "Returns Reviewer assignments for a class. A Reviewer can only access classes assigned to them.", parameters: [id()], responseSchema: arrayOf("ClassUser") }),
  },
  "/course-blueprints": {
    get: protectedOperation({ summary: "List course blueprints", description: "Returns reusable curriculum templates. Owner, Admin, and Mentor may read; only Owner and Admin can manage templates.", responseSchema: arrayOf("CourseBlueprint") }),
    post: protectedOperation({ summary: "Create course blueprint", description: "Creates a reusable course curriculum without any batch schedule, mentor, or enrolment.", requestBody: body("CourseBlueprintRequest"), status: 201, responseSchema: schema("CourseBlueprint") }),
  },
  "/course-blueprints/{id}": crudById("CourseBlueprintRequest", "course blueprint", "CourseBlueprint"),
  "/course-blueprints/{id}/meetings": {
    post: protectedOperation({ summary: "Add blueprint meeting", description: "Adds an ordered meeting template. Sequence is assigned automatically when omitted.", parameters: [id()], requestBody: body("BlueprintMeetingRequest"), status: 201, responseSchema: schema("BlueprintMeeting") }),
  },
  "/course-blueprints/meetings/{meetingId}": {
    put: protectedOperation({ summary: "Update blueprint meeting", description: "Updates a reusable meeting template.", parameters: [id("meetingId", "Blueprint meeting identifier")], requestBody: body("BlueprintMeetingRequest"), responseSchema: schema("BlueprintMeeting") }),
    delete: protectedOperation({ summary: "Delete blueprint meeting", description: "Deletes a meeting and its template materials and tasks.", parameters: [id("meetingId", "Blueprint meeting identifier")], responseSchema: schema("ActionResult") }),
  },
  "/course-blueprints/meetings/{meetingId}/materials": {
    post: protectedOperation({ summary: "Add blueprint material", description: "Adds a reusable material template to a meeting.", parameters: [id("meetingId", "Blueprint meeting identifier")], requestBody: body("BlueprintMaterialRequest"), status: 201, responseSchema: schema("BlueprintMaterial") }),
  },
  "/course-blueprints/materials/{materialId}": {
    put: protectedOperation({ summary: "Update blueprint material", description: "Updates a reusable material template.", parameters: [id("materialId", "Blueprint material identifier")], requestBody: body("BlueprintMaterialRequest"), responseSchema: schema("BlueprintMaterial") }),
    delete: protectedOperation({ summary: "Delete blueprint material", description: "Deletes a reusable material template.", parameters: [id("materialId", "Blueprint material identifier")], responseSchema: schema("ActionResult") }),
  },
  "/course-blueprints/meetings/{meetingId}/tasks": {
    post: protectedOperation({ summary: "Add blueprint task", description: "Adds a reusable task template with its due-date offset from a generated meeting.", parameters: [id("meetingId", "Blueprint meeting identifier")], requestBody: body("BlueprintTaskRequest"), status: 201, responseSchema: schema("BlueprintTask") }),
  },
  "/course-blueprints/tasks/{taskId}": {
    put: protectedOperation({ summary: "Update blueprint task", description: "Updates a reusable task template.", parameters: [id("taskId", "Blueprint task identifier")], requestBody: body("BlueprintTaskRequest"), responseSchema: schema("BlueprintTask") }),
    delete: protectedOperation({ summary: "Delete blueprint task", description: "Deletes a reusable task template.", parameters: [id("taskId", "Blueprint task identifier")], responseSchema: schema("ActionResult") }),
  },
  "/classes/{classId}/meetings": {
    get: protectedOperation({ summary: "List class meetings", description: "Returns meetings for one class.", parameters: [id("classId", "Class identifier")] }),
    post: protectedOperation({ summary: "Create class meeting", description: "Creates a meeting inside a class.", parameters: [id("classId", "Class identifier")], requestBody: body("MeetingRequest"), status: 201 }),
  },
  "/meetings": {
    get: protectedOperation({ summary: "List meetings", description: "Returns meetings using the flat meeting route." }),
    post: protectedOperation({ summary: "Create meeting", description: "Creates a meeting through the flat route.", requestBody: body("MeetingRequest"), status: 201 }),
  },
  "/meetings/all": {
    get: protectedOperation({ summary: "List all meetings", description: "Returns all meetings visible to the authenticated user." }),
  },
  "/meetings/{id}": crudById("MeetingRequest", "meeting", "Meeting"),
  "/meetings/{meetingId}/tasks": {
    get: protectedOperation({ summary: "List meeting tasks", description: "Returns tasks for one meeting.", parameters: [id("meetingId", "Meeting identifier")] }),
    post: protectedOperation({ summary: "Create task", description: "Creates a task; use JSON for a URL or multipart form data with optional `file`.", parameters: [id("meetingId", "Meeting identifier")], requestBody: uploadBody("TaskRequest") , status: 201 }),
  },
  "/tasks": {
    get: protectedOperation({ summary: "List tasks", description: "Returns tasks through the flat route." }),
    post: protectedOperation({ summary: "Create task", description: "Creates a task through the flat route.", requestBody: uploadBody("TaskRequest"), status: 201 }),
  },
  "/tasks/all": {
    get: protectedOperation({ summary: "List all tasks", description: "Returns all tasks visible to the authenticated user." }),
  },
  "/tasks/{id}": crudById("TaskRequest", "task", "Task", uploadBody("TaskRequest")),
  "/tasks/{id}/submit": {
    post: protectedOperation({ summary: "Submit task", description: "Creates a mentee submission for a task.", parameters: [id()], requestBody: body("TaskSubmissionRequest"), status: 201, responseSchema: schema("TaskSubmission") }),
  },
  "/tasks/{id}/submissions": {
    get: protectedOperation({ summary: "List task submissions", description: "Returns submissions for one task.", parameters: [id()], responseSchema: arrayOf("TaskSubmission") }),
  },
  "/tasks/submissions/{submissionId}": {
    get: protectedOperation({ summary: "Get submission", description: "Returns one task submission.", parameters: [id("submissionId", "Submission identifier")], responseSchema: schema("TaskSubmission") }),
    put: protectedOperation({ summary: "Update submission", description: "Updates the authenticated mentee's submission.", parameters: [id("submissionId", "Submission identifier")], requestBody: body("TaskSubmissionRequest"), responseSchema: schema("TaskSubmission") }),
  },
  "/tasks/submissions/{submissionId}/review": {
    put: protectedOperation({ summary: "Review submission", description: "Adds mentor review data to a task submission.", parameters: [id("submissionId", "Submission identifier")], requestBody: body("SubmissionReviewRequest"), responseSchema: schema("TaskSubmission") }),
  },
};

const addResourceRoutes = (resource, schema, label) => {
  paths[`/meetings/{meetingId}/${resource}`] = {
    get: protectedOperation({ summary: `List meeting ${label}`, description: `Returns ${label} for one meeting.`, parameters: [id("meetingId", "Meeting identifier")] }),
    post: protectedOperation({ summary: `Create ${label.slice(0, -1)}`, description: `Creates ${label.slice(0, -1)} with a URL or multipart file.`, parameters: [id("meetingId", "Meeting identifier")], requestBody: uploadBody(schema), status: 201 }),
  };
  paths[`/${resource}`] = {
    get: protectedOperation({ summary: `List ${label}`, description: `Returns ${label} through the flat route.` }),
    post: protectedOperation({ summary: `Create ${label.slice(0, -1)}`, description: `Creates ${label.slice(0, -1)} through the flat route.`, requestBody: uploadBody(schema), status: 201 }),
  };
  paths[`/${resource}/all`] = {
    get: protectedOperation({ summary: `List all ${label}`, description: `Returns all ${label} visible to the authenticated user.` }),
  };
  paths[`/${resource}/{id}`] = crudById(schema, label.slice(0, -1), "Resource", uploadBody(schema));
};

addResourceRoutes("notes", "ResourceRequest", "notes");
addResourceRoutes("materials", "ResourceRequest", "materials");

Object.assign(paths, {
  "/attendances": {
    get: protectedOperation({ summary: "List attendance", description: "Returns attendance records visible to the authenticated user.", responseSchema: arrayOf("Attendance") }),
    post: protectedOperation({ summary: "Mark attendance", description: "Creates or records attendance; optional evidence is uploaded as multipart `evidence`.", requestBody: uploadBody("AttendanceRequest"), status: 201, responseSchema: schema("Attendance") }),
  },
  "/attendances/meeting/{meetingId}": {
    get: protectedOperation({ summary: "Get meeting attendance", description: "Returns attendance records for one meeting.", parameters: [id("meetingId", "Meeting identifier")] }),
  },
  "/attendances/meeting/{meetingId}/summary": {
    get: protectedOperation({ summary: "Get attendance summary", description: "Returns attendance totals for one meeting.", parameters: [id("meetingId", "Meeting identifier")] }),
  },
  "/attendances/user/{userId}": {
    get: protectedOperation({ summary: "Get user attendance", description: "Returns attendance records for one user.", parameters: [id("userId", "User identifier")] }),
  },
  "/attendances/{id}": crudById("AttendanceRequest", "attendance", "Attendance", uploadBody("AttendanceRequest")),
  "/task-criteria": crud("TaskCriteriaRequest", "task criteria", "TaskCriteria", "TaskCriteriaList"),
  "/task-criteria/{id}": crudById("TaskCriteriaRequest", "task criterion", "TaskCriteria"),
  "/task-criteria/tasks/{taskId}": {
    get: protectedOperation({ summary: "List task criteria", description: "Returns criteria for one task.", parameters: [id("taskId", "Task identifier")] }),
  },
  "/task-criteria/tasks/{taskId}/summary": {
    get: protectedOperation({ summary: "Get task-criteria summary", description: "Returns criterion totals for one task.", parameters: [id("taskId", "Task identifier")] }),
  },
  "/assessment-results": crud("AssessmentResultRequest", "assessment results", "AssessmentResult", "AssessmentResultList"),
  "/assessment-results/{id}": crudById("AssessmentResultRequest", "assessment result", "AssessmentResult"),
  "/assessment-results/submission/{submissionId}": {
    get: protectedOperation({ summary: "Get assessment by submission", description: "Returns the assessment result for one submission.", parameters: [id("submissionId", "Submission identifier")] }),
  },
  "/submission-scores": {
    post: protectedOperation({ summary: "Create submission score", description: "Creates a score for one assessment criterion.", requestBody: body("SubmissionScoreRequest"), status: 201 }),
  },
  "/submission-scores/{id}": crudById("SubmissionScoreRequest", "submission score", "SubmissionScore"),
  "/submission-scores/assessment/{assessmentResultId}": {
    get: protectedOperation({ summary: "List assessment scores", description: "Returns criterion scores for one assessment result.", parameters: [id("assessmentResultId", "Assessment result identifier")] }),
  },
  "/history-classes": {
    get: protectedOperation({ summary: "List class history", description: "Returns archived participant history records.", responseSchema: schema("HistoryClassList") }),
  },
  "/history-classes/summary": {
    get: protectedOperation({ summary: "Get class-history summary", description: "Returns counts by class-history status.", responseSchema: schema("HistorySummary") }),
  },
  "/history-classes/{id}": {
    get: protectedOperation({ summary: "Get history record", description: "Returns one class-history record.", parameters: [id()], responseSchema: schema("HistoryClass") }),
    delete: protectedOperation({ summary: "Delete history record", description: "Deletes one class-history record; Owner only.", parameters: [id()] }),
  },
  "/history-classes/archive/{classId}": {
    post: protectedOperation({ summary: "Archive class", description: "Creates history records for class participants and archives the class.", parameters: [id("classId", "Class identifier")] }),
  },
  "/history-classes/restore/{id}": {
    put: protectedOperation({ summary: "Restore class", description: "Restores the source class and removes its history records.", parameters: [id()] }),
  },
  "/history-classes/{id}/certificate": {
    post: protectedOperation({ summary: "Generate certificate", description: "Generates and stores a PDF certificate for a completed history record.", parameters: [id()], responseSchema: schema("CertificateResult") }),
  },
  "/notifications": {
    get: protectedOperation({ summary: "List notifications", description: "Returns notifications for the authenticated user, including automatic meeting, task deadline, and pending assessment reminders. All roles, including Reviewer, can access only their own notifications.", responseSchema: schema("NotificationPage") }),
  },
  "/notifications/summary": {
    get: protectedOperation({ summary: "Get notification summary", description: "Returns unread and total notification counts.", responseSchema: schema("NotificationSummary") }),
  },
  "/notifications/mark-all-read": {
    put: protectedOperation({ summary: "Mark all notifications as read", description: "Marks every notification for the current user as read." }),
  },
  "/notifications/{id}/read": {
    put: protectedOperation({ summary: "Mark notification as read", description: "Marks one notification as read.", parameters: [id()] }),
  },
  "/notifications/read": {
    delete: protectedOperation({ summary: "Delete read notifications", description: "Deletes all read notifications for the current user." }),
  },
  "/notifications/bulk": {
    delete: protectedOperation({ summary: "Delete notifications in bulk", description: "Deletes selected notifications for the current user.", requestBody: body("NotificationBulkDeleteRequest") }),
  },
  "/notifications/{id}": {
    delete: protectedOperation({ summary: "Delete notification", description: "Deletes one notification for the current user.", parameters: [id()] }),
  },
  "/audit-logs": {
    get: protectedOperation({ summary: "List audit logs", description: "Returns audit logs for Owner and Admin users." }),
  },
  "/audit-logs/overview": {
    get: protectedOperation({ summary: "Get audit overview", description: "Returns audit-log summary data." }),
  },
  "/user-activities": {
    get: protectedOperation({ summary: "List user activities", description: "Returns user activity records for Owner and Admin users." }),
  },
  "/user-activities/overview": {
    get: protectedOperation({ summary: "Get user-activity overview", description: "Returns user-activity summary data." }),
  },
  "/reports/dashboard": {
    get: protectedOperation({
      summary: "Get analytics dashboard",
      description: "Returns organization-wide analytics for Owner and Admin. Mentor responses are restricted to classes assigned to the authenticated mentor, regardless of the MentorId query parameter.",
      parameters: [
        { name: "ClassId", in: "query", description: "Limit analytics to one class.", schema: { type: "integer", minimum: 1 } },
        { name: "MentorId", in: "query", description: "Limit organization analytics to one mentor. Ignored for Mentor callers.", schema: { type: "integer", minimum: 1 } },
        { name: "status", in: "query", description: "Class status filter. Use All or omit for every status.", schema: { type: "string", example: "Active" } },
        { name: "startDate", in: "query", description: "Inclusive ISO-8601 date or datetime filter.", schema: { type: "string", format: "date-time", example: "2026-01-01" } },
        { name: "endDate", in: "query", description: "Inclusive ISO-8601 date or datetime filter. Must not precede startDate.", schema: { type: "string", format: "date-time", example: "2026-01-31" } },
      ],
      responseSchema: schema("ReportDashboard"),
    }),
  },
  "/calendar/events": {
    get: protectedOperation({
      summary: "List calendar events",
      description: "Aggregates visible meetings and task deadlines. Query parameters narrow the date range or class.",
      responseSchema: arrayOf("CalendarEvent"),
      parameters: [
        { name: "start", in: "query", schema: { type: "string", format: "date-time" }, description: "Inclusive start date." },
        { name: "end", in: "query", schema: { type: "string", format: "date-time" }, description: "Inclusive end date." },
        { name: "classId", in: "query", schema: { type: "integer" }, description: "Optional class identifier." },
      ],
    }),
  },
});

const tagForPath = (path) => {
  if (path.startsWith("/ai/")) return "AI Assistance";
  if (path === "/" || path.startsWith("/auth")) return "Authentication";
  if (path.startsWith("/users") || path.startsWith("/mentors") || path.startsWith("/mentees")) return "Users";
  if (path.startsWith("/classes")) return "Classes";
  if (path.startsWith("/meetings") || path.startsWith("/tasks") || path.startsWith("/notes") || path.startsWith("/materials") || path.startsWith("/calendar")) return "Learning";
  if (path.startsWith("/attendances") || path.startsWith("/task-criteria") || path.startsWith("/assessment-results") || path.startsWith("/submission-scores") || path.startsWith("/history-classes")) return "Assessment";
  return "Operations";
};

Object.entries(paths).forEach(([path, pathItem]) => {
  Object.values(pathItem).forEach((operation) => {
    operation.tags = [tagForPath(path)];
    if (path.endsWith("/task-draft") || path.endsWith("/rubric-draft")) {
      Object.assign(operation.responses, {
        429: { description: "AI request limit exceeded", ...json(schema("ErrorResponse")) },
        502: { description: "AI provider failed or returned invalid output", ...json(schema("ErrorResponse")) },
        503: { description: "AI provider disabled or not configured", ...json(schema("ErrorResponse")) },
      });
    }
  });
});

module.exports = {
  openapi: "3.0.3",
  info: {
    title: "Orange LMS API",
    version: "4.0.0",
    description: "Orange LMS V4 API. Successful responses use `{ success, message, data }`; errors use `{ success: false, message, data: null }`.",
  },
  servers: [{ url: "/api", description: "Current API server" }],
  tags: [
    { name: "Authentication" }, { name: "Users" }, { name: "Classes" },
    { name: "Learning" }, { name: "Assessment" }, { name: "Operations" },
    { name: "AI Assistance" },
  ],
  paths,
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT", description: "Send `Authorization: Bearer <access_token>` after login." },
    },
    schemas: {
      SuccessResponse: { type: "object", required: ["success", "message", "data"], properties: { success: { type: "boolean", example: true }, message: { type: "string", example: "Request successful" }, data: { nullable: true, description: "Endpoint payload." } } },
      ErrorResponse: { type: "object", required: ["success", "message", "data"], properties: { success: { type: "boolean", example: false }, message: { type: "string", example: "Unauthorized" }, data: { nullable: true, example: null }, errors: { type: "array", items: { type: "string" } } } },
      GenericPayload: { type: "object", additionalProperties: true, description: "Operation-specific payload. See the endpoint description and example." },
      ActionResult: { type: "object", properties: { message: { type: "string", example: "Operation completed" } } },
      DeleteResult: { type: "object", properties: { deleted: { type: "boolean", example: true } } },
      HealthResponse: { type: "object", properties: { server: { type: "string", example: "Orange LMS" }, status: { type: "string", example: "running" } } },
      AuthToken: { type: "object", required: ["access_token"], properties: { access_token: { type: "string", description: "JWT access token. Send it as a bearer token.", example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.demo.signature" } } },
      Profile: { type: "object", properties: { id: { type: "integer", example: 7 }, UserId: { type: "integer", example: 7 }, phone: { type: "string", example: "+628123456789" }, address: { type: "string", example: "Jakarta" }, city: { type: "string", example: "Jakarta" }, country: { type: "string", example: "Indonesia" }, background: { type: "string", example: "Frontend developer" } } },
      User: { type: "object", properties: { id: { type: "integer", example: 7 }, name: { type: "string", example: "Jane Doe" }, email: { type: "string", format: "email", example: "jane@example.com" }, role: { type: "string", example: "Mentee" }, avatarUrl: { type: "string", nullable: true }, isActive: { type: "boolean", example: true }, profile: { $ref: "#/components/schemas/Profile" } } },
      UserList: { type: "array", items: { $ref: "#/components/schemas/User" } },
      ClassUser: { type: "object", properties: { id: { type: "integer" }, ClassId: { type: "integer" }, UserId: { type: "integer" }, roleInClass: { type: "string", enum: ["Mentee", "Mentor", "Reviewer"], example: "Reviewer" }, progressPercentage: { type: "number", example: 75 }, status: { type: "string", example: "Active" }, joinedAt: { type: "string", format: "date-time" } } },
      MentorSubstitution: { type: "object", required: ["id", "ClassId", "MentorId", "assignedBy", "startAt", "status"], properties: { id: { type: "integer", example: 42 }, ClassId: { type: "integer", example: 12 }, MeetingId: { type: "integer", nullable: true, example: 20, description: "Null means this assignment applies to every meeting in the class." }, MentorId: { type: "integer", example: 7 }, assignedBy: { type: "integer", example: 2 }, reason: { type: "string", nullable: true, example: "Primary mentor is unavailable for the final presentation." }, startAt: { type: "string", format: "date-time", example: "2026-11-16T12:00:00.000Z" }, endAt: { type: "string", format: "date-time", nullable: true, example: "2026-11-16T15:00:00.000Z" }, status: { type: "string", enum: ["Active", "Ended", "Cancelled"], example: "Active" }, mentor: { $ref: "#/components/schemas/User" }, meeting: { $ref: "#/components/schemas/Meeting" }, assigner: { $ref: "#/components/schemas/User" } } },
      Class: { type: "object", properties: { id: { type: "integer", example: 12 }, code: { type: "string", example: "FS-2026-01" }, name: { type: "string", example: "Full Stack Web Development" }, description: { type: "string" }, category: { type: "string" }, level: { type: "string" }, MentorId: { type: "integer" }, startDate: { type: "string", format: "date-time" }, endDate: { type: "string", format: "date-time" }, status: { type: "string", example: "Active" } } },
      ClassList: { type: "array", items: { $ref: "#/components/schemas/Class" } },
      GradingMatrix: {
        type: "object",
        properties: {
          class: { type: "object", properties: { id: { type: "integer", example: 12 }, name: { type: "string", example: "Web Development" }, code: { type: "string", example: "WEB-12" } } },
          meetings: { type: "array", items: { type: "object", properties: { id: { type: "integer" }, meetingNumber: { type: "integer" }, name: { type: "string" } } } },
          tasks: { type: "array", items: { type: "object", properties: { id: { type: "integer" }, MeetingId: { type: "integer" }, name: { type: "string" }, dueDate: { type: "string", format: "date-time", nullable: true }, maxScore: { type: "number" }, status: { type: "string" } } } },
          rows: { type: "array", items: {
            type: "object",
            properties: {
              mentee: { type: "object", properties: { id: { type: "integer" }, name: { type: "string" }, email: { type: "string", format: "email" } } },
              submittedCount: { type: "integer", example: 2 },
              gradedCount: { type: "integer", example: 1 },
              cells: { type: "array", items: schema("GradingMatrixCell") },
            },
          } },
        },
      },
      GradingMatrixCell: { type: "object", properties: {
        TaskId: { type: "integer", example: 31 },
        TaskSubmissionId: { type: "integer", nullable: true, example: 50 },
        AssessmentResultId: { type: "integer", nullable: true, example: 60 },
        status: { type: "string", example: "Graded", description: "Submission status or Not Submitted." },
        score: { type: "number", nullable: true, example: 85 },
        submittedAt: { type: "string", format: "date-time", nullable: true },
      } },
      AiPublicTopic: { type: "object", required: ["topic", "confirmExternalProcessing"], properties: { topic: { type: "string", maxLength: 500, example: "Semantic HTML", description: "Public, non-sensitive topic only. Do not include student or confidential data." }, confirmExternalProcessing: { type: "boolean", enum: [true], example: true } } },
      AiTaskDraft: { type: "object", properties: { requiresApproval: { type: "boolean", example: true }, name: { type: "string" }, description: { type: "string" } } },
      AiRubricDraft: { type: "object", properties: { requiresApproval: { type: "boolean", example: true }, criteria: { type: "array", items: { type: "object", properties: { title: { type: "string" }, description: { type: "string" }, percentage: { type: "integer", minimum: 1, maximum: 100 }, order: { type: "integer" } } } } } },
      AiFeedbackDraft: { type: "object", properties: { requiresApproval: { type: "boolean", example: true }, feedback: { type: "string" }, source: { type: "string", example: "local-template" } } },
      AiInsights: { type: "object", properties: { source: { type: "string", example: "local-analysis" }, metrics: { type: "object", properties: { attendance: { type: "number", nullable: true }, taskCompletion: { type: "number", nullable: true }, averageScore: { type: "number", nullable: true }, gradedCount: { type: "integer" } } }, recommendations: { type: "array", items: { type: "string" } } } },
      CourseBlueprint: { type: "object", properties: { id: { type: "integer", example: 4 }, code: { type: "string", example: "FS-WEB-FOUNDATIONS" }, name: { type: "string", example: "Full Stack Web Foundations" }, description: { type: "string" }, category: { type: "string" }, level: { type: "string" }, totalMeetings: { type: "integer", example: 16 }, durationWeeks: { type: "integer", example: 8 }, status: { type: "string", enum: ["Draft", "Published", "Archived"] }, meetings: { type: "array", items: { $ref: "#/components/schemas/BlueprintMeeting" } } } },
      BlueprintMeeting: { type: "object", properties: { id: { type: "integer" }, CourseBlueprintId: { type: "integer" }, sequence: { type: "integer", example: 1 }, title: { type: "string", example: "HTML Foundations" }, description: { type: "string" }, learningObjectives: { type: "string" }, durationMinutes: { type: "integer", example: 120 }, materials: { type: "array", items: { $ref: "#/components/schemas/BlueprintMaterial" } }, tasks: { type: "array", items: { $ref: "#/components/schemas/BlueprintTask" } } } },
      BlueprintMaterial: { type: "object", properties: { id: { type: "integer" }, BlueprintMeetingId: { type: "integer" }, name: { type: "string" }, description: { type: "string" }, type: { type: "string", example: "Slide" }, fileUrl: { type: "string", format: "uri" }, sortOrder: { type: "integer" } } },
      BlueprintTask: { type: "object", properties: { id: { type: "integer" }, BlueprintMeetingId: { type: "integer" }, name: { type: "string" }, description: { type: "string" }, dueOffsetDays: { type: "integer", example: 2 }, maxScore: { type: "integer", example: 100 }, status: { type: "string", example: "Open" }, fileUrl: { type: "string", format: "uri" }, sortOrder: { type: "integer" } } },
      Meeting: { type: "object", properties: { id: { type: "integer", example: 20 }, ClassId: { type: "integer", example: 12 }, meetingNumber: { type: "integer", example: 1 }, name: { type: "string", example: "Introduction" }, description: { type: "string" }, meetingDate: { type: "string", format: "date-time" }, startHour: { type: "string", example: "19:00:00" }, finishHour: { type: "string", example: "21:00:00" } } },
      Task: { type: "object", properties: { id: { type: "integer", example: 31 }, ClassId: { type: "integer" }, MeetingId: { type: "integer" }, name: { type: "string", example: "Build a landing page" }, description: { type: "string" }, dueDate: { type: "string", format: "date-time" }, maxScore: { type: "number", example: 100 }, status: { type: "string", example: "Open" }, fileUrl: { type: "string", format: "uri", nullable: true } } },
      Resource: { type: "object", properties: { id: { type: "integer" }, ClassId: { type: "integer" }, MeetingId: { type: "integer" }, name: { type: "string" }, description: { type: "string" }, fileUrl: { type: "string", format: "uri", nullable: true } } },
      Attendance: { type: "object", properties: { id: { type: "integer" }, MeetingId: { type: "integer" }, UserId: { type: "integer" }, status: { type: "string", example: "Present" }, checkedBy: { type: "integer" }, checkInAt: { type: "string", format: "date-time" }, notes: { type: "string", nullable: true }, evidenceUrl: { type: "string", format: "uri", nullable: true } } },
      TaskCriteria: { type: "object", properties: { id: { type: "integer" }, TaskId: { type: "integer" }, name: { type: "string", example: "Code quality" }, description: { type: "string" }, maxScore: { type: "number", example: 30 } } },
      TaskCriteriaList: { type: "array", items: { $ref: "#/components/schemas/TaskCriteria" } },
      AssessmentResult: { type: "object", properties: { id: { type: "integer" }, TaskSubmissionId: { type: "integer" }, finalScore: { type: "number", example: 88 }, feedback: { type: "string" }, gradedBy: { type: "integer" }, gradedAt: { type: "string", format: "date-time" }, status: { type: "string", example: "Published" } } },
      AssessmentResultList: { type: "array", items: { $ref: "#/components/schemas/AssessmentResult" } },
      SubmissionScore: { type: "object", properties: { id: { type: "integer" }, AssessmentResultId: { type: "integer" }, TaskCriteriaId: { type: "integer" }, score: { type: "number", example: 25 }, feedback: { type: "string" } } },
      TaskSubmission: { type: "object", properties: { id: { type: "integer" }, TaskId: { type: "integer" }, UserId: { type: "integer" }, submissionUrl: { type: "string", format: "uri", nullable: true }, submissionFileUrl: { type: "string", format: "uri", nullable: true }, submittedNote: { type: "string", nullable: true }, status: { type: "string", example: "Submitted" }, submittedAt: { type: "string", format: "date-time" }, score: { type: "number", nullable: true }, feedback: { type: "string", nullable: true } } },
      HistoryClass: { type: "object", properties: { id: { type: "integer" }, ClassId: { type: "integer" }, UserId: { type: "integer" }, roleInClass: { type: "string" }, status: { type: "string", example: "Completed" }, finalScore: { type: "number", example: 88 }, attendancePercentage: { type: "number", example: 92.5 }, completedAt: { type: "string", format: "date-time" }, certificateUrl: { type: "string", format: "uri", nullable: true } } },
      HistoryClassList: { type: "array", items: { $ref: "#/components/schemas/HistoryClass" } },
      HistorySummary: { type: "object", properties: { total: { type: "integer" }, completed: { type: "integer" }, failed: { type: "integer" }, dropped: { type: "integer" }, archived: { type: "integer" } } },
      CertificateResult: { type: "object", properties: { certificateId: { type: "string", example: "OK-2026-012-0007" }, certificateUrl: { type: "string", format: "uri" }, generated: { type: "boolean" } } },
      Notification: { type: "object", properties: { id: { type: "integer" }, UserId: { type: "integer" }, ClassId: { type: "integer", nullable: true }, type: { type: "string", example: "Certificate" }, title: { type: "string" }, message: { type: "string" }, isRead: { type: "boolean", example: false }, relatedType: { type: "string", nullable: true }, relatedId: { type: "integer", nullable: true }, createdAt: { type: "string", format: "date-time" } } },
      NotificationPage: { type: "object", properties: { data: { type: "array", items: { $ref: "#/components/schemas/Notification" } }, pagination: { type: "object", properties: { total: { type: "integer" }, page: { type: "integer" }, limit: { type: "integer" }, totalPages: { type: "integer" } } } } },
      NotificationSummary: { type: "object", properties: { total: { type: "integer" }, unread: { type: "integer" }, read: { type: "integer" }, byType: { type: "object", additionalProperties: { type: "integer" } } } },
      CalendarEvent: { type: "object", properties: { id: { type: "string", example: "meeting-20" }, resourceId: { type: "integer" }, type: { type: "string", enum: ["Meeting", "Task"] }, title: { type: "string" }, date: { type: "string", format: "date-time" }, ClassId: { type: "integer" }, className: { type: "string" }, classCode: { type: "string" }, detailUrl: { type: "string", example: "/meetings/20" } } },
      ReportDashboard: {
        type: "object",
        required: ["filters", "scope", "stats", "classPerformance", "attendanceOverview", "taskStatistics", "assessmentOverview"],
        properties: {
          filters: { type: "object", properties: { startDate: { type: "string", format: "date-time", nullable: true }, endDate: { type: "string", format: "date-time", nullable: true }, ClassId: { type: "integer", nullable: true }, MentorId: { type: "integer", nullable: true }, status: { type: "string", example: "Active" } } },
          scope: { type: "string", enum: ["Organization", "Mentor"], description: "Scope applied by the authenticated role." },
          stats: { type: "object", properties: { totalUsers: { type: "integer" }, activeClasses: { type: "integer" }, totalMeetings: { type: "integer" }, taskCompletionRate: { type: "number" }, avgAttendance: { type: "number" }, avgAssessmentScore: { type: "number" }, activeMentors: { type: "integer" } } },
          classPerformance: { type: "array", items: { type: "object", properties: { id: { type: "integer" }, name: { type: "string" }, mentees: { type: "integer" }, attendance: { type: "number" }, tasks: { type: "number" }, avgScore: { type: "number" }, progress: { type: "number" } } } },
          attendanceOverview: { type: "object", properties: { present: { type: "integer" }, late: { type: "integer" }, absent: { type: "integer" }, excused: { type: "integer" }, total: { type: "integer" }, avgAttendance: { type: "number" } } },
          taskStatistics: { type: "object", properties: { total: { type: "integer" }, submitted: { type: "integer" }, pending: { type: "integer" }, reviewed: { type: "integer" }, overdue: { type: "integer" } } },
          assessmentOverview: { type: "object", properties: { averageScore: { type: "number" }, highestScore: { type: "number" }, lowestScore: { type: "number" }, passRate: { type: "number" } } },
          scoreDistribution: { type: "array", items: { type: "object", properties: { range: { type: "string" }, count: { type: "integer" }, percentage: { type: "number" } } } },
          mentorPerformance: { type: "array", items: { type: "object", properties: { id: { type: "integer" }, name: { type: "string" }, classes: { type: "integer" }, meetings: { type: "integer" }, tasks: { type: "integer" }, attendance: { type: "number" }, activityLevel: { type: "string" } } } },
          menteeProgressOverview: { type: "object", additionalProperties: { type: "integer" } },
          menteesNeedingAttention: { type: "array", items: { type: "object" } },
          userGrowth: { type: "array", items: { type: "object", properties: { month: { type: "string" }, mentees: { type: "integer" }, mentors: { type: "integer" }, activeUsers: { type: "integer" } } } },
          needsAttentionAlerts: { type: "array", items: { type: "object", properties: { type: { type: "string" }, message: { type: "string" }, detail: { type: "string" } } } },
        },
      },
      LoginRequest: { type: "object", required: ["email", "password"], properties: { email: { type: "string", format: "email", example: "mentor@example.com" }, password: { type: "string", format: "password", example: "SecurePass123" } } },
      RegisterRequest: { type: "object", required: ["name", "email", "password"], properties: { name: { type: "string", example: "Jane Doe" }, email: { type: "string", format: "email" }, password: { type: "string", format: "password" }, role: { type: "string", enum: ["Owner", "Admin", "Mentor", "Mentee", "Reviewer"], default: "Mentee" } } },
      UserRequest: { type: "object", properties: { name: { type: "string" }, email: { type: "string", format: "email" }, password: { type: "string", format: "password" }, role: { type: "string", enum: ["Owner", "Admin", "Mentor", "Mentee", "Reviewer"] }, avatarUrl: { type: "string", format: "uri" }, status: { type: "string" } } },
      ReviewerAssignmentRequest: { type: "object", required: ["UserId"], properties: { UserId: { type: "integer", minimum: 1, example: 9, description: "ID of an active user whose global role is Reviewer." } } },
      MentorSubstitutionRequest: { type: "object", required: ["MentorId"], properties: { MentorId: { type: "integer", minimum: 1, example: 7, description: "ID of an active user whose global role is Mentor. It cannot be the primary mentor of the class." }, MeetingId: { type: "integer", minimum: 1, nullable: true, example: 20, description: "Optional meeting inside the URL class. Omit this field for a class-wide substitution." }, reason: { type: "string", maxLength: 2000, example: "Primary mentor is unavailable for the final presentation." }, startAt: { type: "string", format: "date-time", example: "2026-11-16T12:00:00.000Z", description: "Defaults to the current server time when omitted." }, endAt: { type: "string", format: "date-time", nullable: true, example: "2026-11-16T15:00:00.000Z", description: "Optional end of the active period. Must be after startAt." } } },
      MentorSubstitutionUpdateRequest: { type: "object", properties: { reason: { type: "string", maxLength: 2000 }, startAt: { type: "string", format: "date-time" }, endAt: { type: "string", format: "date-time", nullable: true }, status: { type: "string", enum: ["Active", "Ended", "Cancelled"] } } },
      ProfileRequest: { type: "object", properties: { phone: { type: "string" }, address: { type: "string" }, city: { type: "string" }, country: { type: "string" }, background: { type: "string" } } },
      ClassRequest: { type: "object", required: ["code", "name"], properties: { code: { type: "string", example: "FS-2026-01" }, name: { type: "string" }, description: { type: "string" }, category: { type: "string" }, level: { type: "string" }, MentorId: { type: "integer" }, startDate: { type: "string", format: "date-time" }, endDate: { type: "string", format: "date-time" }, status: { type: "string" }, imageUrl: { type: "string", format: "uri" } } },
      BlueprintBatchRequest: { type: "object", required: ["CourseBlueprintId", "code", "name", "startDate", "meetingDays", "startHour"], properties: { CourseBlueprintId: { type: "integer", minimum: 1 }, code: { type: "string", example: "FS-B12" }, name: { type: "string", example: "Full Stack Batch 12" }, MentorId: { type: "integer" }, startDate: { type: "string", format: "date", example: "2026-11-02" }, endDate: { type: "string", format: "date" }, meetingDays: { type: "array", minItems: 1, items: { type: "integer", minimum: 0, maximum: 6 }, example: [2, 4], description: "JavaScript weekdays: 0 Sunday through 6 Saturday." }, startHour: { type: "string", example: "19:00" }, finishHour: { type: "string", example: "21:00" }, deliveryMode: { type: "string", enum: ["Online", "Offline", "Blended"] }, location: { type: "string" }, meetingUrl: { type: "string", format: "uri" } } },
      CourseBlueprintRequest: { type: "object", required: ["code", "name"], properties: { code: { type: "string", example: "FS-WEB-FOUNDATIONS" }, name: { type: "string" }, description: { type: "string" }, category: { type: "string" }, level: { type: "string" }, durationWeeks: { type: "integer", minimum: 1 }, status: { type: "string", enum: ["Draft", "Published", "Archived"] } } },
      BlueprintMeetingRequest: { type: "object", required: ["title"], properties: { sequence: { type: "integer", minimum: 1, description: "Optional explicit meeting order." }, title: { type: "string" }, description: { type: "string" }, learningObjectives: { type: "string" }, durationMinutes: { type: "integer", minimum: 1 } } },
      BlueprintMaterialRequest: { type: "object", required: ["name"], properties: { name: { type: "string" }, description: { type: "string" }, type: { type: "string" }, fileUrl: { type: "string", format: "uri" }, sortOrder: { type: "integer", minimum: 1 } } },
      BlueprintTaskRequest: { type: "object", required: ["name"], properties: { name: { type: "string" }, description: { type: "string" }, dueOffsetDays: { type: "integer", minimum: 0 }, maxScore: { type: "integer", minimum: 0 }, status: { type: "string" }, fileUrl: { type: "string", format: "uri" }, sortOrder: { type: "integer", minimum: 1 } } },
      MeetingRequest: { type: "object", required: ["ClassId", "name", "meetingDate"], properties: { ClassId: { type: "integer" }, meetingNumber: { type: "integer" }, name: { type: "string" }, description: { type: "string" }, meetingDate: { type: "string", format: "date-time" }, startHour: { type: "string", example: "19:00" }, finishHour: { type: "string", example: "21:00" }, imageUrl: { type: "string", format: "uri" } } },
      TaskRequest: { type: "object", properties: { ClassId: { type: "integer" }, MeetingId: { type: "integer" }, name: { type: "string" }, description: { type: "string" }, dueDate: { type: "string", format: "date-time" }, maxScore: { type: "number" }, status: { type: "string" }, fileUrl: { type: "string", format: "uri" }, file: { type: "string", format: "binary", description: "Use multipart/form-data when uploading a file." } } },
      ResourceRequest: { type: "object", properties: { ClassId: { type: "integer" }, MeetingId: { type: "integer" }, name: { type: "string" }, description: { type: "string" }, fileUrl: { type: "string", format: "uri" }, file: { type: "string", format: "binary" } } },
      TaskSubmissionRequest: { type: "object", properties: { submissionUrl: { type: "string", format: "uri" }, submittedNote: { type: "string" }, submissionFileUrl: { type: "string", format: "uri" } } },
      SubmissionReviewRequest: { type: "object", properties: { score: { type: "number" }, feedback: { type: "string" }, status: { type: "string" } } },
      AttendanceRequest: { type: "object", required: ["MeetingId", "UserId", "status"], properties: { MeetingId: { type: "integer" }, UserId: { type: "integer" }, status: { type: "string", enum: ["Present", "Late", "Absent", "Excused", "Sick"] }, notes: { type: "string" }, evidence: { type: "string", format: "binary" } } },
      TaskCriteriaRequest: { type: "object", required: ["TaskId", "name", "maxScore"], properties: { TaskId: { type: "integer" }, name: { type: "string" }, description: { type: "string" }, maxScore: { type: "number" } } },
      AssessmentResultRequest: { type: "object", properties: { TaskSubmissionId: { type: "integer" }, finalScore: { type: "number" }, feedback: { type: "string" }, status: { type: "string" } } },
      SubmissionScoreRequest: { type: "object", properties: { AssessmentResultId: { type: "integer" }, TaskCriteriaId: { type: "integer" }, score: { type: "number" }, feedback: { type: "string" } } },
      EnrollmentRequest: { type: "object", required: ["UserId"], properties: { UserId: { type: "integer" } } },
      BulkEnrollmentRequest: { type: "object", required: ["UserIds"], properties: { UserIds: { type: "array", items: { type: "integer" } } } },
      MentorAssignmentRequest: { type: "object", required: ["MentorId"], properties: { MentorId: { type: "integer" } } },
      NotificationBulkDeleteRequest: { type: "object", required: ["ids"], properties: { ids: { type: "array", minItems: 1, items: { type: "integer" } } } },
    },
  },
};

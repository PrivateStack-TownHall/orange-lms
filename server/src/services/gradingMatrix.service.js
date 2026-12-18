const { Class, ClassUser, User, Meeting, Task, TaskSubmission, AssessmentResult } = require("../models");
const ROLES = require("../constants/roles");
const mentorSubstitutionService = require("./mentorSubstitution.service");

class GradingMatrixService {
  static async findByClass(ClassId, currentUser) {
    if (![ROLES.OWNER, ROLES.ADMIN, ROLES.MENTOR, ROLES.REVIEWER].includes(currentUser?.role)) {
      throw new Error("Permission denied");
    }

    ClassId = Number(ClassId);
    if (!Number.isSafeInteger(ClassId) || ClassId < 1) {
      throw new Error("Class not found");
    }

    const cls = await Class.findByPk(ClassId, { attributes: ["id", "name", "code", "MentorId"] });
    if (!cls) throw new Error("Class not found");

    const meetingWhere = { ClassId };
    if (currentUser.role === ROLES.MENTOR) {
      const scope = await mentorSubstitutionService.getScope(currentUser);
      if (!scope.classIds.includes(ClassId)) {
        meetingWhere.id = scope.meetingIds;
        if (!await Meeting.findOne({ where: meetingWhere, attributes: ["id"] })) {
          throw new Error("Permission denied");
        }
      }
    }

    if (currentUser.role === ROLES.REVIEWER) {
      const assignment = await ClassUser.findOne({
        where: { ClassId, UserId: currentUser.id, roleInClass: "Reviewer", status: "Active" },
      });
      if (!assignment) throw new Error("Permission denied");
    }

    const [meetings, roster] = await Promise.all([
      Meeting.findAll({
        where: meetingWhere,
        attributes: ["id", "meetingNumber", "name"],
        order: [["meetingNumber", "ASC"], ["id", "ASC"]],
        raw: true,
      }),
      ClassUser.findAll({
        where: { ClassId, roleInClass: "Mentee" },
        attributes: ["UserId"],
        include: [{ model: User, attributes: ["id", "name", "email"], required: true }],
        order: [["UserId", "ASC"]],
      }),
    ]);

    const tasks = await Task.findAll({
      where: { ClassId, MeetingId: meetings.map((meeting) => meeting.id) },
      attributes: ["id", "MeetingId", "name", "dueDate", "maxScore", "status"],
      order: [["id", "ASC"]],
      raw: true,
    });
    const meetingOrder = new Map(meetings.map((meeting, index) => [meeting.id, index]));
    tasks.sort((a, b) => meetingOrder.get(a.MeetingId) - meetingOrder.get(b.MeetingId) || a.id - b.id);

    const submissions = tasks.length && roster.length ? await TaskSubmission.findAll({
      where: { TaskId: tasks.map((task) => task.id), UserId: roster.map((member) => member.UserId) },
      attributes: ["id", "TaskId", "UserId", "status", "score", "submittedAt"],
      include: [{ model: AssessmentResult, attributes: ["id", "finalScore"] }],
      order: [["id", "DESC"]],
    }) : [];

    // Keep the latest attempt for each mentee/task pair.
    const latest = new Map();
    for (const submission of submissions) {
      const key = `${submission.UserId}:${submission.TaskId}`;
      if (!latest.has(key)) latest.set(key, submission);
    }

    const rows = roster.map((member) => {
      const cells = tasks.map((task) => {
        const submission = latest.get(`${member.UserId}:${task.id}`);
        const graded = ["Graded", "Reviewed"].includes(submission?.status);
        const score = graded ? submission.AssessmentResult?.finalScore ?? submission.score : null;
        return {
          TaskId: task.id,
          TaskSubmissionId: submission?.id ?? null,
          AssessmentResultId: submission?.AssessmentResult?.id ?? null,
          status: submission?.status ?? "Not Submitted",
          score: score == null ? null : Number(score),
          submittedAt: submission?.submittedAt ?? null,
        };
      });
      return {
        mentee: { id: member.User.id, name: member.User.name, email: member.User.email },
        submittedCount: cells.filter((cell) => cell.TaskSubmissionId !== null).length,
        gradedCount: cells.filter((cell) => cell.score !== null).length,
        cells,
      };
    });

    return { class: { id: cls.id, name: cls.name, code: cls.code }, meetings, tasks, rows };
  }
}

module.exports = GradingMatrixService;

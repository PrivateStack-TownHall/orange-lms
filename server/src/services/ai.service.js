const {
  ClassUser, Meeting, Task, TaskSubmission, Class, AssessmentResult, Attendance,
} = require("../models");
const { Op } = require("sequelize");
const ROLES = require("../constants/roles");
const mentorScope = require("./mentorSubstitution.service");
const provider = require("./aiProvider.service");

const staff = [ROLES.OWNER, ROLES.ADMIN, ROLES.MENTOR];
const text = (value) => typeof value === "string" && value.trim().length > 0 && value.length <= 4000;
const invalid = () => {
  throw provider.failure("Invalid AI output", 502);
};
const draft = (data) => ({ requiresApproval: true, ...data });

class AiService {
  static async scope(ClassId, MeetingId, user, roles) {
    if (!roles.includes(user?.role)) throw new Error("Permission denied");
    if (user.role === ROLES.MENTOR) {
      await mentorScope.assertCanAccess({ ClassId, MeetingId, currentUser: user });
    }
    if ([ROLES.REVIEWER, ROLES.MENTEE].includes(user.role)) {
      const assignment = await ClassUser.findOne({ where: { ClassId, UserId: user.id, roleInClass: user.role, status: "Active" } });
      if (!assignment) throw new Error("Permission denied");
    }
  }

  static publicTopic(data) {
    if (data?.confirmExternalProcessing !== true || !text(data.topic) || data.topic.length > 500) {
      throw provider.failure("A public topic and external processing confirmation are required", 422);
    }
    return { topic: data.topic };
  }

  static async taskDraft(id, user, data) {
    const meeting = await Meeting.findByPk(id);
    if (!meeting) throw new Error("Meeting not found");
    await this.scope(meeting.ClassId, meeting.id, user, staff);
    const result = await provider.generate("task", "Produce name and description strings for one practical task on the supplied public topic.", this.publicTopic(data), user);
    if (!text(result.name) || result.name.length > 255 || !text(result.description)) invalid();
    return draft({ name: result.name, description: result.description });
  }

  static async rubricDraft(id, user, data) {
    const task = await Task.findByPk(id);
    if (!task) throw new Error("Task not found");
    await this.scope(task.ClassId, task.MeetingId, user, staff);
    const result = await provider.generate("rubric", "Return criteria array (1-8), each with title, description and positive integer percentage. Percentages must total exactly 100.", this.publicTopic(data), user);
    const items = result.criteria;
    if (!Array.isArray(items) || !items.length || items.length > 8 ||
      items.some((c) => !c || !text(c.title) || c.title.length > 255 || !text(c.description) || !Number.isInteger(c.percentage) || c.percentage < 1) ||
      items.reduce((sum, c) => sum + c.percentage, 0) !== 100) invalid();
    return draft({ criteria: items.map((c, index) => ({ title: c.title, description: c.description, percentage: c.percentage, order: index + 1 })) });
  }

  static async feedbackDraft(id, user) {
    const submission = await TaskSubmission.findByPk(id, { include: [Task, AssessmentResult] });
    if (!submission?.Task) throw new Error("Submission not found");
    const task = submission.Task;
    await this.scope(task.ClassId, task.MeetingId, user, [...staff, ROLES.REVIEWER]);
    const score = submission.AssessmentResult?.finalScore ?? submission.score;
    const feedback = score == null
      ? "Review the submitted work against the task criteria before assigning a grade. Identify demonstrated strengths and specific improvements."
      : `Recorded score: ${score}. Review each criterion and explain the evidence supporting the score. Provide specific next steps for improvement.`;
    return draft({ feedback, source: "local-template" });
  }

  static async insights(id, user, personal = false) {
    const cls = await Class.findByPk(id);
    if (!cls) throw new Error("Class not found");
    await this.scope(cls.id, undefined, user, personal ? [ROLES.MENTEE] : staff);
    const members = await ClassUser.findAll({
      where: {
        ClassId: cls.id,
        roleInClass: ROLES.MENTEE,
        status: "Active",
        ...(personal ? { UserId: user.id } : {}),
      },
      attributes: ["UserId"],
    });
    const ids = [...new Set(members.map((m) => m.UserId))];
    const now = new Date();
    const [meetings, tasks] = await Promise.all([
      Meeting.findAll({ where: { ClassId: cls.id, meetingDate: { [Op.lt]: now } }, attributes: ["id"] }),
      Task.findAll({ where: { ClassId: cls.id, status: "Published", dueDate: { [Op.lte]: now } }, attributes: ["id"] }),
    ]);
    const [attendance, submissions] = await Promise.all([
      Attendance.findAll({ where: { MeetingId: meetings.map((m) => m.id), UserId: ids }, attributes: ["MeetingId", "UserId", "status"] }),
      TaskSubmission.findAll({ where: { TaskId: tasks.map((t) => t.id), UserId: ids }, include: [AssessmentResult], order: [["id", "DESC"]] }),
    ]);
    const latest = new Map();
    for (const s of submissions) {
      const key = `${s.UserId}:${s.TaskId}`;
      if (!latest.has(key)) latest.set(key, s);
    }
    const present = new Set(attendance.filter((a) => ["Present", "Late"].includes(a.status)).map((a) => `${a.UserId}:${a.MeetingId}`)).size;
    const scores = [...latest.values()].filter((s) => ["Graded", "Reviewed"].includes(s.status))
      .map((s) => s.AssessmentResult?.finalScore ?? s.score).filter((s) => s != null).map(Number);
    const percent = (n, d) => d ? Math.round(n / d * 1000) / 10 : null;
    const metrics = {
      attendance: percent(present, meetings.length * ids.length),
      taskCompletion: percent(latest.size, tasks.length * ids.length),
      averageScore: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length * 10) / 10 : null,
      gradedCount: scores.length,
    };
    const recommendations = [];
    if (metrics.attendance !== null && metrics.attendance < 80) recommendations.push(personal ? "Prioritize attending upcoming meetings." : "Review attendance barriers with mentees.");
    if (metrics.taskCompletion !== null && metrics.taskCompletion < 80) recommendations.push(personal ? "Complete outstanding tasks and ask for support." : "Follow up on outstanding submissions.");
    if (metrics.gradedCount) recommendations.push(personal ? "Review published feedback and practice weaker criteria." : "Review published grades and identify criteria needing reinforcement.");
    if (!recommendations.length) recommendations.push("Review progress when more academic evidence is available.");
    return { source: "local-analysis", metrics, recommendations };
  }
}

module.exports = AiService;
